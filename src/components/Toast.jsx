import { toast as sonnerToast } from "sonner";

// Per-type durations: errors linger longer so they can actually be read;
// confirmations clear quickly to stay out of the way. Visual identity
// (position top-center, radius, colours, theme) lives in BrandToaster.jsx
// and the "Brand toasts (sonner)" block of styles.css.
const DURATIONS = { success: 3200, error: 6500, warning: 5500, info: 4000, default: 4000 };

export const toast = {
  add: (message, type = "default") => {
    const key = ["success", "error", "info", "warning"].includes(type) ? type : "default";
    const options = { duration: DURATIONS[key] };
    switch (key) {
      case "success":
        sonnerToast.success(message, options);
        break;
      case "error":
        sonnerToast.error(message, options);
        break;
      case "info":
        sonnerToast.info(message, options);
        break;
      case "warning":
        sonnerToast.warning(message, options);
        break;
      default:
        sonnerToast(message, options);
        break;
    }
  },
  success: (message) => sonnerToast.success(message, { duration: DURATIONS.success }),
  error: (message) => sonnerToast.error(message, { duration: DURATIONS.error }),
  info: (message) => sonnerToast.info(message, { duration: DURATIONS.info }),
  warning: (message) => sonnerToast.warning(message, { duration: DURATIONS.warning }),
  dismiss: (toastId) => sonnerToast.dismiss(toastId),
};
