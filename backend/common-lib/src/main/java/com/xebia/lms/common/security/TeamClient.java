package com.xebia.lms.common.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * Cross-service ownership helper: asks batch-service (the source of truth for
 * batch membership) which batches/students belong to a Trainer's team, and
 * which batches a Student is enrolled in. Used by user-service and
 * assessment-service ownership checks.
 *
 * Fails CLOSED: if batch-service is unreachable the caller receives an empty
 * team / empty batch list, so scoped queries return nothing instead of
 * leaking other teams' data.
 */
public class TeamClient {

    public record TrainerTeam(List<String> batchIds, List<String> studentIds) {
        public static TrainerTeam empty() {
            return new TrainerTeam(List.of(), List.of());
        }
    }

    public record StudentCourseAccess(List<String> courseIds, List<String> courseTitles) {
        public static StudentCourseAccess empty() {
            return new StudentCourseAccess(List.of(), List.of());
        }
    }

    private final String batchServiceUrl;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    public TeamClient(String batchServiceUrl) {
        this.batchServiceUrl = batchServiceUrl == null || batchServiceUrl.isBlank()
                ? "http://batch-service:8085"
                : batchServiceUrl.replaceAll("/+$", "");
    }

    /** Batches owned/allocated to the trainer + the student ids inside them. */
    public TrainerTeam trainerTeam(String trainerId) {
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(URI.create(batchServiceUrl + "/api/v1/batches/trainer/" + trainerId + "/team"))
                    .GET().timeout(Duration.ofSeconds(5));
            verifiedContextHeaders().forEach(builder::setHeader);
            HttpResponse<String> res = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                return TrainerTeam.empty();
            }
            JsonNode root = objectMapper.readTree(res.body());
            return new TrainerTeam(textList(root.path("batchIds")), textList(root.path("studentIds")));
        } catch (Exception ex) {
            return TrainerTeam.empty();
        }
    }

    /** Batch ids the given student is enrolled in. */
    public List<String> studentBatchIds(String studentId) {
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(URI.create(batchServiceUrl + "/api/v1/batches/student/" + studentId + "/ids"))
                    .GET().timeout(Duration.ofSeconds(5));
            verifiedContextHeaders().forEach(builder::setHeader);
            HttpResponse<String> res = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                return List.of();
            }
            return textList(objectMapper.readTree(res.body()));
        } catch (Exception ex) {
            return List.of();
        }
    }

    /** Course ids & fallback titles assigned to the student's batches (fails closed). */
    public StudentCourseAccess studentCourseAccess(String studentId) {
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(URI.create(batchServiceUrl + "/api/v1/batches/student/" + studentId + "/courses"))
                    .GET().timeout(Duration.ofSeconds(5));
            verifiedContextHeaders().forEach(builder::setHeader);
            HttpResponse<String> res = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                return StudentCourseAccess.empty();
            }
            JsonNode root = objectMapper.readTree(res.body());
            return new StudentCourseAccess(
                    textList(root.path("courseIds")),
                    textList(root.path("courseTitles"))
            );
        } catch (Exception ex) {
            return StudentCourseAccess.empty();
        }
    }

    /**
     * Relays the CURRENT verified caller context to batch-service using the
     * gateway-verified header contract (X-Gateway-Verified: true). Safe
     * because external clients can never set these headers — the gateway
     * strips them — and only service-to-service calls carry them.
     */
    private java.util.Map<String, String> verifiedContextHeaders() {
        java.util.Map<String, String> headers = new java.util.HashMap<>();
        headers.put("X-Gateway-Verified", "true");
        String callerId = TenantContext.callerId();
        if (callerId != null) {
            headers.put("X-User-Id", callerId);
        }
        String role = TenantContext.role();
        if (role != null) {
            headers.put("X-User-Role", role);
        }
        List<String> roles = TenantContext.roles();
        if (roles != null && !roles.isEmpty()) {
            headers.put("X-Roles", String.join(",", roles));
        } else if (role != null && !role.isBlank()) {
            headers.put("X-Roles", role);
        }
        String email = TenantContext.email();
        if (email != null) {
            headers.put("X-User-Email", email);
        }
        java.util.UUID tenantId = TenantContext.tenantId();
        headers.put("X-Tenant-Id", tenantId == null
                ? SecurityIdentityFilter.DEFAULT_TENANT_ID : tenantId.toString());
        return headers;
    }

    private List<String> textList(JsonNode arrayNode) {
        List<String> out = new ArrayList<>();
        if (arrayNode != null && arrayNode.isArray()) {
            for (JsonNode node : arrayNode) {
                if (!node.isNull()) {
                    out.add(node.asText());
                }
            }
        }
        return List.copyOf(out);
    }
}