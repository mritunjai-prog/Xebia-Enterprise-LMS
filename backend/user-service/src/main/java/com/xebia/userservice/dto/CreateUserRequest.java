package com.xebia.userservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Admin-only account provisioning payload (zero public sign-up).
 *
 * The password is OPTIONAL: when omitted (blank), the backend generates a
 * secure temporary password server-side (SecureRandom) and returns it EXACTLY
 * ONCE in the create response ({@code tempPassword}) — it is never stored in
 * plain text and never logged. Admin-created Student/Trainer accounts always
 * start with {@code mustChangePassword = true} (forced first-login change);
 * Admin accounts are exempt.
 */
public record CreateUserRequest(
        @NotBlank @Size(max = 120) String name,
        @NotBlank @Email @Size(max = 190) String email,
        @NotBlank @Pattern(regexp = "(?i)(admin|teacher|student)", message = "role must be admin, teacher or student")
        String role,
        @Size(max = 120) String department,
        @Size(max = 500) String avatar,
        @Size(min = 12, max = 72) String password,
        Boolean active) {}
