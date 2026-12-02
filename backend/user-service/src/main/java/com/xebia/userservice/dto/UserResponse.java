package com.xebia.userservice.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.xebia.userservice.model.User;

/**
 * The ONLY user shape returned by the API. passwordHash can never leak:
 * it is not a component of this record at all.
 *
 * {@code tempPassword} is NON_NULL and populated ONLY in the single response
 * that creates an account or resets a password with a server-generated
 * password — directory/list endpoints never carry it.
 */
public record UserResponse(
        String id,
        String name,
        String email,
        String role,
        String department,
        String avatar,
        boolean active,
        Integer averageScore,
        Integer assessmentsCompleted,
        boolean mustChangePassword,
        @JsonInclude(JsonInclude.Include.NON_NULL) String tempPassword) {

    public static UserResponse from(User user) {
        return from(user, null);
    }

    public static UserResponse from(User user, String tempPassword) {
        return new UserResponse(
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getRole(),
                user.getDepartment(),
                user.getAvatar(),
                !Boolean.FALSE.equals(user.getActive()),
                user.getAverageScore(),
                user.getAssessmentsCompleted(),
                Boolean.TRUE.equals(user.getMustChangePassword()),
                tempPassword);
    }
}
