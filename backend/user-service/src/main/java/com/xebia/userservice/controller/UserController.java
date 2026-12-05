package com.xebia.userservice.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.userservice.dto.CreateUserRequest;
import com.xebia.userservice.dto.UpdateUserRequest;
import com.xebia.userservice.dto.UserResponse;
import com.xebia.userservice.dto.UserStatusRequest;
import com.xebia.userservice.service.UserService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * User lifecycle API.
 *
 * Reads are ownership-scoped (Admin: directory, Trainer: team, Student: self).
 * All mutations (create/bulk/edit/status/delete) are ADMIN-only — zero public
 * sign-up. Responses go through UserResponse; passwordHash can never leak.
 */
@RestController
@RequestMapping("/api/v1/users")
public class UserController {

    private final UserService userService;
    private final PermissionGuard guard;

    public UserController(UserService userService, PermissionGuard guard) {
        this.userService = userService;
        this.guard = guard;
    }

    @GetMapping
    public List<UserResponse> getAllUsers(@RequestParam(required = false) String role) {
        guard.requireAuthenticated();
        return userService.listForCaller(role);
    }

    /** Active students roster for Trainers/Admins to enroll into batches. */
    @GetMapping("/students")
    public List<UserResponse> getEnrollableStudents() {
        guard.requireTeacherOrAdmin();
        return userService.listActiveStudents();
    }

    @GetMapping("/me")
    public UserResponse getMe() {
        return userService.getForCaller(guard.callerId());
    }

    @GetMapping("/{id}")
    public ResponseEntity<UserResponse> getUserById(@PathVariable String id) {
        guard.requireAuthenticated();
        return ResponseEntity.ok(userService.getForCaller(id));
    }

    @PostMapping
    public ResponseEntity<UserResponse> createUser(@Valid @RequestBody CreateUserRequest request) {
        guard.requireAdmin();
        return ResponseEntity.status(HttpStatus.CREATED).body(userService.create(request));
    }

    @PostMapping("/bulk")
    public ResponseEntity<?> createUsersBulk(@Valid @RequestBody List<CreateUserRequest> users) {
        guard.requireAdmin();
        if (users == null || users.isEmpty()) {
            return ResponseEntity.badRequest().body("Request body must contain at least one user");
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(userService.createBulk(users));
    }

    /**
     * Account edit: Admin changes any field; the account owner may change
     * only non-identity fields (name/department/avatar).
     */
    @PutMapping("/{id}")
    public ResponseEntity<UserResponse> updateUser(
            @PathVariable String id,
            @Valid @RequestBody UpdateUserRequest request) {
        String callerId = guard.callerId();
        boolean callerIsAdmin = guard.isAdmin();
        if (!callerIsAdmin && !callerId.equals(id)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.FORBIDDEN, "You may only edit your own profile");
        }
        return ResponseEntity.ok(userService.update(id, request, callerId, callerIsAdmin));
    }

    /** Admin activate/suspend toggle. */
    @PatchMapping("/{id}/status")
    public ResponseEntity<UserResponse> setStatus(
            @PathVariable String id,
            @Valid @RequestBody UserStatusRequest request) {
        guard.requireAdmin();
        return ResponseEntity.ok(userService.setStatus(id, request.active(), TenantContext.callerId()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteUser(@PathVariable String id) {
        guard.requireAdmin();
        userService.delete(id, TenantContext.callerId());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/all")
    public ResponseEntity<?> deleteAllUsers() {
        guard.requireAdmin();
        userService.deleteAll();
        return ResponseEntity.ok().body("All users deleted");
    }
}