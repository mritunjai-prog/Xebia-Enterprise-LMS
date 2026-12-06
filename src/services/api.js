import { TEMPORARY_STUDENT_ID } from "@/config/student-identity";
import {
  DEFAULT_ADMIN,
  DEFAULT_TEACHERS,
  DEFAULT_STUDENTS,
  DEFAULT_CATEGORIES,
  DEFAULT_COURSES,
  DEFAULT_BATCHES,
  DEFAULT_ASSESSMENTS,
  DEFAULT_SUBMISSIONS,
  DEFAULT_EVENTS,
  DEFAULT_ALLOCATIONS,
  ensureSeedVersion,
} from "@/lib/mock-data/seed-data";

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
 * Standard fetch wrapper that automatically handles JSON and error states
 */
async function fetchApi(endpoint, options = {}) {
  if (isBackendCachedOffline()) {
    throw new Error("Backend offline (cached fallback active)");
  }

  const headers = {
    "Content-Type": "application/json",
    "X-Tenant-Id": "123e4567-e89b-12d3-a456-426614174000",
    "X-User-Id": TEMPORARY_STUDENT_ID,
    ...options.headers,
  };

  let response;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
    clearTimeout(timeoutId);
  } catch (networkErr) {
    // Network error / connection refused / timeout -> skip probing for 15s
    markBackendOffline();
    throw networkErr;
  }

  if (!response.ok) {
    let errorMsg = "An error occurred while fetching data";
    try {
      const errorData = await response.json();
      errorMsg = errorData.message || errorMsg;
    } catch (e) {
      // Not JSON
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

export const UserService = {
  getUsers: async (role) => {
    try {
      const res = await fetchApi(`/v1/users${role ? "?role=" + role : ""}`);
      if (Array.isArray(res) && res.length > 0) return res;
    } catch (err) {
      // Offline fallback
    }
    const allUsers = [
      ...getLocal("lms_teachers", DEFAULT_TEACHERS),
      ...getLocal("lms_students", DEFAULT_STUDENTS),
      DEFAULT_ADMIN,
    ];
    if (role) {
      return allUsers.filter((u) => u.role === role);
    }
    return allUsers;
  },
  createUser: async (data) => {
    const newUser = {
      ...data,
      id: data.id || `user-${Date.now()}`,
      avatar: data.avatar || `https://i.pravatar.cc/150?u=${data.name || "user"}`,
      createdAt: new Date().toISOString().split("T")[0],
    };
    try {
      const res = await fetchApi("/v1/users", { method: "POST", body: JSON.stringify(data) });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    if (newUser.role === "teacher") {
      const teachers = getLocal("lms_teachers", DEFAULT_TEACHERS);
      setLocal("lms_teachers", [...teachers, newUser]);
    } else if (newUser.role === "student") {
      const students = getLocal("lms_students", DEFAULT_STUDENTS);
      setLocal("lms_students", [...students, newUser]);
    }
    return newUser;
  },
  deleteUser: async (id) => {
    try {
      await fetchApi(`/v1/users/${id}`, { method: "DELETE" });
    } catch (err) {
      // Offline fallback
    }
    const teachers = getLocal("lms_teachers", DEFAULT_TEACHERS).filter((t) => String(t.id) !== String(id));
    const students = getLocal("lms_students", DEFAULT_STUDENTS).filter((s) => String(s.id) !== String(id));
    setLocal("lms_teachers", teachers);
    setLocal("lms_students", students);
    return true;
  },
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
  getAssessments: async () => {
    try {
      const res = await fetchApi("/v1/assessments");
      if (Array.isArray(res) && res.length > 0) {
        setLocal("lms_assessments", res);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    return getLocal("lms_assessments", DEFAULT_ASSESSMENTS);
  },
  createAssessment: async (data) => {
    const newAsmt = {
      ...data,
      id: data.id || `asmt-${Date.now()}`,
      status: data.status || "published",
      createdAt: new Date().toISOString().split("T")[0],
    };
    try {
      const res = await fetchApi("/v1/assessments", { method: "POST", body: JSON.stringify(data) });
      if (res) {
        const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS);
        setLocal("lms_assessments", [res, ...list]);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS);
    const updated = [newAsmt, ...list];
    setLocal("lms_assessments", updated);
    return newAsmt;
  },
  updateAssessment: async (id, data) => {
    try {
      const res = await fetchApi(`/v1/assessments/${id}`, { method: "PUT", body: JSON.stringify(data) });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS);
    const updated = list.map((a) => (String(a.id) === String(id) ? { ...a, ...data } : a));
    setLocal("lms_assessments", updated);
    return updated.find((a) => String(a.id) === String(id));
  },
  deleteAssessment: async (id) => {
    try {
      await fetchApi(`/v1/assessments/${id}`, { method: "DELETE" });
    } catch (err) {
      // Offline fallback
    }
    const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS).filter((a) => String(a.id) !== String(id));
    setLocal("lms_assessments", list);
    return true;
  },
  deleteByBatch: async (batchId) => {
    try {
      await fetchApi(`/v1/assessments/batch/${batchId}`, { method: "DELETE" });
    } catch (err) {
      // Offline fallback
    }
    const list = getLocal("lms_assessments", DEFAULT_ASSESSMENTS).filter(
      (a) => !a.batches || !a.batches.includes(batchId),
    );
    setLocal("lms_assessments", list);
    return true;
  },
};

export const SubmissionService = {
  getSubmissions: async (studentId) => {
    try {
      const data = await fetchApi(
        `/v1/submissions${studentId ? "?studentId=" + studentId : ""}`,
      );
      if (Array.isArray(data) && data.length > 0) {
        return data.map((sub) => ({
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
        }));
      }
    } catch (err) {
      // Offline fallback
    }
    const allSubs = getLocal("lms_submissions", DEFAULT_SUBMISSIONS);
    if (studentId) {
      return allSubs.filter((s) => s.studentId === studentId);
    }
    return allSubs;
  },
  createSubmission: async (data) => {
    const newSub = {
      ...data,
      id: data.id || `sub-${Date.now()}`,
      submittedAt: new Date().toISOString(),
      status: "submitted",
    };
    try {
      const payload = {
        ...data,
        answers: data.answers?.map((a) => ({
          ...a,
          answer: typeof a.answer === "object" ? JSON.stringify(a.answer) : String(a.answer || ""),
        })),
      };
      const res = await fetchApi("/v1/submissions", { method: "POST", body: JSON.stringify(payload) });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const subs = getLocal("lms_submissions", DEFAULT_SUBMISSIONS);
    const updated = [newSub, ...subs];
    setLocal("lms_submissions", updated);
    return newSub;
  },
  updateSubmission: async (id, data) => {
    try {
      const payload = {
        ...data,
        answers: data.answers?.map((a) => ({
          ...a,
          answer: typeof a.answer === "object" ? JSON.stringify(a.answer) : String(a.answer || ""),
        })),
      };
      const res = await fetchApi(`/v1/submissions/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      if (res) return res;
    } catch (err) {
      // Offline fallback
    }
    const subs = getLocal("lms_submissions", DEFAULT_SUBMISSIONS);
    const updated = subs.map((s) => (String(s.id) === String(id) ? { ...s, ...data } : s));
    setLocal("lms_submissions", updated);
    return updated.find((s) => String(s.id) === String(id));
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

export const AuthService = {
  login: (credentials) =>
    fetchApi("/iam/auth/login", { method: "POST", body: JSON.stringify(credentials) }),
  getProfile: () => fetchApi("/iam/me"),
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
  getAllocationById: (id) => fetchApi(`/v1/allocations/${id}`).catch(() => null),
  createAllocation: async (data) => {
    const newAlloc = { ...data, id: `alloc-${Date.now()}`, assignedAt: new Date().toISOString() };
    try {
      return await fetchApi("/v1/allocations", { method: "POST", body: JSON.stringify(data) });
    } catch {
      const list = getLocal("lms_allocations", DEFAULT_ALLOCATIONS);
      setLocal("lms_allocations", [newAlloc, ...list]);
      return newAlloc;
    }
  },
  updateAllocation: (id, data) => fetchApi(`/v1/allocations/${id}`, { method: "PUT", body: JSON.stringify(data) }).catch(() => data),
  deleteAllocation: (id) => fetchApi(`/v1/allocations/${id}`, { method: "DELETE" }).catch(() => true),
  deleteAllocationsByBatch: (batchId) => fetchApi(`/v1/allocations/batch/${batchId}`, { method: "DELETE" }).catch(() => true),
  createBulkAllocations: (allocations) => fetchApi("/v1/allocations/bulk", { method: "POST", body: JSON.stringify(allocations) }).catch(() => allocations),
  getDashboardSummary: () => fetchApi("/v1/allocations/dashboard").catch(() => ({ totalAllocations: 3, activeAllocations: 3 })),
  getAnalytics: () => fetchApi("/v1/allocations/analytics").catch(() => ({})),
  getTrainerAllocations: (trainerId) => AllocationService.getAllocations({ trainerId }),
  getBatchAllocations: (batchId) => AllocationService.getAllocations({ batchId }),
  getCourseAllocations: (courseId) => AllocationService.getAllocations({ courseId }),
  getUniversityAllocations: (university) => AllocationService.getAllocations({ university }),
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
  getEvents: async () => {
    try {
      const res = await fetchApi("/v1/events");
      if (Array.isArray(res) && res.length > 0) {
        setLocal("lms_events", res);
        return res;
      }
    } catch (err) {
      // Offline fallback
    }
    return getLocal("lms_events", DEFAULT_EVENTS);
  },
  getEventById: async (id) => {
    try {
      return await fetchApi(`/v1/events/${id}`);
    } catch {
      const list = getLocal("lms_events", DEFAULT_EVENTS);
      return list.find((e) => String(e.id) === String(id)) || null;
    }
  },
  createEvent: async (data) => {
    const newEvent = {
      ...data,
      id: `event-${Date.now()}`,
      status: data.status || "upcoming",
      registrationCount: 0,
    };
    try {
      return await fetchApi("/v1/events", { method: "POST", body: JSON.stringify(data) });
    } catch {
      const list = getLocal("lms_events", DEFAULT_EVENTS);
      setLocal("lms_events", [newEvent, ...list]);
      return newEvent;
    }
  },
  updateEvent: async (id, data) => {
    try {
      return await fetchApi(`/v1/events/${id}`, { method: "PUT", body: JSON.stringify(data) });
    } catch {
      const list = getLocal("lms_events", DEFAULT_EVENTS);
      const updated = list.map((e) => (String(e.id) === String(id) ? { ...e, ...data } : e));
      setLocal("lms_events", updated);
      return updated.find((e) => String(e.id) === String(id));
    }
  },
  deleteEvent: async (id) => {
    try {
      return await fetchApi(`/v1/events/${id}`, { method: "DELETE" });
    } catch {
      const list = getLocal("lms_events", DEFAULT_EVENTS).filter((e) => String(e.id) !== String(id));
      setLocal("lms_events", list);
      return true;
    }
  },
  registerForEvent: async (eventId) => {
    try {
      return await fetchApi(`/v1/events/${eventId}/register`, { method: "POST" });
    } catch {
      const regs = getLocal("lms_event_registrations", []);
      const existing = regs.find((r) => String(r.eventId) === String(eventId));
      const updatedRegs = existing
        ? regs.map((r) => (String(r.eventId) === String(eventId) ? { ...r, status: "confirmed" } : r))
        : [...regs, { id: `reg-${Date.now()}`, eventId, status: "confirmed", registeredAt: new Date().toISOString() }];
      setLocal("lms_event_registrations", updatedRegs);

      const events = getLocal("lms_events", DEFAULT_EVENTS).map((e) =>
        String(e.id) === String(eventId)
          ? { ...e, registrationCount: (e.registrationCount || 0) + (existing?.status === "confirmed" ? 0 : 1) }
          : e,
      );
      setLocal("lms_events", events);
      return { success: true };
    }
  },
  cancelRegistration: async (eventId) => {
    try {
      return await fetchApi(`/v1/events/${eventId}/register`, { method: "DELETE" });
    } catch {
      const regs = getLocal("lms_event_registrations", []);
      const wasConfirmed = regs.some((r) => String(r.eventId) === String(eventId) && r.status === "confirmed");
      setLocal(
        "lms_event_registrations",
        regs.filter((r) => String(r.eventId) !== String(eventId)),
      );
      if (wasConfirmed) {
        const events = getLocal("lms_events", DEFAULT_EVENTS).map((e) =>
          String(e.id) === String(eventId)
            ? { ...e, registrationCount: Math.max(0, (e.registrationCount || 1) - 1) }
            : e,
        );
        setLocal("lms_events", events);
      }
      return { success: true };
    }
  },
  getRegistrationStatus: async (eventId) => {
    try {
      return await fetchApi(`/v1/events/${eventId}/registration-status`);
    } catch {
      const regs = getLocal("lms_event_registrations", []);
      return { registered: regs.some((r) => String(r.eventId) === String(eventId) && r.status === "confirmed") };
    }
  },
  getEventRegistrants: (eventId) => fetchApi(`/v1/events/${eventId}/registrations`).catch(() => []),
  getMyRegistrations: async () => {
    try {
      return await fetchApi("/v1/events/registrations/my");
    } catch {
      return getLocal("lms_event_registrations", []);
    }
  },
};
