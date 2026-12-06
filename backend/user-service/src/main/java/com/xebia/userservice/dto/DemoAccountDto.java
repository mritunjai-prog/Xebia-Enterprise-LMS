package com.xebia.userservice.dto;

import com.xebia.userservice.model.User;

/**
 * Public Quick-Access metadata for the Login page, served by
 * GET /api/v1/auth/demo-accounts while `lms.auth.quick-access-enabled`
 * is true (local/dev default). Only the six BCrypt-seeded demo accounts
 * are ever exposed — never the full user directory.
 *
 * demoPassword is included ONLY while quick access is enabled, so the
 * Login page can offer one-click demo sign-in. Set
 * LMS_QUICK_ACCESS_ENABLED=false in production to strip it.
 */
public record DemoAccountDto(
        String name,
        String email,
        String role,
        String avatar,
        String demoPassword) {

    public static DemoAccountDto from(User user, String demoPassword, boolean includePassword) {
        return new DemoAccountDto(
                user.getName(),
                user.getEmail(),
                user.getRole(),
                user.getAvatar(),
                includePassword ? demoPassword : null);
    }
}