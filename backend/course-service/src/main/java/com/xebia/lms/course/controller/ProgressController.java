package com.xebia.lms.course.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.lms.course.dto.ProgressSummaryResponse;
import com.xebia.lms.course.dto.UpdateAccessRequest;
import com.xebia.lms.course.service.ProgressTrackingService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

/**
 * Progress tracking is strictly per verified student: completions and
 * access updates mutate only the caller's own progress records.
 */
@RestController
@RequestMapping("/progress")
public class ProgressController {

    private final ProgressTrackingService progressService;
    private final PermissionGuard guard;

    public ProgressController(ProgressTrackingService progressService, PermissionGuard guard) {
        this.progressService = progressService;
        this.guard = guard;
    }

    @PostMapping("/course/{courseId}/submodule/{submoduleId}/complete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markSubmoduleComplete(
            @PathVariable("courseId") UUID courseId,
            @PathVariable("submoduleId") UUID submoduleId,
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        progressService.markSubmoduleComplete(courseId, submoduleId, verifiedStudentId(headerStudentId));
    }

    @PostMapping("/course/{courseId}/access")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateAccess(
            @PathVariable("courseId") UUID courseId,
            @RequestBody UpdateAccessRequest request,
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        progressService.updateLastAccessed(courseId, request.getSubmoduleId(), request.getContentId(),
                verifiedStudentId(headerStudentId));
    }

    @GetMapping("/course/{courseId}")
    public ProgressSummaryResponse getCourseProgress(
            @PathVariable("courseId") UUID courseId,
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        return progressService.getCourseProgress(courseId, verifiedStudentId(headerStudentId));
    }

    /** Verified caller id — raw headers never trusted over the JWT context. */
    private String verifiedStudentId(String headerStudentId) {
        guard.requireAuthenticated();
        String caller = TenantContext.callerId();
        if (caller == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        if (headerStudentId != null && !headerStudentId.isBlank() && !headerStudentId.equals(caller)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Identity mismatch with verified token");
        }
        return caller;
    }
}