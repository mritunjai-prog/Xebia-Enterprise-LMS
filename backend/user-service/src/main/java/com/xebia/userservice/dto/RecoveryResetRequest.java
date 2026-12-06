package com.xebia.userservice.dto;

/**
 * Recovery step 2 (public): the single-use resetToken from step 1 plus the
 * brand-new password (12–72 characters, must differ from the current one).
 */
public record RecoveryResetRequest(String resetToken, String newPassword) {
}