package com.xebia.userservice.security;

import com.xebia.userservice.model.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;

/**
 * Issues and parses the platform JWTs.
 *
 * - Signing secret comes STRICTLY from the environment (JWT_SECRET, >= 32
 *   bytes, placeholder values rejected at startup).
 * - Expiry is configurable via JWT_ACCESS_TOKEN_MINUTES (default 60).
 * - Standard claims: sub (user UUID), email, name, role (uppercase),
 *   roles, tenantId, iat, exp — plus {@code ver} (tokenVersion) and
 *   {@code mcp} (mustChangePassword) for session invalidation and the
 *   forced first-login password change. No credential material.
 */
@Service
public class JwtTokenService {
    public static final String DEFAULT_TENANT_ID = "123e4567-e89b-12d3-a456-426614174000";

    private final String issuer;
    private final long tokenMinutes;
    private final SecretKey signingKey;

    public JwtTokenService(
            @Value("${lms.jwt.secret:}") String secret,
            @Value("${lms.jwt.issuer:enterprise-lms}") String issuer,
            @Value("${lms.jwt.access-token-minutes:60}") long tokenMinutes) {
        byte[] bytes = secret == null ? new byte[0] : secret.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 32 || secret.startsWith("replace-with")) {
            throw new IllegalStateException("JWT_SECRET must be configured with at least 32 random bytes");
        }
        if (tokenMinutes < 1 || tokenMinutes > 720) {
            throw new IllegalStateException("JWT_ACCESS_TOKEN_MINUTES must be between 1 and 720");
        }
        this.issuer = issuer;
        this.tokenMinutes = tokenMinutes;
        this.signingKey = Keys.hmacShaKeyFor(bytes);
    }

    public String issue(User user) {
        Instant now = Instant.now();
        String role = user.getRole() == null ? "" : user.getRole().toUpperCase();
        return Jwts.builder()
                .issuer(issuer)
                .subject(user.getId())
                .claim("email", user.getEmail())
                .claim("name", user.getName())
                .claim("role", role)
                .claim("roles", List.of(role))
                .claim("tenantId", DEFAULT_TENANT_ID)
                .claim("ver", user.getTokenVersion() == null ? 0 : user.getTokenVersion())
                .claim("mcp", Boolean.TRUE.equals(user.getMustChangePassword()))
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusSeconds(tokenMinutes * 60)))
                .signWith(signingKey)
                .compact();
    }

    public Claims parse(String token) {
        return Jwts.parser()
                .verifyWith(signingKey)
                .requireIssuer(issuer)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public long expiresInSeconds() {
        return tokenMinutes * 60;
    }
}