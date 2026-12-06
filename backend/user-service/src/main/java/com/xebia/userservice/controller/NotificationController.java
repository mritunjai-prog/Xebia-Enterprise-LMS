package com.xebia.userservice.controller;

import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import com.xebia.userservice.model.Notification;
import com.xebia.userservice.service.NotificationService;
import org.springframework.web.bind.annotation.*;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Recipient-scoped notifications. Students see their own + broadcasts
 * ("all"/"all_students"); Trainers see their own + "all"/"all_teachers";
 * Admins see everything. Sync only ever touches rows the caller may see.
 */
@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {

    private final NotificationService notificationService;
    private final PermissionGuard guard;

    public NotificationController(NotificationService notificationService, PermissionGuard guard) {
        this.notificationService = notificationService;
        this.guard = guard;
    }

    @GetMapping
    public List<Notification> getAll() {
        guard.requireAuthenticated();
        return notificationService.getScoped(visibleRecipients(), isAdmin());
    }

    /** Full-list sync, restricted to the caller's visible scope. */
    @PostMapping("/sync")
    public List<Notification> sync(@RequestBody List<Notification> notifications) {
        guard.requireAuthenticated();
        return notificationService.syncScoped(notifications, visibleRecipients(), isAdmin());
    }

    private boolean isAdmin() {
        return "ADMIN".equalsIgnoreCase(TenantContext.role() == null ? "" : TenantContext.role());
    }

    private Set<String> visibleRecipients() {
        Set<String> visible = new HashSet<>();
        String callerId = TenantContext.callerId();
        if (callerId != null) {
            visible.add(callerId);
        }
        if ("TEACHER".equalsIgnoreCase(TenantContext.role() == null ? "" : TenantContext.role())) {
            visible.add("all_teachers");
        } else {
            visible.add("all_students");
        }
        return visible;
    }
}