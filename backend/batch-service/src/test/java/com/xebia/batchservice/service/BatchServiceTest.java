package com.xebia.batchservice.service;

import com.xebia.batchservice.model.Batch;
import com.xebia.batchservice.model.TrainerAllocation;
import com.xebia.batchservice.repository.BatchRepository;
import com.xebia.batchservice.repository.TrainerAllocationRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BatchServiceTest {

    @Mock
    private BatchRepository batchRepository;

    @Mock
    private TrainerAllocationRepository allocationRepository;

    @InjectMocks
    private BatchService batchService;

    @Test
    @SuppressWarnings("unchecked")
    void studentCourseAccessIncludesDirectAndAllocatedCoursesOnlyForStudentBatches() {
        Batch enrolledWithId = new Batch();
        enrolledWithId.setId("batch-1");
        enrolledWithId.setCourseId("course-1");
        enrolledWithId.setCourse("Ignored Title");
        enrolledWithId.setStudents(List.of("student-1", "student-2"));

        Batch enrolledTitleOnly = new Batch();
        enrolledTitleOnly.setId("batch-2");
        enrolledTitleOnly.setCourse("Legacy Course Title");
        enrolledTitleOnly.setStudents(List.of("student-1"));

        Batch otherBatch = new Batch();
        otherBatch.setId("batch-3");
        otherBatch.setCourseId("course-other");
        otherBatch.setStudents(List.of("student-2"));

        TrainerAllocation activeAlloc = new TrainerAllocation();
        activeAlloc.setBatchId("batch-1");
        activeAlloc.setCourseId("course-allocated");
        activeAlloc.setStatus("active");

        TrainerAllocation otherBatchAlloc = new TrainerAllocation();
        otherBatchAlloc.setBatchId("batch-3");
        otherBatchAlloc.setCourseId("course-other-alloc");
        otherBatchAlloc.setStatus("active");

        when(batchRepository.findAll()).thenReturn(List.of(enrolledWithId, enrolledTitleOnly, otherBatch));
        when(allocationRepository.findByStatus("active")).thenReturn(List.of(activeAlloc, otherBatchAlloc));

        Map<String, Object> access = batchService.studentCourseAccess("student-1");

        assertThat((List<String>) access.get("courseIds"))
                .containsExactlyInAnyOrder("course-1", "course-allocated");
        assertThat((List<String>) access.get("courseTitles"))
                .containsExactly("Legacy Course Title");
    }
}
