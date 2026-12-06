package com.xebia.userservice.service;

import com.xebia.userservice.model.PasswordResetAudit;
import com.xebia.userservice.model.User;
import com.xebia.userservice.repository.PasswordResetAuditRepository;
import com.xebia.userservice.repository.UserRepository;
import com.xebia.userservice.security.RecoveryCodeGenerator;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Self-service password recovery via ADMIN recovery codes (₹0 — no OTP, no
 * email/SMS service). Mirrors the preview mock contract 1:1 so the same
 * frontend flows work on both backends:
 *
 * - {@code verify}: {email, code} -> single-use resetToken (10 min TTL).
 *   ADMIN-ONLY by design: Student/Trainer passwords are Admin-assisted
 *   (contact-admin flow on the Login page). Rate limited: 5 failures per
 *   email -> 15 minute lock (429). Generic 401 — never reveals whether the
 *   account exists.
 * - {@code reset}: {resetToken, newPassword} -> sets the password, clears
 *   {@code mustChangePassword}, marks the account just-recovered (one-shot
 *   login flag that drives the portal's "Account recovered" popup), bumps
 *   {@code tokenVersion} so every existing session dies.
 * - {@code reissue}: the Admin console rotates a user's code; the OLD code
 *   stops working immediately and the failure lock is cleared.
 *
 * Reset tokens and failure counters live IN MEMORY (single-instance service —
 * same trade-off as the preview mock; a restart invalidates pending reset
 * tokens, which the UI handles by restarting the flow). Passwords and recovery
 * codes are stored ONLY as BCrypt hashes of their canonical forms.
 */
@Service
public class RecoveryService {

    private static final long RESET_TOKEN_TTL_MS = 10 * 60 * 1000L;
    private static final int MAX_FAILS = 5;
    private static final long LOCK_MS = 15 * 60 * 1000L;

    private final UserRepository userRepository;
    private final PasswordResetAuditRepository passwordResetAuditRepository;
    private final PasswordEncoder passwordEncoder;

    /** resetToken -> single-use record. */
    private final Map<String, ResetToken> resetTokens = new ConcurrentHashMap<>();
    /** email -> failure counter / lock window. */
    private final Map<String, Attempt> attempts = new ConcurrentHashMap<>();

    public RecoveryService(
            UserRepository userRepository,
            PasswordResetAuditRepository passwordResetAuditRepository,
            PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordResetAuditRepository = passwordResetAuditRepository;
        this.passwordEncoder = passwordEncoder;
    }

    /** Step 1: verify email + recovery code -> single-use resetToken (600 s). */
    public Map<String, Object> verify(String rawEmail, String rawCode) {
        String email = rawEmail == null ? "" : rawEmail.trim().toLowerCase(Locale.ROOT);
        String code = canonicalCode(rawCode);
        if (email.isEmpty() || code.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email and recovery code are required");
        }
        long now = System.currentTimeMillis();
        Attempt lock = attempts.get(email);
        if (lock != null && lock.lockedUntil > now) {
            long minutes = (lock.lockedUntil - now + 59_999L) / 60_000L;
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many failed attempts — try again in " + minutes + " minute(s).");
        }
        User user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        // Recovery-code self-service is ADMIN-ONLY by design: Student/Trainer
        // passwords are reset by an Admin (contact-admin flow on the login page).
        boolean ok = user != null
                && !Boolean.FALSE.equals(user.getActive())
                && "admin".equals(AuthService.normalizeRole(user.getRole()))
                && user.getRecoveryHash() != null
                && passwordEncoder.matches(code, user.getRecoveryHash());
        if (!ok) {
            // Generic message — the API never reveals whether the account exists.
            Attempt rec = lock != null ? lock : new Attempt();
            rec.fails += 1;
            if (rec.fails >= MAX_FAILS) {
                rec.lockedUntil = now + LOCK_MS;
                rec.fails = 0;
            }
            attempts.put(email, rec);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email or recovery code is incorrect");
        }
        attempts.remove(email);
        String resetToken = UUID.randomUUID().toString();
        resetTokens.put(resetToken, new ResetToken(user.getId(), now + RESET_TOKEN_TTL_MS));
        return Map.of("resetToken", resetToken, "expiresInSeconds", RESET_TOKEN_TTL_MS / 1000L);
    }

    /** Step 2: set a brand-new password with the single-use resetToken. */
    public String reset(String resetToken, String newPassword) {
        ResetToken rec = resetToken == null ? null : resetTokens.get(resetToken);
        if (rec == null || rec.used || rec.expiresAt < System.currentTimeMillis()) {
            if (rec != null) {
                resetTokens.remove(resetToken);
            }
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Verification expired — please start again");
        }
        User user = userRepository.findById(rec.userId).orElse(null);
        if (user == null) {
            resetTokens.remove(resetToken);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Verification expired — please start again");
        }
        validatePassword(newPassword);
        if (user.getPasswordHash() != null && passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "New password must differ from the current password");
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setMustChangePassword(false); // the user chose it themselves
        user.setJustRecovered(true);       // one-shot: portal popup after the next login
        user.setTokenVersion(tokenVersionOf(user) + 1);
        userRepository.save(user);
        rec.used = true;
        resetTokens.remove(resetToken);
        passwordResetAuditRepository.save(new PasswordResetAudit(
                null, null, user.getId(), user.getEmail(), user.getRole(),
                "self-recovery", Instant.now().toString()));
        return "Password updated. All other sessions were signed out — sign in with your new password.";
    }

    /** Admin console: rotate a user's recovery code (the old code dies at once). */
    public Map<String, String> reissue(String userId, String adminId, String adminEmail) {
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (!"admin".equals(AuthService.normalizeRole(target.getRole()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Recovery codes are only available for Admin accounts");
        }
        String code = issueCode(target);
        userRepository.save(target);
        attempts.remove(target.getEmail() == null ? "" : target.getEmail().toLowerCase(Locale.ROOT));
        passwordResetAuditRepository.save(new PasswordResetAudit(
                adminId, adminEmail, target.getId(), target.getEmail(), target.getRole(),
                "recovery-reissue", Instant.now().toString()));
        return Map.of(
                "recoveryCode", code,
                "message", "Fresh recovery code issued — shown once; the previous code no longer works.");
    }

    /**
     * Generates a fresh code for the given user, stores ONLY the BCrypt hash
     * of its canonical (dash-free, upper-case) form and returns the plaintext
     * EXACTLY ONCE. The caller is responsible for persisting the user.
     */
    public String issueCode(User user) {
        String code = RecoveryCodeGenerator.generate();
        user.setRecoveryHash(passwordEncoder.encode(canonicalCode(code)));
        return code;
    }

    /** Dash-free, upper-case canonical form — the UI dashes never affect matching. */
    private static String canonicalCode(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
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

    private static final class ResetToken {
        final String userId;
        final long expiresAt;
        volatile boolean used;

        ResetToken(String userId, long expiresAt) {
            this.userId = userId;
            this.expiresAt = expiresAt;
        }
    }

    private static final class Attempt {
        int fails;
        long lockedUntil;
    }
}