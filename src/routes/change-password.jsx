import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthService, getActiveToken } from "@/services/api";
import { useLMS } from "@/context/LMSContext";
import { toast } from "@/components/Toast";
import { ShieldAlert, LogOut } from "lucide-react";

export const Route = createFileRoute("/change-password")({ component: ChangePasswordPage });

function ChangePasswordPage() {
  const { currentUser, logout } = useLMS();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  // Legacy forced first-login mode: no longer triggered automatically (a
  // temporary password no longer gates the portal), but kept working for
  // direct access when the legacy lms_mcp flag is set.
  const forced =
    typeof window !== "undefined" && localStorage.getItem("lms_mcp") === "1";

  useEffect(() => {
    if (!getActiveToken() || !currentUser) navigate({ to: "/" });
  }, [currentUser, navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (newPassword.length < 12 || newPassword.length > 72) {
      toast.add("Your new password must be 12–72 characters.", "warning");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.add("The new passwords do not match.", "warning");
      return;
    }
    if (newPassword === currentPassword) {
      toast.add("The new password must differ from the temporary password.", "warning");
      return;
    }

    setSaving(true);
    try {
      // Clears mustChangePassword server-side AND bumps tokenVersion, so all
      // previously issued sessions (including this temporary one) die.
      await AuthService.changePassword(currentPassword, newPassword);
      logout();
      toast.add(
        forced
          ? "Password set successfully. Sign in with your new password to open your portal."
          : "Password changed. Sign in with your new password.",
        "success",
      );
      navigate({ to: "/" });
    } catch (error) {
      toast.add(error?.message || "Could not change password.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (typeof window === "undefined" || !currentUser || !getActiveToken()) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f8f9fb] dark:bg-[#0a0510] p-4">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#15151f] border border-gray-200 dark:border-[#2e2e3e] p-7 shadow-xl text-center space-y-4">
          <h1 className="text-xl font-bold text-neutral-900 dark:text-white">Sign in required</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            You must be signed in to change your password. Redirecting to login...
          </p>
          <button
            type="button"
            onClick={() => navigate({ to: "/" })}
            className="px-4 py-2 rounded-xl bg-[#6C1D5F] text-white text-sm font-semibold"
          >
            Go to Login
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f8f9fb] dark:bg-[#0a0510] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-5 rounded-2xl bg-white dark:bg-[#15151f] border border-gray-200 dark:border-[#2e2e3e] p-7 shadow-xl"
      >
        {forced && (
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[13px] font-semibold text-amber-700 dark:text-amber-400 leading-relaxed">
              Your Admin issued a temporary password for this account. Set your own
              password below — the rest of the portal stays locked until you do.
            </p>
          </div>
        )}
        <div>
          <h1 className="text-2xl font-black text-neutral-900 dark:text-white">
            {forced ? "Set your new password" : "Change your password"}
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
            {forced
              ? "You are signed in with a temporary password. Choose a personal one (12–72 characters) — you'll be signed out and can sign in again with it."
              : "Voluntary password update from your account settings. You will be signed out and can sign in again with your new password. Your Admin can also reset it for you from the Admin console at any time."}
          </p>
        </div>
        <label className="block text-sm font-semibold text-neutral-700 dark:text-neutral-200">
          {forced ? "Temporary password" : "Current password"}
          <input
            className="mt-2 w-full rounded-xl border border-neutral-300 bg-transparent px-4 py-3 dark:border-neutral-700"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label className="block text-sm font-semibold text-neutral-700 dark:text-neutral-200">
          New password (12–72 characters)
          <input
            className="mt-2 w-full rounded-xl border border-neutral-300 bg-transparent px-4 py-3 dark:border-neutral-700"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </label>
        <label className="block text-sm font-semibold text-neutral-700 dark:text-neutral-200">
          Confirm new password
          <input
            className="mt-2 w-full rounded-xl border border-neutral-300 bg-transparent px-4 py-3 dark:border-neutral-700"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </label>
        <button
          disabled={saving}
          className="w-full rounded-xl bg-[#6C1D5F] px-4 py-3 font-bold text-white disabled:opacity-60"
          type="submit"
        >
          {saving ? "Updating…" : forced ? "Set password & continue" : "Update password"}
        </button>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate({ to: "/" });
          }}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-gray-200 dark:border-[#2e2e3e] px-4 py-2.5 text-sm font-bold text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-[#1a1a2e] transition-all"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </form>
    </main>
  );
}
