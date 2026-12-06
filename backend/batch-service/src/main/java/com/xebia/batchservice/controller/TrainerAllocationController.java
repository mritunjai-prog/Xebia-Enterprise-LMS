package com.xebia.batchservice.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.batchservice.model.TrainerAllocation;
import com.xebia.batchservice.service.TrainerAllocationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/**
 * Trainer allocations:
 *  - ADMIN: full CRUD (writes are Admin-only per the role matrix).
 *  - TEACHER: read-only, strictly their OWN allocations.
 */
@RestController
@RequestMapping("/api/v1/allocations")
public class TrainerAllocationController {

    @Autowired
    private TrainerAllocationService allocationService;

    @Autowired
    private PermissionGuard guard;

    @GetMapping
    public List<TrainerAllocation> getAllocations(
            @RequestParam(required = false) String trainerId,
            @RequestParam(required = false) String batchId,
            @RequestParam(required = false) String courseId,
            @RequestParam(required = false) String status) {
        guard.requireTeacherOrAdmin();
        if (guard.isAdmin()) {
            return allocationService.getAllocations(trainerId, batchId, courseId, status);
        }
        // Trainers only ever see their own allocations — query trainerId forced.
        return allocationService.getAllocations(TenantContext.callerId(), batchId, courseId, status);
    }

    @GetMapping("/{id}")
    public ResponseEntity<TrainerAllocation> getAllocationById(@PathVariable String id) {
        guard.requireTeacherOrAdmin();
        return allocationService.getAllocationById(id)
                .map(allocation -> {
                    if (!guard.isAdmin() && !TenantContext.callerId().equals(allocation.getTrainerId())) {
                        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not your allocation");
                    }
                    return ResponseEntity.ok(allocation);
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @PostMapping
    public TrainerAllocation createAllocation(@RequestBody TrainerAllocation allocation) {
        guard.requireAdmin();
        return allocationService.createAllocation(allocation);
    }

    @PutMapping("/{id}")
    public ResponseEntity<TrainerAllocation> updateAllocation(@PathVariable String id,
                                                              @RequestBody TrainerAllocation allocation) {
        guard.requireAdmin();
        TrainerAllocation updated = allocationService.updateAllocation(id, allocation);
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteAllocation(@PathVariable String id) {
        guard.requireAdmin();
        allocationService.deleteAllocation(id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/trainer/{trainerId}")
    public ResponseEntity<Map<String, Object>> deleteAllocationsByTrainer(@PathVariable String trainerId) {
        String callerId = guard.callerId();
        if (!callerId.equals(trainerId) && !guard.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only delete your own allocations");
        }
        int deleted = allocationService.deleteAllocationsByTrainerId(trainerId);
        return ResponseEntity.ok(Map.of("deleted", deleted));
    }

    @DeleteMapping("/batch/{batchId}")
    public ResponseEntity<Map<String, Object>> deleteAllocationsByBatch(@PathVariable String batchId) {
        guard.requireAdmin();
        int deleted = allocationService.deleteAllocationsByBatchId(batchId);
        return ResponseEntity.ok(Map.of("deleted", deleted));
    }

    @PostMapping("/bulk")
    public List<TrainerAllocation> createBulkAllocations(@RequestBody List<TrainerAllocation> allocations) {
        guard.requireAdmin();
        return allocationService.createBulkAllocations(allocations);
    }

    @GetMapping("/dashboard")
    public Map<String, Object> getDashboardSummary() {
        guard.requireTeacherOrAdmin();
        return allocationService.getDashboardSummary();
    }

    @GetMapping("/analytics")
    public Map<String, Object> getAnalytics() {
        guard.requireTeacherOrAdmin();
        return allocationService.getAnalytics();
    }

    @GetMapping("/trainer/{trainerId}")
    public List<TrainerAllocation> getTrainerAllocations(@PathVariable String trainerId) {
        guard.requireTeacherOrAdmin();
        if (!guard.isAdmin() && !TenantContext.callerId().equals(trainerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only view your own allocations");
        }
        return allocationService.getAllocations(trainerId, null, null, null);
    }

    @GetMapping("/batch/{batchId}")
    public List<TrainerAllocation> getBatchAllocations(@PathVariable String batchId) {
        guard.requireTeacherOrAdmin();
        List<TrainerAllocation> allocations = allocationService.getAllocations(null, batchId, null, null);
        if (guard.isAdmin()) {
            return allocations;
        }
        String callerId = TenantContext.callerId();
        return allocations.stream().filter(a -> callerId.equals(a.getTrainerId())).toList();
    }

    @GetMapping("/course/{courseId}")
    public List<TrainerAllocation> getCourseAllocations(@PathVariable String courseId) {
        guard.requireTeacherOrAdmin();
        List<TrainerAllocation> allocations = allocationService.getAllocations(null, null, courseId, null);
        if (guard.isAdmin()) {
            return allocations;
        }
        String callerId = TenantContext.callerId();
        return allocations.stream().filter(a -> callerId.equals(a.getTrainerId())).toList();
    }
}