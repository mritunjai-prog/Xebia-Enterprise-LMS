package com.xebia.lms.gateway.security;

import org.springframework.http.HttpMethod;

import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Declarative route-role authorization matrix (the single source of truth
 * enforced by JwtAuthGatewayFilter on every external request).
 *
 * roles == null  -> endpoint is PUBLIC (no JWT required)
 * roles empty    -> any authenticated user
 * roles non-empty-> caller must hold one of the listed (uppercase) roles
 *
 * First matching rule wins; rules are evaluated in declaration order, so
 * more specific patterns MUST be declared before broader ones.
 * Ownership scoping (student-sees-own, trainer-sees-team) is additionally
 * enforced inside the microservices (Phase 4 of the redesign plan).
 */
public final class RouteRolePolicy {

    public static final Set<String> ADMIN = Set.of("ADMIN");
    public static final Set<String> TEACHER_ADMIN = Set.of("ADMIN", "TEACHER");
    public static final Set<String> STUDENT = Set.of("STUDENT");
    public static final Set<String> ANY_AUTHENTICATED = Set.of();
    public static final Set<String> PUBLIC = null;

    private RouteRolePolicy() {
    }

    public record Rule(HttpMethod method, String pattern, Set<String> roles) {

        boolean matches(HttpMethod requestMethod, String requestPath) {
            if (method != null && method != requestMethod) {
                return false;
            }
            return RouteRolePolicy.pathMatches(pattern, requestPath);
        }
    }

    // -----------------------------------------------------------------------
    // The matrix (order matters — specific before general)
    // -----------------------------------------------------------------------
    public static final List<Rule> RULES = List.of(
            // ---- Public (pre-auth) endpoints -------------------------------
            new Rule(HttpMethod.POST, "/api/v1/auth/login", PUBLIC),
            new Rule(HttpMethod.GET, "/api/v1/auth/demo-accounts", PUBLIC),
            new Rule(HttpMethod.GET, "/api/v1/auth/support-contact", PUBLIC),   // Forgot Password screen
            new Rule(HttpMethod.POST, "/api/v1/auth/recovery/verify", PUBLIC),  // Admin self-service recovery (step 1)
            new Rule(HttpMethod.POST, "/api/v1/auth/recovery/reset", PUBLIC),   // single-use resetToken (step 2)
            new Rule(HttpMethod.GET, "/api/v1/auth/state", PUBLIC),             // endpoint self-validates the token
            // ---- Auth sub-resources ----------------------------------------
            new Rule(null, "/api/v1/auth/admin/**", ADMIN),                    // admin sets/resets passwords
            new Rule(HttpMethod.POST, "/api/v1/auth/change-password", ANY_AUTHENTICATED), // voluntary + forced first login

            // ---- Support contact + reset audit (Admin console) --------------
            new Rule(HttpMethod.PUT, "/api/v1/support-settings", ADMIN),
            new Rule(HttpMethod.GET, "/api/v1/admin/password-resets", ADMIN),

            // ---- User lifecycle: ADMIN-only mutations -----------------------
            new Rule(HttpMethod.POST, "/api/v1/users/**", ADMIN),              // create + /bulk
            new Rule(HttpMethod.PUT, "/api/v1/users/**", ADMIN),
            new Rule(HttpMethod.PATCH, "/api/v1/users/**", ADMIN),             // activate/suspend
            new Rule(HttpMethod.DELETE, "/api/v1/users/**", ADMIN),            // delete + /all
            new Rule(HttpMethod.GET, "/api/v1/users/students", TEACHER_ADMIN), // active students for batch enrollment
            new Rule(HttpMethod.GET, "/api/v1/users/**", ANY_AUTHENTICATED),   // ownership-scoped in service

            // ---- Chat (Student Study Bot) & Feedback ------------------------
            new Rule(null, "/api/v1/chat/**", STUDENT),
            new Rule(HttpMethod.POST, "/api/v1/feedback", STUDENT),
            new Rule(HttpMethod.GET, "/api/v1/feedback/**", ANY_AUTHENTICATED),

            // ---- Notifications: any role, recipient-scoped in service -------
            new Rule(null, "/api/v1/notifications/**", ANY_AUTHENTICATED),

            // ---- Course catalog & categories: read all, mutate ADMIN --------
            new Rule(HttpMethod.GET, "/api/courses", ANY_AUTHENTICATED),
            new Rule(HttpMethod.GET, "/api/courses/**", ANY_AUTHENTICATED),
            new Rule(HttpMethod.GET, "/api/categories", ANY_AUTHENTICATED),
            new Rule(HttpMethod.GET, "/api/categories/**", ANY_AUTHENTICATED),
            new Rule(null, "/api/courses/**", ADMIN),
            new Rule(null, "/api/categories/**", ADMIN),

            // ---- Enrollments & progress: student mutates own, others read ---
            new Rule(HttpMethod.GET, "/api/enrollments/**", ANY_AUTHENTICATED),
            new Rule(HttpMethod.GET, "/api/progress/**", ANY_AUTHENTICATED),
            new Rule(HttpMethod.POST, "/api/enrollments/**", STUDENT),
            new Rule(HttpMethod.DELETE, "/api/enrollments/**", STUDENT),
            new Rule(HttpMethod.POST, "/api/progress/**", STUDENT),

            // ---- Trainer allocations: ADMIN writes, ADMIN+TEACHER reads -----
            new Rule(null, "/api/v1/allocations/**", ADMIN),                   // writes (POST/PUT/DELETE/bulk)
            new Rule(HttpMethod.GET, "/api/v1/allocations/**", TEACHER_ADMIN),

            // ---- Batches: ADMIN+TEACHER mutate (ownership in service) -------
            new Rule(HttpMethod.GET, "/api/v1/batches/**", ANY_AUTHENTICATED),
            new Rule(null, "/api/v1/batches/**", TEACHER_ADMIN),

            // ---- Assessments (specific patterns first) ----------------------
            new Rule(HttpMethod.GET, "/api/v1/assessments/student", STUDENT),  // answer-key-stripped view
            new Rule(HttpMethod.GET, "/api/v1/assessments/dashboard", ADMIN),
            new Rule(HttpMethod.GET, "/api/v1/assessments/analytics", ADMIN),
            new Rule(HttpMethod.GET, "/api/v1/assessments/trainer-performance", ADMIN),
            new Rule(HttpMethod.GET, "/api/v1/assessments/batch-performance", ADMIN),
            new Rule(null, "/api/v1/assessments/drafts/**", STUDENT),          // own drafts only (service re-checks)
            new Rule(HttpMethod.GET, "/api/v1/assessments", TEACHER_ADMIN),    // full payload incl. answer keys
            new Rule(HttpMethod.GET, "/api/v1/assessments/*/details", TEACHER_ADMIN),
            new Rule(HttpMethod.GET, "/api/v1/assessments/*/report", TEACHER_ADMIN),
            new Rule(HttpMethod.POST, "/api/v1/assessments/ai/complete", ANY_AUTHENTICATED),
            new Rule(null, "/api/v1/assessments/**", TEACHER_ADMIN),           // create/update/delete + /ai/**

            // ---- Submissions -------------------------------------------------
            new Rule(HttpMethod.DELETE, "/api/v1/submissions/all", ADMIN),
            new Rule(HttpMethod.POST, "/api/v1/submissions/*/submit", STUDENT), // student submits own attempt
            new Rule(HttpMethod.POST, "/api/v1/submissions", STUDENT),          // student starts/submits own
            new Rule(null, "/api/v1/submissions/**", TEACHER_ADMIN),            // grading PUT / delete
            new Rule(HttpMethod.GET, "/api/v1/submissions", ANY_AUTHENTICATED),
            new Rule(HttpMethod.GET, "/api/v1/submissions/**", ANY_AUTHENTICATED),

            // ---- Events -------------------------------------------------------
            new Rule(HttpMethod.GET, "/api/v1/events/registrations/my", STUDENT),
            new Rule(null, "/api/v1/events/*/register", STUDENT),              // register / cancel
            new Rule(HttpMethod.GET, "/api/v1/events/*/registration-status", STUDENT),
            new Rule(HttpMethod.GET, "/api/v1/events/*/registrations", ADMIN), // full registrant list
            new Rule(null, "/api/v1/events/**", ADMIN),                        // admin event CRUD
            new Rule(HttpMethod.GET, "/api/v1/events/**", ANY_AUTHENTICATED),

            // ---- Default: any authenticated user (fail-safe: never anonymous)
            new Rule(null, "/**", ANY_AUTHENTICATED)
    );

