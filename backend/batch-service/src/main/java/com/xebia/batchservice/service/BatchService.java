package com.xebia.batchservice.service;

import com.xebia.batchservice.model.Batch;
import com.xebia.batchservice.model.TrainerAllocation;
import com.xebia.batchservice.repository.BatchRepository;
import com.xebia.batchservice.repository.TrainerAllocationRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Service
public class BatchService {
    @Autowired
    private BatchRepository batchRepository;

    @Autowired
    private TrainerAllocationRepository allocationRepository;

    public List<Batch> getAllBatches() {
        return batchRepository.findAll();
    }

    public Optional<Batch> getBatchById(String id) {
        return batchRepository.findById(id);
    }

    public Batch createBatch(Batch batch) {
        return batchRepository.save(batch);
    }

    public Batch updateBatch(String id, Batch updated) {
        Optional<Batch> existing = batchRepository.findById(id);
        if (existing.isPresent()) {
            Batch batch = existing.get();
            if (updated.getName() != null) batch.setName(updated.getName());
            if (updated.getCourse() != null) batch.setCourse(updated.getCourse());
            if (updated.getStatus() != null) batch.setStatus(updated.getStatus());
            if (updated.getStudentCount() != null) batch.setStudentCount(updated.getStudentCount());
            if (updated.getIcon() != null) batch.setIcon(updated.getIcon());
            if (updated.getStudents() != null) batch.setStudents(updated.getStudents());
            return batchRepository.save(batch);
        }
        return batchRepository.save(updated);
    }

    public void updateBatchFields(String batchId, String trainerId, String courseId,
                                   String academicSession, String startDate, String endDate) {
        Optional<Batch> existing = batchRepository.findById(batchId);
        if (existing.isPresent()) {
            Batch batch = existing.get();
            if (trainerId != null) batch.setTrainerId(trainerId);
            if (courseId != null) batch.setCourseId(courseId);
            if (academicSession != null) batch.setAcademicSession(academicSession);
            if (startDate != null) batch.setStartDate(startDate);
            if (endDate != null) batch.setEndDate(endDate);
            batchRepository.save(batch);
        }
    }

    public void deleteBatch(String id) {
        batchRepository.deleteById(id);
    }

    @org.springframework.transaction.annotation.Transactional
    public int deleteBatchesByCreatedBy(String createdBy) {
        java.util.List<Batch> batches = batchRepository.findByCreatedBy(createdBy);
        int count = batches.size();
        batchRepository.deleteByCreatedBy(createdBy);
        return count;
    }

    public Batch addStudentToBatch(String batchId, String studentId) {
        Optional<Batch> existing = batchRepository.findById(batchId);
        if (existing.isPresent()) {
            Batch batch = existing.get();
            if (batch.getStudents() == null) {
                batch.setStudents(new java.util.ArrayList<>());
            }
            if (!batch.getStudents().contains(studentId)) {
                batch.getStudents().add(studentId);
                batch.setStudentCount(batch.getStudents().size());
                return batchRepository.save(batch);
            }
        }
        return existing.orElse(null);
    }

    public Batch removeStudentFromBatch(String batchId, String studentId) {
        Optional<Batch> existing = batchRepository.findById(batchId);
        if (existing.isPresent() && existing.get().getStudents() != null && existing.get().getStudents().contains(studentId)) {
            Batch batch = existing.get();
            batch.getStudents().remove(studentId);
            batch.setStudentCount(batch.getStudents().size());
            return batchRepository.save(batch);
        }
        return existing.orElse(null);
    }

    // ------------------------------------------------------------------
    // Ownership scoping (Authentication Redesign — Phase 4B)
    // ------------------------------------------------------------------

    /**
     * ACTIVE trainer allocations: the trainer's team is defined by batches
     * where trainerId == caller, createdBy == caller, or an active
     * TrainerAllocation assigns trainerId == caller.
     */
    public Set<String> allocatedBatchIds(String trainerId) {
        Set<String> ids = new LinkedHashSet<>();
        for (TrainerAllocation allocation : allocationRepository.findByTrainerIdAndStatus(trainerId, "active")) {
            if (allocation.getBatchId() != null) {
                ids.add(allocation.getBatchId());
            }
        }
        return ids;
    }

