package com.xebia.userservice.controller;

import com.xebia.userservice.dto.AdminSetPasswordRequest;
import com.xebia.userservice.dto.AuthStateResponse;
import com.xebia.userservice.dto.DemoAccountDto;
import com.xebia.userservice.dto.LoginRequest;
import com.xebia.userservice.dto.LoginResponse;
import com.xebia.userservice.dto.PasswordChangeRequest;
import com.xebia.userservice.dto.PasswordResetResult;
import com.xebia.userservice.model.SupportSettings;
import com.xebia.userservice.security.JwtTokenService;
import com.xebia.userservice.service.AuthService;
import com.xebia.userservice.service.SettingsService;
import io.jsonwebtoken.Claims;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final AuthService authService;
    private final SettingsService settingsService;
    private final JwtTokenService jwtTokenService;

    @Value("${lms.auth.quick-access-enabled:true}")
    private boolean quickAccessEnabled;

    public AuthController(AuthService authService, SettingsService settingsService, JwtTokenService jwtTokenService) {
        this.authService = authService;
        this.settingsService = settingsService;
        this.jwtTokenService = jwtTokenService;
    }

    /**
     * Public login. The Login page always sends the selected portal tab as
     * `role`; credentials are validated against it (Student cannot enter the
     * Admin portal and vice versa). Suspended accounts get 403.
     */
    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request.email(), request.password(), request.role());
    }

    /**
     * Public Quick-Access metadata for the seeded demo accounts
     * (name/email/role/avatar only — never the user directory, never hashes).
     * Disabled entirely (404) when lms.auth.quick-access-enabled=false.
     */
    @GetMapping("/demo-accounts")
    public List<DemoAccountDto> demoAccounts() {
        if (!quickAccessEnabled) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Quick access is disabled");
        }
        return authService.demoAccounts();
    }

    /** Voluntary password change from Settings (any authenticated role). */
    @PostMapping("/change-password")
    public Map<String, String> changePassword(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @Valid @RequestBody PasswordChangeRequest request) {
        Claims claims = requireToken(authorization);
        authService.changePassword(claims.getSubject(), request.currentPassword(), request.newPassword());
        return Map.of("message", "Password changed. Please sign in again.");
    }

    /**
     * Admin password reset for any account — the ONLY recovery path (there is
     * no public forgot-password flow: users contact the Admin, whose support
     * contact is configured in the admin console and shown on the Login page).
     *
     * Body { "newPassword": "..." } is OPTIONAL — omit it to have the backend
     * generate a secure temporary password. The response carries the
     * one-time plaintext ({@code tempPassword}) and whether the user must
     * change it at first login. All of the target's existing sessions are
     * invalidated (tokenVersion bump).
     */
    @PostMapping("/admin/users/{userId}/password")
    public PasswordResetResult setUserPassword(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String userId,
            @RequestBody(required = false) AdminSetPasswordRequest request) {
        Claims claims = requireToken(authorization);
        String role = claims.get("role", String.class);
        if (!"ADMIN".equalsIgnoreCase(role)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin authorization required");
        }
        return authService.adminResetPassword(
                userId,
                request == null ? null : request.newPassword(),
                claims.getSubject(),
                claims.get("email", String.class));
    }

    /**
     * Authoritative account state for the presented token — consumed by the
     * API gateway's cached AuthStateValidator (and usable by clients).
     * Returns { active, tokenVersion, mustChangePassword }.
     */
    @GetMapping("/state")
    public AuthStateResponse state(@RequestHeader(value = "Authorization", required = false) String authorization) {
        Claims claims = requireToken(authorization);
        return authService.getAuthState(claims.getSubject());
    }

    /**
     * Public support contact for the Login page's "Forgot Password" screen
     * (admin email/phone/WhatsApp — configured by Admins, ₹0, no OTP/SMS).
     */
    @GetMapping("/support-contact")
    public SupportSettings supportContact() {
        return settingsService.getSupportSettings();
    }

    private Claims requireToken(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ") || authorization.length() <= 7) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Bearer token required");
        }
        try {
            return jwtTokenService.parse(authorization.substring(7).trim());
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or expired token");
        }
    }
}