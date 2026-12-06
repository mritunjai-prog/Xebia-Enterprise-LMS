package com.xebia.userservice.service;

import com.xebia.userservice.dto.DemoAccountDto;
import com.xebia.userservice.dto.LoginResponse;
import com.xebia.userservice.model.User;
import com.xebia.userservice.repository.PasswordResetAuditRepository;
import com.xebia.userservice.repository.UserRepository;
import com.xebia.userservice.security.JwtTokenService;
import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AuthServiceAndJwtTest {

    private static final String TEST_SECRET = "TestJwtSecretKeyThatIsAtLeast32BytesLong!!";

    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;
    private JwtTokenService jwtTokenService;
    private AuthService authService;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        passwordEncoder = new BCryptPasswordEncoder();
        jwtTokenService = new JwtTokenService(TEST_SECRET, "enterprise-lms", 60);
        authService = new AuthService(
                userRepository,
                mock(PasswordResetAuditRepository.class),
                passwordEncoder,
                jwtTokenService,
                mock(RecoveryService.class),
                false,
                "Admin@123456",
                "Trainer@123456",
                "Student@123456"
        );
    }

    @Test
    void jwtTokenServiceRejectsWeakOrPlaceholderSecrets() {
        assertThatThrownBy(() -> new JwtTokenService("short", "enterprise-lms", 60))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenService("replace-with-at-least-32-characters", "enterprise-lms", 60))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void loginIssuesRealJwtAndRejectsWrongPasswordSuspendedOrRoleMismatch() {
        User student = new User();
        student.setId("u-student-1");
        student.setName("Vijay");
        student.setEmail("vijay@xebia.com");
        student.setRole("student");
        student.setActive(true);
        student.setTokenVersion(2);
        student.setMustChangePassword(false);
        student.setPasswordHash(passwordEncoder.encode("Student@123456"));

        when(userRepository.findByEmailIgnoreCase("vijay@xebia.com")).thenReturn(Optional.of(student));

        // Valid login
        LoginResponse res = authService.login("vijay@xebia.com", "Student@123456", "student");
        assertThat(res.token()).isNotBlank();
        Claims claims = jwtTokenService.parse(res.token());
        assertThat(claims.getSubject()).isEqualTo("u-student-1");
        assertThat(claims.get("role", String.class)).isEqualTo("STUDENT");
        assertThat(claims.get("ver", Integer.class)).isEqualTo(2);

        // Wrong password -> 401
        assertThatThrownBy(() -> authService.login("vijay@xebia.com", "WrongPass!", "student"))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);

        // Portal role mismatch -> 401/403
        assertThatThrownBy(() -> authService.login("vijay@xebia.com", "Student@123456", "admin"))
                .isInstanceOf(ResponseStatusException.class);

        // Suspended account -> 403
        student.setActive(false);
        assertThatThrownBy(() -> authService.login("vijay@xebia.com", "Student@123456", "student"))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void demoAccountsOmitsPasswordsWhenQuickAccessDisabledAndChangePasswordBumpsTokenVersion() {
        User admin = new User();
        admin.setId("u-admin-1");
        admin.setName("Admin");
        admin.setEmail("admin@xebia.com");
        admin.setRole("admin");
        admin.setActive(true);
        admin.setTokenVersion(0);
        admin.setPasswordHash(passwordEncoder.encode("Admin@123456"));

        when(userRepository.findAll()).thenReturn(List.of(admin));
        List<DemoAccountDto> accounts = authService.demoAccounts();
        assertThat(accounts).hasSize(1);
        assertThat(accounts.get(0).demoPassword()).isNull();

        when(userRepository.findById("u-admin-1")).thenReturn(Optional.of(admin));
        authService.changePassword("u-admin-1", "Admin@123456", "NewAdmin@123456");
        assertThat(admin.getTokenVersion()).isEqualTo(1);
        assertThat(passwordEncoder.matches("NewAdmin@123456", admin.getPasswordHash())).isTrue();
    }
}
