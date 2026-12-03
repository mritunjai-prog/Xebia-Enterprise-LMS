import { AuthService } from "@/services/api";
import { toast } from "@/components/Toast";

/**
 * Validates voluntary password-change inputs against the User Service policy
 * (12-72 characters, confirmation match, and distinct from current password).
 */
export function validatePasswordChange({ currentPassword, newPassword, confirmPassword }) {
  if (!currentPassword || !newPassword || !confirmPassword) {
    return "Please fill in all password fields.";
  }
  if (newPassword !== confirmPassword) {
    return "New passwords do not match.";
  }
  if (newPassword.length < 12 || newPassword.length > 72) {
    return "New password must be 12–72 characters.";
  }
  if (newPassword === currentPassword) {
    return "New password must differ from your current password.";
  }
  return null;
}

/**
 * Shared voluntary password-change flow used across portal Settings modals and pages.
 * The backend increments tokenVersion on success, invalidating existing JWTs, so this
 * clears the local session and returns the user to the login page.
 */
export async function executePasswordChange({
  currentPassword,
  newPassword,
  confirmPassword,
  setError,
  setLoading,
  onSuccessCleanup,
  logout,
  navigateToLogin,
}) {
  setError?.("");
  const validationError = validatePasswordChange({
    currentPassword,
    newPassword,
    confirmPassword,
  });
  if (validationError) {
    setError?.(validationError);
    toast.add(validationError, "warning");
    return false;
  }

  setLoading(true);
  try {
    await AuthService.changePassword(currentPassword, newPassword);
    toast.add("Password updated successfully. Please sign in with your new password.", "success");
    onSuccessCleanup?.();
    logout?.();
    navigateToLogin?.();
    return true;
  } catch (err) {
    const message = err?.message || "Failed to update password. Check your current password.";
    setError?.(message);
    toast.add(message, "error");
    return false;
  } finally {
    setLoading(false);
  }
}
