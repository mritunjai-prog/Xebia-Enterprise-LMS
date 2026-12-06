package com.xebia.batchservice.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.batchservice.model.Batch;
import com.xebia.batchservice.service.BatchService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/**
 * Ownership-scoped batches:
 *  - ADMIN: full platform access.
 *  - TEACHER: sees/creates/manages only batches they own or are allocated to;
 *    creation stamps createdBy/trainerId with the verified caller.
 *  - STUDENT: sees only batches they are enrolled in (read-only).
 * Also exposes the internal team endpoints used by cross-service ownership
 * checks (user-service directory scoping, assessment-service batch scoping).
 */
@RestController
@RequestMapping("/api/v1/batches")
public class BatchController {

    @Autowired
    private BatchService batchService;

    @Autowired
    private PermissionGuard guard;

    @GetMapping
    public List<Batch> getAllBatches() {
        guard.requireAuthenticated();
        return batchService.getVisibleBatches(TenantContext.callerId(), guard.isAdmin(), guard.hasRole("TEACHER"));
    }

    @PostMapping
    public Batch createBatch(@RequestBody Batch batch) {
        guard.requireTeacherOrAdmin();
        String callerId = TenantContext.callerId();
        // Stamp verified creator/owner — never trust client-supplied values.
        batch.setId(null);
        batch.setCreatedBy(callerId);
        batch.setCreatedByName(TenantContext.name());
        if (!guard.isAdmin()) {
            batch.setTrainerId(callerId);
        } else if (batch.getTrainerId() == null || batch.getTrainerId().isBlank()) {
            batch.setTrainerId(callerId);
        }
        return batchService.createBatch(batch);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Batch> updateBatch(@PathVariable String id, @RequestBody Batch batch) {
        requireManageable(id);
        Batch updated = batchService.updateBatch(id, batch);
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteBatch(@PathVariable String id) {
        requireManageable(id);
        batchService.deleteBatch(id);
        return ResponseEntity.noContent().build();
    }

    /** Cascade helper (Admin-driven trainer deletion, or self-cleanup). */
    @DeleteMapping("/created-by/{createdBy}")
    public ResponseEntity<Map<String, Object>> deleteBatchesByCreator(@PathVariable String createdBy) {
        String callerId = guard.callerId();
        if (!callerId.equals(createdBy) && !guard.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only delete your own batches");
        }
        int deleted = batchService.deleteBatchesByCreatedBy(createdBy);
        return ResponseEntity.ok(Map.of("deleted", deleted));
    }

    /**
     * Internal team endpoint for cross-service ownership checks.
     * Callable by the trainer themselves or an Admin (verified context only).
     */
    @GetMapping("/trainer/{trainerId}/team")
    public Map<String, Object> trainerTeam(@PathVariable String trainerId) {
        String callerId = TenantContext.callerId();
        if (callerId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        if (!callerId.equals(trainerId) && !guard.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only view your own team");
        }
        return batchService.trainerTeam(trainerId);
    }

    /** Internal endpoint: batch ids a student is enrolled in. */
    @GetMapping("/student/{studentId}/ids")
    public List<String> studentBatchIds(@PathVariable String studentId) {
        String callerId = TenantContext.callerId();
        if (callerId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        if (!callerId.equals(studentId) && !guard.isAdmin() && !guard.hasRole("TEACHER")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not allowed to view this enrollment");
        }
        return batchService.studentBatchIds(studentId);
    }

    /** Internal endpoint: course ids (and fallback titles) assigned to a student's batches. */
    @GetMapping("/student/{studentId}/courses")
    public Map<String, Object> studentCourseAccess(@PathVariable String studentId) {
        String callerId = TenantContext.callerId();
        if (callerId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        if (!callerId.equals(studentId) && !guard.isAdmin() && !guard.hasRole("TEACHER")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not allowed to view this enrollment");
        }
        return batchService.studentCourseAccess(studentId);
    }

    private void requireManageable(String id) {
        guard.requireTeacherOrAdmin();
        Batch batch = batchService.getBatchById(id).orElse(null);
        if (batch == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Batch not found");
        }
        if (!batchService.canManage(TenantContext.callerId(), guard.isAdmin(), batch)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This batch belongs to another trainer");
        }
    }
}