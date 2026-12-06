package com.xebia.eventservice.controller;

import com.xebia.eventservice.dto.CreateEventRequest;
import com.xebia.eventservice.dto.EventResponse;
import com.xebia.eventservice.service.EventService;
import com.xebia.lms.common.security.PermissionGuard;
import com.xebia.lms.common.security.TenantContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/**
 * Event catalog: everyone authenticated may read; only Admin creates,
 * updates or deletes events (per the route-role matrix, re-checked here).
 */
@RestController
@RequestMapping("/api/v1/events")
public class EventController {

    @Autowired
    private EventService eventService;

    @Autowired
    private PermissionGuard guard;

    @GetMapping
    public List<EventResponse> getAllEvents() {
        guard.requireAuthenticated();
        return eventService.getAllEvents();
    }

    @GetMapping("/{eventId}")
    public EventResponse getEventById(@PathVariable UUID eventId) {
        guard.requireAuthenticated();
        return eventService.getEventById(eventId);
    }

    @PostMapping
    public ResponseEntity<EventResponse> createEvent(
            @RequestBody CreateEventRequest req,
            @RequestHeader(value = "X-Tenant-Id", defaultValue = "123e4567-e89b-12d3-a456-426614174000") UUID tenantId,
            @RequestHeader(value = "X-User-Id", defaultValue = "admin") String userId) {
        guard.requireAdmin();
        String creatorId = TenantContext.callerId() != null ? TenantContext.callerId() : userId;
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(eventService.createEvent(req, tenantId, creatorId));
    }

    @PutMapping("/{eventId}")
    public EventResponse updateEvent(@PathVariable UUID eventId, @RequestBody CreateEventRequest req) {
        guard.requireAdmin();
        return eventService.updateEvent(eventId, req);
    }

    @DeleteMapping("/{eventId}")
    public ResponseEntity<Void> deleteEvent(@PathVariable UUID eventId) {
        guard.requireAdmin();
        eventService.deleteEvent(eventId);
        return ResponseEntity.noContent().build();
    }

    /** Cascade helper (Admin-driven trainer deletion, or self-cleanup). */
    @DeleteMapping("/created-by/{createdBy}")
    public ResponseEntity<java.util.Map<String, Integer>> deleteByCreator(@PathVariable String createdBy) {
        String callerId = guard.callerId();
        if (!callerId.equals(createdBy) && !guard.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only delete your own events");
        }
        return ResponseEntity.ok(eventService.deleteEventsByCreatedBy(createdBy));
    }
}