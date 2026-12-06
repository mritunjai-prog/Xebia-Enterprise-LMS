const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8080/api";

/**
 * In-session token mirror.
 *
 * The preview path (platform edge proxy -> sandboxed opaque-origin iframe ->
 * in-memory storage shim) has repeatedly delivered a NULL token read right
 * after a successful login — the request then arrives at the API without an
 * Authorization header, gets a 401, and the user is bounced back to the
 * login page seconds after logging in. To make the app immune to that whole
 * class of storage/edge weirdness, every token write also updates this
 * module-level mirror, and every read falls back to it when storage is
 * empty/throwing. Storage stays the source of truth across reloads; the
 * mirror covers the live session.
 */
let activeToken = null;
try {
  if (typeof window !== "undefined") {
    activeToken = sessionStorage.getItem("lms_token") || localStorage.getItem("lms_token");
  }
} catch {
  /* storage unavailable */
}

export function setActiveToken(token) {
  activeToken = token || null;
  try {
    if (token) {
      sessionStorage.setItem("lms_token", token);
      localStorage.setItem("lms_token", token);
    } else {
      sessionStorage.removeItem("lms_token");
      localStorage.removeItem("lms_token");
    }
  } catch {
    /* storage unavailable — mirror still holds it */
  }
}

export function getActiveToken() {
  try {
    // Prefer tab-scoped sessionStorage so logging into another role in a
    // second browser tab does not overwrite this tab's active JWT.
    const tabToken = sessionStorage.getItem("lms_token");
    if (tabToken) {
      activeToken = tabToken;
      return tabToken;
    }
    const shared = localStorage.getItem("lms_token");
    if (shared) {
      activeToken = shared;
      sessionStorage.setItem("lms_token", shared);
      return shared;
    }
  } catch {
    /* storage unavailable */
  }
  return activeToken;
}

export function setActiveSession(user) {
  try {
    if (user) {
      const serialized = JSON.stringify(user);
      sessionStorage.setItem("session", serialized);
      localStorage.setItem("session", serialized);
    } else {
      sessionStorage.removeItem("session");
      localStorage.removeItem("session");
    }
  } catch {
    /* storage unavailable */
  }
}

export function getActiveSession() {
  try {
    const tabSession = sessionStorage.getItem("session");
    if (tabSession) return JSON.parse(tabSession);
    const shared = localStorage.getItem("session");
    if (shared) {
      sessionStorage.setItem("session", shared);
      return JSON.parse(shared);
    }
  } catch {
    /* storage unavailable or malformed */
  }
  return null;
}

/**
 * Standard fetch wrapper that automatically handles JSON and error states.
 *
 * Identity is NEVER sent by the client: the API Gateway validates the JWT
 * and injects the verified X-User-Id / X-Tenant-Id / X-Roles headers
 * downstream (client-supplied copies are stripped). The spoofable
 * TEMPORARY_STUDENT_ID fallback is gone with the old pre-auth design.
 */
const PUBLIC_AUTH_ENDPOINTS = [
  "/v1/auth/login",
  "/v1/auth/demo-accounts",
  "/v1/auth/support-contact",
  "/v1/auth/recovery/verify",
  "/v1/auth/recovery/reset",
];

