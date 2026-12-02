package com.xebia.userservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Account edit payload (Admin console). All fields optional — only the
 * provided ones are merged. Admins may change identity fields (email, role,
 * active); Teachers/Students editing their OWN profile are restricted to
 * name/department/avatar at the service layer.
 */
public record UpdateUserRequest(
        @Size(max = 120) String name,
        @Email @Size(max = 190) String email,
        @Pattern(regexp = "(?i)(admin|teacher|student)", message = "role must be admin, teacher or student")
        String role,
        @Size(max = 120) String department,
        @Size(max = 500) String avatar,
        Boolean active) {}