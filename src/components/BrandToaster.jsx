import { Toaster } from "sonner";
import { useLMS } from "@/context/LMSContext";

/**
 * Brand-aligned toast host (sonner).
 *
 * - position top-center: the old top-right slot overlapped the portal
 *   navbar's search/profile/actions cluster.
 * - follows the APP's light/dark theme (not the OS preference), because the
 *   LMS theme is an in-app setting.
 * - visual identity (radius, shadow, per-type colours, font) lives in the
 *   "Brand toasts (sonner)" block of styles.css.
 * - per-type durations are set in components/Toast.jsx (errors linger
 *   longer so they can be read).
 */
export function BrandToaster() {
  const { theme } = useLMS();
  return (
    <Toaster
      position="top-center"
      theme={theme === "dark" ? "dark" : "light"}
      richColors
      closeButton
      visibleToasts={4}
      offset={18}
      mobileOffset={12}
    />
  );
}