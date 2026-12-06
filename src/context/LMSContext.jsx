import React, { createContext, useContext, useState, useEffect } from "react";

import {
  AuthService,
  UserService,
  BatchService,
  AssessmentService,
  SubmissionService,
  AllocationService,
  NotificationService,
  getActiveSession,
  getActiveToken,
  setActiveSession,
  setActiveToken,
} from "../services/api";
import {
  DEFAULT_ADMIN,
  DEFAULT_TEACHERS,
  DEFAULT_STUDENTS,
  DEFAULT_BATCHES,
  DEFAULT_ASSESSMENTS,
  DEFAULT_SUBMISSIONS,
  DEFAULT_CODING_SUBMISSIONS,
  DEFAULT_CODING_LEADERBOARD,
  DEFAULT_NOTIFICATIONS,
  ensureSeedVersion,
} from "../lib/mock-data/seed-data";

const LMSContext = createContext(undefined);

export const LMSProvider = ({ children }) => {
  // Initialize states as [] to match SSR output (no localStorage on server).
  // Hydrate from localStorage in useEffect after first paint.
  const [teachers, setTeachers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [codingSubmissions, setCodingSubmissions] = useState([]);
  const [codingLeaderboard, setCodingLeaderboard] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [hydrated, setHydrated] = useState(false);

  // Assessments are cached per viewer role: students receive an answer-key-
  // stripped view, so a shared cache key would leak a student's stripped copy
  // into a trainer/admin session (breaking grading) or vice versa.
  const assessmentCacheKey = () => {
    const s = typeof window !== "undefined" ? getActiveSession() : null;
    return s?.role ? `lms_assessments_${s.role}` : "lms_assessments";
  };

  // Auth-gated data loading: workspace data is fetched ONLY after a session
  // exists, and re-fetched whenever the signed-in user changes (login).
  // Bumping dataVersion after login triggers the effect below.
  const [dataVersion, setDataVersion] = React.useState(0);

  // Hydrate from localStorage after mount to avoid SSR hydration mismatch
  useEffect(() => {
    ensureSeedVersion();
    const load = (key, fallback = []) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallback;
      } catch { return fallback; }
    };
    setTeachers(load("lms_teachers"));
    setBatches(load("lms_batches"));
    setStudents(load("lms_students"));
    setAssessments(load(assessmentCacheKey()));
    setSubmissions(load("lms_submissions"));
    setCodingSubmissions(load("codingSubmissions"));
    setCodingLeaderboard(load("codingLeaderboard"));
    setNotifications(load("notifications"));
  }, []);

  useEffect(() => {
    // NO pre-login fetching: without a session token the workspace endpoints
    // would 401 at the gateway and leak nothing — but also load nothing.
    // The login page uses the public demo-accounts endpoint instead.
    const token = typeof window !== "undefined" ? getActiveToken() : null;
    if (!token) return;
    const fetchBackendData = async () => {
      try {
        let users = await UserService.getUsers();
        if (Array.isArray(users) && users.length > 0) {
          let b = await BatchService.getBatches();
          if (!Array.isArray(b)) b = [];

          const enrichedUsers = users.map((u) => {
            if (u.role === "student") {
              const studentBatches = b
                .filter((batch) => (batch.students || []).includes(u.id))
                .map((batch) => batch.id);
              return { ...u, batches: studentBatches };
            }
            return u;
          });

          const teacherList = enrichedUsers.filter((u) => u.role === "teacher");
          const studentList = enrichedUsers.filter((u) => u.role === "student");
          if (teacherList.length > 0) setTeachers(teacherList);
          if (studentList.length > 0) setStudents(studentList);
          if (b.length > 0) setBatches(b);

        const teacherList = enrichedUsers.filter((u) => u.role === "teacher");
        const studentList = enrichedUsers.filter((u) => u.role === "student");
        setTeachers(teacherList);
        setStudents(studentList);
        setBatches(b);

        // Load notifications from the backend (falls back to the local cache
        // copy below if the service is unreachable).
        try {
          const n = await NotificationService.getAll();
          if (Array.isArray(n)) setNotifications(n);
        } catch (e) {
          console.error("Failed to load notifications from backend:", e);
        }

        // Cache to localStorage for instant login page load
        try {
          localStorage.setItem("lms_teachers", JSON.stringify(teacherList));
          localStorage.setItem("lms_students", JSON.stringify(studentList));
          localStorage.setItem("lms_batches", JSON.stringify(b));
        } catch (e) { /* quota exceeded is fine */ }

        setCurrentUser((prev) => {
          if (!prev) return prev;
          const updated = enrichedUsers.find((u) => u.id === prev.id);
          if (updated) return updated;
          // Only clear the session when the directory is authoritative
          // (non-empty) and the user is truly gone (e.g. after a DB wipe).
          // An empty or partial list (fetch race / backend hiccup) must NOT
          // log out a live user — that caused post-login flash-outs.
          return enrichedUsers.length === 0 ? prev : null;
        });

        // Students load the answer-key-stripped view; trainers/admins keep the
        // full payload (builder editing + evaluation need correctAnswer).
        const viewerRole = getActiveSession()?.role || currentUser?.role;
        let a =
          viewerRole === "student"
            ? await AssessmentService.getAssessmentsForStudents()
            : await AssessmentService.getAssessments();
        if (!Array.isArray(a)) a = [];
        setAssessments(a);

        let s = await SubmissionService.getSubmissions();
        if (!Array.isArray(s)) s = [];
        setSubmissions((current) => {
          const localInProgress = current.filter(
            (sub) => sub.status === "in_progress" && !s.some((fetched) => fetched.id === sub.id),
          );
          const merged = [...s, ...localInProgress];
          try {
            localStorage.setItem(assessmentCacheKey(), JSON.stringify(a));
            localStorage.setItem("lms_submissions", JSON.stringify(merged));
          } catch (e) { /* quota exceeded is fine */ }
          return merged;
        });
      } catch (err) {
        console.warn("Backend connection offline, using persistent local enterprise state.", err);
      }
    };
    fetchBackendData();
  }, [dataVersion]);

  const [currentUser, setCurrentUser] = useState(() => {
    return typeof window !== "undefined" ? getActiveSession() : null;
  });

  const [theme, setTheme] = useState(() => {
    const data = typeof window !== "undefined" ? localStorage.getItem("settings") : null;
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed.theme) return parsed.theme;
    }
    return "light";
  });

  // Write updates to tab + shared storage when states change
  useEffect(() => {
    if (!hydrated) return;
    if (currentUser) {
      setActiveSession(currentUser);
    }
  }, [currentUser, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("lms_teachers", JSON.stringify(teachers));

    // Sync currentUser if they are a teacher
    if (currentUser?.role === "teacher") {
      const updated = teachers.find((t) => t.id === currentUser.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(currentUser)) {
        setCurrentUser(updated);
      }
    }
  }, [teachers, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("lms_batches", JSON.stringify(batches));
  }, [batches, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("lms_students", JSON.stringify(students));

    // Sync currentUser if they are a student
    if (currentUser?.role === "student") {
      const updated = students.find((s) => s.id === currentUser.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(currentUser)) {
        setCurrentUser(updated);
      }
    }
  }, [students, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("lms_assessments", JSON.stringify(assessments));

    // Synchronize codingAssessments, codingProblems, codingTemplates, codingTestCases
    const codAs = assessments.filter((a) => a.type === "coding");
    localStorage.setItem("codingAssessments", JSON.stringify(codAs));

    const problems = [];
    const templates = {};
    const testCases = {};

    codAs.forEach((a) => {
      if (Array.isArray(a.questions)) {
        a.questions.forEach((q) => {
          if (q.type === "coding") {
            problems.push(q);
            if (q.codingTemplates) {
              templates[q.id] = q.codingTemplates;
            }
            if (q.codingTestCases) {
              testCases[q.id] = q.codingTestCases;
            }
          }
        });
      }
    });

    localStorage.setItem("codingProblems", JSON.stringify(problems));
    localStorage.setItem("codingTemplates", JSON.stringify(templates));
    localStorage.setItem("codingTestCases", JSON.stringify(testCases));
  }, [assessments, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("lms_submissions", JSON.stringify(submissions));
  }, [submissions, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("codingSubmissions", JSON.stringify(codingSubmissions));

    // Sync codingResults
    const codingResults = codingSubmissions.map((sub) => ({
      submissionId: sub.id,
      problemId: sub.problemId,
      studentId: sub.studentId,
      score: sub.score,
      status: sub.status,
      submittedAt: sub.submittedAt,
      testCasesResult: [
        {
          input: "Sample Case",
          expected: "Output",
          actual: "Output",
          passed: sub.status === "Accepted" || sub.status === "Partially Accepted",
          timeTaken: sub.timeTaken / 1000 || 0.05,
          memoryUsed: sub.memoryUsed || 15.2,
          visibility: "public",
        },
      ],
    }));
    localStorage.setItem("codingResults", JSON.stringify(codingResults));
  }, [codingSubmissions]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("codingLeaderboard", JSON.stringify(codingLeaderboard));
  }, [codingLeaderboard, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("notifications", JSON.stringify(notifications));
  }, [notifications, hydrated]);

  // Mirror the notifications list to the backend so read state and new
  // notifications survive across browsers/devices. Skipped on mount (the
  // initial load above is authoritative); failures fall back to the
  // localStorage cache without blocking the UI.
  const notificationsSyncedOnce = React.useRef(false);
  useEffect(() => {
    if (!notificationsSyncedOnce.current) {
      notificationsSyncedOnce.current = true;
      return;
    }
    // Auth-gated: never call the backend notifications endpoint pre-login.
    const token = typeof window !== "undefined" ? getActiveToken() : null;
    if (!token) return;
    NotificationService.sync(notifications).catch((e) =>
      console.error("Failed to sync notifications to backend:", e),
    );
  }, [notifications]);

  useEffect(() => {
    if (!hydrated) return;
    if (currentUser) {
      setActiveSession(currentUser);
    } else {
      setActiveSession(null);
    }
  }, [currentUser, hydrated]);

  // Apply theme class to document
  useEffect(() => {
    if (!hydrated) return;
    const html = document.documentElement;
    if (theme === "dark") {
      html.classList.add("dark");
    } else {
      html.classList.remove("dark");
    }
    localStorage.setItem("lms_theme", theme);
    localStorage.setItem("settings", JSON.stringify({ theme }));
  }, [theme, hydrated]);

  // Helpers
  const addNotification = (title, message, type, recipientId) => {
    const newNotif = {
      id: `NOTIF-${Date.now()}`,
      title,
      message,
      type,
      createdAt: new Date().toISOString(),
      isRead: false,
      recipientId,
    };
    setNotifications((prev) => [newNotif, ...prev]);
  };

  const login = async (email, password, portalRole) => {
    // portalRole = the selected login tab; the backend validates the account
    // against it (a Student cannot sign in through the Admin portal).
    const result = await AuthService.login(email, password, portalRole);
    const { token, mustChangePassword, justRecovered, ...user } = result;
    if (!token || !user.id || !user.role) {
      throw new Error("The authentication service returned an invalid response");
    }
    setActiveToken(token);
    setActiveSession({ ...user, mustChangePassword: !!mustChangePassword });
    // Temporary-password policy: login is never blocked and the portal is
    // never gated — changing the password is the user's choice (Settings ->
    // Security & Password). Clear any legacy forced-change flag.
    localStorage.removeItem("lms_mcp");
    // One-shot marker for the portal's post-login popup (temporary password
    // and/or recovery-code login). PostLoginPasswordPopup reads + clears it.
    if (mustChangePassword || justRecovered) {
      sessionStorage.setItem(
        "lms_pw_popup",
        JSON.stringify({ temp: !!mustChangePassword, recovered: !!justRecovered }),
      );
    } else {
      sessionStorage.removeItem("lms_pw_popup");
    }
    setCurrentUser(user);
    // Workspace data loads only now — authenticated for the first time.
    setDataVersion((v) => v + 1);
    return { ...user, mustChangePassword: !!mustChangePassword, justRecovered: !!justRecovered };
  };

  const logout = () => {
    setActiveToken(null);
    setActiveSession(null);
    localStorage.removeItem("lms_mcp");
    setCurrentUser(null);
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  };

  // Batch Operations
  const createBatch = async (name, course, icon = "📦", status = "active", courseId = null, studentIds = []) => {
    // Check for duplicates
    if (batches.some((b) => b.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`A batch with the name "${name}" already exists.`);
    }

    const newBatch = {
      name,
      course,
      icon,
      studentCount: studentIds.length,
      students: studentIds,
      status,
      createdAt: new Date().toISOString().split("T")[0],
      createdBy: currentUser?.id || null,
      createdByName: currentUser?.name || null,
      courseId: courseId || null,
    };

    try {
      const savedBatch = await BatchService.createBatch(newBatch);
      setBatches((prev) => [...prev, savedBatch]);
      setDataVersion((v) => v + 1);
      addNotification(
        "New Batch Created",
        `Batch ${name} for course "${course}" has been established.`,
        "system",
        "all_teachers",
      );
      return savedBatch;
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const editBatch = async (id, name, course, studentIds, icon, status) => {
    const updatedBatch = {
      name,
      course,
      icon: icon || "📦",
      status: status || "active",
      students: studentIds,
      studentCount: studentIds.length,
    };

    // Optimistically update local state immediately
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id === id) {
          // Update student states in memory
          setStudents((currentStudents) =>
            currentStudents.map((s) => {
              const isSelected = studentIds.includes(s.id);
              const hadBatch = (s.batches || []).includes(id);
              if (isSelected && !hadBatch) {
                return { ...s, batches: [...(s.batches || []), id] };
              } else if (!isSelected && hadBatch) {
                return { ...s, batches: (s.batches || []).filter((bid) => bid !== id) };
              }
              return s;
            }),
          );
          return { ...b, ...updatedBatch };
        }
        return b;
      }),
    );

    // Persist to backend so it survives page refresh and shows across portals
    try {
      const saved = await BatchService.updateBatch(id, updatedBatch);
      if (saved && saved.id) {
        setBatches((prev) => prev.map((b) => (b.id === saved.id ? saved : b)));
      }
      setDataVersion((v) => v + 1);
      return saved;
    } catch (err) {
      console.error("Failed to persist batch update to backend:", err);
      setDataVersion((v) => v + 1);
      throw err;
    }
  };

  const deleteBatch = async (id) => {
    // Remove batch from students in local state
    setStudents((prev) =>
      prev.map((s) => ({
        ...s,
        batches: s.batches ? s.batches.filter((bid) => bid !== id) : [],
      })),
    );
    // Delete from local state
    setBatches((prev) => prev.filter((b) => b.id !== id));
    // Persist to backend
    try {
      await BatchService.deleteBatch(id);
    } catch (err) {
      console.error("Failed to delete batch from backend:", err);
    }
  };

  const deleteBatchCascade = async (id) => {
    const batch = batches.find((b) => b.id === id);
    if (!batch) return;

    // 1. Delete allocations for this batch
    try {
      await AllocationService.deleteAllocationsByBatch(id);
    } catch (err) {
      console.error("Failed to delete allocations:", err);
    }

    // 2. Delete assessments and submissions for this batch
    try {
      await AssessmentService.deleteByBatch(id);
    } catch (err) {
      console.error("Failed to delete assessments:", err);
    }

    // 3. Remove batch from all students in local state
    setStudents((prev) =>
      prev.map((s) => ({
        ...s,
        batches: s.batches ? s.batches.filter((bid) => bid !== id) : [],
      })),
    );

    // 4. Remove assessments that reference this batch from local state
    setAssessments((prev) =>
      prev.filter((a) => !(a.batches || []).includes(id)),
    );

    // 5. Remove submissions for assessments that referenced this batch
    const removedAssessIds = assessments
      .filter((a) => (a.batches || []).includes(id))
      .map((a) => a.id);
    setSubmissions((prev) =>
      prev.filter((s) => !removedAssessIds.includes(s.assessmentId)),
    );

    // 6. Delete the batch itself
    setBatches((prev) => prev.filter((b) => b.id !== id));
    try {
      await BatchService.deleteBatch(id);
    } catch (err) {
      console.error("Failed to delete batch from backend:", err);
    }
  };

  const getBatchProgress = (batchId) => {
    const batch = batches.find((b) => b.id === batchId);
    if (!batch || !batch.students || batch.students.length === 0) return 0;

    // Find all assessments assigned to this batch
    const batchAssessments = assessments.filter((a) => a.batches && a.batches.includes(batchId));
    if (batchAssessments.length === 0) return 0;

    // Find all submitted submissions by these students for these assessments
    const batchAssIds = batchAssessments.map((a) => a.id);
    const validSubs = submissions.filter(
      (s) =>
        batchAssIds.includes(s.assessmentId) &&
        batch.students.includes(s.studentId) &&
        (s.status === "submitted" || s.isEvaluated),
    );

    const maxPossible = batchAssessments.length * batch.students.length;
    if (maxPossible === 0) return 0;
    return Math.round((validSubs.length / maxPossible) * 100);
  };

  // Assessment Operations
  const createAssessment = async (newAs) => {
    // Backend generates the ID
    const newAssessment = {
      ...newAs,
      createdAt: new Date().toISOString().split("T")[0],
    };

    try {
      const savedAssessment = await AssessmentService.createAssessment(newAssessment);
      setAssessments((prev) => [savedAssessment, ...prev]);

      if (savedAssessment.status === "published") {
        savedAssessment.batches.forEach((bId) => {
          addNotification(
            "Assessment Published",
            `New assessment "${savedAssessment.title}" published for your batch. Duration: ${savedAssessment.duration}m.`,
            "publish",
            bId,
          );
        });
      }
      return savedAssessment;
    } catch (err) {
      console.error(err);
      // Preserve the backend's validation message (400 body) for the builder UI
      throw new Error(err?.message || "Failed to save assessment");
    }
  };

  const editAssessment = async (id, updated) => {
    try {
      const targetAs = assessments.find((a) => a.id === id);
      if (!targetAs) return;

      const merged = { ...targetAs, ...updated };
      const res = await AssessmentService.updateAssessment(id, merged);

      setAssessments((prev) =>
        prev.map((a) => {
          if (a.id === id) {
            // If changing status from draft to published, send notification
            if (a.status !== "published" && updated.status === "published") {
              merged.batches.forEach((bId) => {
                addNotification(
                  "Assessment Published",
                  `New assessment "${merged.title}" is now available. Complete it soon!`,
                  "publish",
                  bId,
                );
              });
            } else if (updated.status === "published") {
              merged.batches.forEach((bId) => {
                addNotification(
                  "Assessment Updated",
                  `Assessment "${merged.title}" has been updated by the trainer.`,
                  "update",
                  bId,
                );
              });
            }
            return res;
          }
          return a;
        }),
      );
      return res;
    } catch (err) {
      console.error(err);
      throw new Error(err?.message || "Failed to update assessment");
    }
  };

  const deleteAssessment = async (id) => {
    try {
      await AssessmentService.deleteAssessment(id);
      setAssessments((prev) => prev.filter((a) => a.id !== id));
      setSubmissions((prev) => prev.filter((s) => s.assessmentId !== id));
    } catch (err) {
      console.error("Failed to delete assessment", err);
      throw err;
    }
  };

  const duplicateAssessment = async (id) => {
    const original = assessments.find((a) => a.id === id);
    if (!original) return;

    // Questions MUST have their ids stripped: they are @OneToMany rows keyed by
    // assessment_id, so saving a copy that reuses the original's question ids
    // would re-parent (steal) the original's questions into the duplicate.
    const duplicated = {
      ...original,
      id: undefined,
      title: `${original.title} (Copy)`,
      status: "draft", // defaults to draft
      createdAt: new Date().toISOString().split("T")[0],
      questions: (original.questions || []).map(({ id: _qid, ...q }) => q),
    };

    // Persist the copy as a real draft (previously local-state only: it
    // vanished on refresh). Server response gives canonical ids.
    try {
      const saved = await AssessmentService.createAssessment(duplicated);
      setAssessments((prev) => [saved, ...prev]);
      return saved;
    } catch (err) {
      console.error(err);
      throw new Error(err?.message || "Failed to duplicate assessment");
    }
  };

  const archiveAssessment = (id) => {
    editAssessment(id, { status: "archived" });
  };

  const publishAssessment = (id) => {
    editAssessment(id, { status: "published" });
  };

  // Student Assessment Taking
  const startAssessment = async (assessmentId, studentId) => {
    // Check if there is already an in_progress submission
    const existing = submissions.find(
      (s) => s.assessmentId === assessmentId && s.studentId === studentId,
    );
    if (existing) {
      if (existing.status === "in_progress") return existing;
    }

    const asObj = assessments.find((a) => a.id === assessmentId);
    const newSub = {
      id: `SUB-${Date.now()}`,
      assessmentId,
      studentId,
      status: "in_progress",
      startedAt: new Date().toISOString(),
      answers: [],
      score: 0,
      percentage: 0,
      timeTaken: 0,
      isEvaluated: false,
    };

    // Await the in_progress row so a later submit PUT always finds it;
    // surface failures instead of silently continuing (caller can retry).
    try {
      const created = await SubmissionService.createSubmission(newSub);
      const finalSub =
        created && created.id
          ? { ...newSub, ...created, answers: created.answers || newSub.answers }
          : newSub;
      setSubmissions((prev) => [finalSub, ...prev]);
      return finalSub;
    } catch (err) {
      console.error("Failed to create submission record:", err);
      throw new Error("Could not start the attempt — the server is unreachable. Please retry.");
    }
  };

  const submitAssessment = async (submissionId, answers) => {
    const index = submissions.findIndex((s) => s.id === submissionId);
    if (index === -1) return null;

    const sub = submissions[index];
    const asObj = assessments.find((a) => a.id === sub.assessmentId);
    if (!asObj) return null;

    // Map answers
    const submissionAnswers = answers.map((ans) => {
      return {
        questionId: ans.questionId,
        answer: ans.answer,
        marksAwarded: 0,
        remarks: "",
      };
    });

    // Calculate score if autoGrade
    let score = 0;
    let isEvaluated = false;

    // Force auto-evaluation for all assessments/quizzes
    asObj.questions.forEach((q, qidx) => {
      const ansObj = submissionAnswers.find((sa) => sa.questionId === q.id);
      if (ansObj) {
        const hasAnswered =
          ansObj.answer !== undefined &&
          ansObj.answer !== "" &&
          (!Array.isArray(ansObj.answer) || ansObj.answer.length > 0);

        if (q.type === "mcq" || q.type === "true_false") {
          const studentAnsStr = String(ansObj.answer);
          const resolvedStudentAns =
            q.options && !isNaN(studentAnsStr) && studentAnsStr.trim() !== ""
              ? q.options[Number(studentAnsStr)]
              : studentAnsStr;

          if (
            String(resolvedStudentAns).trim().toLowerCase() ===
            String(q.correctAnswer).trim().toLowerCase()
          ) {
            ansObj.marksAwarded = q.marks;
            score += q.marks;
          } else if (hasAnswered && asObj.negativeMarking) {
            const penalty = (q.marks * (asObj.negativeMarksValue || 0)) / 100;
            ansObj.marksAwarded = -penalty;
            score -= penalty;
          }
        } else if (q.type === "multi_select" || q.type === "multiple_select") {
          const rawMulti =
            q.correctAnswer !== undefined && q.correctAnswer !== null && q.correctAnswer !== ""
              ? q.correctAnswer
              : q.correctAnswers;
          const rawCorrect = Array.isArray(rawMulti)
            ? rawMulti
            : String(rawMulti || "").split(",").map((s) => s.trim()).filter(Boolean);
          const correctSet = new Set(
            rawCorrect.map((s) => {
              const value = String(s).trim();
              const resolved = q.options && /^\d+$/.test(value) ? q.options[Number(value)] : value;
              return String(resolved ?? "").trim().toLowerCase();
            }),
          );
          const providedSet = new Set(
            (ansObj.answer || []).map((s) => {
              const sStr = String(s);
              const resolved =
                q.options && !isNaN(sStr) && sStr.trim() !== "" ? q.options[Number(sStr)] : sStr;
              return String(resolved).trim().toLowerCase();
            }),
          );
          const match =
            correctSet.size > 0 &&
            correctSet.size === providedSet.size &&
            [...correctSet].every((val) => providedSet.has(val));
          if (match) {
            ansObj.marksAwarded = q.marks;
            score += q.marks;
          } else if (hasAnswered && asObj.negativeMarking) {
            const penalty = (q.marks * (asObj.negativeMarksValue || 0)) / 100;
            ansObj.marksAwarded = -penalty;
            score -= penalty;
          }
        } else if (q.type === "coding") {
          const codingVal =
            typeof ansObj.answer === "string" && ansObj.answer.trim().startsWith("{")
              ? (() => { try { return JSON.parse(ansObj.answer); } catch { return null; } })()
              : ansObj.answer;
          if (codingVal && typeof codingVal === "object" && typeof codingVal.score === "number") {
            const clamped = Math.max(0, Math.min(q.marks || 0, codingVal.score));
            ansObj.marksAwarded = clamped;
            score += clamped;
          }
        }
      }
    });

    const needsManualGrading =
      asObj.manualGrade ||
      asObj.questions.some((q) => {
        if (["short_answer", "paragraph", "file_upload", "assignment"].includes(q.type)) return true;
        if (q.type === "coding") {
          const ansObj = submissionAnswers.find((sa) => sa.questionId === q.id);
          const status = String(ansObj?.answer?.status || "").toLowerCase();
          return !["accepted", "partially accepted", "wrong answer", "compilation error", "no submission"].includes(status);
        }
        return false;
      });
    isEvaluated = !needsManualGrading;

    // Floor matches the backend's integer percentage semantics (int division),
    // so the score shown right after submit equals the score after refresh.
    const percentage =
      asObj.marks > 0 ? Math.floor((score / asObj.marks) * 100) : 0;
    const startedTime = sub.startedAt ? new Date(sub.startedAt).getTime() : Date.now();
    const timeTakenSecs = Math.max(1, Math.round((Date.now() - startedTime) / 1000));

    const finalSubmission = {
      ...sub,
      status: "submitted",
      submittedAt: new Date().toISOString(),
      answers: submissionAnswers,
      score,
      percentage,
      timeTaken: timeTakenSecs,
      isEvaluated,
    };

    // Persist FIRST — the caller only reports success when the server has it.
    // Students finalize their attempt via POST /v1/submissions/{id}/submit
    // (server auto-grades objective questions since student views strip keys).
    let persistedSubmission = finalSubmission;
    try {
      const saved = await SubmissionService.submitSubmission(finalSubmission.id, finalSubmission);
      if (saved && saved.id) persistedSubmission = saved;
    } catch (err) {
      console.error("Submission submit failed, attempting create fallback:", err);
      try {
        const saved = await SubmissionService.createSubmission(finalSubmission);
        if (saved && saved.id) persistedSubmission = saved;
      } catch (err2) {
        throw new Error(
          "Your answers are kept on this page, but the server could not save them. Use Retry to submit again.",
        );
      }
    }

    setSubmissions((currentSubs) => {
      const idx = currentSubs.findIndex((s) => s.id === submissionId);
      if (idx === -1) return [persistedSubmission, ...currentSubs];
      const newSubs = [...currentSubs];
      newSubs[idx] = persistedSubmission;
      return newSubs;
    });

    // Notify teacher of a new submission
    if (asObj) {
      const stud = students.find((s) => s.id === persistedSubmission?.studentId);
      addNotification(
        "Assessment Submitted",
        `${stud?.name || "A student"} completed "${asObj.title}". ${asObj.manualGrade ? "Requires manual evaluation." : `Score: ${persistedSubmission?.score}/${asObj.marks}`}`,
        "system",
        asObj.createdBy,
      );
    }

    // Sync individual student stats if autoGraded
    if (asObj?.autoGrade && persistedSubmission) {
      setStudents((prevStudents) =>
        prevStudents.map((s) => {
          if (s.id === persistedSubmission?.studentId) {
            const completedCount = (s.assessmentsCompleted || 0) + 1;
            const currentAvg = s.averageScore || 80;
            const newAvg = Math.round(
              (currentAvg * (completedCount - 1) + (persistedSubmission?.percentage || 0)) /
                completedCount,
            );
            return {
              ...s,
              assessmentsCompleted: completedCount,
              averageScore: newAvg,
            };
          }
          return s;
        }),
      );
    }

    return persistedSubmission || {};
  };

  // Teacher manual evaluation
  const evaluateSubmission = async (submissionId, questionMarks, questionRemarks, overallRemarks) => {
    let finalStudentId = "";
    let finalPercentage = 0;
    let asTitle = "";
    let updatedSubmission = null;

    const updatedSubmissions = submissions.map((sub) => {
      if (sub.id !== submissionId) return sub;

      const asObj = assessments.find((a) => a.id === sub.assessmentId);
      asTitle = asObj?.title || "Assessment";
      if (!asObj) return sub;

      const existingByQId = new Map((sub.answers || []).map((ans) => [ans.questionId, ans]));
      const mergedQuestions = asObj.questions || [];
      const updatedAnswers = mergedQuestions.map((q) => {
        const qId = q.id;
        const existing = existingByQId.get(qId);
        const rawMark = questionMarks[qId] !== undefined ? Number(questionMarks[qId]) : Number(existing?.marksAwarded ?? 0);
        return {
          ...(existing || { questionId: qId, answer: "" }),
          questionId: qId,
          marksAwarded: Number.isFinite(rawMark) ? rawMark : 0,
          remarks:
            questionRemarks[qId] !== undefined ? questionRemarks[qId] : existing?.remarks || "",
          isReviewed: true,
        };
      });
      // Preserve any extra answer rows whose questionId isn't in asObj.questions
      (sub.answers || []).forEach((ans) => {
        if (!mergedQuestions.some((q) => q.id === ans.questionId)) {
          const qId = ans.questionId;
          const rawMark = questionMarks[qId] !== undefined ? Number(questionMarks[qId]) : Number(ans.marksAwarded ?? 0);
          updatedAnswers.push({
            ...ans,
            marksAwarded: Number.isFinite(rawMark) ? rawMark : 0,
            remarks: questionRemarks[qId] !== undefined ? questionRemarks[qId] : ans.remarks || "",
            isReviewed: true,
          });
        }
      });

      // Sum total manual + auto scores
      const totalScore = updatedAnswers.reduce((sum, ans) => sum + (ans.marksAwarded || 0), 0);
      const percentage = asObj.marks > 0 ? Math.round((totalScore / asObj.marks) * 100) : 0;

      finalStudentId = sub.studentId;
      finalPercentage = percentage;

      updatedSubmission = {
        ...sub,
        answers: updatedAnswers,
        score: totalScore,
        percentage,
        isEvaluated: true,
        remarks: overallRemarks,
        evaluatedBy: currentUser?.id || "T1",
      };
      return updatedSubmission;
    });

    setSubmissions(updatedSubmissions);

    // Persist the grading to the backend so it survives a page refresh
    if (updatedSubmission) {
      try {
        const saved = await SubmissionService.updateSubmission(
          updatedSubmission.id,
          updatedSubmission,
        );
        if (saved && saved.id) {
          setSubmissions((prev) =>
            prev.map((s) => (s.id === saved.id ? { ...s, ...saved } : s)),
          );
        }
      } catch (err) {
        console.error("Failed to save grading to backend:", err);
        throw err;
      }
    }

    // Update student performance averages
    if (finalStudentId) {
      setStudents((prevStudents) =>
        prevStudents.map((s) => {
          if (s.id === finalStudentId) {
            const completedCount = (s.assessmentsCompleted || 0) + 1;
            const currentAvg = s.averageScore || 80;
            const newAvg = Math.round(
              (currentAvg * (completedCount - 1) + finalPercentage) / completedCount,
            );
            return {
              ...s,
              assessmentsCompleted: completedCount,
              averageScore: newAvg,
            };
          }
          return s;
        }),
      );

      // Notify the student
      addNotification(
        "Assessment Evaluated",
        `Your submission for "${asTitle}" has been graded by the trainer. Remarks: "${overallRemarks.substring(0, 35)}..."`,
        "evaluation",
        finalStudentId,
      );
    }
  };

  const markNotificationAsRead = (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const updateProfile = async (updatedUser) => {
    if (!currentUser) return;
    const merged = { ...currentUser, ...updatedUser };

    // Persist to the users table first — no more localStorage-only edits.
    if (merged.id) {
      try {
        await UserService.updateUser(merged.id, {
          name: merged.name,
          email: merged.email,
          avatar: merged.avatar,
          department: merged.department,
        });
      } catch (err) {
        console.error("Failed to persist profile update to backend:", err);
        throw new Error("Profile could not be saved to the server. Please try again.");
      }
    }

    setCurrentUser(merged);

    if (merged.role === "teacher") {
      setTeachers((prev) => prev.map((t) => (t.id === merged.id ? { ...t, ...updatedUser } : t)));
    } else {
      setStudents((prev) => prev.map((s) => (s.id === merged.id ? { ...s, ...updatedUser } : s)));
    }
  };

  // Fetch compiled Leaderboard
  const getLeaderboard = () => {
    // Generate leaderboard based on student avgScore and completed count
    const entries = students.map((s) => {
      const studentSubs = submissions.filter(
        (sub) => sub.studentId === s.id && sub.status === "submitted",
      );
      const totalPoints = studentSubs.reduce((sum, sub) => sum + (sub.score || 0), 0);
      const evaluatedSubs = studentSubs.filter((sub) => sub.isEvaluated);
      const avg = evaluatedSubs.length > 0
        ? Math.round(evaluatedSubs.reduce((sum, sub) => sum + (sub.percentage || 0), 0) / evaluatedSubs.length)
        : 0;

      return {
        rank: 1,
        studentId: s.id,
        studentName: s.name,
        avatar: s.avatar,
        score: totalPoints,
        average: avg,
        completedAssessments: studentSubs.length,
        topPerformer: false,
      };
    });

    // Sort by score first, then average percentage
    entries.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.average - a.average;
    });

    // Assign Ranks and top performer flag
    return entries.map((entry, idx) => {
      return {
        ...entry,
        rank: idx + 1,
        topPerformer: idx < 3, // Top 3 are top performers
      };
    });
  };

  const submitCodingSubmission = (submission) => {
    setCodingSubmissions((prev) => {
      // Remove any duplicate submission for same student-problem-attempt to avoid keys duplicates
      const filtered = prev.filter((s) => s.id !== submission.id);
      return [submission, ...filtered];
    });

    // Update Coding Leaderboard dynamically based on student submission
    setCodingLeaderboard((prev) => {
      const existsIdx = prev.findIndex((item) => item.studentId === submission.studentId);
      if (existsIdx !== -1) {
        const updated = [...prev];
        const entry = updated[existsIdx];

        const passedIncrement = submission.status === "Accepted" ? 1 : 0;
        const scoreIncrement = submission.score;

        updated[existsIdx] = {
          ...entry,
          score: entry.score + scoreIncrement,
          problemsSolved: entry.problemsSolved + passedIncrement,
          totalAttempts: entry.totalAttempts + 1,
          averageTime: Math.round((entry.averageTime + submission.timeTaken) / 2),
          highestScore: Math.max(entry.highestScore, submission.score),
          badge:
            entry.score + scoreIncrement >= 300
              ? "Gold"
              : entry.score + scoreIncrement >= 200
                ? "Silver"
                : "Bronze",
        };
        updated.sort((a, b) => b.score - a.score);
        return updated.map((item, idx) => ({ ...item, rank: idx + 1 }));
      } else {
        const newEntry = {
          id: `CL-${Date.now()}`,
          rank: prev.length + 1,
          studentId: submission.studentId,
          studentName: submission.studentName,
          score: submission.score,
          problemsSolved: submission.status === "Accepted" ? 1 : 0,
          totalAttempts: 1,
          averageTime: submission.timeTaken,
          highestScore: submission.score,
          badge: submission.score >= 40 ? "Bronze" : "Rising Star",
        };
        const updated = [...prev, newEntry];
        updated.sort((a, b) => b.score - a.score);
        return updated.map((item, idx) => ({ ...item, rank: idx + 1 }));
      }
    });
  };

  return (
    <LMSContext.Provider
      value={{
        teachers,
        students,
        batches,
        assessments,
        submissions,
        notifications,
        setNotifications,
        currentUser,
        hydrated,
        theme,
        login,
        logout,
        createBatch,
        editBatch,
        deleteBatch,
        deleteBatchCascade,
        getBatchProgress,
        createAssessment,
        editAssessment,
        deleteAssessment,
        duplicateAssessment,
        archiveAssessment,
        publishAssessment,
        startAssessment,
        submitAssessment,
        evaluateSubmission,
        toggleTheme,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        addNotification,
        updateProfile,
        getLeaderboard,

        // Coding exports
        codingSubmissions,
        setCodingSubmissions,
        codingLeaderboard,
        setCodingLeaderboard,
        submitCodingSubmission,
      }}
    >
      {children}
    </LMSContext.Provider>
  );
};

export const useLMS = () => {
  const context = useContext(LMSContext);
  if (!context) {
    throw new Error("useLMS must be used within an LMSProvider");
  }
  return context;
};
