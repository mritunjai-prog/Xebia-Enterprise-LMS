package com.xebia.userservice.dto;

import com.xebia.userservice.model.User;

/**
 * Login response — safe profile fields plus the signed JWT.
 * No password material is ever included.
 *
 * {@code mustChangePassword} is informational: when true the portal shows an
 * OPTIONAL "Temporary password" popup (never a redirect, never a block).
 * {@code justRecovered} is a one-shot marker set after a recovery-code
 * password reset — it drives the portal's "Account recovered" popup once and
 * is cleared by the login that carries it.
 */
public record LoginResponse(
        String token,
        String id,
        String name,
        String email,
        String role,
        long expiresInSeconds,
        boolean mustChangePassword,
        boolean justRecovered) {

    public static LoginResponse from(String token, long expiresInSeconds, User user) {
        return new LoginResponse(
                token,
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getRole(),
                expiresInSeconds,
                Boolean.TRUE.equals(user.getMustChangePassword()),
                Boolean.TRUE.equals(user.getJustRecovered()));
    }
}
