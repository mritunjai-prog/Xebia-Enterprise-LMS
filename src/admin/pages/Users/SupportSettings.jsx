import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LifeBuoy, Mail, Phone, MessageCircle, Save, Loader2, Eye } from "lucide-react";
import { AuthService, UserService } from "@/services/api";
import { useAppStore } from "@/admin/store/useAppStore";

const inputCls =
  "w-full px-4 py-2.5 bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e] rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#6C1D5F] dark:text-white transition-all";
const labelCls = "block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1.5";

/**
 * Admin-configurable support contact, shown publicly on the Login page's
 * "Forgot Password" screen. Password resets stay admin-assisted: the user
 * contacts the Admin here, identity is verified out-of-band, then the Admin
 * resets the password from Users → 🔑 (temp password shown once; the user may
 * change it any time — nothing is forced). Admin accounts additionally have
 * self-service recovery codes. ₹0 — no OTP/SMS/email service involved.
 */
export default function SupportSettings() {
  const { addToast } = useAppStore();
  const [form, setForm] = useState({ supportEmail: "", supportPhone: "", supportWhatsapp: "", note: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    AuthService.getSupportContact()
      .then((contact) => {
        if (!alive || !contact) return;
        setForm({
          supportEmail: contact.supportEmail || "",
          supportPhone: contact.supportPhone || "",
          supportWhatsapp: contact.supportWhatsapp || "",
          note: contact.note || "",
        });
      })
      .catch(() => addToast("Could not load support contact settings", "error"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (form.supportPhone && !/^[+\d][\d\s-]{6,19}$/.test(form.supportPhone)) {
      addToast("Phone number looks invalid", "warning");
      return;
    }
    setSaving(true);
    try {
      const saved = await UserService.updateSupportSettings({
        supportEmail: form.supportEmail.trim(),
        supportPhone: form.supportPhone.trim(),
        supportWhatsapp: form.supportWhatsapp.trim(),
        note: form.note.trim(),
      });
      setForm({
        supportEmail: saved?.supportEmail || form.supportEmail,
        supportPhone: saved?.supportPhone || "",
        supportWhatsapp: saved?.supportWhatsapp || "",
        note: saved?.note || "",
      });
      addToast("Support contact updated — the Login page now shows these details", "success");
    } catch (err) {
      addToast(err.message || "Failed to save support contact", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center">
        <Loader2 className="w-8 h-8 text-[#6C1D5F] animate-spin mx-auto" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 max-w-4xl">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#01AC9F] via-[#0e7490] to-[#6C1D5F] p-6 sm:p-8 text-white shadow-lg">
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-3">
            <LifeBuoy className="w-7 h-7" />
            Support Contact Settings
          </h1>
          <p className="mt-2 text-white/95 text-sm sm:text-base font-medium leading-relaxed">
            These details appear on the Login page's <span className="font-bold">Forgot Password</span> screen.
            Password resets are admin-assisted — the user verifies their identity with you, then you reset
            from Users → set password. No OTP, no SMS, no paid email service (₹0).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-3 bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-6 shadow-sm space-y-4">
          <div>
            <label className={labelCls}>Support Email</label>
            <input
              className={inputCls}
              type="email"
              value={form.supportEmail}
              onChange={(e) => setForm((f) => ({ ...f, supportEmail: e.target.value }))}
              placeholder="admin@xebia.com"
              required
            />
          </div>
          <div>
            <label className={labelCls}>Support Phone (optional)</label>
            <input
              className={inputCls}
              value={form.supportPhone}
              onChange={(e) => setForm((f) => ({ ...f, supportPhone: e.target.value }))}
              placeholder="+91 98765 43210"
            />
          </div>
          <div>
            <label className={labelCls}>WhatsApp Number (optional)</label>
            <input
              className={inputCls}
              value={form.supportWhatsapp}
              onChange={(e) => setForm((f) => ({ ...f, supportWhatsapp: e.target.value }))}
              placeholder="+91 98765 43210"
            />
            <p className="mt-1.5 text-[11px] text-gray-400 font-medium">
              Digits only is fine — the Login page builds the wa.me link automatically.
            </p>
          </div>
          <div>
            <label className={labelCls}>Note for users (optional)</label>
            <textarea
              className={`${inputCls} h-24 resize-none`}
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              placeholder="e.g. Share your registered email and full name — the Admin will verify your identity before resetting."
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full px-4 py-3 rounded-xl text-sm font-bold text-white bg-[#01AC9F] hover:bg-[#01968a] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Support Contact
          </button>
        </form>

        {/* Live preview of what users see on the Login page */}
        <div className="lg:col-span-2 bg-white dark:bg-[#15151f] rounded-2xl border border-gray-200 dark:border-[#2e2e3e] p-6 shadow-sm">
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] flex items-center gap-2 mb-4">
            <Eye className="w-3.5 h-3.5" /> Login page preview
          </p>
          <div className="space-y-2.5">
            {form.supportEmail && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e]">
                <Mail className="w-4 h-4 text-[#6C1D5F] dark:text-[#D4A0D0]" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase font-black tracking-wider text-gray-400">Email</p>
                  <p className="text-sm font-bold text-gray-800 dark:text-white truncate">{form.supportEmail}</p>
                </div>
              </div>
            )}
            {form.supportPhone && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e]">
                <Phone className="w-4 h-4 text-[#01AC9F]" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase font-black tracking-wider text-gray-400">Phone</p>
                  <p className="text-sm font-bold text-gray-800 dark:text-white truncate">{form.supportPhone}</p>
                </div>
              </div>
            )}
            {form.supportWhatsapp && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-gray-50 dark:bg-[#1a1a2e] border border-gray-200 dark:border-[#2e2e3e]">
                <MessageCircle className="w-4 h-4 text-emerald-500" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase font-black tracking-wider text-gray-400">WhatsApp</p>
                  <p className="text-sm font-bold text-gray-800 dark:text-white truncate">{form.supportWhatsapp}</p>
                </div>
              </div>
            )}
            {!form.supportEmail && !form.supportPhone && !form.supportWhatsapp && (
              <p className="text-xs text-gray-400 font-medium">Add at least one contact detail to preview.</p>
            )}
            {form.note && (
              <p className="text-[11px] text-gray-500 dark:text-gray-400 font-medium leading-relaxed px-1 pt-1">{form.note}</p>
            )}
          </div>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-5 text-[11px] text-gray-400 font-medium leading-relaxed"
          >
            Users see this inside the Forgot Password modal, together with the 4-step
            admin-assisted reset instructions.
          </motion.p>
        </div>
      </div>
    </div>
  );
}
