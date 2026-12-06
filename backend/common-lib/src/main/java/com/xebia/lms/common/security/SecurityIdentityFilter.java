package com.xebia.lms.common.security;

import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * Defense-in-depth identity filter for every downstream microservice.
 *
 * Resolution order:
 *  1. Authorization: Bearer <JWT>  -> validate signature/issuer/expiry with
 *     common-lib JwtService and build the identity from the VERIFIED claims.
 *     Client-supplied identity headers are ignored in this branch.
 *  2. No Authorization but X-Gateway-Verified: true -> trust the identity
 *     headers the API Gateway injected after its own validation.
 *  3. Neither -> anonymous context; role/ownership guards reject mutations.
 *
 * Invalid or expired tokens get an immediate 401 JSON response:
 * { "status": 401, "message": "Invalid or expired token" }
 */
public class SecurityIdentityFilter extends OncePerRequestFilter {

    public static final String DEFAULT_TENANT_ID = "123e4567-e89b-12d3-a456-426614174000";

    private final JwtService jwtService; // null when lms.jwt.secret is not configured

    public SecurityIdentityFilter(JwtService jwtService) {
        this.jwtService = jwtService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        try {
            String authorization = request.getHeader("Authorization");
            if (authorization != null && authorization.startsWith("Bearer ") && authorization.length() > 7) {
                if (jwtService == null) {
                    reject(response);
                    return;
                }
                try {
                    Claims claims = jwtService.parse(authorization.substring(7).trim());
                    TenantContext.set(fromClaims(claims));
                } catch (RuntimeException ex) {
                    reject(response);
                    return;
                }
            } else if ("true".equalsIgnoreCase(request.getHeader("X-Gateway-Verified"))) {
                TenantContext.set(fromGatewayHeaders(request));
            }
            filterChain.doFilter(request, response);
        } finally {
            TenantContext.clear();
        }
    }

    private CurrentUser fromClaims(Claims claims) {
        UUID userId = parseUuid(claims.getSubject());
        String tenantClaim = claims.get("tenantId", String.class);
        UUID tenantId = tenantClaim != null ? parseUuid(tenantClaim) : UUID.fromString(DEFAULT_TENANT_ID);
        String role = claims.get("role", String.class);
        List<String> roles = new ArrayList<>();
        Object rawRoles = claims.get("roles");
        if (rawRoles instanceof List<?> list) {
            for (Object item : list) {
                if (item != null && !item.toString().isBlank()) {
                    roles.add(item.toString().toUpperCase());
                }
            }
        }
        if (roles.isEmpty() && role != null && !role.isBlank()) {
            roles.add(role.toUpperCase());
        }
        String normalizedRole = role == null ? null : role.toUpperCase();
        return new CurrentUser(userId, tenantId == null ? UUID.fromString(DEFAULT_TENANT_ID) : tenantId,
                List.copyOf(roles), claims.get("email", String.class), claims.get("name", String.class), normalizedRole);
    }

    private CurrentUser fromGatewayHeaders(HttpServletRequest request) {
        UUID userId = parseUuid(request.getHeader("X-User-Id"));
        UUID tenantId = parseUuid(request.getHeader("X-Tenant-Id"));
        List<String> roles = request.getHeader("X-Roles") == null || request.getHeader("X-Roles").isBlank()
                ? List.of()
                : Arrays.stream(request.getHeader("X-Roles").split(",")).map(String::trim)
                        .map(String::toUpperCase).filter(r -> !r.isBlank()).toList();
        String role = request.getHeader("X-User-Role");
        if ((role == null || role.isBlank()) && !roles.isEmpty()) {
            role = roles.get(0);
        }
        return new CurrentUser(userId,
                tenantId == null ? UUID.fromString(DEFAULT_TENANT_ID) : tenantId,
                roles,
                request.getHeader("X-User-Email"),
                request.getHeader("X-User-Name"),
                role == null ? null : role.toUpperCase());
    }

    private UUID parseUuid(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private void reject(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus_UNAUTHORIZED);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"status\":401,\"message\":\"Invalid or expired token\"}");
    }

    private static final int HttpStatus_UNAUTHORIZED = 401;
}