async function fetchApi(endpoint, options = {}) {
  const isPublicAuth = PUBLIC_AUTH_ENDPOINTS.some((prefix) => endpoint.startsWith(prefix));
  const token = isPublicAuth ? null : getActiveToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}`, "X-Lms-Token": token } : {}),
    ...options.headers,
  };

  const url = `${API_BASE_URL}${endpoint}`;
  const method = (options.method || "GET").toUpperCase();
  // Transient-failure retries: the preview path (platform edge proxy ->
  // sandbox -> mock API) can flap while the sandbox wakes up or restarts.
  // Real API answers are ALWAYS JSON, so 5xx / non-JSON error pages /
  // network-level failures are infrastructure noise — retry a couple of
  // times before giving up. 4xx are real answers and are never retried.
  const maxAttempts = method === "GET" ? 3 : 2;
  let response = null;
  let lastErr = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, 350 * (attempt - 1)));
    try {
      const res = await fetch(url, { ...options, headers });
      const ctype = res.headers.get("content-type") || "";
      const isJson = ctype.includes("application/json");
      const transient =
        (res.status >= 500 || (!isJson && !res.ok && res.status !== 401)) &&
        attempt < maxAttempts;
      if (transient) {
        lastErr = new Error(`Temporary server issue (${res.status}) — please try again.`);
        continue;
      }
      response = res;
      break;
    } catch (networkErr) {
      // fetch() itself threw: edge flap / sandbox asleep / connection reset.
      lastErr = networkErr;
    }
  }
  if (!response) {
    throw lastErr instanceof TypeError
      ? new Error("Cannot reach the server — please try again in a moment.")
      : lastErr || new Error("An error occurred while fetching data");
  }

  // Global 401 interceptor: only OUR API's JSON 401 means the session truly
  // died. An HTML/edge 401 (proxy noise) must NEVER log the user out.
  // Auth endpoints are excluded — a 401 there means wrong credentials
  // (login) or wrong current password (change-password), not expiry.
  if (response.status === 401 && !endpoint.includes("/auth/")) {
    const isApiJson = (response.headers.get("content-type") || "").includes("application/json");
    // NEVER let a stale 401 kill a live session: if the active token now
    // differs from the one this request used, a fresh login happened in the
    // meantime (or another tab/panel re-authenticated). That failure belongs
    // to the OLD token — ignore it instead of logging the user out.
    const currentToken = getActiveToken();
    if (isApiJson && currentToken === token) {
      // This context's own session died (password changed / reset by Admin /
      // server restarted). SOFT-navigate to the login page via the app router
      // (the root listens for this event) — a full `location.assign("/")`
      // reload caused a white flash and wiped the in-memory storage shim of
      // sandboxed previews.
      //
      // Storage is deliberately LEFT INTACT: in real browsers localStorage is
      // shared across tabs, and wiping it here would also destroy a fresh
      // login made in another tab. The next successful login overwrites it;
      // any portal reached with the dead token 401s and soft-redirects again.
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("lms:session-expired"));
      }
      throw new Error("Your session has expired. Please sign in again.");
    }
    throw new Error(
      isApiJson
        ? "Your session has expired. Please sign in again."
        : "The server rejected the request. Please try again.",
    );
  }

  if (!response.ok) {
    let errorMsg = "An error occurred while fetching data";
    try {
      const errorData = await response.json();
      errorMsg = errorData.message || errorMsg;
    } catch (e) {
      // Not JSON — proxy/edge error page (sandbox wake-up, gateway flap).
      // Say so plainly instead of the generic message so users know it is
      // reachability, not their credentials.
      if (response.status >= 500) {
        errorMsg = "The server is temporarily unreachable — please try again in a moment.";
      }
    }
    throw new Error(errorMsg);
  }

  // Handle empty responses (like 204 No Content)
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export const EnrollmentService = {
  enroll: (courseId) => fetchApi(`/enrollments/${courseId}`, { method: "POST" }),
  unenroll: (courseId) => fetchApi(`/enrollments/${courseId}`, { method: "DELETE" }),
  getStatus: (courseId) => fetchApi(`/enrollments/${courseId}/status`),
  getMyCourses: () => fetchApi("/enrollments/my-courses"),
};

export const ProgressService = {
  markComplete: (courseId, submoduleId) =>
    fetchApi(`/progress/course/${courseId}/submodule/${submoduleId}/complete`, { method: "POST" }),
  markIncomplete: (courseId, submoduleId) =>
    fetchApi(`/progress/course/${courseId}/submodule/${submoduleId}/complete`, {
      method: "DELETE",
    }),
  updateAccess: (courseId, submoduleId, contentId) =>
    fetchApi(`/progress/course/${courseId}/access`, {
      method: "POST",
      body: JSON.stringify({ submoduleId, contentId }),
    }),
  getCourseProgress: (courseId) => fetchApi(`/progress/course/${courseId}`),
};

export const CourseService = {
  getCourses: () => fetchApi("/courses", { cache: "no-store" }),
  getCourseById: (id) => fetchApi(`/courses/${id}`, { cache: "no-store" }),
  getCourseHierarchy: async (id) => {
    const dto = await fetchApi(`/courses/${id}/hierarchy`, { cache: "no-store" });
    if (!dto) return null;
    const mappedCourse = { ...dto.course };
    mappedCourse.modules = (dto.modules || []).map((mDto) => ({
      ...mDto.module,
      submodules: (mDto.submodules || []).map((sDto) => ({
        ...sDto.submodule,
        contentBlocks: sDto.contentBlocks || [],
      })),
    }));
    mappedCourse.modulesCount = mappedCourse.modules.length;
    mappedCourse.submodulesCount = mappedCourse.modules.reduce(
      (acc, m) => acc + (m.submodules?.length || 0),
      0,
    );
    return mappedCourse;
  },
  getCourseBySlug: async (slug) => {
    try {
      const all = await fetchApi("/courses");
      // If course doesn't have a slug, match by lowercased title
      const course = all.find(
        (c) =>
          c.slug === slug ||
          (c.title && c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug),
      );
      if (!course) throw new Error("Course not found");
      return course;
    } catch (err) {
      console.warn("Falling back to mock for getCourseBySlug", err);
      throw err;
    }
  },
  createCourse: (data) => fetchApi("/courses", { method: "POST", body: JSON.stringify(data) }),
  updateCourse: (id, data) =>
    fetchApi(`/courses/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteCourse: (id) => fetchApi(`/courses/${id}`, { method: "DELETE" }),
  addModule: (courseId, data) =>
    fetchApi(`/courses/${courseId}/modules`, { method: "POST", body: JSON.stringify(data) }),
  updateModule: (moduleId, data) =>
    fetchApi(`/courses/modules/${moduleId}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteModule: (moduleId) => fetchApi(`/courses/modules/${moduleId}`, { method: "DELETE" }),
  addSubmodule: (courseId, moduleId, data) =>
    fetchApi(`/courses/${courseId}/modules/${moduleId}/submodules`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateSubmodule: (submoduleId, data) =>
    fetchApi(`/courses/submodules/${submoduleId}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteSubmodule: (submoduleId) =>
    fetchApi(`/courses/submodules/${submoduleId}`, { method: "DELETE" }),
  addContentItem: (courseId, data) =>
    fetchApi(`/courses/${courseId}/content-items`, { method: "POST", body: JSON.stringify(data) }),
  updateContentItem: (contentId, data) =>
    fetchApi(`/courses/content-items/${contentId}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteContentItem: (contentId) =>
    fetchApi(`/courses/content-items/${contentId}`, { method: "DELETE" }),
};

export const AuthService = {
  // The selected portal tab (role) is sent so the backend validates the
  // account against it — a Student cannot sign in through the Admin tab.
  login: (email, password, role) =>
    fetchApi("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, role }),
    }),
  // Public Quick-Access metadata for the seeded demo accounts (safe fields;
  // demoPassword included only while quick access is enabled server-side).
  getDemoAccounts: () => fetchApi("/v1/auth/demo-accounts", { cache: "no-store" }),
  // Password change — voluntary (Settings) OR the mandatory first-login
  // change. Either way it clears mustChangePassword and invalidates all
  // existing sessions (tokenVersion bump) — sign in again afterwards.
  changePassword: (currentPassword, newPassword) =>
    fetchApi("/v1/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  // Admin password reset. newPassword OPTIONAL: omit/blank => backend
  // generates a secure temporary password and returns it EXACTLY ONCE as
  // { tempPassword }. The reset ALSO rotates the user's recovery code and
  // returns it once as { recoveryCode }. Student/Trainer targets get
  // mustChangePassword=true; all existing sessions are invalidated.
  setUserPassword: (userId, newPassword) =>
    fetchApi(`/v1/auth/admin/users/${userId}/password`, {
      method: "POST",
      body: JSON.stringify(newPassword ? { newPassword } : {}),
    }),
  // Admin: rotate a user's recovery code manually (old code stops working).
  reissueRecoveryCode: (userId) =>
    fetchApi(`/v1/auth/admin/users/${userId}/recovery-code`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  // Self-service recovery (₹0 — no OTP/email/SMS): verify email + recovery
  // code (issued once by an Admin) -> single-use resetToken valid 10 minutes.
  verifyRecovery: (email, code) =>
    fetchApi("/v1/auth/recovery/verify", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),
  // Step 2: set a new password with the resetToken. Clears
  // mustChangePassword, bumps tokenVersion (other sessions die). The recovery
  // code itself stays valid ("lifetime") until the next reset/reissue.
  resetWithRecovery: (resetToken, newPassword) =>
    fetchApi("/v1/auth/recovery/reset", {
      method: "POST",
      body: JSON.stringify({ resetToken, newPassword }),
    }),
  // Public support contact for the Login page "Forgot Password" screen
  // ({ supportEmail, supportPhone, supportWhatsapp, note } — fallback only).
  getSupportContact: () => fetchApi("/v1/auth/support-contact", { cache: "no-store" }),
};

// messages: [{role: "user"|"assistant", content: string}]
export const ChatService = {
  send: (messages) =>
    fetchApi("/v1/chat", {
      method: "POST",
      body: JSON.stringify({ messages }),
    }),
};

export const UserService = {
  getUsers: (role) => fetchApi(`/v1/users${role ? "?role=" + role : ""}`),
  getEnrollableStudents: () => fetchApi("/v1/users/students"),
  getUser: (id) => fetchApi(`/v1/users/${id}`),
  getMe: () => fetchApi("/v1/users/me"),
  // Admin-only account provisioning (zero public sign-up).
  createUser: (data) => fetchApi("/v1/users", { method: "POST", body: JSON.stringify(data) }),
  createUsersBulk: (users) => fetchApi("/v1/users/bulk", { method: "POST", body: JSON.stringify(users) }),
  updateUser: (id, data) =>
    fetchApi(`/v1/users/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  // Admin activate/suspend toggle (suspending also kills live sessions).
  setUserStatus: (id, active) =>
    fetchApi(`/v1/users/${id}/status`, { method: "PATCH", body: JSON.stringify({ active }) }),
  deleteUser: (id) => fetchApi(`/v1/users/${id}`, { method: "DELETE" }),
  // Admin-only: audit trail of password resets + support-contact settings.
  getResetAudit: () => fetchApi("/v1/admin/password-resets"),
  updateSupportSettings: (data) =>
    fetchApi("/v1/support-settings", { method: "PUT", body: JSON.stringify(data) }),
};

export const NotificationService = {
  getAll: () => fetchApi("/v1/notifications"),
  sync: (notifications) =>
    fetchApi("/v1/notifications/sync", {
      method: "POST",
      body: JSON.stringify(notifications),
    }),
};

export const FeedbackService = {
  submitFeedback: (data) =>
    fetchApi("/v1/feedback", { method: "POST", body: JSON.stringify(data) }),
  getFeedback: (studentId) => fetchApi(`/v1/feedback${studentId ? "?studentId=" + studentId : ""}`),
};

export const TrainerCascadeService = {
  deleteBatchesByCreator: (createdBy) =>
    fetchApi(`/v1/batches/created-by/${createdBy}`, { method: "DELETE" }),
  deleteAllocationsByTrainer: (trainerId) =>
    fetchApi(`/v1/allocations/trainer/${trainerId}`, { method: "DELETE" }),
  deleteAssessmentsByCreator: (createdBy) =>
    fetchApi(`/v1/assessments/created-by/${createdBy}`, { method: "DELETE" }),
  deleteEventsByCreator: (createdBy) =>
    fetchApi(`/v1/events/created-by/${createdBy}`, { method: "DELETE" }),
};

export const BatchService = {
  getBatches: () => fetchApi("/v1/batches"),
  createBatch: (data) => fetchApi("/v1/batches", { method: "POST", body: JSON.stringify(data) }),
  updateBatch: (id, data) =>
    fetchApi(`/v1/batches/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteBatch: (id) => fetchApi(`/v1/batches/${id}`, { method: "DELETE" }),
  enrolStudent: (batchId, data) =>
    fetchApi(`/v1/batches/${batchId}/students`, { method: "POST", body: JSON.stringify(data) }),
};

export const AssessmentService = {
  getAssessments: () => fetchApi("/v1/assessments"),
  // Student-safe view: the backend strips correctAnswer/explanation so the
  // answer key never reaches the take-quiz screen.
  getAssessmentsForStudents: () => fetchApi("/v1/assessments/student"),
  createAssessment: (data) =>
    fetchApi("/v1/assessments", { method: "POST", body: JSON.stringify(data) }),
  updateAssessment: (id, data) =>
    fetchApi(`/v1/assessments/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteAssessment: (id) => fetchApi(`/v1/assessments/${id}`, { method: "DELETE" }),
  deleteByBatch: (batchId) => fetchApi(`/v1/assessments/batch/${batchId}`, { method: "DELETE" }),
};

const parseSubmissionAnswers = (sub) => {
  if (!sub) return sub;
  return {
    ...sub,
    answers: sub.answers?.map((a) => {
      let parsed = a.answer;
      try {
        if (
          parsed &&
          typeof parsed === "string" &&
          (parsed.startsWith("[") || parsed.startsWith("{"))
        ) {
          parsed = JSON.parse(parsed);
        }
      } catch (e) {}
      return { ...a, answer: parsed };
    }),
  };
};

const serializeSubmissionPayload = (data) => ({
  ...data,
  answers: data.answers?.map((a) => ({
    ...a,
    answer: typeof a.answer === "object" ? JSON.stringify(a.answer) : String(a.answer || ""),
  })),
});

export const SubmissionService = {
  getSubmissions: async (studentId) => {
    const data = await fetchApi(`/v1/submissions${studentId ? "?studentId=" + studentId : ""}`);
    return (data || []).map(parseSubmissionAnswers);
  },
  createSubmission: async (data) => {
    const saved = await fetchApi("/v1/submissions", {
      method: "POST",
      body: JSON.stringify(serializeSubmissionPayload(data)),
    });
    return parseSubmissionAnswers(saved);
  },
  submitSubmission: async (id, data) => {
    const saved = await fetchApi(`/v1/submissions/${id}/submit`, {
      method: "POST",
      body: JSON.stringify(serializeSubmissionPayload(data)),
    });
    return parseSubmissionAnswers(saved);
  },
  updateSubmission: async (id, data) => {
    const saved = await fetchApi(`/v1/submissions/${id}`, {
      method: "PUT",
      body: JSON.stringify(serializeSubmissionPayload(data)),
    });
    return parseSubmissionAnswers(saved);
  },
  getSubmissionReview: (id) => fetchApi(`/v1/submissions/${id}/review`),
  aiGradeSubmission: async (id) => {
    const saved = await fetchApi(`/v1/submissions/${id}/ai-grade`, { method: "POST" });
    return parseSubmissionAnswers(saved);
  },
};

export const DraftService = {
  saveDraft: (studentId, assessmentId, draftData) =>
    fetchApi(`/v1/assessments/drafts/${studentId}/${assessmentId}`, {
      method: "POST",
      body: JSON.stringify(draftData),
    }),
  getDraft: (studentId, assessmentId) =>
    fetchApi(`/v1/assessments/drafts/${studentId}/${assessmentId}`).catch(() => null),
  deleteDraft: (studentId, assessmentId) =>
    fetchApi(`/v1/assessments/drafts/${studentId}/${assessmentId}`, { method: "DELETE" }),
};

export const AIDescriptionService = {
  generateDescription: (topic) =>
    fetchApi("/v1/assessments/ai/generate-description", {
      method: "POST",
      body: JSON.stringify({ topic }),
    }),
};

export const CategoryService = {
  getCategories: async () => {
    return await fetchApi("/categories");
  },
  getCategoryById: async (id) => {
    try {
      const all = await fetchApi("/categories");
      const cat = all.find((c) => String(c.id) === String(id));
      if (!cat) throw new Error("Category not found");
      return cat;
    } catch (err) {
      console.warn("Falling back to mock for getCategoryById", err);
      throw err;
    }
  },
  getCategoryBySlug: async (slug) => {
    try {
      const all = await fetchApi("/categories");
      // Some categories might have actual slug fields. If not, match by name.
      const cat = all.find(
        (c) =>
          c.slug === slug || (c.name && c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug),
      );
      if (!cat) throw new Error("Category not found");
      return cat;
    } catch (err) {
      console.warn("Falling back to mock for getCategoryBySlug", err);
      throw err;
    }
  },
  createCategory: async (data) => {
    return await fetchApi("/categories", { method: "POST", body: JSON.stringify(data) });
  },
  updateCategory: async (id, data) => {
    return await fetchApi(`/categories/${id}`, { method: "PUT", body: JSON.stringify(data) });
  },
  deleteCategory: async (id) => {
    await fetchApi(`/categories/${id}`, { method: "DELETE" });
    return true;
  },
};

export const AllocationService = {
  getAllocations: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.trainerId) params.append("trainerId", filters.trainerId);
    if (filters.batchId) params.append("batchId", filters.batchId);
    if (filters.courseId) params.append("courseId", filters.courseId);
    if (filters.university) params.append("university", filters.university);
    if (filters.status) params.append("status", filters.status);
    const qs = params.toString();
    return fetchApi(`/v1/allocations${qs ? "?" + qs : ""}`);
  },
  getAllocationById: (id) => fetchApi(`/v1/allocations/${id}`),
  createAllocation: (data) =>
    fetchApi("/v1/allocations", { method: "POST", body: JSON.stringify(data) }),
  updateAllocation: (id, data) =>
    fetchApi(`/v1/allocations/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteAllocation: (id) => fetchApi(`/v1/allocations/${id}`, { method: "DELETE" }),
  deleteAllocationsByBatch: (batchId) =>
    fetchApi(`/v1/allocations/batch/${batchId}`, { method: "DELETE" }),
  createBulkAllocations: (allocations) =>
    fetchApi("/v1/allocations/bulk", { method: "POST", body: JSON.stringify(allocations) }),
  getDashboardSummary: () => fetchApi("/v1/allocations/dashboard"),
  getAnalytics: () => fetchApi("/v1/allocations/analytics"),
  getTrainerAllocations: (trainerId) => fetchApi(`/v1/allocations/trainer/${trainerId}`),
  getBatchAllocations: (batchId) => fetchApi(`/v1/allocations/batch/${batchId}`),
  getCourseAllocations: (courseId) => fetchApi(`/v1/allocations/course/${courseId}`),
  getUniversityAllocations: (university) => fetchApi(`/v1/allocations/university/${university}`),
};

// ============================================================
// Admin Assessment Service
// ============================================================
export const AdminAssessmentService = {
  getDashboard: () => fetchApi("/v1/assessments/dashboard"),
  getAnalytics: () => fetchApi("/v1/assessments/analytics"),
  getAssessmentDetails: (id) => fetchApi(`/v1/assessments/${id}/details`),
  getStudentReport: (id) => fetchApi(`/v1/assessments/${id}/report`),
  getTrainerPerformance: () => fetchApi("/v1/assessments/trainer-performance"),
  getBatchPerformance: () => fetchApi("/v1/assessments/batch-performance"),
};

// ============================================================
// Event Service
// ============================================================
export const EventService = {
  getEvents: () => fetchApi("/v1/events"),
  getEventById: (id) => fetchApi(`/v1/events/${id}`),
  createEvent: (data) => fetchApi("/v1/events", { method: "POST", body: JSON.stringify(data) }),
  updateEvent: (id, data) =>
    fetchApi(`/v1/events/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteEvent: (id) => fetchApi(`/v1/events/${id}`, { method: "DELETE" }),
  registerForEvent: (eventId) => fetchApi(`/v1/events/${eventId}/register`, { method: "POST" }),
  cancelRegistration: (eventId) => fetchApi(`/v1/events/${eventId}/register`, { method: "DELETE" }),
  getRegistrationStatus: (eventId) => fetchApi(`/v1/events/${eventId}/registration-status`),
  getEventRegistrants: (eventId) => fetchApi(`/v1/events/${eventId}/registrations`),
  getMyRegistrations: () => fetchApi("/v1/events/registrations/my"),
};

// ============================================================
// AI Proxy (backed by assessment-service -> Groq, no client key)
// ============================================================
export const AiGateway = {
  complete: (messages, responseFormat = "text") =>
    fetchApi("/v1/assessments/ai/complete", {
      method: "POST",
      body: JSON.stringify({ messages, responseFormat }),
    }),
};
