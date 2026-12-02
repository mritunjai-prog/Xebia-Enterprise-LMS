package com.xebia.lms.common.security;

import java.util.List;
import java.util.UUID;

/**
 * Thread-local holder for the verified caller identity.
 * Populated by SecurityIdentityFilter (downstream services) and cleared
 * after every request. Never populated from raw client headers unless the
 * request was verified by the API Gateway (X-Gateway-Verified: true).
 */
public final class TenantContext {
    private static final ThreadLocal<CurrentUser> CURRENT = new ThreadLocal<>();

    private TenantContext() {
    }

    public static void set(CurrentUser currentUser) {
        CURRENT.set(currentUser);
    }

    public static CurrentUser get() {
        return CURRENT.get();
    }

    public static UUID tenantId() {
        CurrentUser user = CURRENT.get();
        return user == null ? null : user.tenantId();
    }

    public static UUID userId() {
        CurrentUser user = CURRENT.get();
        return user == null ? null : user.userId();
    }

    /** Verified caller id as String (matches User.id / X-User-Id). Null when anonymous. */
    public static String callerId() {
        UUID id = userId();
        return id == null ? null : id.toString();
    }

    public static String email() {
        CurrentUser user = CURRENT.get();
        return user == null ? null : user.email();
    }

    public static String name() {
        CurrentUser user = CURRENT.get();
        return user == null ? null : user.name();
    }

    /** Normalized primary role (ADMIN / TEACHER / STUDENT) or null. */
    public static String role() {
        CurrentUser user = CURRENT.get();
        return user == null ? null : user.role();
    }

    public static List<String> roles() {
        CurrentUser user = CURRENT.get();
        return user == null ? List.of() : user.roles();
    }

    public static boolean hasRole(String required) {
        if (required == null) {
            return false;
        }
        return roles().stream().anyMatch(r -> r != null && r.equalsIgnoreCase(required));
    }

    public static void clear() {
        CURRENT.remove();
    }
}