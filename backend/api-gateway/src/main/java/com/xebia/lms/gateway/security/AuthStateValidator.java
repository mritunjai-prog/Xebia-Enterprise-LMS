package com.xebia.lms.gateway.security;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Cached authoritative account-state lookup against user-service
 * (GET /api/v1/auth/state). The gateway calls this for EVERY authenticated
 * request, so results are cached per token (SHA-256 keyed, TTL default 15s)
 * — no database hit per request, and password resets / suspensions propagate
 * within the cache TTL.
 *
 * Fail-closed by default: if user-service is unreachable the request is
 * rejected with 503 (set LMS_AUTH_STATE_FAIL_OPEN=true to degrade open in
 * development only).
 */
@Component
public class AuthStateValidator {

    public record AuthState(boolean active, int tokenVersion, boolean mustChangePassword) {}

    /** The token subject no longer exists (deleted user) — reject as invalid token. */
    public static class StaleTokenException extends RuntimeException {
        public StaleTokenException() {
            super("Unknown token subject");
        }
    }

    /** user-service unreachable / error — fail-open or fail-closed per config. */
    public static class UnavailableException extends RuntimeException {
        public UnavailableException(Throwable cause) {
            super(cause);
        }
    }

    private record Entry(AuthState state, long expiresAtMillis) {}

    private final WebClient webClient;
    private final long cacheMillis;
    private final boolean failOpen;
    private final Map<String, Entry> cache = new ConcurrentHashMap<>();

    public AuthStateValidator(
            @Value("${lms.auth-state.user-service-url:${SERVICES_USER:http://localhost:8081}}") String userServiceUrl,
            @Value("${lms.auth-state.cache-seconds:15}") long cacheSeconds,
            @Value("${lms.auth-state.fail-open:false}") boolean failOpen) {
        this.cacheMillis = Math.max(1, cacheSeconds) * 1000;
        this.failOpen = failOpen;
        this.webClient = WebClient.builder().baseUrl(userServiceUrl).build();
    }

    public boolean isFailOpen() {
        return failOpen;
    }

    public void evict(String token) {
        if (token != null) {
            cache.remove(sha256(token));
        }
    }

    public void evictAll() {
        cache.clear();
    }

    public Mono<AuthState> resolve(String token) {
        String key = sha256(token);
        Entry hit = cache.get(key);
        long now = System.currentTimeMillis();
        if (hit != null && hit.expiresAtMillis() > now) {
            return Mono.just(hit.state());
        }
        return webClient.get()
                .uri("/api/v1/auth/state")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .exchangeToMono(response -> {
                    if (response.statusCode().is2xxSuccessful()) {
                        return response.bodyToMono(JsonNode.class).map(body -> {
                            AuthState state = new AuthState(
                                    body.path("active").asBoolean(true),
                                    body.path("tokenVersion").asInt(0),
                                    body.path("mustChangePassword").asBoolean(false));
                            cache.put(key, new Entry(state, System.currentTimeMillis() + cacheMillis));
                            pruneExpired(System.currentTimeMillis());
                            return state;
                        });
                    }
                    if (response.statusCode().value() == 401) {
                        return response.releaseBody().then(Mono.error(new StaleTokenException()));
                    }
                    return response.releaseBody().then(Mono.error(new UnavailableException(null)));
                })
                // Connection refused / timeouts / 5xx => UnavailableException
                // (StaleTokenException passes through untouched).
                .onErrorMap(t -> !(t instanceof StaleTokenException), UnavailableException::new);
    }

    /** Evict expired entries (map stays tiny — one entry per live token). */
    private void pruneExpired(long now) {
        if (cache.size() > 64) {
            cache.entrySet().removeIf(e -> e.getValue().expiresAtMillis() <= now);
        }
    }

    private static String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }
}
