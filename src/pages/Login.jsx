import React, { useState, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useLMS } from "../context/LMSContext";
import { AuthService } from "../services/api";
import { toast } from "../components/Toast";
import {
  ShieldCheck,
  GraduationCap,
  ArrowRight,
  Sparkles,
  Moon,
  Sun,
  Layers,
  Mail,
  Phone,
  MessageCircle,
  KeyRound,
  X,
  Eye,
  EyeOff,
  Check,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { DEFAULT_TEACHERS, DEFAULT_STUDENTS } from "../lib/mock-data/seed-data";
import { getFirstNameInitial } from "../lib/avatar-utils";

// The support mail row must ALWAYS render in the Student/Trainer forgot
// popup (user rule: "mail wala rakho") — this fallback keeps it visible even
// before the public support-contact endpoint resolves or if it is unreachable.
const DEFAULT_SUPPORT_CONTACT = {
  supportEmail: "admin@xebia.com",
  supportPhone: null,
  supportWhatsapp: null,
  note: "Accounts are created and managed by the Admin. For a password reset, contact the Admin on the details below — they will verify your identity before resetting.",
};

// Quick-access avatar bubble: a clean role-tinted initials circle is the
// placeholder image (no external dummy photos — seeded accounts have no real
// pictures, and random stock faces matched nobody). Zero network dependency,
// so cards render identically online, offline and inside sandboxed previews.
const AVATAR_TONES = {
  trainer: "from-[#84117C] to-[#6C1D5F]",
  student: "from-[#01AC9F] to-[#01786E]",
  admin: "from-[#84117C] to-[#6C1D5F]",
};

const AvatarBubble = ({ name, tone = "trainer" }) => {
  const initials =
    String(name || "")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "A";
  return (
    <div
      className={`w-8 h-8 rounded-full shadow-sm shrink-0 bg-gradient-to-br ${AVATAR_TONES[tone]} flex items-center justify-center text-white font-bold text-[10px]`}
    >
      {initials}
    </div>
  );
};

export const Login = () => {
  const { login, teachers, students, theme, toggleTheme } = useLMS();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("teacher");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Quick Access cards come from the PUBLIC demo-accounts endpoint (safe
  // fields only) — workspace data is auth-gated and unavailable pre-login.
  const [demoAccounts, setDemoAccounts] = useState([]);
  // Forgot Password: admin-assisted reset (no OTP/SMS) — the modal shows the
  // Admin-configured support contact (email/phone/WhatsApp).
  const [showForgot, setShowForgot] = useState(false);
  const [supportContact, setSupportContact] = useState(DEFAULT_SUPPORT_CONTACT);
  // Show/hide toggle for the password field.
  const [showPassword, setShowPassword] = useState(false);
  // Forgot Password — the ADMIN tab gets the DIRECT self-service recovery-code
  // flow (verify -> set -> done, no contact-admin detour); Student/Trainer tabs
  // get one simple view: "to reset your password, contact your Admin" + details.
  const [forgotStep, setForgotStep] = useState("verify");
  const [recEmail, setRecEmail] = useState("");
  const [recCode, setRecCode] = useState("");
  const [recToken, setRecToken] = useState("");
  const [recPw, setRecPw] = useState("");
  const [recPw2, setRecPw2] = useState("");
  const [recShowPw, setRecShowPw] = useState(false);
  const [recBusy, setRecBusy] = useState(false);
  const [recError, setRecError] = useState("");
  const navigate = useNavigate();

  // Close the Forgot-Password modal with Escape (accessibility).
  useEffect(() => {
    if (!showForgot) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") closeForgot();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showForgot]);

  useEffect(() => {
    let alive = true;
    AuthService.getDemoAccounts()
      .then((list) => {
        if (alive && Array.isArray(list)) setDemoAccounts(list);
      })
      .catch(() => {
        if (alive) setDemoAccounts([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const openForgotPassword = () => {
    setRecEmail(email); // prefill with whatever was typed in the login form
    // Admin tab -> self-service recovery-code flow; Student/Trainer -> contact admin.
    setForgotStep(role === "admin" ? "verify" : "contact");
    setShowForgot(true);
    AuthService.getSupportContact()
      .then((contact) => setSupportContact(contact))
      .catch(() => setSupportContact(DEFAULT_SUPPORT_CONTACT)); // mail row stays visible
  };

  const closeForgot = () => {
    setShowForgot(false);
    setRecCode("");
    setRecToken("");
    setRecPw("");
    setRecPw2("");
    setRecShowPw(false);
    setRecError("");
  };

  // Recovery codes are typed as XXXXX-XXXXX-XXXXX; the dashes are added here.
  const handleCodeInput = (value) => {
    const raw = String(value).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
    const groups = raw.match(/.{1,5}/g) || [];
    setRecCode(groups.join("-"));
  };

  const handleVerifyRecovery = async (e) => {
    e.preventDefault();
    if (!recEmail || recCode.replace(/-/g, "").length < 15) {
      setRecError("Enter your email and the full 15-character recovery code.");
      return;
    }
    setRecBusy(true);
    setRecError("");
    try {
      const res = await AuthService.verifyRecovery(recEmail.trim(), recCode);
      setRecToken(res.resetToken);
      setForgotStep("set");
    } catch (err) {
      setRecError(err?.message || "Verification failed — try again.");
    } finally {
      setRecBusy(false);
    }
  };

  const recChecks = {
    length: recPw.length >= 12 && recPw.length <= 72,
    upper: /[A-Z]/.test(recPw),
    lower: /[a-z]/.test(recPw),
    digit: /\d/.test(recPw),
    symbol: /[^A-Za-z0-9]/.test(recPw),
  };
  const recScore = Object.values(recChecks).filter(Boolean).length;

  const handleResetWithRecovery = async (e) => {
    e.preventDefault();
    // Backend policy: 12-72 characters only — complexity is a SUGGESTION
    // (the checklist below), never a requirement. Keep frontend and backend
    // in lockstep or valid passwords get blocked here.
    if (recPw.length < 12 || recPw.length > 72) {
      setRecError("Your new password must be between 12 and 72 characters.");
      return;
    }
    if (recPw !== recPw2) {
      setRecError("Passwords do not match.");
      return;
    }
    setRecBusy(true);
    setRecError("");
    try {
      await AuthService.resetWithRecovery(recToken, recPw);
      setForgotStep("done");
    } catch (err) {
      setRecError(err?.message || "Reset failed — try again.");
    } finally {
      setRecBusy(false);
    }
  };

  const finishRecovery = () => {
    if (forgotStep === "done" && recEmail) setEmail(recEmail.trim());
    closeForgot();
  };

  // Shared sign-in runner — used by the form submit AND the Quick Access
  // one-click cards (direct login). Identical behaviour for both paths.
  const runLogin = async (mail, pass, portalRole) => {
    setIsSubmitting(true);
    try {
      // The selected portal tab is validated server-side against the account.
      const user = await login(mail, pass, portalRole);
      // Temporary-password / recovery logins are NOT forced anywhere — the
      // portal shows the one-shot PostLoginPasswordPopup (optional change
      // form); the password can also be changed any time from Settings ->
      // Security & Password.
      toast.add("Login successful. Welcome.", "success");
      const actualRole = String(user.role).toLowerCase();
      navigate({
        to:
          actualRole === "admin" ? "/admin" : actualRole === "teacher" ? "/trainer" : "/student",
      });
    } catch (error) {
      toast.add(error?.message || "Invalid email or password", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      toast.add("Enter email and password.", "warning");
      return;
    }
    await runLogin(email, password, role);
  };

  // One-click demo sign-in (DIRECT login): the Quick Access card switches the
  // portal tab, fills the seeded credentials and signs straight in. Cards
  // without a demo password still just auto-fill so the user can type it.
  const handleQuickLogin = (account) => {
    if (isSubmitting) return;
    const portalRole =
      account.role === "teacher" || account.role === "trainer"
        ? "teacher"
        : account.role === "admin"
          ? "admin"
          : "student";
    setEmail(account.email);
    setRole(portalRole);
    setPassword(account.demoPassword || "");
    if (!account.demoPassword) {
      toast.add(`${account.name} selected — enter its password to continue.`, "warning");
      return;
    }
    runLogin(account.email, account.demoPassword, portalRole);
  };

  // Prefer the public demo-accounts endpoint; fall back to the locally cached
  // portal lists (empty pre-login when quick access is disabled).
  const demoTeachers = (demoAccounts.length
    ? demoAccounts.filter((a) => a.role === "teacher" || a.role === "trainer")
    : teachers
  ).slice(0, 3);
  const demoStudents = (demoAccounts.length
    ? demoAccounts.filter((a) => a.role === "student")
    : students
  ).slice(0, 3);
  const demoAdmins = demoAccounts.filter((a) => a.role === "admin");

  return (
    <div
      className={`min-h-screen w-full relative overflow-hidden transition-colors duration-500 ${theme === "dark" ? "dark bg-[#0a0510]" : "bg-[#f8f9fb]"}`}
    >
      {/* Static ambient background glow — the old infinite framer-motion
          rotations (plus the spinning border) repainted huge blurred layers
          every frame and slowed the page down; now fully static. */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div
          className="absolute -top-[20%] -left-[10%] w-[50vw] h-[50vw] rounded-full bg-gradient-to-br from-[#6C1D5F]/20 to-[#84117C]/30 dark:from-[#6C1D5F]/30 dark:to-primary blur-[100px]"
        />
        <div
          className="absolute -bottom-[20%] -right-[10%] w-[60vw] h-[60vw] rounded-full bg-gradient-to-tl from-[#01AC9F]/20 to-accent-2/20 dark:from-[#01AC9F]/20 dark:to-accent-2 blur-[120px]"
        />
      </div>

      {/* Theme Toggle - Fixed Visibility */}
      <motion.button
        whileHover={{ scale: 1.1, rotate: 15 }}
        whileTap={{ scale: 0.9 }}
        onClick={toggleTheme}
        className="absolute top-6 right-6 z-50 p-3.5 rounded-full bg-white/40 dark:bg-black/40 hover:bg-white/60 dark:hover:bg-black/60 text-neutral-800 dark:text-primary shadow-xl backdrop-blur-xl border border-white/50 dark:border-white/10 transition-colors cursor-pointer"
        title="Toggle Theme"
      >
        <AnimatePresence mode="wait">
          {theme === "dark" ? (
            <motion.div
              key="sun"
              initial={{ opacity: 0, rotate: -90 }}
              animate={{ opacity: 1, rotate: 0 }}
              exit={{ opacity: 0, rotate: 90 }}
            >
              <Sun className="w-5 h-5 text-destructive" />
            </motion.div>
          ) : (
            <motion.div
              key="moon"
              initial={{ opacity: 0, rotate: -90 }}
              animate={{ opacity: 1, rotate: 0 }}
              exit={{ opacity: 0, rotate: 90 }}
            >
              <Moon className="w-5 h-5 text-indigo-600" />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.button>

      <div className="container mx-auto min-h-screen flex items-center justify-center p-4 relative z-10 perspective-[1000px]">

        {/* Main Glassmorphism Card */}
        <motion.div
          initial={{ opacity: 0, y: 40, rotateX: 10 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.35, type: "spring", bounce: 0.3 }}
          className="w-full max-w-6xl flex flex-col md:flex-row bg-white/60 dark:bg-[#0d0815]/80 backdrop-blur-2xl rounded-[2.5rem] shadow-2xl dark:shadow-purple-900/20 border border-white/60 dark:border-[#6C1D5F]/20 overflow-hidden transform-gpu relative z-10"
        >
          {/* Branding Column with 3D Depth */}
          <div className="md:w-5/12 bg-gradient-to-br from-[#4A1E47] via-[#6C1D5F] to-[#84117C] text-white p-6 sm:p-8 md:p-10 relative overflow-hidden flex flex-col justify-between shadow-[inset_-20px_0_40px_rgba(0,0,0,0.1)] gap-8 md:gap-0">
            <div className="absolute top-0 right-0 w-96 h-96 bg-white/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-80 h-80 bg-[#01AC9F]/30 rounded-full blur-3xl -ml-20 -mb-20 pointer-events-none" />

            <motion.div
              initial={{ x: -10, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.05, duration: 0.25 }}
              className="flex items-center gap-3 relative z-10"
            >
              <img
                src="/logo-white.png"
                alt="Xebia"
                className="h-12 transform hover:scale-105 transition-transform"
              />
              <div>
                <h1 className="font-display font-extrabold text-2xl tracking-tight leading-none text-white drop-shadow-md">
                  Xebia LMS
                </h1>
              </div>
            </motion.div>

            <div className="relative z-10 flex flex-col justify-center flex-grow">
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.1 }}
              >
                <h2 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-display font-black leading-[1.1] tracking-tight drop-shadow-xl mt-4">
                  Evaluate. Learn. <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#01AC9F] to-[#01AC9F] dark:from-white dark:to-white">
                    Excel.
                  </span>
                </h2>
                <p className="text-purple-200 mt-4 max-w-sm leading-relaxed text-sm md:text-base font-medium">
                  Deliver secure, scalable, and intelligent assessments with automated grading,
                  real-time analytics, and seamless learning experiences—all from one enterprise
                  platform.
                </p>
              </motion.div>
            </div>
          </div>

          {/* Login Interaction Column */}
          <div className="md:w-7/12 p-6 md:p-10 flex items-center justify-center relative">
            <div className="w-full max-w-lg space-y-6 relative z-10">
              <div className="text-center md:text-left">
                <h3 className="text-3xl md:text-4xl font-display font-black text-neutral-900 dark:text-white tracking-tight">
                  Welcome Back
                </h3>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-2 font-medium">
                  Select your portal and enter your credentials to continue.
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-5">
                {/* Role Switcher */}
                <div className="grid grid-cols-3 gap-2 p-1.5 bg-neutral-200/50 dark:bg-[#1a1020]/60 backdrop-blur-md rounded-2xl border border-white/50 dark:border-[#6C1D5F]/30 shadow-inner">
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => setRole("teacher")}
                    className={`flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-extrabold transition-all duration-300 cursor-pointer relative overflow-hidden ${role === "teacher" ? "text-[#6C1D5F] dark:text-[#D4A0D0] shadow-md ring-1 ring-neutral-300 dark:ring-[#6C1D5F]/50 bg-white dark:bg-[#2a1a2e]" : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-white/40 dark:hover:bg-[#2a1a2e]/40"}`}
                  >
                    <ShieldCheck className="w-5 h-5 relative z-10" />
                    <span className="relative z-10 hidden sm:inline">Trainer</span>
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => setRole("student")}
                    className={`flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-extrabold transition-all duration-300 cursor-pointer relative overflow-hidden ${role === "student" ? "text-[#01AC9F] dark:text-[#5EDED4] shadow-md ring-1 ring-neutral-300 dark:ring-[#01AC9F]/50 bg-white dark:bg-[#1a2a28]" : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-white/40 dark:hover:bg-[#1a2a28]/40"}`}
                  >
                    <GraduationCap className="w-5 h-5 relative z-10" />
                    <span className="relative z-10 hidden sm:inline">Student</span>
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => setRole("admin")}
                    className={`flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-extrabold transition-all duration-300 cursor-pointer relative overflow-hidden ${role === "admin" ? "text-[#84117C] dark:text-[#FFACE8] shadow-md ring-1 ring-neutral-300 dark:ring-[#84117C]/50 bg-white dark:bg-[#2a1a30]" : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-white/40 dark:hover:bg-[#2a1a30]/40"}`}
                  >
                    <Layers className="w-5 h-5 relative z-10" />
                    <span className="relative z-10 hidden sm:inline">Admin</span>
                  </motion.button>
                </div>

                {/* Email Input */}
                <div className="space-y-2">
                  <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-200 ml-1">
                    Institutional Email
                  </label>
                  <div className="relative group">
                    <input
                      type="email"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        role === "teacher"
                          ? "trainer.name@xebia.com"
                          : role === "admin"
                            ? "admin@xebia.com"
                            : "student.name@xebia.com"
                      }
                      className="w-full px-5 py-4 bg-white/70 dark:bg-[#1a1020]/50 backdrop-blur-md border border-neutral-300/80 dark:border-[#6C1D5F]/30 rounded-xl text-base focus:outline-none focus:ring-4 focus:ring-[#6C1D5F]/20 dark:focus:ring-[#84117C]/30 focus:border-[#6C1D5F] dark:focus:border-[#84117C] dark:text-white transition-all shadow-sm placeholder:text-neutral-400 dark:placeholder:text-neutral-500 font-medium"
                    />
                  </div>
                </div>

                {/* Password Input */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between ml-1">
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-bold text-neutral-700 dark:text-neutral-200"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={openForgotPassword}
                      className="text-xs font-bold text-[#6C1D5F] dark:text-[#D4A0D0] hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                      className="w-full px-5 pr-14 py-4 bg-white/70 dark:bg-[#1a1020]/50 backdrop-blur-md border border-neutral-300/80 dark:border-[#6C1D5F]/30 rounded-xl text-base focus:outline-none focus:ring-4 focus:ring-[#6C1D5F]/20 dark:focus:ring-[#84117C]/30 focus:border-[#6C1D5F] dark:focus:border-[#84117C] dark:text-white transition-all shadow-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      title={showPassword ? "Hide password" : "Show password"}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-4 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-neutral-400 hover:text-[#6C1D5F] dark:hover:text-[#D4A0D0] hover:bg-neutral-100/60 dark:hover:bg-[#2a1a2e]/60 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 px-6 bg-gradient-to-r from-[#6C1D5F] to-[#84117C] text-white rounded-xl text-sm font-black uppercase tracking-wide transition-all shadow-[0_8px_30px_rgb(108,29,95,0.3)] flex items-center justify-center gap-2 cursor-pointer overflow-hidden relative group"
                >
                  <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out" />
                  <span className="relative z-10">
                    {isSubmitting ? "Signing in…" : "Access Portal"}
                  </span>
                  <ArrowRight className="w-5 h-5 relative z-10 group-hover:translate-x-1.5 transition-transform" />
                </motion.button>
              </form>

              {/* Demo Accounts Slider */}
              <div className="pt-6 space-y-3">
                <h4 className="text-[10px] font-black text-neutral-400 dark:text-neutral-400 flex items-center gap-3 uppercase tracking-[0.2em]">
                  <div className="h-px bg-neutral-300 dark:bg-[#6C1D5F]/40 flex-1"></div>
                  Quick Access
                  <div className="h-px bg-neutral-300 dark:bg-[#6C1D5F]/40 flex-1"></div>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Teachers Column */}
                  <div className="space-y-2">
                    <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-extrabold uppercase tracking-wider ml-1">
                      Trainers
                    </p>
                    {demoTeachers.map((t, idx) => (
                      <motion.button
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.15 + idx * 0.05 }}
                        key={t.email || t.id}
                        type="button"
                        onClick={() => handleQuickLogin({ ...t, role: t.role || "teacher" })}
                        className="w-full text-left p-2.5 rounded-2xl bg-white/50 dark:bg-[#2a1a2e]/60 backdrop-blur-sm border border-white/60 dark:border-[#6C1D5F]/30 hover:bg-white dark:hover:bg-[#3a2240] hover:border-[#6C1D5F] dark:hover:border-[#84117C] hover:shadow-md transition-all duration-300 text-xs cursor-pointer flex items-center gap-3 group"
                      >
                        <AvatarBubble name={t.name} tone="trainer" />
                        <div className="truncate flex-1">
                          <p className="font-extrabold text-neutral-800 dark:text-white truncate group-hover:text-[#6C1D5F] dark:group-hover:text-[#D4A0D0] transition-colors">
                            {t.name.split(" ")[0]}
                          </p>
                          <p className="text-[10px] text-neutral-500 dark:text-[#b0a0b0] truncate font-medium">
                            Trainer
                          </p>
                        </div>
                      </motion.button>
                    ))}
                    {demoTeachers.length === 0 && (
                      <p className="text-[10px] text-neutral-400 font-medium px-1">
                        Sign-ups are admin-managed
                      </p>
                    )}
                  </div>

                  {/* Students Column */}
                  <div className="space-y-2">
                    <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-extrabold uppercase tracking-wider ml-1">
                      Students
                    </p>
                    {demoStudents.map((s, idx) => (
                      <motion.button
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.15 + idx * 0.05 }}
                        key={s.email || s.id}
                        type="button"
                        onClick={() => handleQuickLogin({ ...s, role: "student" })}
                        className="w-full text-left p-2.5 rounded-2xl bg-white/50 dark:bg-[#1a2a28]/60 backdrop-blur-sm border border-white/60 dark:border-[#01AC9F]/30 hover:bg-white dark:hover:bg-[#1e3532] hover:border-[#01AC9F] dark:hover:border-[#01AC9F] hover:shadow-md transition-all duration-300 text-xs cursor-pointer flex items-center gap-3 group"
                      >
                        <AvatarBubble name={s.name} tone="student" />
                        <div className="truncate flex-1">
                          <p className="font-extrabold text-neutral-800 dark:text-white truncate group-hover:text-[#01AC9F] dark:group-hover:text-[#5EDED4] transition-colors">
                            {s.name.split(" ")[0]}
                          </p>
                          <p className="text-[10px] text-neutral-500 dark:text-[#a0c0bc] truncate font-medium">
                            Student
                          </p>
                        </div>
                      </motion.button>
                    ))}
                  </div>

                  {/* Admins Column */}
                  <div className="space-y-2">
                    <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-extrabold uppercase tracking-wider ml-1">
                      Admins
                    </p>
                    {(demoAdmins.length ? demoAdmins : [{ name: "Admin", email: "admin@xebia.com", role: "admin" }]).map((a) => (
                      <motion.button
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.25 }}
                        key={a.email || a.name}
                        type="button"
                        onClick={() => handleQuickLogin(a)}
                        className="w-full text-left p-2.5 rounded-2xl bg-white/50 dark:bg-[#2a1a30]/60 backdrop-blur-sm border border-white/60 dark:border-[#84117C]/30 hover:bg-white dark:hover:bg-[#3a2240] hover:border-[#84117C] dark:hover:border-[#FFACE8] hover:shadow-md transition-all duration-300 text-xs cursor-pointer flex items-center gap-3 group"
                      >
                        <AvatarBubble name={a.name || "Admin"} tone="admin" />
                        <div className="truncate flex-1">
                          <p className="font-extrabold text-neutral-800 dark:text-white truncate group-hover:text-[#84117C] dark:group-hover:text-[#FFACE8] transition-colors">
                            {a.name || "Admin"}
                          </p>
                          <p className="text-[10px] text-neutral-500 dark:text-[#c0a0c0] truncate font-medium">
                            Administrator
                          </p>
                        </div>
                      </motion.button>
                    ))}
                  </div>
                </div>

                {/* No public sign-up: accounts are provisioned by Admins only */}
                <p className="text-[10px] text-neutral-400 dark:text-neutral-500 text-center font-medium leading-relaxed px-4">
                  Accounts are created by your administrator — there is no public sign-up.
                  Contact your Administrator for new Trainer or Student account access.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* ---------------- Forgot Password: admin-assisted reset (₹0) ---------------- */}
      <AnimatePresence>
        {showForgot && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
            onClick={closeForgot}
          >
            {/* Forgot-password popup (role-aware): ADMIN tab -> DIRECT recovery-
                code flow (verify -> set -> done). Student/Trainer tabs -> one
                simple contact-admin view. my-auto + max-h keeps it fully visible
                on short viewports. Esc / backdrop / X all close it. */}
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 18 }}
              transition={{ type: "spring", duration: 0.4, bounce: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md my-auto max-h-[92vh] overflow-y-auto bg-white dark:bg-[#15151f] rounded-[28px] ring-1 ring-black/5 dark:ring-white/10 shadow-[0_30px_90px_-20px_rgba(108,29,95,0.55)]"
              role="dialog"
              aria-modal="true"
              aria-label="Forgot your password"
            >
              {/* Gradient header band */}
              <div className="relative overflow-hidden rounded-t-[28px] bg-gradient-to-br from-[#6C1D5F] via-[#84117C] to-[#3f0d38] px-7 pb-5 pt-6">
                <div className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                <div className="pointer-events-none absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-[#01AC9F]/20 blur-2xl" />
                <button
                  type="button"
                  onClick={closeForgot}
                  aria-label="Close"
                  className="absolute right-4 top-4 cursor-pointer rounded-xl bg-white/10 p-2 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="relative flex items-center gap-3.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/15">
                    <KeyRound className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <h3 className="text-xl font-black leading-tight text-white">Forgot your password?</h3>
                  </div>
                </div>
              </div>

              <div className="px-7 pb-7 pt-5">
                {/* ADMIN tab — STEP 1: verify email + recovery code */}
                {role === "admin" && forgotStep === "verify" && (
                  <form onSubmit={handleVerifyRecovery} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-black uppercase tracking-wider text-neutral-400">
                        Email
                      </label>
                      <input
                        type="email"
                        value={recEmail}
                        onChange={(e) => setRecEmail(e.target.value)}
                        placeholder="admin@xebia.com"
                        autoComplete="username"
                        className="w-full rounded-xl border border-neutral-300/80 bg-white/70 px-4 py-3 text-sm font-medium text-neutral-900 shadow-sm transition-all placeholder:text-neutral-400 focus:border-[#6C1D5F] focus:outline-none focus:ring-4 focus:ring-[#6C1D5F]/15 dark:border-[#6C1D5F]/30 dark:bg-[#1a1020]/50 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-black uppercase tracking-wider text-neutral-400">
                        Recovery code
                      </label>
                      <input
                        value={recCode}
                        onChange={(e) => handleCodeInput(e.target.value)}
                        placeholder="XXXXX-XXXXX-XXXXX"
                        maxLength={17}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-xl border border-neutral-300/80 bg-white/70 px-4 py-3 text-center font-mono text-base font-bold uppercase tracking-[0.3em] text-neutral-900 shadow-sm transition-all placeholder:text-neutral-300 focus:border-[#84117C] focus:outline-none focus:ring-4 focus:ring-[#84117C]/15 dark:border-[#6C1D5F]/30 dark:bg-[#1a1020]/50 dark:text-white dark:placeholder:text-neutral-600"
                      />
                      <p className="mt-1.5 px-1 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                        Issued once by your Admin when the account was created or reset.
                      </p>
                    </div>
                    {recError && (
                      <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-400">
                        {recError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={recBusy}
                      className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#6C1D5F] to-[#84117C] py-3.5 text-sm font-black uppercase tracking-wide text-white shadow-lg shadow-[#6C1D5F]/25 transition-all hover:from-[#84117C] hover:to-[#9e1691] active:scale-[0.99] disabled:opacity-60"
                    >
                      {recBusy ? "Verifying…" : "Verify Code"}
                    </button>
                  </form>
                )}

                {/* ADMIN tab — STEP 2: set a new password (live strength checklist) */}
                {role === "admin" && forgotStep === "set" && (
                  <form onSubmit={handleResetWithRecovery} className="space-y-4">
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 dark:border-emerald-500/20 dark:bg-emerald-500/10">
                      <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                      <p className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Recovery code verified — choose your new password.
                      </p>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-black uppercase tracking-wider text-neutral-400">
                        New password
                      </label>
                      <div className="relative">
                        <input
                          type={recShowPw ? "text" : "password"}
                          value={recPw}
                          onChange={(e) => setRecPw(e.target.value)}
                          autoComplete="new-password"
                          className="w-full rounded-xl border border-neutral-300/80 bg-white/70 px-4 py-3 pr-12 text-sm font-medium text-neutral-900 shadow-sm transition-all focus:border-[#6C1D5F] focus:outline-none focus:ring-4 focus:ring-[#6C1D5F]/15 dark:border-[#6C1D5F]/30 dark:bg-[#1a1020]/50 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setRecShowPw((v) => !v)}
                          aria-label={recShowPw ? "Hide password" : "Show password"}
                          className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-neutral-400 transition-colors hover:text-[#6C1D5F] dark:hover:text-[#D4A0D0]"
                        >
                          {recShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="flex gap-1.5">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <div
                            key={i}
                            className={`h-1.5 flex-1 rounded-full transition-colors ${
                              i < recScore
                                ? recScore <= 2
                                  ? "bg-red-500"
                                  : recScore <= 4
                                    ? "bg-amber-500"
                                    : "bg-emerald-500"
                                : "bg-neutral-200 dark:bg-[#2e2e3e]"
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400 dark:text-neutral-500">
                        Required: 12&ndash;72 characters. The rest are suggestions for a stronger password.
                      </p>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                        {[
                          ["12–72 characters", recChecks.length],
                          ["Uppercase", recChecks.upper],
                          ["Lowercase", recChecks.lower],
                          ["Number", recChecks.digit],
                          ["Symbol", recChecks.symbol],
                        ].map(([label, ok]) => (
                          <p
                            key={label}
                            className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                              ok
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-neutral-400 dark:text-neutral-500"
                            }`}
                          >
                            <Check className={`h-3 w-3 ${ok ? "" : "opacity-25"}`} />
                            {label}
                          </p>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-black uppercase tracking-wider text-neutral-400">
                        Confirm password
                      </label>
                      <input
                        type={recShowPw ? "text" : "password"}
                        value={recPw2}
                        onChange={(e) => setRecPw2(e.target.value)}
                        autoComplete="new-password"
                        className="w-full rounded-xl border border-neutral-300/80 bg-white/70 px-4 py-3 text-sm font-medium text-neutral-900 shadow-sm transition-all focus:border-[#6C1D5F] focus:outline-none focus:ring-4 focus:ring-[#6C1D5F]/15 dark:border-[#6C1D5F]/30 dark:bg-[#1a1020]/50 dark:text-white"
                      />
                    </div>
                    {recError && (
                      <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-400">
                        {recError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={recBusy}
                      className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#6C1D5F] to-[#84117C] py-3.5 text-sm font-black uppercase tracking-wide text-white shadow-lg shadow-[#6C1D5F]/25 transition-all hover:from-[#84117C] hover:to-[#9e1691] active:scale-[0.99] disabled:opacity-60"
                    >
                      {recBusy ? "Updating…" : "Set New Password"}
                    </button>
                  </form>
                )}

                {/* ADMIN tab — STEP 3: done */}
                {role === "admin" && forgotStep === "done" && (
                  <div className="py-2 text-center">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 ring-1 ring-emerald-500/30">
                      <Check className="h-8 w-8 text-emerald-500" />
                    </div>
                    <h4 className="text-lg font-black text-neutral-900 dark:text-white">Password updated</h4>
                    <p className="mx-auto mt-1.5 max-w-xs text-[13px] font-medium leading-relaxed text-neutral-500 dark:text-neutral-400">
                      Sign in with your new password — all other sessions were signed out.
                    </p>
                    <button
                      type="button"
                      onClick={finishRecovery}
                      className="mt-5 w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#6C1D5F] to-[#84117C] py-3.5 text-sm font-black uppercase tracking-wide text-white shadow-lg shadow-[#6C1D5F]/25 transition-all hover:from-[#84117C] hover:to-[#9e1691] active:scale-[0.99]"
                    >
                      Back to Sign In
                    </button>
                  </div>
                )}

                {/* CONTACT ADMIN — Student/Trainer tabs: simple contact-admin view */}
                {forgotStep === "contact" && (
                  <>
                    <p className="mb-3 text-[13px] font-medium leading-relaxed text-neutral-500 dark:text-neutral-400">
                      To reset your password, please contact your Admin.
                    </p>

                {/* Support contact rows */}
                <div className="space-y-2.5">
                  {(supportContact?.supportEmail || supportContact?.supportPhone || supportContact?.supportWhatsapp) ? (
                    <>
                      {supportContact?.supportEmail && (
                        <a
                          href={`mailto:${supportContact.supportEmail}?subject=${encodeURIComponent("LMS password reset request")}`}
                          className="group flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-3 transition-all hover:border-[#6C1D5F] dark:border-[#2e2e3e] dark:bg-[#1a1a2e] dark:hover:border-[#84117C]"
                        >
                          <Mail className="h-4 w-4 text-[#6C1D5F] dark:text-[#D4A0D0]" />
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Email</p>
                            <p className="truncate text-sm font-bold text-neutral-800 group-hover:text-[#6C1D5F] dark:text-white dark:group-hover:text-[#D4A0D0]">
                              {supportContact.supportEmail}
                            </p>
                          </div>
                        </a>
                      )}
                      {supportContact?.supportPhone && (
                        <a
                          href={`tel:${supportContact.supportPhone}`}
                          className="group flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-3 transition-all hover:border-[#01AC9F] dark:border-[#2e2e3e] dark:bg-[#1a1a2e]"
                        >
                          <Phone className="h-4 w-4 text-[#01AC9F]" />
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Phone</p>
                            <p className="truncate text-sm font-bold text-neutral-800 dark:text-white">{supportContact.supportPhone}</p>
                          </div>
                        </a>
                      )}
                      {supportContact?.supportWhatsapp && (
                        <a
                          href={`https://wa.me/${String(supportContact.supportWhatsapp).replace(/[^\d]/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="group flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-3 transition-all hover:border-emerald-500 dark:border-[#2e2e3e] dark:bg-[#1a1a2e]"
                        >
                          <MessageCircle className="h-4 w-4 text-emerald-500" />
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">WhatsApp</p>
                            <p className="truncate text-sm font-bold text-neutral-800 dark:text-white">{supportContact.supportWhatsapp}</p>
                          </div>
                        </a>
                      )}
                    </>
                  ) : (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-500/20 dark:bg-amber-500/10">
                      <p className="text-[13px] font-semibold text-amber-700 dark:text-amber-400">
                        Contact your LMS Administrator directly for a password reset.
                      </p>
                    </div>
                  )}
                </div>

                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
