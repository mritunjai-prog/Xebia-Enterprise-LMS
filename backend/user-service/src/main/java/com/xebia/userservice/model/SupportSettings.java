package com.xebia.userservice.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Single-record support contact configuration (id = "support").
 * Shown publicly on the Login page's "Forgot Password" screen so Students /
 * Trainers know how to reach the Admin for an assisted password reset.
 * Configured by Admins — no paid email/SMS/OTP service involved (₹0).
 */
@Entity
@Table(name = "support_settings")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SupportSettings {
    @Id
    private String id = "support";

    private String supportEmail;
    private String supportPhone;
    private String supportWhatsapp;
    private String note;
}
