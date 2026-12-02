package com.xebia.eventservice.controller;

import com.xebia.eventservice.dto.EventRegistrationResponse;
import com.xebia.eventservice.service.EventRegistrationService;
import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Event registrations — strictly Student-owned. The registrant identity is
 * taken from the VERIFIED caller context; clients can never register or
 * cancel on behalf of another student. The full registrant list is
 * Admin-only.
 */
@RestController
@RequestMapping("/api/v1/events")
public class EventRegistrationController {

    @Autowired
    private EventRegistrationService registrationService;

    @Autowired
    private PermissionGuard guard;

    @PostMapping("/{eventId}/register")
    public ResponseEntity<EventRegistrationResponse> register(
            @PathVariable UUID eventId,
            @RequestHeader("X-User-Id") String studentId,
            @RequestHeader(value = "X-User-Name", defaultValue = "Student") String studentName,
            @RequestHeader(value = "X-User-Email", defaultValue = "student@example.com") String studentEmail) {
        guard.requireStudent();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(registrationService.register(eventId, verifiedId(studentId),
                        TenantContext.name() != null ? TenantContext.name() : studentName,
                        TenantContext.email() != null ? TenantContext.email() : studentEmail));
    }

    @DeleteMapping("/{eventId}/register")
    public ResponseEntity<Void> cancelRegistration(
            @PathVariable UUID eventId,
            @RequestHeader("X-User-Id") String studentId) {
        guard.requireStudent();
        registrationService.cancelRegistration(eventId, verifiedId(studentId));
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{eventId}/registration-status")
    public EventRegistrationResponse getRegistrationStatus(
            @PathVariable UUID eventId,
            @RequestHeader("X-User-Id") String studentId) {
        guard.requireStudent();
        return registrationService.getRegistrationStatus(eventId, verifiedId(studentId));
    }

    /** Full registrant list — Admin only. */
    @GetMapping("/{eventId}/registrations")
    public List<EventRegistrationResponse> getEventRegistrations(@PathVariable UUID eventId) {
        guard.requireAdmin();
        return registrationService.getEventRegistrations(eventId);
    }

    @GetMapping("/registrations/my")
    public List<EventRegistrationResponse> getMyRegistrations(
            @RequestHeader("X-User-Id") String studentId) {
        guard.requireStudent();
        return registrationService.getMyRegistrations(verifiedId(studentId));
    }

    private String verifiedId(String headerStudentId) {
        String caller = TenantContext.callerId();
        if (caller == null) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        if (headerStudentId != null && !headerStudentId.isBlank() && !headerStudentId.equals(caller)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Identity mismatch with verified token");
        }
        return caller;
    }
}