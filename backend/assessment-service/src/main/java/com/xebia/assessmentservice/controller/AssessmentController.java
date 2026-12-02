package com.xebia.assessmentservice.controller;

import com.xebia.assessmentservice.model.Assessment;
import com.xebia.assessmentservice.service.AssessmentService;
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
 * Assessment ownership:
 *  - ADMIN: full access.
 *  - TEACHER: sees/creates/edits only assessments they created or that target
 *    their own batches; creation stamps createdBy with the verified caller.
 *  - STUDENT: only the answer-key-stripped /student view of assessments
 *    assigned to their batches (global/open ones when they have no batches).
 */
@RestController
@RequestMapping("/api/v1/assessments")
public class AssessmentController {

    @Autowired
    private AssessmentService assessmentService;

    @Autowired
    private PermissionGuard guard;

    @Autowired
    private TeamClient teamClient;

    @GetMapping
    public List<Assessment> getAllAssessments() {
        guard.requireTeacherOrAdmin(); // gateway also blocks STUDENT from the key-bearing view
        String callerId = TenantContext.callerId();
        if (guard.isAdmin()) {
            return assessmentService.getAllAssessments();
        }
        Set<String> teamBatchIds = teamClient.trainerTeam(callerId).batchIds().stream()
                .collect(HashSet::new, HashSet::add, HashSet::addAll);
        return assessmentService.getAllAssessments().stream()
                .filter(a -> callerId.equals(a.getCreatedBy()) || intersects(a.getBatches(), teamBatchIds))
                .toList();
    }

    /**
     * Student-safe view: every question without correctAnswer / explanation,
     * restricted to assessments assigned to the caller's batches (global open
     * assessments when the student has no batches).
     */
    @GetMapping("/student")
    public List<java.util.Map<String, Object>> getAssessmentsForStudents() {
        guard.requireStudent();
        List<String> myBatchIds = teamClient.studentBatchIds(TenantContext.callerId());
        List<Assessment> source = myBatchIds.isEmpty()
                ? assessmentService.getAllAssessments() // no batches -> global open assessments
                : assessmentService.getAllAssessments().stream()
                        .filter(a -> a.getBatches() == null || a.getBatches().isEmpty()
                                || intersects(a.getBatches(), new HashSet<>(myBatchIds)))
                        .toList();
        return buildStudentViews(source);
    }

    @PostMapping
    public Assessment createAssessment(@RequestBody Assessment assessment) {
        guard.requireTeacherOrAdmin();
        String callerId = TenantContext.callerId();
        if (!guard.isAdmin()) {
            // Trainers may only target their own batches.
            Set<String> teamBatchIds = new HashSet<>(teamClient.trainerTeam(callerId).batchIds());
            List<String> targets = assessment.getBatches();
            if (targets != null && !targets.isEmpty() && !teamBatchIds.containsAll(targets)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only assign assessments to your own batches");
            }
            assessment.setCreatedBy(callerId); // stamp verified creator
        } else if (assessment.getCreatedBy() == null || assessment.getCreatedBy().isBlank()) {
            assessment.setCreatedBy(callerId);
        }
        return assessmentService.createAssessment(assessment);
    }

    @PutMapping("/{id}")
    public Assessment updateAssessment(@PathVariable String id, @RequestBody Assessment assessment) {
        requireOwned(id);
        return assessmentService.updateAssessment(id, assessment);
    }

    @DeleteMapping("/{id}")
    public void deleteAssessment(@PathVariable String id) {
        requireOwned(id);
        assessmentService.deleteAssessment(id);
    }

    @DeleteMapping("/created-by/{createdBy}")
    public ResponseEntity<java.util.Map<String, Integer>> deleteByCreator(@PathVariable String createdBy) {
        String callerId = guard.callerId();
        if (!callerId.equals(createdBy) && !guard.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only delete your own assessments");
        }
        return ResponseEntity.ok(assessmentService.deleteAssessmentsByCreatedBy(createdBy));
    }

