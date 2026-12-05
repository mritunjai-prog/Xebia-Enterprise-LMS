import React, { useState, useEffect, useMemo } from "react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { motion, AnimatePresence } from "framer-motion";
import {
  Users,
  GraduationCap,
  ShieldCheck,
  Trash2,
  Search,
  X,
  Loader2,
  UserX,
  UserCheck,
  UserPlus,
  Pencil,
  KeyRound,
  Eye,
  EyeOff,
  RefreshCw,
  BookOpen,
  ClipboardCheck,
  CalendarDays,
  Layers,
  History,
  Copy,
  ShieldAlert,
} from "lucide-react";
import { UserService, AuthService, TrainerCascadeService, getActiveSession } from "@/services/api";
import { useAppStore } from "@/admin/store/useAppStore";

const KpiCard = ({ icon: Icon, label, value, bg, color, description }) => (
  <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-6 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
    <div className="flex items-center justify-between">
      <div>
        <p className="text-[13px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
          {label}
        </p>
        <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white mt-1.5 tracking-tight">
          {value}
        </h3>
      </div>
      <div className={`p-3 rounded-xl ${bg}`}>
        <Icon className={`w-6 h-6 ${color}`} />
      </div>
    </div>
    {description && (
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-2.5 flex items-center gap-1 font-medium">
        {description}
      </p>
    )}
  </div>
);

const inputCls =
  "w-full px-4 py-2.5 bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e] rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#6C1D5F] dark:text-white transition-all";
const labelCls = "block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1.5";

/** Strong demo-grade password generator (client-side, no API needed). */
function generatePassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbol = "!@#$%&*";
  const pick = (set) => set[Math.floor(Math.random() * set.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbol)];
  const all = upper + lower + digits + symbol;
  for (let i = 0; i < 12; i += 1) chars.push(pick(all));
  // shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const Modal = ({ title, icon: Icon, onClose, children, wide }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    onClick={onClose}
  >
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 12 }}
      onClick={(e) => e.stopPropagation()}
      className={`w-full ${wide ? "max-w-lg" : "max-w-md"} bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] shadow-2xl p-6 max-h-[90vh] overflow-y-auto`}
    >
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
          {Icon && <Icon className="w-5 h-5 text-[#6C1D5F] dark:text-[#84117C]" />}
          {title}
        </h3>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-[#2e2e3e] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </motion.div>
  </motion.div>
);