    /** Batches visible to the caller: Admin=all, Trainer=owned/allocated, Student=enrolled. */
    public List<Batch> getVisibleBatches(String callerId, boolean isAdmin, boolean isTeacher) {
        List<Batch> all = batchRepository.findAll();
        if (isAdmin) {
            return all;
        }
        Set<String> allocated = allocatedBatchIds(callerId);
        List<Batch> out = new ArrayList<>();
        for (Batch batch : all) {
            boolean owns = callerId.equals(batch.getTrainerId()) || callerId.equals(batch.getCreatedBy());
            boolean allocatedHere = allocated.contains(batch.getId());
            boolean enrolled = batch.getStudents() != null && batch.getStudents().contains(callerId);
            if (isTeacher ? (owns || allocatedHere) : enrolled) {
                out.add(batch);
            }
        }
        return out;
    }

    /** True when the caller may mutate this batch (Admin, owner, or allocated trainer). */
    public boolean canManage(String callerId, boolean isAdmin, Batch batch) {
        if (isAdmin || batch == null) {
            return isAdmin || (batch != null && callerId != null);
        }
        return callerId.equals(batch.getTrainerId())
                || callerId.equals(batch.getCreatedBy())
                || allocatedBatchIds(callerId).contains(batch.getId());
    }

    /**
     * Trainer team payload for cross-service ownership checks (TeamClient):
     * owned + allocated batch ids and the union of their student ids.
     */
    public java.util.Map<String, Object> trainerTeam(String trainerId) {
        Set<String> batchIds = new LinkedHashSet<>(allocatedBatchIds(trainerId));
        Set<String> studentIds = new LinkedHashSet<>();
        for (Batch batch : batchRepository.findAll()) {
            boolean owns = trainerId.equals(batch.getTrainerId()) || trainerId.equals(batch.getCreatedBy());
            if (owns || batchIds.contains(batch.getId())) {
                batchIds.add(batch.getId());
                if (batch.getStudents() != null) {
                    studentIds.addAll(batch.getStudents());
                }
            }
        }
        return java.util.Map.of("batchIds", List.copyOf(batchIds), "studentIds", List.copyOf(studentIds));
    }

    /** Batch ids the given student is enrolled in. */
    public List<String> studentBatchIds(String studentId) {
        List<String> out = new ArrayList<>();
        for (Batch batch : batchRepository.findAll()) {
            if (batch.getStudents() != null && batch.getStudents().contains(studentId)) {
                out.add(batch.getId());
            }
        }
        return out;
    }

    /**
     * Course ids (plus fallback titles when courseId is unset) assigned to any
     * batch the student belongs to, including active TrainerAllocations.
     */
    public java.util.Map<String, Object> studentCourseAccess(String studentId) {
        Set<String> batchIds = new LinkedHashSet<>();
        Set<String> courseIds = new LinkedHashSet<>();
        Set<String> courseTitles = new LinkedHashSet<>();

        for (Batch batch : batchRepository.findAll()) {
            if (batch.getStudents() != null && batch.getStudents().contains(studentId)) {
                batchIds.add(batch.getId());
                if (batch.getCourseId() != null && !batch.getCourseId().isBlank()) {
                    courseIds.add(batch.getCourseId().trim());
                } else if (batch.getCourse() != null && !batch.getCourse().isBlank()) {
                    courseTitles.add(batch.getCourse().trim());
                }
            }
        }

        if (!batchIds.isEmpty()) {
            for (TrainerAllocation allocation : allocationRepository.findByStatus("active")) {
                if (batchIds.contains(allocation.getBatchId())
                        && allocation.getCourseId() != null
                        && !allocation.getCourseId().isBlank()) {
                    courseIds.add(allocation.getCourseId().trim());
                }
            }
        }

        return java.util.Map.of(
                "courseIds", List.copyOf(courseIds),
                "courseTitles", List.copyOf(courseTitles)
        );
    }
}