    /** Cascade helper for batch deletion — Admin action. */
    @DeleteMapping("/batch/{batchId}")
    public ResponseEntity<java.util.Map<String, Integer>> deleteByBatchId(@PathVariable String batchId) {
        guard.requireAdmin();
        return ResponseEntity.ok(assessmentService.deleteByBatchId(batchId));
    }

    // ------------------------------------------------------------------

    private void requireOwned(String id) {
        guard.requireTeacherOrAdmin();
        Assessment existing = assessmentService.getAllAssessments().stream()
                .filter(a -> id.equals(a.getId()))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));
        if (guard.isAdmin()) {
            return;
        }
        String callerId = TenantContext.callerId();
        boolean owner = callerId.equals(existing.getCreatedBy());
        boolean teamBatch = !owner && intersects(existing.getBatches(),
                new HashSet<>(teamClient.trainerTeam(callerId).batchIds()));
        if (!owner && !teamBatch) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This assessment belongs to another trainer");
        }
    }

    private boolean intersects(List<String> assessmentBatches, Set<String> other) {
        if (assessmentBatches == null || assessmentBatches.isEmpty() || other.isEmpty()) {
            return false;
        }
        return assessmentBatches.stream().anyMatch(other::contains);
    }

    /** Strips answer keys (correctAnswer/explanation/coding solutions) — student-safe projection. */
    private List<java.util.Map<String, Object>> buildStudentViews(List<Assessment> assessments) {
        List<java.util.Map<String, Object>> out = new java.util.ArrayList<>();
        for (Assessment a : assessments) {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("id", a.getId());
            m.put("title", a.getTitle());
            m.put("description", a.getDescription());
            m.put("instructions", a.getInstructions());
            m.put("difficulty", a.getDifficulty());
            m.put("marks", a.getMarks());
            m.put("passingMarks", a.getPassingMarks());
            m.put("duration", a.getDuration());
            m.put("startDate", a.getStartDate());
            m.put("startTime", a.getStartTime());
            m.put("endDate", a.getEndDate());
            m.put("endTime", a.getEndTime());
            m.put("attemptsAllowed", a.getAttemptsAllowed());
            m.put("autoGrade", a.getAutoGrade());
            m.put("manualGrade", a.getManualGrade());
            m.put("status", a.getStatus());
            m.put("type", a.getType());
            m.put("createdBy", a.getCreatedBy());
            m.put("createdAt", a.getCreatedAt());
            m.put("topic", a.getTopic());
            m.put("batches", a.getBatches());
            m.put("shuffleQuestions", a.getShuffleQuestions());
            m.put("randomizeOptions", a.getRandomizeOptions());
            m.put("negativeMarking", a.getNegativeMarking());
            m.put("negativeMarksValue", a.getNegativeMarksValue());
            m.put("autoSubmit", a.getAutoSubmit());
            List<java.util.Map<String, Object>> questions = new java.util.ArrayList<>();
            if (a.getQuestions() != null) {
                for (com.xebia.assessmentservice.model.Question q : a.getQuestions()) {
                    java.util.Map<String, Object> qm = new java.util.LinkedHashMap<>();
                    qm.put("id", q.getId());
                    qm.put("type", q.getType());
                    qm.put("question", q.getQuestion());
                    qm.put("marks", q.getMarks());
                    qm.put("required", q.getRequired());
                    qm.put("options", q.getOptions());
                    // Share only student-facing type settings. Coding expected outputs
                    // for hidden test cases and any answer-key metadata stay server-side.
                    if (q.getExtraFields() != null) {
                        q.getExtraFields().forEach((key, value) -> {
                            if (key.startsWith("coding") && !key.toLowerCase().contains("solution")) {
                                if ("codingTestCases".equals(key) && value instanceof List<?> cases) {
                                    qm.put(key, cases.stream().filter(c -> c instanceof java.util.Map<?, ?> cm
                                            && "public".equalsIgnoreCase(String.valueOf(cm.get("visibility")))).toList());
                                } else {
                                    qm.put(key, value);
                                }
                            } else if (key.startsWith("fileUpload")) {
                                qm.put(key, value);
                            }
                        });
                    }
                    questions.add(qm);
                }
            }
            m.put("questions", questions);
            out.add(m);
        }
        return out;
    }
}