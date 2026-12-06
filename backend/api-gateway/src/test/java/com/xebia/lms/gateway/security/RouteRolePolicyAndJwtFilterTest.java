package com.xebia.lms.gateway.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class RouteRolePolicyAndJwtFilterTest {

    private static final String TEST_SECRET = "TestJwtSecretKeyThatIsAtLeast32BytesLong!!";
    private static final String ISSUER = "enterprise-lms";

    private static class StubAuthStateValidator extends AuthStateValidator {
        private final Map<String, AuthState> states = new ConcurrentHashMap<>();

        StubAuthStateValidator() {
            super("http://localhost:8081", 15, false);
        }

        void put(String token, AuthState state) {
            states.put(token, state);
        }

        @Override
        public Mono<AuthState> resolve(String token) {
            AuthState state = states.get(token);
            return state == null ? Mono.error(new StaleTokenException()) : Mono.just(state);
        }
    }

    private String mintToken(String userId, String role, int tokenVersion, Instant exp) {
        SecretKey key = Keys.hmacShaKeyFor(TEST_SECRET.getBytes(StandardCharsets.UTF_8));
        return Jwts.builder()
                .issuer(ISSUER)
                .subject(userId)
                .claim("email", userId + "@xebia.com")
                .claim("name", "Test User")
                .claim("role", role)
                .claim("roles", List.of(role))
                .claim("tenantId", "123e4567-e89b-12d3-a456-426614174000")
                .claim("ver", tokenVersion)
                .issuedAt(Date.from(Instant.now()))
                .expiration(Date.from(exp))
                .signWith(key)
                .compact();
    }

    @Test
    void routeRolePolicyEnforcesPublicAndRoleMatrix() {
        // Public routes
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/auth/login", null))
                .isEqualTo(RouteRolePolicy.Decision.PUBLIC);
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/auth/demo-accounts", null))
                .isEqualTo(RouteRolePolicy.Decision.PUBLIC);

        // Anonymous rejected on protected routes
        assertThat(RouteRolePolicy.evaluate("GET", "/api/courses", null))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ANONYMOUS);

        // Admin-only routes (both exact /api/v1/users and nested /api/v1/users/bulk)
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/users", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/users/bulk", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/users", "ADMIN"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);

        // Student-only vs Teacher/Admin assessments
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/assessments/student", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/assessments/student", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/assessments", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/assessments", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);

        // Authenticated AI completion endpoint
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/assessments/ai/complete", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/assessments/ai/complete", "ADMIN"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);

        // Events: all authenticated roles can read, only ADMIN can mutate or list all registrants
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/events", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/events", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/events", "ADMIN"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/events", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/events/123/registrations", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);

        // Allocations & Submissions: GET must not be shadowed by catch-all mutation rules
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/allocations", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("POST", "/api/v1/allocations", "TEACHER"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);
        assertThat(RouteRolePolicy.evaluate("GET", "/api/v1/submissions/sub-1", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.ALLOW);
        assertThat(RouteRolePolicy.evaluate("PUT", "/api/v1/submissions/sub-1", "STUDENT"))
                .isEqualTo(RouteRolePolicy.Decision.DENY_ROLE);
    }

    @Test
    void gatewayFilterRejectsMissingAndInvalidTokensWith401() {
        StubAuthStateValidator validator = new StubAuthStateValidator();
        JwtAuthGatewayFilter filter = new JwtAuthGatewayFilter(TEST_SECRET, ISSUER, validator);
        GatewayFilterChain chain = exchange -> Mono.empty();

        MockServerWebExchange missing = MockServerWebExchange.from(
                MockServerHttpRequest.get("/api/courses").build());
        filter.filter(missing, chain).block();
        assertThat(missing.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        MockServerWebExchange invalid = MockServerWebExchange.from(
                MockServerHttpRequest.get("/api/courses")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt")
                        .build());
        filter.filter(invalid, chain).block();
        assertThat(invalid.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void gatewayFilterRejectsStaleTokenVersionAndSuspendedUsers() {
        StubAuthStateValidator validator = new StubAuthStateValidator();
        JwtAuthGatewayFilter filter = new JwtAuthGatewayFilter(TEST_SECRET, ISSUER, validator);
        GatewayFilterChain chain = exchange -> Mono.empty();

        String token = mintToken("user-1", "STUDENT", 0, Instant.now().plusSeconds(300));

        // Token version bumped -> 401
        validator.put(token, new AuthStateValidator.AuthState(true, 1, false));
        MockServerWebExchange staleExchange = MockServerWebExchange.from(
                MockServerHttpRequest.get("/api/courses")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .build());
        filter.filter(staleExchange, chain).block();
        assertThat(staleExchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // Suspended user -> 401
        validator.put(token, new AuthStateValidator.AuthState(false, 0, false));
        MockServerWebExchange suspendedExchange = MockServerWebExchange.from(
                MockServerHttpRequest.get("/api/courses")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .build());
        filter.filter(suspendedExchange, chain).block();
        assertThat(suspendedExchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void gatewayFilterStripsSpoofedHeadersEnforcesRbacAndInjectsVerifiedHeaders() {
        StubAuthStateValidator validator = new StubAuthStateValidator();
        JwtAuthGatewayFilter filter = new JwtAuthGatewayFilter(TEST_SECRET, ISSUER, validator);

        // Student attempting admin endpoint -> 403
        String studentToken = mintToken("stu-1", "STUDENT", 0, Instant.now().plusSeconds(300));
        validator.put(studentToken, new AuthStateValidator.AuthState(true, 0, false));
        MockServerWebExchange forbidden = MockServerWebExchange.from(
                MockServerHttpRequest.post("/api/v1/users")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                        .header("X-User-Role", "ADMIN")
                        .build());
        filter.filter(forbidden, exchange -> Mono.empty()).block();
        assertThat(forbidden.getResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // Admin calling admin endpoint -> allowed with verified headers and spoofed headers overwritten
        String adminToken = mintToken("adm-1", "ADMIN", 0, Instant.now().plusSeconds(300));
        validator.put(adminToken, new AuthStateValidator.AuthState(true, 0, false));
        AtomicReference<HttpHeaders> downstreamHeaders = new AtomicReference<>();
        MockServerWebExchange allowed = MockServerWebExchange.from(
                MockServerHttpRequest.post("/api/v1/users")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .header("X-User-Id", "spoofed-id")
                        .header("X-Gateway-Verified", "false")
                        .build());
        filter.filter(allowed, exchange -> {
            downstreamHeaders.set(exchange.getRequest().getHeaders());
            return Mono.empty();
        }).block();

        assertThat(downstreamHeaders.get().getFirst("X-User-Id")).isEqualTo("adm-1");
        assertThat(downstreamHeaders.get().getFirst("X-User-Role")).isEqualTo("ADMIN");
        assertThat(downstreamHeaders.get().getFirst("X-Gateway-Verified")).isEqualTo("true");
    }
}
