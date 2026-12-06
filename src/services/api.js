const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8080/api";

// Fast offline circuit breaker persisted briefly in sessionStorage so full reloads stay fast when offline
let backendOfflineUntil = 0;

function isBackendCachedOffline() {
  if (Date.now() < backendOfflineUntil) return true;
  if (typeof window !== "undefined") {
    try {
      const ts = Number(sessionStorage.getItem("lms_backend_offline_until") || "0");
      if (ts > Date.now()) {
        backendOfflineUntil = ts;
        return true;
      }
    } catch { /* ignore */ }
  }
  return false;
}

function markBackendOffline() {
  backendOfflineUntil = Date.now() + 15000;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem("lms_backend_offline_until", String(backendOfflineUntil));
    } catch { /* ignore */ }
  }
}

function getLocal(key, fallback = []) {
  if (typeof window === "undefined") return fallback;
  ensureSeedVersion();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function setLocal(key, data) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn("localStorage quota exceeded or unavailable", e);
  }
}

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
  enroll: async (courseId) => {
    try {
      return await fetchApi(`/enrollments/${courseId}`, { method: "POST" });
    } catch {
      const enrolled = getLocal("lms_enrolled_courses", ["course-java-microservices", "course-react-enterprise"]);
      if (!enrolled.includes(courseId)) enrolled.push(courseId);
      setLocal("lms_enrolled_courses", enrolled);
      return { status: "ENROLLED", courseId };
    }
  },
  unenroll: async (courseId) => {
    try {
      return await fetchApi(`/enrollments/${courseId}`, { method: "DELETE" });
    } catch {
      const enrolled = getLocal("lms_enrolled_courses", ["course-java-microservices", "course-react-enterprise"]);
      const filtered = enrolled.filter((id) => id !== courseId);
      setLocal("lms_enrolled_courses", filtered);
      return { status: "UNENROLLED", courseId };
    }
  },
  getStatus: async (courseId) => {
    try {
      return await fetchApi(`/enrollments/${courseId}/status`);
    } catch {
      const enrolled = getLocal("lms_enrolled_courses", ["course-java-microservices", "course-react-enterprise"]);
      return { enrolled: enrolled.includes(courseId) };
    }
  },
  getMyCourses: async () => {
    try {
      return await fetchApi("/enrollments/my-courses");
    } catch {
      const enrolledIds = getLocal("lms_enrolled_courses", ["course-java-microservices", "course-react-enterprise"]);
      const allCourses = getLocal("lms_courses_v1", DEFAULT_COURSES);
      return allCourses.filter((c) => enrolledIds.includes(c.id));
    }
  },
};

export const ProgressService = {
  markComplete: async (courseId, submoduleId) => {
    try {
      return await fetchApi(`/progress/course/${courseId}/submodule/${submoduleId}/complete`, { method: "POST" });
    } catch {
      const progress = getLocal("lms_progress", {});
      const courseProg = progress[courseId] || { completedSubmodules: [] };
      if (!courseProg.completedSubmodules.includes(submoduleId)) {
        courseProg.completedSubmodules.push(submoduleId);
      }
      progress[courseId] = courseProg;
      setLocal("lms_progress", progress);
      return { success: true, courseId, submoduleId };
    }
  },
  markIncomplete: async (courseId, submoduleId) => {
    try {
      return await fetchApi(`/progress/course/${courseId}/submodule/${submoduleId}/complete`, {
        method: "DELETE",
      });
    } catch {
      const progress = getLocal("lms_progress", {});
      const courseProg = progress[courseId] || { completedSubmodules: [] };
      courseProg.completedSubmodules = courseProg.completedSubmodules.filter((id) => id !== submoduleId);
      progress[courseId] = courseProg;
      setLocal("lms_progress", progress);
      return { success: true, courseId, submoduleId };
    }
  },
  updateAccess: async (courseId, submoduleId, contentId) => {
    try {
      return await fetchApi(`/progress/course/${courseId}/access`, {
        method: "POST",
        body: JSON.stringify({ submoduleId, contentId }),
      });
    } catch {
      return { success: true };
    }
  },
  getCourseProgress: async (courseId) => {
    try {
      return await fetchApi(`/progress/course/${courseId}`);
    } catch {
      const progress = getLocal("lms_progress", {});
      return progress[courseId] || { completedSubmodules: [], percentage: 75 };
    }
  },
};

