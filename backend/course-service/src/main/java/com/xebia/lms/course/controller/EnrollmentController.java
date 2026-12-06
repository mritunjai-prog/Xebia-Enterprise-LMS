package com.xebia.lms.course.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.lms.course.dto.EnrollmentStatusResponse;
import com.xebia.lms.course.entity.Course;
import com.xebia.lms.course.service.EnrollmentService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/**
 * ENROLLMENT IDENTITY: the caller id comes exclusively from the verified
 * context (JWT claims or gateway-injected headers via SecurityIdentityFilter).
 * Mutations are Student-only and always target the caller's own enrollments.
 */
@RestController
@RequestMapping("/enrollments")
public class EnrollmentController {

    private final EnrollmentService enrollmentService;
    private final PermissionGuard guard;

    public EnrollmentController(EnrollmentService enrollmentService, PermissionGuard guard) {
        this.enrollmentService = enrollmentService;
        this.guard = guard;
    }

    @PostMapping("/{courseId}")
    @ResponseStatus(HttpStatus.CREATED)
    public void enroll(
            @PathVariable("courseId") UUID courseId,
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        enrollmentService.enrollStudent(courseId, verifiedStudentId(headerStudentId));
    }

    @DeleteMapping("/{courseId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unenroll(
            @PathVariable("courseId") UUID courseId,
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        enrollmentService.unenrollStudent(courseId, verifiedStudentId(headerStudentId));
    }

    @GetMapping("/{courseId}/status")
    public EnrollmentStatusResponse getStatus(
            @PathVariable("courseId") UUID courseId,
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        boolean isEnrolled = enrollmentService.isEnrolled(courseId, verifiedStudentId(headerStudentId));
        return new EnrollmentStatusResponse(isEnrolled);
    }

    @GetMapping({"/my-courses", "/my"})
    public List<Course> getMyCourses(
            @RequestHeader(value = "X-User-Id", required = false) String headerStudentId) {
        return enrollmentService.getMyEnrolledCourses(verifiedStudentId(headerStudentId));
    }

    /**
     * Identity resolution: the verified context (JWT/gateway headers) wins;
     * a raw client header is only honored when it matches the verified id.
     * Anonymous callers are rejected — no TEMPORARY fallback identity.
     */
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