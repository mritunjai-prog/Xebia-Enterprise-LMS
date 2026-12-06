package com.xebia.userservice.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TeamClient;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.userservice.model.Feedback;
import com.xebia.userservice.service.FeedbackService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Ownership-scoped feedback:
 *  - STUDENT: submits (stamped with the verified caller id) and reads own.
 *  - TEACHER: reads feedback about their team's students + feedback addressed
 *    to them as trainer.
 *  - ADMIN:   reads everything (optional ?studentId filter).
 */
@RestController
@RequestMapping("/api/v1/feedback")
public class FeedbackController {

    private final FeedbackService feedbackService;
    private final PermissionGuard guard;
    private final TeamClient teamClient;

    public FeedbackController(FeedbackService feedbackService, PermissionGuard guard, TeamClient teamClient) {
        this.feedbackService = feedbackService;
        this.guard = guard;
        this.teamClient = teamClient;
    }

    @GetMapping
    public List<Feedback> getFeedback(@RequestParam(required = false) String studentId) {
        guard.requireAuthenticated();
        String callerId = TenantContext.callerId();
        String role = TenantContext.role() == null ? "" : TenantContext.role().toUpperCase();

        if ("ADMIN".equals(role)) {
            return feedbackService.getAllFeedback(studentId);
        }
        if ("TEACHER".equals(role)) {
            Set<String> teamStudentIds = new HashSet<>(teamClient.trainerTeam(callerId).studentIds());
            return feedbackService.getAllFeedback(null).stream()
                    .filter(f -> (f.getStudentId() != null && teamStudentIds.contains(f.getStudentId()))
                            || callerId.equals(f.getTrainerId()))
                    .toList();
        }
        // Students: query parameter is IGNORED — strictly their own feedback.
        return feedbackService.getByStudentId(callerId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Feedback submitFeedback(@RequestBody Feedback feedback) {
        guard.requireStudent();
        String callerId = TenantContext.callerId();
        // Stamp the verified identity — a student can never submit for another.
        feedback.setId(null);
        feedback.setStudentId(callerId);
        if (feedback.getStudentName() == null || feedback.getStudentName().isBlank()) {
            feedback.setStudentName(TenantContext.name());
        }
        return feedbackService.submitFeedback(feedback);
    }
}