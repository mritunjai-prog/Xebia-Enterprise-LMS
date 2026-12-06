package com.xebia.lms.common.security;

import com.xebia.lms.common.exception.BusinessException;
import org.springframework.http.HttpStatus;

/**
 * Service-layer role/ownership checks (defense-in-depth).
 * The API Gateway enforces the route-role matrix first; every protected
 * controller/service re-checks here so direct calls to service ports
 * cannot bypass authorization.
 */
public class PermissionGuard {

    public void requireRole(String role) {
        if (!TenantContext.roles().stream().anyMatch(r -> r != null && r.equalsIgnoreCase(role))) {
            throw new BusinessException(HttpStatus.FORBIDDEN, "Required role missing: " + role);
        }
    }

    /** Passes when the caller holds ANY of the given roles. */
    public void requireAnyRole(String... roles) {
        for (String role : roles) {
            if (TenantContext.hasRole(role)) {
                return;
            }
        }
        throw new BusinessException(HttpStatus.FORBIDDEN, "Required role missing: " + String.join("/", roles));
    }

    public void requireAdmin() {
        requireRole("ADMIN");
    }

    public void requireTeacherOrAdmin() {
        requireAnyRole("TEACHER", "ADMIN");
    }

    public void requireStudent() {
        requireRole("STUDENT");
    }

    /** Caller must be authenticated (verified identity present). */
    public void requireAuthenticated() {
        if (TenantContext.callerId() == null) {
            throw new BusinessException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
    }

    /** Caller may act on the given resource id only when it is their own account or they are an Admin. */
    public void requireSelfOrAdmin(String targetUserId) {
        String caller = TenantContext.callerId();
        if (caller == null) {
            throw new BusinessException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        if (caller.equals(targetUserId) || TenantContext.hasRole("ADMIN")) {
            return;
        }
        throw new BusinessException(HttpStatus.FORBIDDEN, "You may only access your own account");
    }

    public boolean isAdmin() {
        return TenantContext.hasRole("ADMIN");
    }

    public boolean hasRole(String role) {
        return TenantContext.hasRole(role);
    }

    /** Verified caller id; throws 401 when the request is anonymous. */
    public String callerId() {
        String caller = TenantContext.callerId();
        if (caller == null) {
            throw new BusinessException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        return caller;
    }

    public void requireTenant() {
        if (TenantContext.tenantId() == null) {
            throw new BusinessException(HttpStatus.UNAUTHORIZED, "Tenant context is missing");
        }
    }
}