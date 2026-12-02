package com.xebia.userservice.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "users")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    private String name;

    @Column(unique = true)
    private String email;

    /** "admin" | "teacher" | "student" — centrally managed by Admin accounts. */
    private String role;
    private String department;
    private String avatar;

    /** Admin-controlled account lifecycle: false = suspended by Admin. */
    private Boolean active = true;

    /**
     * Session-invalidation counter. Incremented on every password change and
     * every Admin password reset (and on suspension), so JWTs carrying an old
     * {@code ver} claim are rejected by the gateway's auth-state check.
     */
    private Integer tokenVersion = 0;

    /**
     * Forced first-login password change. true ONLY for admin-created
     * Student/Trainer accounts and Admin-initiated password resets. Seeded
     * demo accounts keep false so Quick Access keeps working out of the box.
     * While true, the gateway allows only change-password / logout / state.
     */
    private Boolean mustChangePassword = false;

    // Student specific stats
    private Integer averageScore;
    private Integer assessmentsCompleted;

    /**
     * BCrypt hash only (strength 10). Never serialized: every outgoing API
     * response goes through UserResponse DTO, and this field is additionally
     * @JsonIgnore-guarded as defense-in-depth.
     */
    @JsonIgnore
    private String passwordHash;
}