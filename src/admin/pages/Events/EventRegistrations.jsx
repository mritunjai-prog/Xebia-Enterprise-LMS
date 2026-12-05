import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  Search,
  Users,
  XCircle,
} from "lucide-react";
import { EventService } from "@/services/api";
import { UserAvatar } from "@/components/ui/UserAvatar";

export default function EventRegistrations() {
  const { eventId } = useParams({ strict: false });
  const router = useRouter();
  const [event, setEvent] = useState(null);
  const [registrants, setRegistrants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      EventService.getEventById(eventId).catch(() => null),
      EventService.getEventRegistrants(eventId),
    ])
      .then(([ev, regs]) => {
        if (!active) return;
        setEvent(ev);
        setRegistrants(Array.isArray(regs) ? regs : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || "Failed to load registrations.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  const confirmedCount = useMemo(
    () => registrants.filter((r) => String(r.status).toLowerCase() === "confirmed").length,
    [registrants],
  );
  const cancelledCount = useMemo(
    () => registrants.filter((r) => String(r.status).toLowerCase() === "cancelled").length,
    [registrants],
  );

  const filtered = useMemo(() => {
    return registrants.filter((r) => {
      const st = String(r.status || "").toLowerCase();
      if (statusFilter !== "All" && st !== statusFilter.toLowerCase()) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const nameMatch = (r.studentName || "").toLowerCase().includes(q);
        const emailMatch = (r.studentEmail || "").toLowerCase().includes(q);
        if (!nameMatch && !emailMatch) return false;
      }
      return true;
    });
  }, [registrants, statusFilter, search]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.navigate({ to: "/admin/events" })}
            className="p-2.5 rounded-xl bg-white dark:bg-[#15151f] border border-gray-200 dark:border-[#2e2e3e] hover:bg-gray-50 dark:hover:bg-[#1a1a24] text-gray-700 dark:text-gray-200 transition-colors cursor-pointer"
            title="Back to Events"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C1D5F] dark:text-[#D4A0D0]">
              Event Registrants
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 dark:text-white">
              {event?.title || "Event Registrations"}
            </h1>
          </div>
        </div>

        {event && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 dark:text-gray-400 font-medium">
            {event.startDateTime && (
              <span className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-gray-400" />
                {new Date(event.startDateTime).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            )}
            {event.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-gray-400" />
                {event.location}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Confirmed</p>
            <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-1">
              {confirmedCount}
              {event?.maxCapacity ? (
                <span className="text-sm font-semibold text-gray-400"> / {event.maxCapacity}</span>
              ) : null}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#01AC9F]/10 text-[#01AC9F]">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Cancelled</p>
            <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-1">{cancelledCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-red-500/10 text-red-500">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Records</p>
            <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-1">{registrants.length}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#6C1D5F]/10 text-[#6C1D5F]">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex gap-2">
          {["All", "Confirmed", "Cancelled"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === st
                  ? "bg-[#6C1D5F] text-white shadow-sm"
                  : "bg-gray-100 dark:bg-[#1a1a24] text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-[#252535]"
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full pl-9 pr-4 py-2 bg-gray-50 dark:bg-[#1a1a24] border border-gray-200 dark:border-[#2e2e3e] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#6C1D5F] dark:text-white"
          />
        </div>
      </div>

      {/* Registrants Table */}
      <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center">
            <Loader2 className="w-8 h-8 text-[#6C1D5F] animate-spin mx-auto" />
            <p className="mt-3 text-sm text-gray-500 font-medium">Loading registrants...</p>
          </div>
        ) : error ? (
          <div className="py-16 text-center text-sm text-red-500 font-medium">{error}</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="w-10 h-10 text-gray-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-gray-500 dark:text-gray-400">
              No registrants found
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 dark:border-[#2e2e3e] bg-gray-50/70 dark:bg-[#1a1a24] text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <th className="py-3.5 px-5">Student</th>
                  <th className="py-3.5 px-5">Email</th>
                  <th className="py-3.5 px-5">Status</th>
                  <th className="py-3.5 px-5">Registered At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-[#2e2e3e] text-sm">
                {filtered.map((reg) => {
                  const isConfirmed = String(reg.status || "").toLowerCase() === "confirmed";
                  return (
                    <tr
                      key={reg.id}
                      className="hover:bg-gray-50 dark:hover:bg-[#1a1a24]/70 transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            name={reg.studentName}
                            className="w-9 h-9 rounded-full bg-[#6C1D5F]/10 text-[#6C1D5F] dark:text-[#D4A0D0] font-bold text-xs shrink-0"
                          />
                          <span className="font-bold text-gray-900 dark:text-white">
                            {reg.studentName || "Unknown Student"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-gray-600 dark:text-gray-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-gray-400" />
                          {reg.studentEmail || "—"}
                        </span>
                      </td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                            isConfirmed
                              ? "bg-[#01AC9F]/10 text-[#01AC9F]"
                              : "bg-red-500/10 text-red-500"
                          }`}
                        >
                          {isConfirmed ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {reg.status || "confirmed"}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-gray-500 dark:text-gray-400 text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-gray-400" />
                          {reg.registeredAt
                            ? new Date(reg.registeredAt).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
