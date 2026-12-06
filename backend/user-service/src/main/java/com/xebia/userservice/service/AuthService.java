package com.xebia.userservice.service;

import com.xebia.userservice.dto.AuthStateResponse;
import com.xebia.userservice.dto.DemoAccountDto;
import com.xebia.userservice.dto.LoginResponse;
import com.xebia.userservice.dto.PasswordResetResult;
import com.xebia.userservice.model.PasswordResetAudit;
import com.xebia.userservice.model.User;
import com.xebia.userservice.repository.PasswordResetAuditRepository;
import com.xebia.userservice.repository.UserRepository;
import com.xebia.userservice.security.JwtTokenService;
import com.xebia.userservice.security.PasswordGenerator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
public class AuthService {

    /** The six BCrypt-seeded demo accounts exposed by the public demo-accounts endpoint. */
    private static final Set<String> DEMO_EMAILS = Set.of(
            "admin@xebia.com", "manish@xebia.com", "mritunjai@xebia.com",
            "vijay@xebia.com", "abhijeet@xebia.com", "vinit@xebia.com");

    private final UserRepository userRepository;
    private final PasswordResetAuditRepository passwordResetAuditRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenService jwtTokenService;
    private final RecoveryService recoveryService;
    private final boolean quickAccessEnabled;
    private final String adminDemoPassword;
    private final String trainerDemoPassword;
    private final String studentDemoPassword;

    public AuthService(
            UserRepository userRepository,
            PasswordResetAuditRepository passwordResetAuditRepository,
            PasswordEncoder passwordEncoder,
            JwtTokenService jwtTokenService,
            RecoveryService recoveryService,
            @Value("${lms.auth.quick-access-enabled:true}") boolean quickAccessEnabled,
            @Value("${lms.seed.admin-password:Admin@123456}") String adminDemoPassword,
            @Value("${lms.seed.trainer-password:Trainer@123456}") String trainerDemoPassword,
            @Value("${lms.seed.student-password:Student@123456}") String studentDemoPassword) {
        this.userRepository = userRepository;
        this.passwordResetAuditRepository = passwordResetAuditRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenService = jwtTokenService;
        this.recoveryService = recoveryService;
        this.quickAccessEnabled = quickAccessEnabled;
        this.adminDemoPassword = adminDemoPassword;
        this.trainerDemoPassword = trainerDemoPassword;
        this.studentDemoPassword = studentDemoPassword;
    }

    /**
     * Validates credentials and issues the JWT.
     * - BCrypt match against the stored hash (never plain text).
     * - Suspended accounts (active = false) are blocked with 403.
     * - When the Login page sends its selected portal tab as `role`, the
     *   account role must match (a Student cannot enter through Admin tab).
     * - The response carries {@code mustChangePassword} (informational — it
     *   drives the portal's OPTIONAL "Temporary password" popup; nothing is
     *   forced) and {@code justRecovered} (one-shot: set after a recovery-
     *   code reset, drives the "Account recovered" popup, cleared here).
     */
    public LoginResponse login(String email, String rawPassword, String portalRole) {
        User user = userRepository.findByEmailIgnoreCase(email == null ? "" : email.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
        if (user.getRole() == null || user.getRole().isBlank() || rawPassword == null
                || rawPassword.getBytes(StandardCharsets.UTF_8).length > 72
                || user.getPasswordHash() == null || !passwordEncoder.matches(rawPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }
        if (Boolean.FALSE.equals(user.getActive())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account has been deactivated by Admin");
        }
        if (portalRole != null && !portalRole.isBlank()) {
            String normalizedPortal = normalizeRole(portalRole);
            String normalizedUser = normalizeRole(user.getRole());
            if (!normalizedPortal.equals(normalizedUser)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "This account cannot sign in to the " + capitalize(normalizedPortal) + " portal");
            }
        }
        LoginResponse response =
                LoginResponse.from(jwtTokenService.issue(user), jwtTokenService.expiresInSeconds(), user);
        if (Boolean.TRUE.equals(user.getJustRecovered())) {
            // One-shot marker consumed by THIS login (the portal shows its
            // "Account recovered" popup once, then the flag never fires again).
            user.setJustRecovered(false);
            userRepository.save(user);
        }
        return response;
    }

    /** Public Quick-Access metadata (safe fields only) for the seeded demo accounts. */
    public List<DemoAccountDto> demoAccounts() {
        List<DemoAccountDto> out = new ArrayList<>();
        for (User user : userRepository.findAll()) {
            String email = user.getEmail() == null ? "" : user.getEmail().toLowerCase(Locale.ROOT);
            if (!DEMO_EMAILS.contains(email)) {
                continue;
            }
            String demoPassword = switch (normalizeRole(user.getRole())) {
                case "admin" -> adminDemoPassword;
                case "teacher" -> trainerDemoPassword;
                default -> studentDemoPassword;
            };
            out.add(DemoAccountDto.from(user, demoPassword, quickAccessEnabled));
        }
        return out;
    }

    /**
     * Password change (voluntary from Settings, or the MANDATORY first-login
     * change). Either way it clears {@code mustChangePassword} and bumps
     * {@code tokenVersion} so every previously issued JWT is rejected by the
     * gateway's auth-state check — the user signs in again with the new
     * password (session invalidation on change).
     */
    @Transactional
    public void changePassword(String userId, String currentPassword, String newPassword) {
        validatePassword(newPassword);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
        if (user.getPasswordHash() == null || !passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
        }
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "New password must differ from the current password");
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setMustChangePassword(false);
        user.setTokenVersion(tokenVersionOf(user) + 1);
        userRepository.save(user);
    }

