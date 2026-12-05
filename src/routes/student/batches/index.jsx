import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Users, Calendar, ArrowRight } from "lucide-react";
import { clsx } from "clsx";
import { motion } from "framer-motion";
import { useLMS } from "@/context/LMSContext";
import { BatchCover } from "@/components/ui/BatchCover";

export const Route = createFileRoute("/student/batches/")({
  component: BatchesPage,
});

function BatchesPage() {
  const { batches, currentUser } = useLMS();
  const navigate = useNavigate();

  const effectiveBatchIds = new Set([
    ...(currentUser?.batches || []),
    ...(batches || [])
      .filter((b) => (b.students || []).includes(currentUser?.id))
      .map((b) => b.id),
  ]);
  const myBatches = (batches || []).filter((b) => effectiveBatchIds.has(b.id));

  const openBatch = (batchId) => {
    navigate({ to: "/student/batches/$batchId", params: { batchId } });
  };

  return (
    <div className="space-y-6 pb-6 animate-in fade-in duration-500">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#6C1D5F] via-[#84117C] to-[#01AC9F] p-6 sm:p-8 text-white shadow-lg"
      >
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-10 w-40 h-40 bg-black/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">My Batches</h1>
          <p className="mt-2 text-white/80 text-sm font-medium">
            {myBatches.length > 0
              ? `You're enrolled in ${myBatches.length} batch${myBatches.length !== 1 ? "es" : ""}`
              : "No batches assigned yet"}
          </p>
        </div>
      </motion.div>

      {/* Batch Cards */}
      {myBatches.length === 0 ? (
        <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-16 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#6C1D5F]/10 flex items-center justify-center">
            <Users className="w-6 h-6 text-[#6C1D5F]" />
          </div>
          <p className="font-bold text-gray-700 dark:text-gray-300 text-sm">No batches found</p>
          <p className="text-xs text-gray-400 mt-1">You haven't been enrolled in any batch yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {myBatches.map((batch, idx) => {
            const isActive = batch.status === "active";
            const studentCount = (batch.students || []).length;

            return (
              <motion.div
                key={batch.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06 }}
                onClick={() => openBatch(batch.id)}
                className="relative bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] shadow-sm overflow-hidden hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col"
              >
                {/* Cover Image or Gradient */}
                <div className="relative h-32 w-full overflow-hidden bg-neutral-100 dark:bg-[#1a1a2e]">
                  <BatchCover icon={batch.icon} alt={batch.name} className="w-full h-full object-cover" />
                </div>

                {/* Status Badge */}
                <div className="absolute top-3 right-3 z-10">
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold shadow-sm backdrop-blur-sm",
                      isActive
                        ? "bg-[#01AC9F] text-white"
                        : "bg-gray-100 text-gray-600 border border-gray-200",
                    )}
                  >
                    {isActive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                    {batch.status ? batch.status.charAt(0).toUpperCase() + batch.status.slice(1) : "Unknown"}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white truncate">{batch.name}</h3>
                  <p className="text-xs font-semibold text-[#6C1D5F] dark:text-[#D4A0D0] mt-0.5 truncate">
                    {batch.course || "No course"}
                  </p>

                  {/* Info Row */}
                  <div className="flex items-center justify-between mt-3 text-xs text-gray-400 dark:text-gray-500">
                    <span className="flex items-center gap-1 font-bold">
                      <Users className="w-3 h-3 text-[#01AC9F]" /> {studentCount} enrolled
                    </span>
                    <span className="flex items-center gap-1 font-semibold">
                      <Calendar className="w-3 h-3" /> {batch.startDate || batch.createdAt || "Active"}
                    </span>
                  </div>

                  {/* Footer */}
                  <div className="mt-auto pt-3 mt-3 border-t border-gray-100 dark:border-[#2e2e3e] flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                      {studentCount} {studentCount === 1 ? "Learner" : "Learners"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBatch(batch.id);
                      }}
                      className="flex items-center gap-1 px-3.5 py-2 bg-[#FF6200] hover:bg-[#FF6200]/90 text-white text-xs font-bold rounded-full transition-all shadow-sm shadow-[#FF6200]/20 cursor-pointer"
                    >
                      View <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
