package com.xebia.userservice.dto;

import jakarta.validation.constraints.Size;

/**
 * Admin password-reset payload. {@code newPassword} is OPTIONAL — when
 * omitted the backend generates a secure temporary password server-side.
 * The result (and the one-time plaintext) comes back via
 * {@link PasswordResetResult}; the reset always invalidates the target
 * user's existing sessions (tokenVersion bump).
 */
public record AdminSetPasswordRequest(
        @Size(min = 12, max = 72) String newPassword) {}
