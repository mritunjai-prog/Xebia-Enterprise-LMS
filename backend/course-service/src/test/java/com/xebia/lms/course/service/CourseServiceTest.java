package com.xebia.lms.course.service;

import com.xebia.lms.common.security.CurrentUser;
import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TeamClient;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.lms.course.entity.Course;
import com.xebia.lms.course.entity.Enrollment;
import com.xebia.lms.course.repository.ContentItemRepository;
import com.xebia.lms.course.repository.CourseModuleRepository;
import com.xebia.lms.course.repository.CourseRepository;
import com.xebia.lms.course.repository.EnrollmentRepository;
import com.xebia.lms.course.repository.SubModuleRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CourseServiceTest {

    private static final UUID TENANT_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID STUDENT_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID ADMIN_ID = UUID.fromString("33333333-3333-3333-3333-333333333333");

    @Mock private CourseRepository courseRepository;
    @Mock private CourseModuleRepository moduleRepository;
    @Mock private SubModuleRepository subModuleRepository;
    @Mock private ContentItemRepository contentItemRepository;
    @Mock private EnrollmentRepository enrollmentRepository;
    @Mock private TeamClient teamClient;

    private CourseService courseService;
    private EnrollmentService enrollmentService;

    private Course batchCoursePublished;
    private Course batchCourseDraft;
    private Course unassignedPublishedCourse;

    @BeforeEach
    void setUp() {
        PermissionGuard guard = new PermissionGuard();
        courseService = new CourseService(
                courseRepository, moduleRepository, subModuleRepository, contentItemRepository, guard, teamClient);
        enrollmentService = new EnrollmentService(enrollmentRepository, courseRepository, courseService, teamClient);

        batchCoursePublished = course(UUID.fromString("50000000-0000-0000-0000-000000000001"), "Batch Course", true);
        batchCourseDraft = course(UUID.fromString("50000000-0000-0000-0000-000000000002"), "Batch Draft", false);
        unassignedPublishedCourse = course(UUID.fromString("50000000-0000-0000-0000-000000000003"), "Other Batch Course", true);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void studentListReturnsOnlyPublishedBatchAssignedCourses() {
        TenantContext.set(new CurrentUser(STUDENT_ID, TENANT_ID, List.of("STUDENT")));
        when(courseRepository.findByTenantId(TENANT_ID))
                .thenReturn(List.of(batchCoursePublished, batchCourseDraft, unassignedPublishedCourse));
        when(teamClient.studentCourseAccess(STUDENT_ID.toString()))
                .thenReturn(new TeamClient.StudentCourseAccess(
                        List.of(batchCoursePublished.getId().toString(), batchCourseDraft.getId().toString()),
                        List.of()));

        List<Course> visible = courseService.list();

        assertThat(visible).containsExactly(batchCoursePublished);
    }

    @Test
    void adminListReturnsAllTenantCoursesIncludingDrafts() {
        TenantContext.set(new CurrentUser(ADMIN_ID, TENANT_ID, List.of("ADMIN")));
        when(courseRepository.findByTenantId(TENANT_ID))
                .thenReturn(List.of(batchCoursePublished, batchCourseDraft, unassignedPublishedCourse));

        List<Course> visible = courseService.list();

        assertThat(visible).containsExactly(batchCoursePublished, batchCourseDraft, unassignedPublishedCourse);
    }

    @Test
    void studentHierarchyRejectsUnassignedOrDraftCourses() {
        TenantContext.set(new CurrentUser(STUDENT_ID, TENANT_ID, List.of("STUDENT")));
        when(courseRepository.findById(unassignedPublishedCourse.getId())).thenReturn(Optional.of(unassignedPublishedCourse));
        when(courseRepository.findById(batchCoursePublished.getId())).thenReturn(Optional.of(batchCoursePublished));
        when(teamClient.studentCourseAccess(STUDENT_ID.toString()))
                .thenReturn(new TeamClient.StudentCourseAccess(List.of(batchCoursePublished.getId().toString()), List.of()));
        when(moduleRepository.findByCourseIdOrderByPositionAsc(batchCoursePublished.getId())).thenReturn(List.of());

        assertThatThrownBy(() -> courseService.getHierarchy(unassignedPublishedCourse.getId()))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        assertThat(courseService.getHierarchy(batchCoursePublished.getId()).course()).isEqualTo(batchCoursePublished);
    }

    @Test
    void studentEnrollmentBlocksUnassignedCoursesAndFiltersMyEnrolledCourses() {
        TenantContext.set(new CurrentUser(STUDENT_ID, TENANT_ID, List.of("STUDENT")));
        when(courseRepository.findById(unassignedPublishedCourse.getId())).thenReturn(Optional.of(unassignedPublishedCourse));
        when(teamClient.studentCourseAccess(STUDENT_ID.toString()))
                .thenReturn(new TeamClient.StudentCourseAccess(List.of(batchCoursePublished.getId().toString()), List.of()));

        assertThatThrownBy(() -> enrollmentService.enrollStudent(unassignedPublishedCourse.getId(), STUDENT_ID.toString()))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        verify(enrollmentRepository, never()).save(any(Enrollment.class));

        Enrollment staleEnrollment = new Enrollment();
        staleEnrollment.setCourse(unassignedPublishedCourse);
        Enrollment validEnrollment = new Enrollment();
        validEnrollment.setCourse(batchCoursePublished);
        when(enrollmentRepository.findByTenantIdAndStudentId(TENANT_ID, STUDENT_ID.toString()))
                .thenReturn(List.of(staleEnrollment, validEnrollment));

        assertThat(enrollmentService.getMyEnrolledCourses(STUDENT_ID.toString()))
                .containsExactly(batchCoursePublished);
    }

    private static Course course(UUID id, String title, boolean published) {
        Course c = new Course();
        c.setId(id);
        c.setTenantId(TENANT_ID);
        c.setTitle(title);
        c.setPublished(published);
        return c;
    }
}
