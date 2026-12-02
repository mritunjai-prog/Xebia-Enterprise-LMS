package com.xebia.userservice.service;

import com.xebia.userservice.dto.SupportSettingsRequest;
import com.xebia.userservice.model.PasswordResetAudit;
import com.xebia.userservice.model.SupportSettings;
import com.xebia.userservice.repository.PasswordResetAuditRepository;
import com.xebia.userservice.repository.SupportSettingsRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Support-contact configuration (shown publicly on the Login page's Forgot
 * Password screen) + Admin password-reset audit trail. Entirely database
 * backed — no paid email/SMS/OTP dependency (₹0).
 */
@Service
public class SettingsService {

    private final SupportSettingsRepository supportSettingsRepository;
    private final PasswordResetAuditRepository passwordResetAuditRepository;
    private final String defaultSupportEmail;

    public SettingsService(
            SupportSettingsRepository supportSettingsRepository,
            PasswordResetAuditRepository passwordResetAuditRepository,
            @Value("${lms.support.email:admin@xebia.com}") String defaultSupportEmail) {
        this.supportSettingsRepository = supportSettingsRepository;
        this.passwordResetAuditRepository = passwordResetAuditRepository;
        this.defaultSupportEmail = defaultSupportEmail;
    }

    /** Public read — the Login page renders this on the Forgot Password screen. */
    @Transactional(readOnly = true)
    public SupportSettings getSupportSettings() {
        return supportSettingsRepository.findById("support").orElseGet(() -> {
            SupportSettings defaults = new SupportSettings();
            defaults.setId("support");
            defaults.setSupportEmail(defaultSupportEmail);
            return defaults;
        });
    }

    /** Admin-only write. */
    @Transactional
    public SupportSettings updateSupportSettings(SupportSettingsRequest request) {
        SupportSettings settings = getSupportSettings();
        if (settings.getId() == null) {
            settings.setId("support");
        }
        if (request.supportEmail() != null && !request.supportEmail().isBlank()) {
            settings.setSupportEmail(request.supportEmail().trim());
        }
        if (request.supportPhone() != null) {
            settings.setSupportPhone(request.supportPhone().isBlank() ? null : request.supportPhone().trim());
        }
        if (request.supportWhatsapp() != null) {
            settings.setSupportWhatsapp(request.supportWhatsapp().isBlank() ? null : request.supportWhatsapp().trim());
        }
        if (request.note() != null) {
            settings.setNote(request.note().isBlank() ? null : request.note().trim());
        }
        return supportSettingsRepository.save(settings);
    }

    /** Admin-only: the 50 most recent password resets (who reset whom, when). */
    @Transactional(readOnly = true)
    public List<PasswordResetAudit> recentResets() {
        return passwordResetAuditRepository.findTop50ByOrderByCreatedAtDesc();
    }
}
