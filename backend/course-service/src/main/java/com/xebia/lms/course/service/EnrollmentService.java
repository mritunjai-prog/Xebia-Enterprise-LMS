package com.xebia.lms.course.service;

import com.xebia.lms.common.security.TeamClient;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.lms.course.entity.Course;
import com.xebia.lms.course.entity.Enrollment;
import com.xebia.lms.course.repository.CourseRepository;
import com.xebia.lms.course.repository.EnrollmentRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class EnrollmentService {

    private final EnrollmentRepository enrollmentRepository;
    private final CourseRepository courseRepository;
    private final CourseService courseService;
    private final TeamClient teamClient;

    public EnrollmentService(EnrollmentRepository enrollmentRepository, CourseRepository courseRepository,
                             CourseService courseService, TeamClient teamClient) {
        this.enrollmentRepository = enrollmentRepository;
        this.courseRepository = courseRepository;
        this.courseService = courseService;
        this.teamClient = teamClient;
    }

    @Transactional
    public void enrollStudent(UUID courseId, String studentId) {
        UUID tenantId = TenantContext.tenantId();
        Course course = courseRepository.findById(courseId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Course not found"));

        TeamClient.StudentCourseAccess access = teamClient.studentCourseAccess(studentId);
        if (!courseService.isCourseAccessibleToStudent(course, access)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only enroll in courses assigned to your batch");
        }

        if (enrollmentRepository.existsByTenantIdAndCourse_IdAndStudentId(tenantId, courseId, studentId)) {
            return; // Already enrolled
        }

        Enrollment enrollment = new Enrollment();
        enrollment.setCourse(course);
        enrollment.setStudentId(studentId);
        enrollment.setTenantId(tenantId);

        enrollmentRepository.save(enrollment);
    }

    @Transactional
    public void unenrollStudent(UUID courseId, String studentId) {
        UUID tenantId = TenantContext.tenantId();
        Optional<Enrollment> enrollment = enrollmentRepository.findByTenantIdAndCourse_IdAndStudentId(tenantId, courseId, studentId);
        enrollment.ifPresent(enrollmentRepository::delete);
    }

    @Transactional(readOnly = true)
    public boolean isEnrolled(UUID courseId, String studentId) {
        UUID tenantId = TenantContext.tenantId();
        if (!enrollmentRepository.existsByTenantIdAndCourse_IdAndStudentId(tenantId, courseId, studentId)) {
            return false;
        }
        TeamClient.StudentCourseAccess access = teamClient.studentCourseAccess(studentId);
        return courseRepository.findById(courseId)
                .map(course -> courseService.isCourseAccessibleToStudent(course, access))
                .orElse(false);
    }

    @Transactional(readOnly = true)
    public List<Course> getMyEnrolledCourses(String studentId) {
        UUID tenantId = TenantContext.tenantId();
        TeamClient.StudentCourseAccess access = teamClient.studentCourseAccess(studentId);
        List<Enrollment> enrollments = enrollmentRepository.findByTenantIdAndStudentId(tenantId, studentId);
        return enrollments.stream()
                .map(Enrollment::getCourse)
                .filter(course -> courseService.isCourseAccessibleToStudent(course, access))
                .collect(Collectors.toList());
    }
}
