package com.xebia.userservice.dto;

/**
 * One-time result of an Admin password reset.
 *
 * {@code tempPassword} carries the server-generated plaintext EXACTLY ONCE
 * (null when the Admin supplied an explicit password — they already know it).
 * {@code recoveryCode} carries a freshly ROTATED recovery code EXACTLY ONCE
 * (null for non-admin targets — recovery codes are Admin-only). Neither is
 * ever stored, logged, or returned by any other endpoint.
 *
 * {@code mustChangePassword} is INFORMATIONAL: it drives the portal's
 * optional "Temporary password" popup — nothing is forced, and the user can
 * change the password any time from Settings -> Security & Password.
 */
public record PasswordResetResult(
        String tempPassword,
        String recoveryCode,
        boolean mustChangePassword,
        String message) {

    public static PasswordResetResult generated(String tempPassword, String recoveryCode) {
        return new PasswordResetResult(
                tempPassword, recoveryCode, true,
                "Temporary password generated. Share it with the user over a verified channel — "
                        + "it is shown only once and can be changed by the user any time from "
                        + "Settings. All previous sessions were invalidated."
                        + codeNote(recoveryCode));
    }

    public static PasswordResetResult explicit(String recoveryCode) {
        return new PasswordResetResult(
                null, recoveryCode, true,
                "Password updated. All previous sessions were invalidated." + codeNote(recoveryCode));
    }

    private static String codeNote(String recoveryCode) {
        return recoveryCode != null
                ? " A fresh Admin recovery code is included — shown only once."
                : "";
    }
}