    /**
     * Admin-initiated password reset. Student/Trainer recovery stays
     * Admin-assisted (contact-admin flow); Admin accounts ALSO have
     * self-service recovery codes — see RecoveryService. No OTP, no email/SMS.
     *
     * - Password omitted  -> secure server-generated temporary password,
     *   returned EXACTLY ONCE in the result (never stored/logged).
     * - Password supplied -> used as-is (Admin already knows it).
     * - {@code mustChangePassword = true} for EVERY role — informational only
     *   (post-login popup + badge); the temporary password is never enforced.
     * - Admin targets get a ROTATED recovery code (plaintext in the result,
     *   shown once; the previous code stops working immediately).
     * - {@code tokenVersion} is bumped => all existing sessions/tokens of the
     *   target user are rejected immediately (gateway auth-state check).
     * - Every reset is written to the PasswordResetAudit trail.
     */
    @Transactional
    public PasswordResetResult adminResetPassword(
            String userId, String explicitPassword, String adminId, String adminEmail) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        boolean generated = explicitPassword == null || explicitPassword.isBlank();
        String password = generated ? PasswordGenerator.generate() : explicitPassword;
        validatePassword(password);

        user.setPasswordHash(passwordEncoder.encode(password));
        // Informational for EVERY role: drives the post-login popup + "Set
        // password" badge. Nothing is enforced — the user changes the password
        // when they want, from Settings -> Security & Password.
        user.setMustChangePassword(true);
        user.setTokenVersion(tokenVersionOf(user) + 1);
        // Admin targets also get a ROTATED recovery code (the old code dies at
        // once). Student/Trainer passwords stay Admin-assisted — no codes.
        String recoveryCode = "admin".equals(normalizeRole(user.getRole()))
                ? recoveryService.issueCode(user)
                : null;
        userRepository.save(user);

        passwordResetAuditRepository.save(new PasswordResetAudit(
                adminId, adminEmail, user.getId(), user.getEmail(), user.getRole(),
                "admin-reset", java.time.Instant.now().toString()));

        return generated
                ? PasswordResetResult.generated(password, recoveryCode)
                : PasswordResetResult.explicit(recoveryCode);
    }

    /**
     * Current authoritative account state for a token subject — consumed by
     * the API gateway's AuthStateValidator (cached there) to reject stale
     * tokens (tokenVersion mismatch) and sessions of suspended users.
     */
    public AuthStateResponse getAuthState(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
        return new AuthStateResponse(
                !Boolean.FALSE.equals(user.getActive()),
                tokenVersionOf(user),
                Boolean.TRUE.equals(user.getMustChangePassword()));
    }

    private static int tokenVersionOf(User user) {
        return user.getTokenVersion() == null ? 0 : user.getTokenVersion();
    }

    private void validatePassword(String password) {
        int byteLength = password == null ? 0 : password.getBytes(StandardCharsets.UTF_8).length;
        if (password == null || password.length() < 12 || password.length() > 72 || byteLength > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Password must be 12-72 characters and no more than 72 UTF-8 bytes");
        }
    }

    static String normalizeRole(String role) {
        if (role == null) {
            return "";
        }
        String r = role.trim().toLowerCase(Locale.ROOT);
        return "trainer".equals(r) ? "teacher" : r;
    }

    private static String capitalize(String value) {
        return value.isEmpty() ? value : value.substring(0, 1).toUpperCase(Locale.ROOT) + value.substring(1);
    }
}