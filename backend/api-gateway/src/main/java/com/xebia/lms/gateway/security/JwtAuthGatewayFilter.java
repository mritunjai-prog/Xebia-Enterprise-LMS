package com.xebia.lms.gateway.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * Global API-Gateway security filter — the authoritative auth layer.
 *
 * For EVERY external request it:
 *  1. Strips any client-supplied identity headers (X-User-Id, X-User-Email,
 *     X-User-Name, X-User-Role, X-Roles, X-Tenant-Id, X-Gateway-Verified)
 *     so callers can never spoof an identity.
 *  2. Allows public routes only (POST /api/v1/auth/login,
 *     GET /api/v1/auth/demo-accounts, GET /api/v1/auth/support-contact,
 *     GET /api/v1/auth/state, CORS preflight OPTIONS).
 *  3. Validates the JWT (HMAC-SHA256 with JWT_SECRET from the environment,
 *     issuer + exp enforced) — invalid/expired => 401 JSON.
 *  4. Checks the AUTHORITATIVE account state (cached user-service lookup):
 *     - suspended user            => 401 (existing sessions die on suspension)
 *     - token `ver` != tokenVersion => 401 (password changed/reset since issue)
 *     - mustChangePassword        => informational only (portal popup/badge);
 *       never enforced — temporary-password users get full access
 *  5. Enforces the RouteRolePolicy role matrix => 403 JSON on mismatch.
 *  6. Injects verified identity headers downstream:
 *     X-User-Id, X-User-Email, X-User-Name, X-User-Role, X-Roles,
 *     X-Tenant-Id, X-Gateway-Verified: true
 */
@Component
public class JwtAuthGatewayFilter implements GlobalFilter, Ordered {

    private static final List<String> SPOOFABLE_HEADERS = List.of(
            "X-User-Id", "X-User-Email", "X-User-Name", "X-User-Role", "X-Roles", "X-Tenant-Id", "X-Gateway-Verified");

    private final SecretKey signingKey;
    private final String issuer;
    private final AuthStateValidator authStateValidator;

    public JwtAuthGatewayFilter(
            @Value("${lms.jwt.secret:}") String secret,
            @Value("${lms.jwt.issuer:enterprise-lms}") String issuer,
            AuthStateValidator authStateValidator) {
        byte[] bytes = secret == null ? new byte[0] : secret.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 32 || secret.startsWith("replace-with")) {
            throw new IllegalStateException(
                    "JWT_SECRET must be configured (>= 32 random bytes) — see backend/.env.example");
        }
        this.issuer = issuer;
        this.signingKey = Keys.hmacShaKeyFor(bytes);
        this.authStateValidator = authStateValidator;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerHttpRequest original = exchange.getRequest();
        String path = original.getPath().value();
        HttpMethod method = original.getMethod();

        // 1. Anti-spoofing: drop every client-supplied identity header.
        ServerHttpRequest.Builder stripped = mutate(original).headers(headers ->
                SPOOFABLE_HEADERS.forEach(headers::remove));

        // 2. CORS preflight + public routes pass through without a token.
        if (HttpMethod.OPTIONS.equals(method)) {
            return chain.filter(exchange.mutate().request(stripped.build()).build());
        }
        RouteRolePolicy.Decision preDecision = RouteRolePolicy.evaluate(method.name(), path, null);
        if (preDecision == RouteRolePolicy.Decision.PUBLIC) {
            if (!"/api/v1/auth/state".equals(path)) {
                // Strip any stale/expired Bearer token before forwarding public auth endpoints
                // (e.g. /login) so downstream SecurityIdentityFilter does not reject them with 401.
                stripped.headers(headers -> {
                    headers.remove(HttpHeaders.AUTHORIZATION);
                    headers.remove("X-Lms-Token");
                });
            }
            return chain.filter(exchange.mutate().request(stripped.build()).build());
        }

        // 3. JWT validation.
        String authorization = original.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (authorization == null || !authorization.startsWith("Bearer ") || authorization.length() <= 7) {
            return reject(exchange, stripped, 401, null, "Invalid or expired token");
        }
        String authToken = authorization.substring(7).trim();
        Claims claims;
        try {
            claims = Jwts.parser()
                    .verifyWith(signingKey)
                    .requireIssuer(issuer)
                    .build()
                    .parseSignedClaims(authToken)
                    .getPayload();
        } catch (RuntimeException ex) {
            return reject(exchange, stripped, 401, null, "Invalid or expired token");
        }

