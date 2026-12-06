import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { KeyRound, ShieldCheck, Loader2 } from "lucide-react";
import { AuthService } from "@/services/api";
import { useLMS } from "@/context/LMSContext";
import { toast } from "@/components/Toast";

const MARKER = "lms_pw_popup";

/**
 * One-shot post-login popup.
 *
 * Triggered by LMSContext.login through a sessionStorage marker when the user
 * signs in with (a) a temporary password set by an Admin (mustChangePassword)
 * or (b) a password they just set through recovery-code self-service
 * (justRecovered). NOTHING is forced — the popup only offers an optional
 * change. "Not Now" dismisses it; while the flag persists the reminder
 * returns on every next login. The change itself also works any time from
 * Settings -> Security & Password.
 */
export function PostLoginPasswordPopup({ portalType = "student" }) {
  const navigate = useNavigate();
  const { logout } = useLMS();
  const [info, setInfo] = useState(null); // { temp, recovered } | null
  const [step, setStep] = useState("ask"); // "ask" | "form"
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = sessionStorage.getItem(MARKER);
    if (!raw) return;
    sessionStorage.removeItem(MARKER); // one-shot: exactly once per login
    try {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.temp || parsed.recovered)) setInfo(parsed);
    } catch {
      /* malformed marker — ignore */
    }
  }, []);

  if (!info) return null;

  const temp = !!info.temp;
  const recovered = !temp && !!info.recovered;
  const isAdmin = portalType === "admin";

  const title = temp ? "Temporary Password in Use" : "Account Recovery Complete";
  const message = temp
    ? isAdmin
      ? "An administrator has reset your account password. You are currently signed in with a temporary password, and we recommend that you change it now. You may also change it at any time under Settings \u2192 Security & Password."
      : "Your account was issued a temporary password by your administrator. For security, we recommend that you change it now. You may also change it at any time under Settings \u2192 Security & Password."
    : "Your account was recovered successfully using your recovery code, and your new password is now active. For continued security, you may change this password again at any time under Settings \u2192 Security & Password.";

  const close = () => {
    setInfo(null);
    setStep("ask");
    setCurrent("");
    setNext("");
    setConfirm("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (next.length < 12 || next.length > 72) {
      toast.add("Your new password must be between 12 and 72 characters.", "warning");
      return;
    }
    if (next !== confirm) {
      toast.add("The password confirmation does not match.", "warning");
      return;
    }
    if (next === current) {
      toast.add(
        temp
          ? "Your new password must differ from your temporary password."
          : "Your new password must differ from your current password.",
        "warning",
      );
      return;
    }
    setSaving(true);
    try {
      // Clears mustChangePassword server-side and bumps tokenVersion, so this
      // session ends — the user signs in with the new password (same pattern
      // as the Settings tab and the /change-password page).
      await AuthService.changePassword(current, next);
      toast.add(
        "Password updated successfully. Please sign in with your new password.",
        "success",
      );
      close();
      logout();
      navigate({ to: "/" });
    } catch (error) {
      toast.add(error?.message || "We could not update your password. Please try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-[#84117C] focus:ring-2 focus:ring-[#84117C]/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";
  const labelCls =
    "mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
  const ghostBtnCls =
    "rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-bold text-zinc-600 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800";
  const primaryBtnCls =
    "rounded-xl bg-[#84117C] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#6C1D5F] disabled:opacity-60";

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        {/* Header band — same brand gradient as the auth dialogs */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#6C1D5F] via-[#84117C] to-[#3f0d38] px-6 pb-5 pt-5">
          <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white">
              {temp ? <KeyRound className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </span>
            <h2 className="text-lg font-extrabold text-white">{title}</h2>
          </div>
        </div>

        <div className="px-6 py-5">
          {step === "ask" ? (
            <>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">{message}</p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={close} className={ghostBtnCls}>
                  {recovered ? "Continue" : "Not Now"}
                </button>
                <button type="button" onClick={() => setStep("form")} className={primaryBtnCls}>
                  Change Password
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-3.5">
              <div>
                <label className={labelCls}>
                  {temp ? "Temporary Password" : "Current Password"}
                </label>
                <input
                  type="password"
                  className={inputCls}
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              <div>
                <label className={labelCls}>New Password</label>
                <input
                  type="password"
                  className={inputCls}
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <p className="mt-1 text-[11px] text-zinc-400">
                  Minimum 12 characters, maximum 72.
                </p>
              </div>
              <div>
                <label className={labelCls}>Confirm New Password</label>
                <input
                  type="password"
                  className={inputCls}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setStep("ask")} className={ghostBtnCls}>
                  Back
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`inline-flex items-center justify-center gap-2 ${primaryBtnCls}`}
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {saving ? "Updating…" : "Update Password"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}