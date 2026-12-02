package com.xebia.userservice.dto;

import com.xebia.userservice.model.User;

/**
 * Login response — safe profile fields plus the signed JWT.
 * No password material is ever included.
 *
 * {@code mustChangePassword} drives the forced first-login flow: when true,
 * the frontend redirects to the change-password screen and the gateway only
 * allows change-password / logout / state endpoints until the password is
 * changed. Seeded demo accounts always carry false.
 */
public record LoginResponse(
        String token,
        String id,
        String name,
        String email,
        String role,
        long expiresInSeconds,
        boolean mustChangePassword) {

    public static LoginResponse from(String token, long expiresInSeconds, User user) {
        return new LoginResponse(
                token,
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getRole(),
                expiresInSeconds,
                Boolean.TRUE.equals(user.getMustChangePassword()));
    }
}
