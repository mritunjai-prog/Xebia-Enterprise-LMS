package com.xebia.userservice.dto;

/**
 * One-time result of an Admin password reset.
 *
 * {@code tempPassword} carries the server-generated plaintext EXACTLY ONCE
 * (null when the Admin supplied an explicit password — they already know it).
 * It is never stored, never logged, and never returned by any other endpoint.
 */
public record PasswordResetResult(
        String tempPassword,
        boolean mustChangePassword,
        String message) {

    public static PasswordResetResult generated(String tempPassword) {
        return new PasswordResetResult(
                tempPassword, true,
                "Temporary password generated. Share it with the user over a verified "
                        + "channel — it is shown only once and a password change is required "
                        + "at first login. All previous sessions were invalidated.");
    }

    public static PasswordResetResult explicit(boolean mustChangePassword) {
        return new PasswordResetResult(
                null, mustChangePassword,
                "Password updated. All previous sessions were invalidated.");
    }
}
