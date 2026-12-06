package com.xebia.assessmentservice.controller;

import com.xebia.assessmentservice.service.AssessmentCacheService;
import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/**
 * Draft autosave — strictly the student's own.
 * The path studentId MUST equal the verified caller id (403 otherwise).
 */
@RestController
@RequestMapping("/api/v1/assessments/drafts")
public class DraftController {

    @Autowired
    private AssessmentCacheService cacheService;

    @Autowired
    private PermissionGuard guard;

    @PostMapping("/{studentId}/{assessmentId}")
    public void saveDraft(@PathVariable String studentId, @PathVariable String assessmentId, @RequestBody Map<String, Object> draftData) {
        requireOwnDraft(studentId);
        cacheService.saveDraft(studentId, assessmentId, draftData);
    }

    @GetMapping("/{studentId}/{assessmentId}")
    public Object getDraft(@PathVariable String studentId, @PathVariable String assessmentId) {
        requireOwnDraft(studentId);
        return cacheService.getDraft(studentId, assessmentId);
    }

    @DeleteMapping("/{studentId}/{assessmentId}")
    public void deleteDraft(@PathVariable String studentId, @PathVariable String assessmentId) {
        requireOwnDraft(studentId);
        cacheService.deleteDraft(studentId, assessmentId);
    }

    private void requireOwnDraft(String studentId) {
        guard.requireStudent();
        String callerId = TenantContext.callerId();
        if (callerId == null || !callerId.equals(studentId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only access your own drafts");
        }
    }
}