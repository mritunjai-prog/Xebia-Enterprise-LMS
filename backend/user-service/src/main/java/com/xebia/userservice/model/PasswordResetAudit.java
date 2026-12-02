package com.xebia.userservice.model;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Audit trail of Admin-initiated password resets: who reset whose account,
 * when. Supports the identity-verification workflow — the Admin verifies the
 * user's identity out-of-band (registered email/phone), then resets; this
 * record proves the reset happened and by which Admin.
 */
@Entity
@Table(name = "password_reset_audit")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class PasswordResetAudit {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    private String adminId;
    private String adminEmail;
    private String targetUserId;
    private String targetEmail;
    private String targetRole;

    /** ISO-8601 timestamp. */
    private String createdAt;

    public PasswordResetAudit(String adminId, String adminEmail, String targetUserId,
                              String targetEmail, String targetRole, String createdAt) {
        this.adminId = adminId;
        this.adminEmail = adminEmail;
        this.targetUserId = targetUserId;
        this.targetEmail = targetEmail;
        this.targetRole = targetRole;
        this.createdAt = createdAt;
    }
}
