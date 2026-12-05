package com.xebia.userservice.service;

import com.xebia.lms.common.security.TeamClient;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.userservice.dto.CreateUserRequest;
import com.xebia.userservice.dto.UpdateUserRequest;
import com.xebia.userservice.dto.UserResponse;
import com.xebia.userservice.model.User;
import com.xebia.userservice.repository.UserRepository;
import com.xebia.userservice.security.PasswordGenerator;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Account lifecycle + ownership-scoped reads.
 *
 * ADMIN  -> full platform directory
 * TEACHER-> own record + students of their allocated/owned batches (team)
 * STUDENT-> own record only
 *
 * Creation, role changes, activation and deletion are Admin-only
 * (enforced at the controller via PermissionGuard; zero public sign-up).
 */
@Service
public class UserService {

    private static final Set<String> VALID_ROLES = Set.of("admin", "teacher", "student");

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TeamClient teamClient;
    private final RecoveryService recoveryService;

    public UserService(UserRepository userRepository, PasswordEncoder passwordEncoder, TeamClient teamClient,
                       RecoveryService recoveryService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.teamClient = teamClient;
        this.recoveryService = recoveryService;
    }

    // ------------------------------------------------------------------
    // Ownership-scoped reads
    // ------------------------------------------------------------------

    /** Visible user directory for the verified caller (see class javadoc). */
    public List<UserResponse> listForCaller(String roleFilter) {
        String callerId = requireCaller();
        String role = AuthService.normalizeRole(TenantContext.role());

        List<User> visible;
        if ("admin".equals(role)) {
            visible = userRepository.findAll();
        } else if ("teacher".equals(role)) {
            Set<String> teamStudentIds = new java.util.HashSet<>(teamClient.trainerTeam(callerId).studentIds());
            visible = new ArrayList<>();
            userRepository.findById(callerId).ifPresent(visible::add);
            if (!teamStudentIds.isEmpty()) {
                for (User u : userRepository.findAll()) {
                    if (teamStudentIds.contains(u.getId())) {
                        visible.add(u);
                    }
                }
            }
        } else {
            // Students only ever see themselves.
            visible = userRepository.findById(callerId).map(List::of).orElse(List.of());
        }

        String filter = roleFilter == null ? null : AuthService.normalizeRole(roleFilter);
        List<UserResponse> out = new ArrayList<>();
        for (User u : visible) {
            if (filter != null && !filter.isBlank() && !filter.equals(AuthService.normalizeRole(u.getRole()))) {
                continue;
            }
            out.add(UserResponse.from(u));
        }
        return out;
    }

    /** Active student roster available to Trainers and Admins for batch enrollment. */
    public List<UserResponse> listActiveStudents() {
        return userRepository.findAll().stream()
                .filter(u -> "student".equalsIgnoreCase(AuthService.normalizeRole(u.getRole())))
                .filter(u -> !Boolean.FALSE.equals(u.getActive()))
                .map(UserResponse::from)
                .toList();
    }

    /** Single user with ownership check (self / team-student / admin). */
    public UserResponse getForCaller(String id) {
        String callerId = requireCaller();
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        String role = AuthService.normalizeRole(TenantContext.role());
        if ("admin".equals(role) || callerId.equals(id)) {
            return UserResponse.from(user);
        }
        if ("teacher".equals(role)) {
            Set<String> teamStudentIds = new java.util.HashSet<>(teamClient.trainerTeam(callerId).studentIds());
            if (teamStudentIds.contains(id)) {
                return UserResponse.from(user);
            }
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only view your own account");
    }

    public Optional<User> findRaw(String id) {
        return userRepository.findById(id);
    }

    public List<User> findAllRaw() {
        return userRepository.findAll();
    }

    // ------------------------------------------------------------------
    // Admin lifecycle: create / update / status / delete
    // ------------------------------------------------------------------

    /**
     * Admin creates an account (zero public sign-up).
     *
     * Password is OPTIONAL — when omitted the backend generates a secure
     * temporary password (SecureRandom) and returns it EXACTLY ONCE here in
     * {@code tempPassword}; it is never stored in plain text or logged.
     * Created Student/Trainer accounts always start with
     * {@code mustChangePassword = true}: the gateway allows only the
     * change-password/logout/state endpoints until the user sets their own
     * password at first login. Admin accounts are exempt.
     */
    @Transactional
    public UserResponse create(CreateUserRequest request) {
        String role = AuthService.normalizeRole(request.role());
        if (!VALID_ROLES.contains(role)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "role must be admin, teacher or student");
        }
        String email = normalizeEmail(request.email());
        userRepository.findByEmailIgnoreCase(email).ifPresent(existing -> {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists");
        });

        boolean generated = request.password() == null || request.password().isBlank();
        String password = generated ? PasswordGenerator.generate() : request.password();
        validatePassword(password);

        User user = new User();
        user.setName(request.name() == null ? null : request.name().trim());
        user.setEmail(email);
        user.setRole(role);
        user.setDepartment(request.department());
        user.setAvatar(request.avatar());
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setActive(request.active() == null || request.active());
        user.setTokenVersion(0);
        // Temporary password issued for EVERY role: informational flag drives
        // the post-login popup + "Set password" badge (never blocks access).
        user.setMustChangePassword(true);
        // Recovery codes are ADMIN-ONLY: provisioned admin accounts get one,
        // returned EXACTLY ONCE here (only the BCrypt hash is stored).
        String recoveryCode = "admin".equals(role) ? recoveryService.issueCode(user) : null;
        User saved = userRepository.save(user);
        return UserResponse.from(saved, generated ? password : null, recoveryCode);
    }