        // 4-5. Authoritative state (cached) -> role matrix -> verified header
        // injection. (mustChangePassword is informational — never enforced.)
        return authStateValidator.resolve(authToken)
                .flatMap(state -> {
                    if (!state.active()) {
                        return reject(exchange, stripped, 401, null, "Account has been deactivated by Admin");
                    }
                    int tokenVersion = claims.get("ver") instanceof Number number ? number.intValue() : 0;
                    if (tokenVersion != state.tokenVersion()) {
                        return reject(exchange, stripped, 401, null,
                                "Session expired — the password was changed. Please sign in again.");
                    }
                    // 5. Role matrix.
                    String role = claims.get("role", String.class);
                    RouteRolePolicy.Decision decision = RouteRolePolicy.evaluate(method.name(), path, role);
                    if (decision == RouteRolePolicy.Decision.DENY_ROLE) {
                        return reject(exchange, stripped, 403, null, "Access denied for your role");
                    }
                    if (decision == RouteRolePolicy.Decision.DENY_ANONYMOUS) {
                        return reject(exchange, stripped, 401, null, "Invalid or expired token");
                    }

                    // 6. Inject verified identity downstream.
                    List<String> roles = new java.util.ArrayList<>();
                    Object rawRoles = claims.get("roles");
                    if (rawRoles instanceof List<?> rawList) {
                        for (Object item : rawList) {
                            if (item != null && !item.toString().isBlank()) {
                                roles.add(item.toString().toUpperCase());
                            }
                        }
                    }
                    if (roles.isEmpty() && role != null && !role.isBlank()) {
                        roles.add(role.toUpperCase());
                    }
                    String tenantId = claims.get("tenantId", String.class);
                    ServerHttpRequest verified = stripped
                            .header("X-User-Id", nullToEmpty(claims.getSubject()))
                            .header("X-User-Email", nullToEmpty(claims.get("email", String.class)))
                            .header("X-User-Name", nullToEmpty(claims.get("name", String.class)))
                            .header("X-User-Role", role == null ? "" : role.toUpperCase())
                            .header("X-Roles", String.join(",", roles))
                            .header("X-Tenant-Id", tenantId == null || tenantId.isBlank()
                                    ? "123e4567-e89b-12d3-a456-426614174000" : tenantId)
                            .header("X-Gateway-Verified", "true")
                            .build();
                    return chain.filter(exchange.mutate().request(verified).build())
                            .doOnSuccess(ignored -> {
                                if ("/api/v1/auth/change-password".equals(path)) {
                                    authStateValidator.evict(authToken);
                                } else if (path.startsWith("/api/v1/auth/admin/")
                                        || (!HttpMethod.GET.equals(method) && path.startsWith("/api/v1/users"))) {
                                    authStateValidator.evictAll();
                                }
                            });
                })
                .onErrorResume(AuthStateValidator.StaleTokenException.class,
                        ex -> reject(exchange, stripped, 401, null, "Invalid or expired token"))
                .onErrorResume(AuthStateValidator.UnavailableException.class, ex ->
                        authStateValidator.isFailOpen()
                                ? chain.filter(exchange.mutate().request(stripped.build()).build())
                                : reject(exchange, stripped, 503, null, "Authentication service unavailable"));
    }

    @Override
    public int getOrder() {
        return -100; // run before routing/netty-write filters
    }

    private ServerHttpRequest.Builder mutate(ServerHttpRequest request) {
        return request.mutate();
    }

    private String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    private Mono<Void> reject(ServerWebExchange exchange, ServerHttpRequest.Builder stripped,
                              int status, String code, String message) {
        ServerHttpResponse response = exchange.getResponse();
        response.setStatusCode(org.springframework.http.HttpStatus.valueOf(status));
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        StringBuilder body = new StringBuilder("{\"status\":").append(status);
        if (code != null && !code.isBlank()) {
            body.append(",\"code\":\"").append(code).append('"');
        }
        body.append(",\"message\":\"").append(message).append("\"}");
        DataBuffer buffer = response.bufferFactory().wrap(body.toString().getBytes(StandardCharsets.UTF_8));
        return response.writeWith(Mono.just(buffer));
    }
}
