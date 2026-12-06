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
     * Informational "temporary password in use" flag: true for admin-created
     * accounts and after any Admin-initiated password reset (EVERY role).
     * Drives the post-login popup + "Set password" badge ONLY — nothing is
     * enforced or blocked while it is true; changing the password is the
     * user's choice, any time, from Settings -> Security & Password. Seeded
     * demo accounts keep false so Quick Access stays quiet.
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

    /**
     * Self-service recovery code hash (ADMIN accounts ONLY). BCrypt hash of
     * the canonical dash-free, upper-case code. The plaintext is returned
     * EXACTLY ONCE when the code is issued (Admin console / seeder console
     * line) and is never stored, never logged, never serialized.
     */
    @JsonIgnore
    private String recoveryHash;

    /**
     * One-shot "just recovered" marker: set when the password is set through
     * recovery-code self-service. The next login response carries
     * {@code justRecovered: true} so the portal shows its "Account recovered"
     * popup; the flag is cleared by that very login.
     */
    private Boolean justRecovered = false;
}