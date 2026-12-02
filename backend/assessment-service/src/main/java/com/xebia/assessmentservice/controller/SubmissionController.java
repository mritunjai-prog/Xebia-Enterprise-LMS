package com.xebia.assessmentservice.controller;

import com.xebia.assessmentservice.model.Submission;
import com.xebia.assessmentservice.service.SubmissionService;
import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TeamClient;
import com.xebia.lms.common.security.TenantContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Submission ownership:
 *  - STUDENT: creates only their OWN submissions (studentId forced to the
 *    verified caller; client-supplied scores/grades are ignored) and reads
 *    only their own.
 *  - TEACHER: reads/grades submissions of their team's students only
 *    (grading stamps evaluatedBy).
 *  - ADMIN: full access.
 */
@RestController
@RequestMapping("/api/v1/submissions")
public class SubmissionController {

    @Autowired
    private SubmissionService submissionService;

    @Autowired
    private PermissionGuard guard;

    @Autowired
    private TeamClient teamClient;

    @GetMapping
    public List<Submission> getAllSubmissions(@RequestParam(required = false) String studentId) {
        guard.requireAuthenticated();
        String callerId = TenantContext.callerId();
        if (guard.isAdmin()) {
            return studentId != null ? submissionService.getSubmissionsByStudent(studentId)
                    : submissionService.getAllSubmissions();
        }
        if (guard.hasRole("TEACHER")) {
            if (studentId != null && !teamStudentIds(callerId).contains(studentId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This student is not in your team");
            }
            Set<String> team = teamStudentIds(callerId);
            return submissionService.getAllSubmissions().stream()
                    .filter(s -> s.getStudentId() != null && team.contains(s.getStudentId()))
                    .toList();
        }
        // Students: strictly their own — query parameter ignored.
        return submissionService.getSubmissionsByStudent(callerId);
    }

    @PostMapping
    public Submission createSubmission(@RequestBody Submission submission) {
        guard.requireStudent();
        String callerId = TenantContext.callerId();
        // Force identity + ignore any client-supplied grading material.
        submission.setId(null);
        submission.setStudentId(callerId);
        submission.setScore(null);
        submission.setPercentage(null);
        submission.setIsEvaluated(false);
        submission.setEvaluatedBy(null);
        submission.setRemarks(null);
        return submissionService.createSubmission(submission);
    }

    /** Grading — Trainer (team-scoped) or Admin only; stamps evaluatedBy. */
    @PutMapping("/{id}")
    public Submission updateSubmission(@PathVariable String id, @RequestBody Submission submission) {
        guard.requireTeacherOrAdmin();
        Submission existing = submissionService.getById(id);
        if (existing == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Submission not found");
        }
        if (!guard.isAdmin()) {
            String callerId = TenantContext.callerId();
            if (existing.getStudentId() == null || !teamStudentIds(callerId).contains(existing.getStudentId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This submission is not in your team");
            }
            submission.setEvaluatedBy(callerId); // verified grader
        }
        submission.setId(id);
        submission.setStudentId(existing.getStudentId()); // ownership immutable
        return submissionService.updateSubmission(id, submission);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSubmission(@PathVariable String id) {
        guard.requireAdmin();
        submissionService.deleteSubmission(id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/all")
    public ResponseEntity<?> deleteAllSubmissions() {
        guard.requireAdmin();
        submissionService.deleteAllSubmissions();
        return ResponseEntity.ok().body("All submissions deleted");
    }

    private Set<String> teamStudentIds(String trainerId) {
        return new HashSet<>(teamClient.trainerTeam(trainerId).studentIds());
    }
}