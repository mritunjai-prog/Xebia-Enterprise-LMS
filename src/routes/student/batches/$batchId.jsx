import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  ArrowRight,
  Users,
  UserCheck,
} from "lucide-react";
import { clsx } from "clsx";
import { useLMS } from "@/context/LMSContext";
import { BatchCover } from "@/components/ui/BatchCover";

export const Route = createFileRoute("/student/batches/$batchId")({
  component: StudentBatchDetailPage,
});

function StudentBatchDetailPage() {
  const { batchId } = Route.useParams();
  const navigate = useNavigate();
  const { batches, assessments, submissions, courses, teachers, currentUser } = useLMS();

  const batch = (batches || []).find((b) => b.id === batchId);

  if (!batch) {
    return (
      <div className="p-10 text-center bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] space-y-3">
        <p className="font-bold text-gray-800 dark:text-white text-base">Batch not found</p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          This batch may have been removed or you are no longer enrolled in it.
        </p>
        <button
          onClick={() => navigate({ to: "/student/batches" })}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#6C1D5F] text-white text-xs font-bold rounded-xl hover:bg-[#84117C] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to My Batches
        </button>
      </div>
    );
  }

  const isActive = batch.status === "active";
  const studentCount = (batch.students || []).length;
  const trainer = (teachers || []).find(
    (t) => t.id === batch.trainerId || t.id === batch.createdBy,
  );
  const matchedCourse = (courses || []).find(
    (c) =>
      (batch.courseId && c.id === batch.courseId) ||
      (batch.course && c.title?.toLowerCase() === batch.course.toLowerCase()),
  );

  const batchAssessments = (assessments || []).filter(
    (a) => a.status === "published" && (a.batches || []).includes(batch.id),
  );
  const mySubmissions = (submissions || []).filter((s) => s.studentId === currentUser?.id);
  const now = new Date();

  const handleOpenAssessment = (as) => {
    const slug = as.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "assessment";
    if (as.type === "coding") {
      navigate({ to: `/student/take-coding/${slug}` });
    } else {
      navigate({ to: `/student/take/${slug}` });
    }
  };

  const handleViewResult = (as, sub) => {
    const slug = as.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "results";
    navigate({ to: `/student/results/${slug}/${sub.id}` });
  };

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-300">
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={() => navigate({ to: "/student/batches" })}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to My Batches
        </button>
      </div>

      {/* Hero Card */}
      <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] shadow-sm overflow-hidden">
        <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-neutral-100 dark:bg-[#1a1a2e]">
          <BatchCover
            icon={batch.icon}
            alt={batch.name}
            className="w-full h-full object-cover"
            emojiClassName="text-5xl"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute top-4 right-4">
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shadow-sm",
                isActive ? "bg-[#01AC9F] text-white" : "bg-gray-100 text-gray-700",
              )}
            >
              {isActive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
              {batch.status ? batch.status.charAt(0).toUpperCase() + batch.status.slice(1) : "Active"}
            </span>
          </div>
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">{batch.name}</h1>
            <p className="text-xs sm:text-sm text-white/85 font-medium mt-1">
              {batch.course || "Assigned Training Batch"}
            </p>
          </div>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600 dark:text-gray-300">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Users className="w-4 h-4 text-[#01AC9F]" /> {studentCount} Enrolled Learners
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Calendar className="w-4 h-4 text-[#6C1D5F]" />{" "}
              {batch.startDate
                ? batch.endDate
                  ? `${batch.startDate} to ${batch.endDate}`
                  : `Started ${batch.startDate}`
                : batch.createdAt
                  ? `Created ${batch.createdAt}`
                  : "Ongoing"}
            </span>
            {(trainer?.name || batch.createdByName) && (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <UserCheck className="w-4 h-4 text-[#FF6200]" /> Trainer:{" "}
                {trainer?.name || batch.createdByName}
              </span>
            )}
          </div>

          {matchedCourse && (
            <button
              onClick={() => navigate({ to: `/student/course/${matchedCourse.id}` })}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#6C1D5F] hover:bg-[#84117C] text-white text-xs font-bold rounded-xl shadow-sm transition-colors cursor-pointer"
            >
              <BookOpen className="w-4 h-4" /> Open Course Content
            </button>
          )}
        </div>
      </div>

      {/* Assessments Assigned to This Batch */}
      <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#6C1D5F]" />
            Batch Assessments ({batchAssessments.length})
          </h2>
        </div>

        {batchAssessments.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-400">
            No published assessments assigned to this batch yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {batchAssessments.map((as) => {
              const completedSubs = mySubmissions.filter(
                (s) => s.assessmentId === as.id && s.status === "submitted",
              );
              const latestSub = completedSubs[completedSubs.length - 1];
              const maxAttempts = as.attemptsAllowed || as.maxAttempts || 1;
              const startDateTime = as.startDate
                ? new Date(`${as.startDate}T${as.startTime || "00:00"}`)
                : null;
              const endDateTime = as.endDate
                ? new Date(`${as.endDate}T${as.endTime || "23:59"}`)
                : new Date("2099-12-31");

              let computedStatus = "Active";
              if (now > endDateTime || completedSubs.length >= maxAttempts) {
                computedStatus = "Completed";
              } else if (startDateTime && now < startDateTime) {
                computedStatus = "Upcoming";
              }

              return (
                <div
                  key={as.id}
                  className="p-4 rounded-xl border border-gray-200 dark:border-[#2e2e3e] bg-gray-50/70 dark:bg-[#1a1a2e] flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-gray-900 dark:text-white">{as.title}</h3>
                      <span
                        className={clsx(
                          "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0",
                          computedStatus === "Active"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : computedStatus === "Completed"
                              ? "bg-[#01AC9F]/10 text-[#01AC9F]"
                              : "bg-gray-200 dark:bg-gray-800 text-gray-500",
                        )}
                      >
                        {computedStatus}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                      <span className="capitalize font-semibold">{(as.type || "mcq").replace("_", " ")}</span>
                      <span>•</span>
                      <span>{as.marks} Marks</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {as.duration} mins
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-gray-200/70 dark:border-[#2e2e3e]">
                    {latestSub ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#01AC9F]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {latestSub.isEvaluated
                          ? `Score: ${latestSub.score}/${as.marks} (${latestSub.percentage}%)`
                          : "Submitted"}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-gray-400">
                        Attempts: {completedSubs.length}/{maxAttempts}
                      </span>
                    )}

                    {computedStatus === "Active" ? (
                      <button
                        onClick={() => handleOpenAssessment(as)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#6C1D5F] hover:bg-[#84117C] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        Start <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : latestSub ? (
                      <button
                        onClick={() => handleViewResult(as, latestSub)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#FF6200] hover:bg-[#FF6200]/90 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        View Result <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-gray-400 uppercase">
                        {computedStatus === "Upcoming" ? "Not Started" : "Closed"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
