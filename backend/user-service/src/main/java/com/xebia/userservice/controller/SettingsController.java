package com.xebia.userservice.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.userservice.dto.SupportSettingsRequest;
import com.xebia.userservice.model.PasswordResetAudit;
import com.xebia.userservice.model.SupportSettings;
import com.xebia.userservice.service.SettingsService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Admin-configurable support contact (shown publicly on the Login page via
 * GET /api/v1/auth/support-contact) and the password-reset audit trail.
 * Writes and the audit read are ADMIN-only. No paid services involved.
 */
@RestController
@RequestMapping("/api/v1")
public class SettingsController {

    private final SettingsService settingsService;
    private final PermissionGuard guard;

    public SettingsController(SettingsService settingsService, PermissionGuard guard) {
        this.settingsService = settingsService;
        this.guard = guard;
    }

    /** Admin support-contact configuration (email / phone / WhatsApp / note). */
    @PutMapping("/support-settings")
    public ResponseEntity<SupportSettings> updateSupportSettings(
            @Valid @RequestBody SupportSettingsRequest request) {
        guard.requireAdmin();
        return ResponseEntity.ok(settingsService.updateSupportSettings(request));
    }

    /** Audit trail: the 50 most recent Admin password resets. */
    @GetMapping("/admin/password-resets")
    public ResponseEntity<List<PasswordResetAudit>> recentPasswordResets() {
        guard.requireAdmin();
        return ResponseEntity.ok(settingsService.recentResets());
    }
}