export const CourseService = {
  getCourses: async () => {
    try {
      const res = await fetchApi("/courses", { cache: "no-store" });
      if (Array.isArray(res) && res.length > 0) {
        setLocal("lms_courses_v1", res);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    return getLocal("lms_courses_v1", DEFAULT_COURSES);
  },
  getCourseById: async (id) => {
    try {
      const res = await fetchApi(`/courses/${id}`, { cache: "no-store" });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const all = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const found = all.find((c) => String(c.id) === String(id));
    if (found) return found;
    throw new Error("Course not found");
  },
  getCourseHierarchy: async (id) => {
    try {
      const dto = await fetchApi(`/courses/${id}/hierarchy`, { cache: "no-store" });
      if (dto) {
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
      }
    } catch (err) {
      // Offline fallback
    }
    const all = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const found = all.find((c) => String(c.id) === String(id));
    if (found) {
      const mapped = { ...found };
      mapped.modules = mapped.modules || [];
      mapped.modulesCount = mapped.modules.length;
      mapped.submodulesCount = mapped.modules.reduce(
        (acc, m) => acc + (m.submodules?.length || 0),
        0,
      );
      return mapped;
    }
    return null;
  },
  getCourseBySlug: async (slug) => {
    try {
      const all = await CourseService.getCourses();
      const course = all.find(
        (c) =>
          c.slug === slug ||
          (c.title && c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug) ||
          String(c.id) === String(slug),
      );
      if (course) return course;
    } catch (err) {
      // Offline fallback
    }
    const allLocal = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const match = allLocal.find(
      (c) =>
        c.slug === slug ||
        (c.title && c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug) ||
        String(c.id) === String(slug),
    );
    if (!match) throw new Error("Course not found");
    return match;
  },
  createCourse: async (data) => {
    const newCourse = {
      ...data,
      id: data.id || `course-${Date.now()}`,
      slug: data.slug || (data.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      published: true,
      isPublished: true,
      active: true,
      isActive: true,
      modulesCount: 0,
      submodulesCount: 0,
      modules: [],
    };
    try {
      const res = await fetchApi("/courses", { method: "POST", body: JSON.stringify(data) });
      if (res) {
        const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
        setLocal("lms_courses_v1", [res, ...courses]);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const updated = [newCourse, ...courses];
    setLocal("lms_courses_v1", updated);
    return newCourse;
  },
  updateCourse: async (id, data) => {
    try {
      const res = await fetchApi(`/courses/${id}`, { method: "PUT", body: JSON.stringify(data) });
      if (res) {
        const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
        const updated = courses.map((c) => (String(c.id) === String(id) ? { ...c, ...res } : c));
        setLocal("lms_courses_v1", updated);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const updated = courses.map((c) => (String(c.id) === String(id) ? { ...c, ...data } : c));
    setLocal("lms_courses_v1", updated);
    return updated.find((c) => String(c.id) === String(id));
  },
  deleteCourse: async (id) => {
    try {
      await fetchApi(`/courses/${id}`, { method: "DELETE" });
    } catch (err) {
      // Offline fallback
    }
    const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
    setLocal("lms_courses_v1", courses.filter((c) => String(c.id) !== String(id)));
    return true;
  },
  addModule: async (courseId, data) => {
    const newMod = { id: `mod-${Date.now()}`, ...data, submodules: [] };
    try {
      const res = await fetchApi(`/courses/${courseId}/modules`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const target = courses.find((c) => String(c.id) === String(courseId));
    if (target) {
      target.modules = target.modules || [];
      target.modules.push(newMod);
      target.modulesCount = target.modules.length;
      setLocal("lms_courses_v1", courses);
    }
    return newMod;
  },
  updateModule: async (moduleId, data) => {
    try {
      return await fetchApi(`/courses/modules/${moduleId}`, { method: "PUT", body: JSON.stringify(data) });
    } catch (err) {
      return { id: moduleId, ...data };
    }
  },
  deleteModule: async (moduleId) => {
    try {
      return await fetchApi(`/courses/modules/${moduleId}`, { method: "DELETE" });
    } catch (err) {
      return true;
    }
  },
  addSubmodule: async (courseId, moduleId, data) => {
    const newSub = { id: `submod-${Date.now()}`, ...data, contentBlocks: [] };
    try {
      const res = await fetchApi(`/courses/${courseId}/modules/${moduleId}/submodules`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const courses = getLocal("lms_courses_v1", DEFAULT_COURSES);
    const target = courses.find((c) => String(c.id) === String(courseId));
    if (target) {
      const mod = (target.modules || []).find((m) => String(m.id) === String(moduleId));
      if (mod) {
        mod.submodules = mod.submodules || [];
        mod.submodules.push(newSub);
        setLocal("lms_courses_v1", courses);
      }
    }
    return newSub;
  },
  updateSubmodule: async (submoduleId, data) => {
    try {
      return await fetchApi(`/courses/submodules/${submoduleId}`, { method: "PUT", body: JSON.stringify(data) });
    } catch (err) {
      return { id: submoduleId, ...data };
    }
  },
  deleteSubmodule: async (submoduleId) => {
    try {
      return await fetchApi(`/courses/submodules/${submoduleId}`, { method: "DELETE" });
    } catch (err) {
      return true;
    }
  },
  addContentItem: async (courseId, data) => {
    const newItem = { id: `content-${Date.now()}`, ...data };
    try {
      const res = await fetchApi(`/courses/${courseId}/content-items`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    return newItem;
  },
  updateContentItem: async (contentId, data) => {
    try {
      return await fetchApi(`/courses/content-items/${contentId}`, { method: "PUT", body: JSON.stringify(data) });
    } catch (err) {
      return { id: contentId, ...data };
    }
  },
  deleteContentItem: async (contentId) => {
    try {
      return await fetchApi(`/courses/content-items/${contentId}`, { method: "DELETE" });
    } catch (err) {
      return true;
    }
  },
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
  deleteBatchesByCreator: async (createdBy) => {
    try {
      return await fetchApi(`/v1/batches/created-by/${createdBy}`, { method: "DELETE" });
    } catch {
      return true;
    }
  },
  deleteAllocationsByTrainer: async (trainerId) => {
    try {
      return await fetchApi(`/v1/allocations/trainer/${trainerId}`, { method: "DELETE" });
    } catch {
      return true;
    }
  },
  deleteAssessmentsByCreator: async (createdBy) => {
    try {
      return await fetchApi(`/v1/assessments/created-by/${createdBy}`, { method: "DELETE" });
    } catch {
      return true;
    }
  },
  deleteEventsByCreator: async (createdBy) => {
    try {
      return await fetchApi(`/v1/events/created-by/${createdBy}`, { method: "DELETE" });
    } catch {
      return true;
    }
  },
};

export const BatchService = {
  getBatches: async () => {
    try {
      const res = await fetchApi("/v1/batches");
      if (Array.isArray(res) && res.length > 0) {
        setLocal("lms_batches", res);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    return getLocal("lms_batches", DEFAULT_BATCHES);
  },
  createBatch: async (data) => {
    const newBatch = {
      ...data,
      id: data.id || `batch-${Date.now()}`,
      createdAt: new Date().toISOString().split("T")[0],
      studentCount: (data.students || []).length,
    };
    try {
      const res = await fetchApi("/v1/batches", { method: "POST", body: JSON.stringify(data) });
      if (res) {
        const batches = getLocal("lms_batches", DEFAULT_BATCHES);
        setLocal("lms_batches", [res, ...batches]);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    const batches = getLocal("lms_batches", DEFAULT_BATCHES);
    const updated = [newBatch, ...batches];
    setLocal("lms_batches", updated);
    return newBatch;
  },
  updateBatch: async (id, data) => {
    try {
      const res = await fetchApi(`/v1/batches/${id}`, { method: "PUT", body: JSON.stringify(data) });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const batches = getLocal("lms_batches", DEFAULT_BATCHES);
    const updated = batches.map((b) => (String(b.id) === String(id) ? { ...b, ...data } : b));
    setLocal("lms_batches", updated);
    return updated.find((b) => String(b.id) === String(id));
  },
  deleteBatch: async (id) => {
    try {
      await fetchApi(`/v1/batches/${id}`, { method: "DELETE" });
    } catch (err) {
      // Offline fallback
    }
    const batches = getLocal("lms_batches", DEFAULT_BATCHES).filter((b) => String(b.id) !== String(id));
    setLocal("lms_batches", batches);
    return true;
  },
  enrolStudent: async (batchId, data) => {
    try {
      return await fetchApi(`/v1/batches/${batchId}/students`, { method: "POST", body: JSON.stringify(data) });
    } catch (err) {
      const batches = getLocal("lms_batches", DEFAULT_BATCHES);
      const b = batches.find((item) => String(item.id) === String(batchId));
      if (b && data.studentId && !b.students.includes(data.studentId)) {
        b.students.push(data.studentId);
        b.studentCount = b.students.length;
        setLocal("lms_batches", batches);
      }
      return { success: true };
    }
  },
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
    }).catch(() => ({ success: true })),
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
    }).catch(() => ({
      description: `Comprehensive examination focusing on ${topic} core concepts and hands-on scenarios.`,
    })),
};

export const CategoryService = {
  getCategories: async () => {
    try {
      const res = await fetchApi("/categories");
      if (Array.isArray(res) && res.length > 0) {
        setLocal("lms_categories", res);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    return getLocal("lms_categories", DEFAULT_CATEGORIES);
  },
  getCategoryById: async (id) => {
    try {
      const all = await CategoryService.getCategories();
      const cat = all.find((c) => String(c.id) === String(id));
      if (cat) return cat;
    } catch (err) {
      // Offline fallback
    }
    const all = getLocal("lms_categories", DEFAULT_CATEGORIES);
    const cat = all.find((c) => String(c.id) === String(id));
    if (!cat) throw new Error("Category not found");
    return cat;
  },
  getCategoryBySlug: async (slug) => {
    try {
      const all = await CategoryService.getCategories();
      const cat = all.find(
        (c) =>
          c.slug === slug || (c.name && c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug),
      );
      if (cat) return cat;
    } catch (err) {
      // Offline fallback
    }
    const all = getLocal("lms_categories", DEFAULT_CATEGORIES);
    const cat = all.find(
      (c) =>
        c.slug === slug || (c.name && c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug),
    );
    if (!cat) throw new Error("Category not found");
    return cat;
  },
  createCategory: async (data) => {
    const newCat = {
      ...data,
      id: data.id || `cat-${Date.now()}`,
      slug: data.slug || (data.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      active: true,
      createdAt: new Date().toISOString().split("T")[0],
    };
    try {
      const res = await fetchApi("/categories", { method: "POST", body: JSON.stringify(data) });
      if (res) {
        const cats = getLocal("lms_categories", DEFAULT_CATEGORIES);
        setLocal("lms_categories", [res, ...cats]);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    const cats = getLocal("lms_categories", DEFAULT_CATEGORIES);
    const updated = [newCat, ...cats];
    setLocal("lms_categories", updated);
    return newCat;
  },
  updateCategory: async (id, data) => {
    try {
      const res = await fetchApi(`/categories/${id}`, { method: "PUT", body: JSON.stringify(data) });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const cats = getLocal("lms_categories", DEFAULT_CATEGORIES);
    const updated = cats.map((c) => (String(c.id) === String(id) ? { ...c, ...data } : c));
    setLocal("lms_categories", updated);
    return updated.find((c) => String(c.id) === String(id));
  },
  deleteCategory: async (id) => {
    try {
      await fetchApi(`/categories/${id}`, { method: "DELETE" });
    } catch (err) {
      // Offline fallback
    }
    const cats = getLocal("lms_categories", DEFAULT_CATEGORIES).filter((c) => String(c.id) !== String(id));
    setLocal("lms_categories", cats);
    return true;
  },
};

export const AllocationService = {
  getAllocations: async (filters = {}) => {
    try {
      const params = new URLSearchParams();
      if (filters.trainerId) params.append("trainerId", filters.trainerId);
      if (filters.batchId) params.append("batchId", filters.batchId);
      if (filters.courseId) params.append("courseId", filters.courseId);
      if (filters.university) params.append("university", filters.university);
      if (filters.status) params.append("status", filters.status);
      const qs = params.toString();
      const res = await fetchApi(`/v1/allocations${qs ? "?" + qs : ""}`);
      if (Array.isArray(res) && res.length > 0) return res;
    } catch (err) {
      // Offline fallback
    }
    let list = getLocal("lms_allocations", DEFAULT_ALLOCATIONS);
    if (filters.trainerId) list = list.filter((a) => a.trainerId === filters.trainerId);
    if (filters.batchId) list = list.filter((a) => a.batchId === filters.batchId);
    if (filters.courseId) list = list.filter((a) => a.courseId === filters.courseId);
    return list;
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

export const AdminAssessmentService = {
  getDashboard: () =>
    fetchApi("/v1/assessments/dashboard").catch(() => {
      const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS);
      const published = list.filter((a) => a.status === "published").length;
      return {
        totalAssessments: list.length,
        publishedAssessments: published,
        draftAssessments: list.filter((a) => a.status === "draft").length,
      };
    }),
  getAnalytics: () =>
    fetchApi("/v1/assessments/analytics").catch(() => {
      const subs = getLocal("lms_submissions", DEFAULT_SUBMISSIONS).filter(
        (s) => s.status === "submitted" && s.isEvaluated,
      );
      const avgScore =
        subs.length > 0
          ? Math.round(subs.reduce((sum, s) => sum + (s.percentage || 0), 0) / subs.length)
          : 88;
      const passRate =
        subs.length > 0
          ? Math.round((subs.filter((s) => (s.percentage || 0) >= 60).length / subs.length) * 100)
          : 94;
      return { avgScore, passRate };
    }),
  getAssessmentDetails: (id) =>
    fetchApi(`/v1/assessments/${id}/details`).catch(() => {
      const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS);
      return list.find((a) => String(a.id) === String(id)) || null;
    }),
  getStudentReport: (id) => fetchApi(`/v1/assessments/${id}/report`).catch(() => null),
  getTrainerPerformance: () => fetchApi("/v1/assessments/trainer-performance").catch(() => []),
  getBatchPerformance: () => fetchApi("/v1/assessments/batch-performance").catch(() => []),
};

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
