package com.xebia.userservice.dto;

/**
 * Recovery step 1 (public): email + recovery code. Both are required and
 * validated inside RecoveryService (generic 401 on mismatch — the API never
 * reveals whether an account exists).
 */
public record RecoveryVerifyRequest(String email, String code) {
}