    public BulkResult createBulk(List<CreateUserRequest> requests) {
        BulkResult result = new BulkResult();
        result.total = requests.size();
        result.created = new ArrayList<>();
        result.failed = new ArrayList<>();
        for (CreateUserRequest request : requests) {
            try {
                result.created.add(create(request));
            } catch (ResponseStatusException e) {
                result.failed.add((request.name() == null ? "Unnamed" : request.name()) + ": " + e.getReason());
            } catch (RuntimeException e) {
                result.failed.add((request.name() == null ? "Unnamed" : request.name()) + ": " + e.getMessage());
            }
        }
        return result;
    }

    /**
     * Account edit. Admins may change every field (name, email, role,
     * department, avatar, active). Non-admins may update ONLY their own
     * profile and ONLY non-identity fields (name, department, avatar).
     */
    @Transactional
    public UserResponse update(String id, UpdateUserRequest request, String callerId, boolean callerIsAdmin) {
        User existing = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (!callerIsAdmin && !callerId.equals(id)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only edit your own profile");
        }
        if (!callerIsAdmin) {
            // Non-admins may only change name/department/avatar. Sending the
            // UNCHANGED email back (profile forms echo it) is a no-op and is
            // allowed; changing it — or role/status — is Admin-only.
            boolean emailChanged = request.email() != null && !request.email().isBlank()
                    && !request.email().trim().equalsIgnoreCase(
                            existing.getEmail() == null ? "" : existing.getEmail());
            if (emailChanged || request.role() != null || request.active() != null) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "Email, role and account status are centrally managed by Admin");
            }
        }
        if (request.name() != null && !request.name().isBlank()) {
            existing.setName(request.name().trim());
        }
        if (request.email() != null && !request.email().isBlank()) {
            String email = normalizeEmail(request.email());
            if (!email.equalsIgnoreCase(existing.getEmail())) {
                userRepository.findByEmailIgnoreCase(email).ifPresent(other -> {
                    if (!other.getId().equals(id)) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists");
                    }
                });
                existing.setEmail(email);
            }
        }
        if (request.department() != null) {
            existing.setDepartment(request.department());
        }
        if (request.avatar() != null) {
            existing.setAvatar(request.avatar());
        }
        if (callerIsAdmin && request.role() != null && !request.role().isBlank()) {
            String role = AuthService.normalizeRole(request.role());
            if (!VALID_ROLES.contains(role)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "role must be admin, teacher or student");
            }
            existing.setRole(role);
        }
        if (callerIsAdmin && request.active() != null) {
            if (Boolean.FALSE.equals(request.active()) && callerId.equals(id)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Admins cannot deactivate their own account");
            }
            existing.setActive(request.active());
        }
        return UserResponse.from(userRepository.save(existing));
    }

    /**
     * Admin activate/suspend toggle. Suspending ALSO bumps tokenVersion, so
     * every session the user currently holds is rejected by the gateway's
     * auth-state check immediately — suspension is not just a login block.
     */
    @Transactional
    public UserResponse setStatus(String id, boolean active, String callerId) {
        User existing = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (!active && callerId != null && callerId.equals(id)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Admins cannot deactivate their own account");
        }
        existing.setActive(active);
        if (!active) {
            existing.setTokenVersion((existing.getTokenVersion() == null ? 0 : existing.getTokenVersion()) + 1);
        }
        return UserResponse.from(userRepository.save(existing));
    }

    /** Admin delete; admins can never delete themselves (lockout guard). */
    @Transactional
    public void delete(String id, String callerId) {
        if (callerId != null && callerId.equals(id)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot delete your own account");
        }
        if (!userRepository.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        userRepository.deleteById(id);
    }

    @Transactional
    public void deleteAll() {
        userRepository.deleteAll();
    }

    // ------------------------------------------------------------------

    private String requireCaller() {
        String caller = TenantContext.callerId();
        if (caller == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        return caller;
    }

    private String normalizeEmail(String email) {
        return email == null ? null : email.trim().toLowerCase(Locale.ROOT);
    }

    private void validatePassword(String password) {
        int byteLength = password == null ? 0 : password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
        if (password == null || password.length() < 12 || password.length() > 72 || byteLength > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Password must be 12-72 characters and no more than 72 UTF-8 bytes");
        }
    }

    public static class BulkResult {
        public int total;
        public List<UserResponse> created;
        public List<String> failed;

        public int getTotal() { return total; }
        public int getSuccessCount() { return created.size(); }
        public int getFailCount() { return failed.size(); }
        public List<UserResponse> getCreated() { return created; }
        public List<String> getFailed() { return failed; }
    }
}