    public enum Decision {
        PUBLIC, ALLOW, DENY_ROLE, DENY_ANONYMOUS
    }

    public static Decision evaluate(String method, String path, String role) {
        HttpMethod httpMethod = method == null ? null : HttpMethod.valueOf(method.toUpperCase(Locale.ROOT));
        String normalizedPath = path == null ? "" : path;
        String normalizedRole = role == null ? null : role.toUpperCase(Locale.ROOT);

        for (Rule rule : RULES) {
            if (!rule.matches(httpMethod, normalizedPath)) {
                continue;
            }
            if (rule.roles() == PUBLIC) {
                return Decision.PUBLIC;
            }
            if (normalizedRole == null || normalizedRole.isBlank()) {
                return Decision.DENY_ANONYMOUS;
            }
            if (rule.roles().isEmpty()) {
                return Decision.ALLOW;
            }
            boolean allowed = rule.roles().stream().anyMatch(r -> r.equalsIgnoreCase(normalizedRole));
            return allowed ? Decision.ALLOW : Decision.DENY_ROLE;
        }
        return Decision.DENY_ANONYMOUS; // unreachable: default rule covers everything
    }

    private static boolean pathMatches(String pattern, String path) {
        if (pattern.equals("/**")) {
            return true;
        }
        if (pattern.endsWith("/**")) {
            String prefix = pattern.substring(0, pattern.length() - 3); // "/api/x"
            return path.equals(prefix) || path.startsWith(prefix + "/");
        }
        if (pattern.contains("/*")) {
            // single wildcard segment: /api/v1/assessments/*/details
            String regex = pattern.replace(".", "\\.").replace("/*", "/[^/]+");
            return path.matches(regex);
        }
        return pattern.equals(path);
    }
}