export default function UserManagement() {
  const { addToast } = useAppStore();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  // Modals: create | edit | password | delete | bulk | secret | audit
  const [createModal, setCreateModal] = useState(false);
  const [editModal, setEditModal] = useState(null);
  const [passwordModal, setPasswordModal] = useState(null);
  const [deleteModal, setDeleteModal] = useState(null);
  const [bulkModal, setBulkModal] = useState(false);
  // One-time temporary-password display (server-generated; never stored).
  const [secretModal, setSecretModal] = useState(null);
  const [bulkSecrets, setBulkSecrets] = useState(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditRows, setAuditRows] = useState([]);
  const [copied, setCopied] = useState(false);
  const [reissuingId, setReissuingId] = useState(null);

  const [deleting, setDeleting] = useState(false);
  const [deleteStep, setDeleteStep] = useState("");
  const [saving, setSaving] = useState(false);

  // Create form
  const emptyCreate = { name: "", email: "", role: "student", department: "", password: "" };
  const [createForm, setCreateForm] = useState(emptyCreate);
  const [showCreatePassword, setShowCreatePassword] = useState(false);

  // Edit form
  const [editForm, setEditForm] = useState({ name: "", email: "", role: "student", department: "" });

  // Password form
  const [passwordValue, setPasswordValue] = useState("");
  const [showPasswordValue, setShowPasswordValue] = useState(false);
  // Identity-verification gate on Admin resets (process requirement).
  const [identityVerified, setIdentityVerified] = useState(false);

  // Bulk form
  const [bulkText, setBulkText] = useState("");

  const currentUserId = useMemo(() => {
    return getActiveSession()?.id || null;
  }, []);

  const fetchUsers = async () => {
    try {
      const data = await UserService.getUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      addToast("Failed to load users", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    let result = users;
    if (roleFilter !== "All") {
      const role =
        roleFilter === "Admins" ? "admin" : roleFilter === "Trainers" ? "teacher" : "student";
      result = result.filter((u) => String(u.role || "").toLowerCase() === role);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (u) =>
          u.name?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.department?.toLowerCase().includes(q),
      );
    }
    return result;
  }, [users, roleFilter, searchQuery]);

  const adminCount = users.filter((u) => String(u.role).toLowerCase() === "admin").length;
  const trainerCount = users.filter((u) => String(u.role).toLowerCase() === "teacher").length;
  const studentCount = users.filter((u) => String(u.role).toLowerCase() === "student").length;
  const suspendedCount = users.filter((u) => u.active === false).length;

  // ---------------- Create ----------------
  const openCreate = () => {
    // Password left EMPTY by default: the backend generates a secure
    // temporary password and shows it to you exactly once.
    setCreateForm({ ...emptyCreate });
    setShowCreatePassword(true);
    setCreateModal(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!createForm.name || !createForm.email) {
      addToast("Name and email are required", "warning");
      return;
    }
    if (createForm.password && createForm.password.length < 12) {
      addToast("Password must be at least 12 characters (or leave it empty to auto-generate)", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await UserService.createUser({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        role: createForm.role,
        department: createForm.department.trim() || null,
        password: createForm.password || undefined, // empty => server-generated
        active: true,
      });
      if (res?.tempPassword || res?.recoveryCode) {
        setSecretModal({
          name: createForm.name.trim(),
          email: createForm.email.trim(),
          tempPassword: res.tempPassword || null,
          recoveryCode: res.recoveryCode || null,
          mustChangePassword: res.mustChangePassword !== false,
        });
      } else {
        addToast(
          res?.mustChangePassword
            ? `${createForm.name} created — they'll see an optional password-change reminder at their next login`
            : `${createForm.name} can now sign in to the ${createForm.role === "teacher" ? "Trainer" : createForm.role === "admin" ? "Admin" : "Student"} portal`,
          "success",
        );
      }
      setCreateModal(false);
      setCreateForm({ ...emptyCreate });
      fetchUsers();
    } catch (err) {
      addToast(err.message || "Failed to create user", "error");
    } finally {
      setSaving(false);
    }
  };

  // ---------------- Bulk provisioning ----------------
  const handleBulkCreate = async () => {
    const rows = bulkText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, email, role, department] = line.split(",").map((part) => part?.trim());
        // No password sent: the backend generates a secure temporary one per
        // account and returns each exactly once (shown below before closing).
        return { name, email, role: (role || "student").toLowerCase(), department: department || null };
      })
      .filter((row) => row.name && row.email);
    if (!rows.length) {
      addToast("Add rows as: Name, Email, Role, Department (one per line)", "warning");
      return;
    }
    setSaving(true);
    try {
      const result = await UserService.createUsersBulk(rows);
      const created = result?.created ?? [];
      const failed = result?.failed?.length ?? 0;
      const secrets = created.filter((u) => u.tempPassword || u.recoveryCode);
      if (secrets.length) {
        setBulkSecrets(
          secrets.map((u) => ({
            name: u.name,
            email: u.email,
            tempPassword: u.tempPassword || null,
            recoveryCode: u.recoveryCode || null,
          })),
        );
      }
      addToast(`Bulk import: ${created.length} created${failed ? `, ${failed} failed` : ""}`, "success");
      setBulkModal(false);
      setBulkText("");
      fetchUsers();
    } catch (err) {
      addToast(err.message || "Bulk import failed", "error");
    } finally {
      setSaving(false);
    }
  };

  // ---------------- Edit ----------------
  const openEdit = (user) => {
    setEditForm({
      name: user.name || "",
      email: user.email || "",
      role: String(user.role || "student").toLowerCase(),
      department: user.department || "",
    });
    setEditModal(user);
  };

  const handleEdit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await UserService.updateUser(editModal.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        role: editForm.role,
        department: editForm.department.trim() || null,
      });
      addToast("Account updated", "success");
      setEditModal(null);
      fetchUsers();
    } catch (err) {
      addToast(err.message || "Failed to update user", "error");
    } finally {
      setSaving(false);
    }
  };

  // ---------------- Set / reset password (admin-assisted recovery) --------
  const openPassword = (user) => {
    // Empty by default => backend generates a secure temporary password and
    // shows it exactly once. Admin may also type/generate their own.
    setPasswordValue("");
    setShowPasswordValue(true);
    setIdentityVerified(false);
    setPasswordModal(user);
  };

  const handleSetPassword = async (e) => {
    e.preventDefault();
    if (passwordValue && passwordValue.length < 12) {
      addToast("Password must be at least 12 characters (or leave it empty to auto-generate)", "warning");
      return;
    }
    if (!identityVerified) {
      addToast("Confirm you verified the user's identity before resetting", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await AuthService.setUserPassword(passwordModal.id, passwordValue || undefined);
      const target = passwordModal;
      setPasswordModal(null);
      if (res?.tempPassword || res?.recoveryCode) {
        setSecretModal({
          name: target.name,
          email: target.email,
          tempPassword: res.tempPassword || null,
          recoveryCode: res.recoveryCode || null,
          mustChangePassword: res.mustChangePassword !== false,
        });
      } else {
        addToast(`Password updated for ${target.name} — all their active sessions were signed out`, "success");
      }
      fetchUsers();
    } catch (err) {
      addToast(err.message || "Failed to set password", "error");
    } finally {
      setSaving(false);
    }
  };

  // ---------------- Reset audit + one-time secret helpers ----------------
  const openAudit = async () => {
    setAuditOpen(true);
    try {
      const rows = await UserService.getResetAudit();
      setAuditRows(Array.isArray(rows) ? rows : []);
    } catch (err) {
      addToast(err.message || "Failed to load reset history", "error");
    }
  };

  const copySecret = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      addToast("Copy failed — select the password manually", "warning");
    }
  };

  const copyAllSecrets = async () => {
    try {
      const text = (bulkSecrets || [])
      .map((s) => `${s.name} <${s.email}>: password=${s.tempPassword || "-"} recovery=${s.recoveryCode || "-"}`)
      .join("\n");
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      addToast("Copy failed", "warning");
    }
  };

  // ---------------- Recovery code (self-service forgot password) ----------------
  const handleReissueRecovery = async (user) => {
    setReissuingId(user.id);
    try {
      const res = await AuthService.reissueRecoveryCode(user.id);
      setSecretModal({
        name: user.name,
        email: user.email,
        tempPassword: null,
        recoveryCode: res.recoveryCode,
        mustChangePassword: false,
      });
    } catch (err) {
      addToast(err.message || "Failed to issue recovery code", "error");
    } finally {
      setReissuingId(null);
    }
  };

  // ---------------- Activate / suspend ----------------
  const handleToggleStatus = async (user) => {
    const nextActive = user.active === false;
    try {
      await UserService.setUserStatus(user.id, nextActive);
      addToast(
        nextActive ? `${user.name} reactivated` : `${user.name} suspended — they can no longer sign in`,
        "success",
      );
      fetchUsers();
    } catch (err) {
      addToast(err.message || "Failed to update account status", "error");
    }
  };

  // ---------------- Delete (with trainer cascade) ----------------
  const handleDeleteClick = (user) => setDeleteModal(user);

  const handleConfirmDelete = async () => {
    if (!deleteModal) return;
    const user = deleteModal;
    setDeleting(true);
    try {
      if (user.role === "teacher") {
        setDeleteStep("Deleting batches...");
        await TrainerCascadeService.deleteBatchesByCreator(user.id).catch(() => {});
        setDeleteStep("Deleting allocations...");
        await TrainerCascadeService.deleteAllocationsByTrainer(user.id).catch(() => {});
        setDeleteStep("Deleting assessments & submissions...");
        await TrainerCascadeService.deleteAssessmentsByCreator(user.id).catch(() => {});
        setDeleteStep("Deleting events...");
        await TrainerCascadeService.deleteEventsByCreator(user.id).catch(() => {});
      }
      setDeleteStep("Deleting user...");
      await UserService.deleteUser(user.id);
      addToast(`${user.name} has been deleted successfully`, "success");
      setDeleteModal(null);
      fetchUsers();
    } catch (err) {
      addToast(`Failed to delete ${user.name}: ${err.message}`, "error");
    } finally {
      setDeleting(false);
      setDeleteStep("");
    }
  };

  // ---------------- Badges ----------------
  const getRoleBadge = (role) => {
    const r = String(role || "").toLowerCase();
    if (r === "admin") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#84117C]/10 text-[#84117C] dark:bg-[#84117C]/20 dark:text-[#FFACE8] border border-[#84117C]/20">
          <Layers className="w-3 h-3" />
          Admin
        </span>
      );
    }
    if (r === "teacher") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#6C1D5F]/10 text-[#6C1D5F] dark:bg-[#84117C]/20 dark:text-[#B8AFCF] border border-[#6C1D5F]/20">
          <GraduationCap className="w-3 h-3" />
          Trainer
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#01AC9F]/10 text-[#01AC9F] dark:bg-[#01AC9F]/20 border border-[#01AC9F]/20">
        <Users className="w-3 h-3" />
        Student
      </span>
    );
  };

  const getStatusBadge = (user) =>
    user.active === false ? (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
        <UserX className="w-3 h-3" />
        Suspended
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
        <UserCheck className="w-3 h-3" />
        Active
      </span>
    );

  const getInitials = (name) => {
    if (!name) return "??";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#6C1D5F] via-[#84117C] to-[#01AC9F] p-6 sm:p-8 text-white shadow-lg">
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-10 w-40 h-40 bg-black/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">User Management</h1>
          <p className="mt-2 text-white/95 text-sm sm:text-base font-medium leading-relaxed">
            Admin-only account lifecycle: create, edit, reset passwords, reissue recovery codes,
            suspend and delete. Temporary passwords and recovery codes are shown exactly once —
            Admin accounts can self-reset with their recovery code; Student/Trainer resets are
            Admin-assisted. No public sign-up.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          icon={Users}
          label="Total Users"
          value={users.length}
          bg="bg-[#6C1D5F]/10 dark:bg-[#84117C]/10"
          color="text-[#6C1D5F] dark:text-[#84117C]"
          description={`${adminCount} admins, ${trainerCount} trainers, ${studentCount} students`}
        />
        <KpiCard
          icon={GraduationCap}
          label="Trainers"
          value={trainerCount}
          bg="bg-[#FF6200]/10"
          color="text-[#FF6200]"
          description="Trainer portal accounts"
        />
        <KpiCard
          icon={ShieldCheck}
          label="Students"
          value={studentCount}
          bg="bg-[#01AC9F]/10"
          color="text-[#01AC9F]"
          description="Student portal accounts"
        />
        <KpiCard
          icon={UserX}
          label="Suspended"
          value={suspendedCount}
          bg="bg-red-500/10"
          color="text-red-500"
          description="Blocked from signing in"
        />
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-4 shadow-sm flex flex-col lg:flex-row gap-3 items-center justify-between">
        <div className="flex flex-wrap gap-2">
          {["All", "Admins", "Trainers", "Students"].map((role) => (
            <button
              key={role}
              onClick={() => setRoleFilter(role)}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                roleFilter === role
                  ? "bg-[#6C1D5F] text-white shadow-md"
                  : "bg-gray-100 dark:bg-[#1a1a2e] text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-[#2e2e3e]"
              }`}
            >
              {role}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e] rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#6C1D5F] dark:text-white transition-all"
            />
          </div>
          <button
            onClick={openAudit}
            className="px-4 py-2.5 rounded-xl text-sm font-bold border border-gray-200 dark:border-[#2e2e3e] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#1a1a2e] transition-all flex items-center gap-2"
            title="Audit trail of admin password resets"
          >
            <History className="w-4 h-4" />
            Reset History
          </button>
          <button
            onClick={() => setBulkModal(true)}
            className="px-4 py-2.5 rounded-xl text-sm font-bold border border-gray-200 dark:border-[#2e2e3e] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#1a1a2e] transition-all flex items-center gap-2"
            title="Bulk import (Name, Email, Role, Department per line)"
          >
            <Users className="w-4 h-4" />
            Bulk
          </button>
          <button
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] shadow-md transition-all flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            Create New User
          </button>
        </div>
      </div>

      {/* User List */}
      <div className="bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center">
            <Loader2 className="w-8 h-8 text-[#6C1D5F] animate-spin mx-auto" />
            <p className="mt-3 text-sm text-gray-500 font-medium">Loading users...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center text-sm text-gray-400">No users found</div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-[#2e2e3e]">
            {filteredUsers.map((user) => (
              <motion.div
                key={user.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex items-center justify-between gap-3 p-4 sm:p-5 hover:bg-gray-50 dark:hover:bg-[#1a1a2e] transition-colors ${user.active === false ? "opacity-70" : ""}`}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <UserAvatar
                    name={user.name}
                    src={user.avatar}
                    className="w-11 h-11 rounded-xl bg-[#6C1D5F]/10 text-[#6C1D5F] dark:text-[#84117C] shrink-0 font-bold text-sm"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 dark:text-white text-[15px] truncate">
                      {user.name}
                      {user.id === currentUserId && (
                        <span className="ml-2 text-[10px] font-bold text-[#01AC9F] uppercase tracking-wider">(you)</span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate font-medium">
                      {user.email}
                      {user.department ? ` · ${user.department}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="hidden md:flex items-center gap-2">
                    {getRoleBadge(user.role)}
                    {getStatusBadge(user)}
                    {user.mustChangePassword && user.active !== false && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                        <ShieldAlert className="w-3 h-3" />
                        Set password
                      </span>
                    )}
                  </div>
                  <div className="flex md:hidden items-center">{getRoleBadge(user.role)}</div>
                  {/* Row actions */}
                  <div className="flex items-center gap-1 ml-2">
                    <button
                      onClick={() => openEdit(user)}
                      title="Edit account"
                      className="p-2 rounded-lg text-gray-400 hover:text-[#6C1D5F] hover:bg-[#6C1D5F]/10 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => openPassword(user)}
                      title="Set / reset password"
                      className="p-2 rounded-lg text-gray-400 hover:text-[#01AC9F] hover:bg-[#01AC9F]/10 transition-colors"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                    {String(user.role).toLowerCase() === "admin" && (
                      <button
                        onClick={() => handleReissueRecovery(user)}
                        disabled={reissuingId === user.id}
                        title="Reissue recovery code (Admin self-service password reset)"
                        className="p-2 rounded-lg text-gray-400 hover:text-[#84117C] hover:bg-[#84117C]/10 transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={`w-4 h-4 ${reissuingId === user.id ? "animate-spin" : ""}`} />
                      </button>
                    )}
                    {user.id !== currentUserId && (
                      <>
                        <button
                          onClick={() => handleToggleStatus(user)}
                          title={user.active === false ? "Reactivate account" : "Suspend account"}
                          className={`p-2 rounded-lg transition-colors ${user.active === false ? "text-emerald-500 hover:bg-emerald-500/10" : "text-gray-400 hover:text-amber-500 hover:bg-amber-500/10"}`}
                        >
                          {user.active === false ? <UserCheck className="w-4 h-4" /> : <UserX className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => handleDeleteClick(user)}
                          title="Delete account"
                          className="p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* ---------------- Create Modal ---------------- */}
      <AnimatePresence>
        {createModal && (
          <Modal title="Create New User" icon={UserPlus} onClose={() => setCreateModal(false)} wide>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className={labelCls}>Account Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: "teacher", label: "Trainer", icon: GraduationCap },
                    { value: "student", label: "Student", icon: Users },
                    { value: "admin", label: "Admin", icon: ShieldCheck },
                  ].map(({ value, label, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setCreateForm((f) => ({ ...f, role: value }))}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-bold border transition-all ${
                        createForm.role === value
                          ? "bg-[#6C1D5F] text-white border-[#6C1D5F] shadow-md"
                          : "bg-gray-50 dark:bg-[#1a1a2e] text-gray-600 dark:text-gray-300 border-gray-200 dark:border-[#2e2e3e]"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls}>Full Name</label>
                <input className={inputCls} value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Rahul Dravid" required />
              </div>
              <div>
                <label className={labelCls}>Institutional Email</label>
                <input className={inputCls} type="email" value={createForm.email} onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@xebia.com" required />
              </div>
              <div>
                <label className={labelCls}>Department</label>
                <input className={inputCls} value={createForm.department} onChange={(e) => setCreateForm((f) => ({ ...f, department: e.target.value }))} placeholder="e.g. Engineering" />
              </div>
              <div>
                <label className={labelCls}>Temporary Password (optional)</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      className={`${inputCls} pr-10`}
                      type={showCreatePassword ? "text" : "password"}
                      value={createForm.password}
                      onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                      placeholder="Leave empty to auto-generate (recommended)"
                      minLength={createForm.password ? 12 : undefined}
                    />
                    <button type="button" onClick={() => setShowCreatePassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                      {showCreatePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button type="button" onClick={() => setCreateForm((f) => ({ ...f, password: generatePassword() }))} title="Fill a generated password" className="px-3 py-2.5 rounded-xl border border-gray-200 dark:border-[#2e2e3e] text-gray-500 hover:text-[#6C1D5F] hover:border-[#6C1D5F] transition-all">
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-gray-400 font-medium">
                  Student/Trainer accounts receive a temporary password — at their next login they see an
                  <span className="font-bold">optional</span> change reminder (nothing is forced).
                  A generated password is shown to you exactly once — share it over a verified channel.
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setCreateModal(false)} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-[#1a1a2e] hover:bg-gray-200 dark:hover:bg-[#2e2e3e] transition-all">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  Create Account
                </button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- Edit Modal ---------------- */}
      <AnimatePresence>
        {editModal && (
          <Modal title={`Edit ${editModal.name}`} icon={Pencil} onClose={() => setEditModal(null)} wide>
            <form onSubmit={handleEdit} className="space-y-4">
              <div>
                <label className={labelCls}>Account Type (role)</label>
                <select className={inputCls} value={editForm.role} onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}>
                  <option value="student">Student</option>
                  <option value="teacher">Trainer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Full Name</label>
                <input className={inputCls} value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} required />
              </div>
              <div>
                <label className={labelCls}>Email</label>
                <input className={inputCls} type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} required />
              </div>
              <div>
                <label className={labelCls}>Department</label>
                <input className={inputCls} value={editForm.department} onChange={(e) => setEditForm((f) => ({ ...f, department: e.target.value }))} />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setEditModal(null)} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-[#1a1a2e] hover:bg-gray-200 dark:hover:bg-[#2e2e3e] transition-all">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- Set Password Modal ---------------- */}
      <AnimatePresence>
        {passwordModal && (
          <Modal title={`Reset password — ${passwordModal.name}`} icon={KeyRound} onClose={() => setPasswordModal(null)}>
            <form onSubmit={handleSetPassword} className="space-y-4">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[12px] font-semibold text-amber-700 dark:text-amber-400 leading-relaxed">
                  Identity verification required: confirm the requester's registered email/phone
                  before resetting. The reset signs out ALL of {passwordModal.name.split(" ")[0]}'s
                  active sessions — the generated password is shown to you only once (Admin
                  accounts also get a fresh recovery code).
                </p>
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={identityVerified}
                  onChange={(e) => setIdentityVerified(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-gray-300 text-[#6C1D5F] focus:ring-[#6C1D5F]"
                />
                <span className="text-[13px] font-semibold text-gray-700 dark:text-gray-300">
                  I have verified this user's identity (registered email / phone) with the Admin.
                </span>
              </label>
              <div>
                <label className={labelCls}>New temporary password (optional)</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      className={`${inputCls} pr-10`}
                      type={showPasswordValue ? "text" : "password"}
                      value={passwordValue}
                      onChange={(e) => setPasswordValue(e.target.value)}
                      placeholder="Leave empty to auto-generate (recommended)"
                      minLength={passwordValue ? 12 : undefined}
                    />
                    <button type="button" onClick={() => setShowPasswordValue((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                      {showPasswordValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button type="button" onClick={() => setPasswordValue(generatePassword())} title="Fill a generated password" className="px-3 py-2.5 rounded-xl border border-gray-200 dark:border-[#2e2e3e] text-gray-500 hover:text-[#6C1D5F] hover:border-[#6C1D5F] transition-all">
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-gray-400 font-medium">
                  BCrypt-hashed immediately. The user can change it any time from Settings —
                  Admin accounts also get a fresh recovery code (shown once; the old one stops
                  working) for self-service recovery.
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setPasswordModal(null)} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-[#1a1a2e] hover:bg-gray-200 dark:hover:bg-[#2e2e3e] transition-all">
                  Cancel
                </button>
                <button type="submit" disabled={saving || !identityVerified} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#01AC9F] hover:bg-[#01968a] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  Reset Password
                </button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- Bulk Modal ---------------- */}
      <AnimatePresence>
        {bulkModal && (
          <Modal title="Bulk Import Users" icon={Users} onClose={() => setBulkModal(false)} wide>
            <div className="space-y-4">
              <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                One user per line: <span className="font-bold">Name, Email, Role, Department</span> (role optional,
                defaults to student). Passwords are auto-generated — share them securely.
              </p>
              <textarea
                className={`${inputCls} h-40 font-mono text-xs`}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={"Rahul Dravid, rahul@xebia.com, student, Computer Science\nVirat Kohli, virat@xebia.com, teacher, Engineering"}
              />
              <div className="flex gap-3">
                <button onClick={() => setBulkModal(false)} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-[#1a1a2e] hover:bg-gray-200 dark:hover:bg-[#2e2e3e] transition-all">
                  Cancel
                </button>
                <button onClick={handleBulkCreate} disabled={saving} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Import Users
                </button>
              </div>
            </div>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- Delete Modal ---------------- */}
      <AnimatePresence>
        {deleteModal && (
          <Modal title={`Delete ${deleteModal.role === "teacher" ? "Trainer" : deleteModal.role === "admin" ? "Admin" : "Student"}`} icon={Trash2} onClose={() => !deleting && setDeleteModal(null)}>
            <div className="mb-5">
              <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-[#1a1a2e] rounded-xl mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#6C1D5F]/10 text-[#6C1D5F] dark:text-[#84117C] flex items-center justify-center font-bold text-sm">
                  {getInitials(deleteModal.name)}
                </div>
                <div>
                  <p className="font-bold text-gray-900 dark:text-white text-sm">{deleteModal.name}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">{deleteModal.email}</p>
                </div>
              </div>

              {deleteModal.role === "teacher" && (
                <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-xl p-3 mb-3">
                  <p className="text-xs font-bold text-red-700 dark:text-red-400 mb-2">
                    This will also permanently delete:
                  </p>
                  <div className="space-y-1.5">
                    {[
                      { icon: BookOpen, text: "All batches created by this trainer" },
                      { icon: Layers, text: "All trainer allocations" },
                      { icon: ClipboardCheck, text: "All assessments & submissions" },
                      { icon: CalendarDays, text: "All events created by this trainer" },
                    ].map(({ icon: Ico, text }) => (
                      <div key={text} className="flex items-center gap-2 text-[12px] text-red-600 dark:text-red-400 font-medium">
                        <Ico className="w-3.5 h-3.5 shrink-0" />
                        {text}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {deleteModal.role === "student" && (
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                  This will remove the student account. Any submissions or enrollments will remain
                  as historical records.
                </p>
              )}

              {deleting && (
                <div className="mb-4 flex items-center gap-2 p-3 bg-blue-50 dark:bg-blue-500/10 rounded-xl">
                  <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
                  <span className="text-sm font-medium text-blue-700 dark:text-blue-400">{deleteStep}</span>
                </div>
              )}

              <div className="flex gap-3">
                <button onClick={() => setDeleteModal(null)} disabled={deleting} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-[#1a1a2e] hover:bg-gray-200 dark:hover:bg-[#2e2e3e] transition-all disabled:opacity-50">
                  Cancel
                </button>
                <button onClick={handleConfirmDelete} disabled={deleting} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-red-500 hover:bg-red-600 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {deleting ? (
                    <><Loader2 className="w-4 h-4 animate-spin" />Deleting...</>
                  ) : (
                    <><Trash2 className="w-4 h-4" />Delete</>
                  )}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- One-time secrets: temp password + recovery code ---------------- */}
      <AnimatePresence>
        {secretModal && (
          <Modal
            title={
              secretModal.recoveryCode && !secretModal.tempPassword
                ? "Recovery code — shown once"
                : "Temporary password — shown once"
            }
            icon={KeyRound}
            onClose={() => setSecretModal(null)}
          >
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20">
                <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <p className="text-[12px] font-semibold text-red-700 dark:text-red-400 leading-relaxed">
                  Displayed <span className="font-black">ONLY once</span> — stored only as a hash,
                  never viewable again. Share it with <span className="font-bold">{secretModal.name}</span>{" "}
                  ({secretModal.email}) over a verified channel, then close this window.
                </p>
              </div>
              {secretModal.tempPassword && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                    Temporary password
                  </p>
                  <div className="flex items-center gap-2 p-3.5 rounded-xl bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e]">
                    <code className="flex-1 font-mono text-[15px] font-bold text-gray-900 dark:text-white break-all select-all">
                      {secretModal.tempPassword}
                    </code>
                    <button
                      type="button"
                      onClick={() => copySecret(secretModal.tempPassword)}
                      className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] transition-all flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copied ? "Copied!" : "Copy"}
                    </button>
                  </div>
                </div>
              )}
              {secretModal.recoveryCode && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                    Recovery code
                  </p>
                  <div className="flex items-center gap-2 p-3.5 rounded-xl bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e]">
                    <code className="flex-1 font-mono text-[15px] font-bold tracking-wider text-gray-900 dark:text-white break-all select-all">
                      {secretModal.recoveryCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => copySecret(secretModal.recoveryCode)}
                      className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-white bg-[#01AC9F] hover:bg-[#01968a] transition-all flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copied ? "Copied!" : "Copy"}
                    </button>
                  </div>
                  <p className="text-[11px] font-medium text-gray-400 leading-relaxed">
                    They can use it on the login page (Admin tab → Forgot Password) to set their own
                    password — no Admin needed. It stays valid until the next reset or reissue.
                  </p>
                </div>
              )}
              {secretModal.mustChangePassword && (
                <p className="text-[12px] font-semibold text-amber-600 dark:text-amber-400">
                  ℹ This is a temporary password — at their next login they'll see an OPTIONAL
                  reminder to change it (Settings → Security & Password). Nothing is forced.
                </p>
              )}
              <button
                type="button"
                onClick={() => setSecretModal(null)}
                className="w-full px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] transition-all"
              >
                Done — I have shared it securely
              </button>
            </div>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- Bulk import: one-time passwords ---------------- */}
      <AnimatePresence>
        {bulkSecrets && bulkSecrets.length > 0 && (
          <Modal title={`${bulkSecrets.length} accounts provisioned — secrets shown once`} icon={Users} onClose={() => setBulkSecrets(null)} wide>
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20">
                <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <p className="text-[12px] font-semibold text-red-700 dark:text-red-400 leading-relaxed">
                  These passwords and recovery codes are shown <span className="font-black">ONLY once</span>.
                  Copy them now — after closing, only a reset or reissue can replace them.
                </p>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {bulkSecrets.map((s) => (
                  <div key={s.email} className="p-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e]">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-bold text-gray-800 dark:text-white truncate">{s.name}</p>
                        <p className="text-[10px] text-gray-400 truncate">{s.email}</p>
                      </div>
                      {s.tempPassword && (
                        <>
                          <code className="font-mono text-[12px] font-bold text-gray-900 dark:text-white select-all shrink-0">{s.tempPassword}</code>
                          <button type="button" onClick={() => copySecret(s.tempPassword)} className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-[#6C1D5F] hover:bg-[#6C1D5F]/10 transition-colors">
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                    {s.recoveryCode && (
                      <div className="mt-1.5 flex items-center gap-2 border-t border-gray-100 dark:border-[#2e2e3e] pt-1.5">
                        <span className="text-[9px] font-black uppercase tracking-wider text-gray-400 shrink-0">Recovery</span>
                        <code className="flex-1 font-mono text-[11px] font-bold tracking-wider text-gray-700 dark:text-gray-200 select-all truncate">{s.recoveryCode}</code>
                        <button type="button" onClick={() => copySecret(s.recoveryCode)} className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-[#01AC9F] hover:bg-[#01AC9F]/10 transition-colors">
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={copyAllSecrets} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold border border-gray-200 dark:border-[#2e2e3e] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#1a1a2e] transition-all flex items-center justify-center gap-2">
                  <Copy className="w-4 h-4" />
                  {copied ? "Copied all!" : "Copy all"}
                </button>
                <button type="button" onClick={() => setBulkSecrets(null)} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#6C1D5F] hover:bg-[#84117C] transition-all">
                  Done — shared securely
                </button>
              </div>
            </div>
          </Modal>
        )}
      </AnimatePresence>

      {/* ---------------- Reset audit trail ---------------- */}
      <AnimatePresence>
        {auditOpen && (
          <Modal title="Password reset history" icon={History} onClose={() => setAuditOpen(false)} wide>
            <div className="space-y-3">
              <p className="text-[12px] text-gray-500 dark:text-gray-400 font-medium">
                Admin resets, recovery-code reissues and self-service password recoveries are
                recorded here (last 50).
              </p>
              {auditRows.length === 0 ? (
                <div className="py-10 text-center text-sm text-gray-400">No password resets yet</div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-gray-100 dark:divide-[#2e2e3e] rounded-xl border border-gray-200 dark:border-[#2e2e3e]">
                  {auditRows.map((row) => (
                    <div key={row.id} className="flex items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-gray-800 dark:text-white truncate">
                          {row.targetEmail}
                          <span className="ml-2 text-[10px] font-black uppercase tracking-wider text-gray-400">{row.targetRole}</span>
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                          {row.type === "self-recovery"
                            ? "self-service recovery (recovery code)"
                            : row.type === "recovery-reissue"
                              ? `recovery code reissued by ${row.adminEmail || row.adminId || "Admin"}`
                              : `reset by ${row.adminEmail || row.adminId || "Admin"}`}
                        </p>
                      </div>
                      <p className="text-[11px] text-gray-400 font-semibold shrink-0">
                        {row.createdAt ? new Date(row.createdAt).toLocaleString() : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}