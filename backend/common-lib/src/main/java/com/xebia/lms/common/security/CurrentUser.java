package com.xebia.lms.common.security;

import java.util.List;
import java.util.UUID;

/**
 * Verified identity of the caller, populated exclusively from
 * (a) a validated JWT (Authorization: Bearer ...) or
 * (b) gateway-injected headers marked with X-Gateway-Verified: true.
 *
 * Client-supplied X-User-* / X-Roles headers are NEVER trusted directly:
 * the API Gateway strips them from external requests before this record
 * is built (see JwtAuthGatewayFilter), and SecurityIdentityFilter
 * re-validates the JWT downstream as defense-in-depth.
 */
public record CurrentUser(UUID userId, UUID tenantId, List<String> roles, String email, String name, String role) {

    public CurrentUser(UUID userId, UUID tenantId, List<String> roles) {
        this(userId, tenantId, roles, null, null, roles == null || roles.isEmpty() ? null : roles.get(0));
    }
}