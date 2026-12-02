package com.xebia.userservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * Login payload. `role` is the portal tab the user selected on the Login
 * page (teacher|trainer|student|admin). It is OPTIONAL at the API level but
 * the Login UI always sends it so credentials are validated against the
 * selected portal (a Student cannot sign in through the Admin tab).
 */
public record LoginRequest(
        @NotBlank @Email String email,
        @NotBlank String password,
        @Pattern(regexp = "(?i)(admin|teacher|trainer|student)", message = "role must be admin, teacher, trainer or student")
        String role) {}