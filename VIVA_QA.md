# Xebia Enterprise LMS — Complete Viva Preparation Guide (100 Q&A)

> **Project**: Xebia Enterprise LMS  
> **Architecture**: Microservices Backend (Java 21 + Spring Boot) + Modern React Frontend (TanStack Start / Vite) + PostgreSQL + Redis + Docker Compose + Cloudinary + Groq AI

---

## Table of Contents
1. [Project Overview & Architecture (Q1–Q10)](#1-project-overview--architecture-q1q10)
2. [Microservices Breakdown & Responsibilities (Q11–Q22)](#2-microservices-breakdown--responsibilities-q11q22)
3. [API Gateway, Routing & System Design (Q23–Q32)](#3-api-gateway-routing--system-design-q23q32)
4. [Authentication, Security, JWT & RBAC (Q33–Q46)](#4-authentication-security-jwt--rbac-q33q46)
5. [PostgreSQL & Structured Database Design (Q47–Q58)](#5-postgresql--structured-database-design-q47q58)
6. [Redis & Caching Strategy (Q59–Q66)](#6-redis--caching-strategy-q59q66)
7. [Unstructured Data, Media & File Storage (Q67–Q73)](#7-unstructured-data-media--file-storage-q67q73)
8. [Assessments, Mass Submissions & Evaluation (Q74–Q82)](#8-assessments-mass-submissions--evaluation-q74q82)
9. [Docker, Containerization & Deployment (Q83–Q90)](#9-docker-containerization--deployment-q83q90)
10. [Frontend Architecture, AI Integration & Folder Structure (Q91–Q100)](#10-frontend-architecture-ai-integration--folder-structure-q91q100)

---

## 1. Project Overview & Architecture (Q1–Q10)

### Q1. What is Xebia Enterprise LMS and what problem does it solve?
**Answer:**  
Xebia Enterprise LMS is a full-stack, role-based Learning Management System built for enterprises, universities, and training organizations. It unifies user identity management, course & curriculum authoring, batch/cohort allocation, live event scheduling, online assessments (MCQ, subjective, and coding), AI-assisted grading/study support, and analytics under a single platform with three distinct portals: **Admin**, **Trainer (Teacher)**, and **Student**.

### Q2. Why did you choose a Microservices Architecture instead of a Monolith?
**Answer:**  
1. **Independent Domain Boundaries:** Users/Auth, Courses/Content, Batches, Assessments, and Events have distinct data models and scaling patterns.  
2. **Independent Scaling:** During an exam window, `assessment-service` faces heavy write spikes (submissions & draft auto-saves), whereas `course-service` faces read-heavy traffic. Microservices let us scale `assessment-service` without scaling `event-service` or `user-service`.  
3. **Fault Isolation:** If `event-service` or the AI endpoint fails, students can still log in, view courses, and submit assessments.  
4. **Independent Deployability:** Each service has its own `Dockerfile`, `pom.xml`, and port, allowing isolated updates.

### Q3. Why did you choose Java 21 with Spring Boot for the backend?
**Answer:**  
- **Enterprise Reliability & Strong Typing:** Java 21 + Spring Boot provides compile-time type safety, mature dependency injection, and production-grade security (`Spring Security`, `JJWT`).  
- **Spring Ecosystem:** `Spring Cloud Gateway` (reactive non-blocking API gateway), `Spring Data JPA / Hibernate` (ORM), and `Flyway` (schema migrations) integrate seamlessly.  
- **Performance & Concurrency:** Java 21 offers modern language features (records, pattern matching, improved GC) and high throughput for concurrent requests.

### Q4. How is the backend Maven project structured?
**Answer:**  
It is a **multi-module Maven project** defined in `backend/pom.xml` with `common-lib` as a shared library and 6 deployable services:
- `common-lib` (shared security filters, `TenantContext`, `PermissionGuard`, common utilities)
- `api-gateway` (port `8080`)
- `user-service` (port `8081`)
- `course-service` (port `8084`)
- `batch-service` (port `8085`)
- `assessment-service` (port `8086`)
- `event-service` (port `8087`)

### Q5. What is the purpose of `common-lib` in the backend?
**Answer:**  
`common-lib` prevents code duplication across microservices. Every microservice depends on `common-lib` for shared cross-cutting concerns such as `SecurityIdentityFilter`, `TenantContext` (extracting verified `X-User-Id`, `X-User-Role`, `X-Tenant-Id` headers injected by the API Gateway), and `PermissionGuard` (declarative role/ownership checks inside controllers).

### Q6. How do the frontend and backend communicate in development vs. production?
**Answer:**  
- **Development:** The Vite dev server runs on `http://localhost:3000` and proxies all `/api/*` requests to `http://localhost:8080` (configured in `vite.config.js`), avoiding CORS issues and mirroring production routing.  
- **Production / Docker:** All client requests go to the **API Gateway** on port `8080`, which routes `/api/**` to the appropriate internal microservice over the Docker bridge network.

### Q7. How did you design the system for multi-tenancy?
**Answer:**  
Entities such as `Course`, `CourseModule`, `SubModule`, `ContentItem`, `Enrollment`, and `Category` include a `tenant_id` column. `JwtTokenService` embeds `tenantId` as a JWT claim, `JwtAuthGatewayFilter` forwards `X-Tenant-Id` downstream, and `TenantContext` makes it available to services so data can be scoped per tenant.

### Q8. What are the three user roles in the system and what can each do?
**Answer:**  
1. **ADMIN (`admin`):** Full system control — create/suspend/delete users, reset passwords, manage support settings, create courses/categories/batches/events, allocate trainers and students, and view all analytics.  
2. **TEACHER / Trainer (`teacher`):** View allocated batches, build assessments (manual or AI-generated), evaluate/grade student submissions, view leaderboards/reports, and manage events.  
3. **STUDENT (`student`):** View enrolled courses & batch schedules, register for events, attempt assessments (with draft auto-save), view results & certificates, submit feedback, and use the AI Study Bot.

### Q9. How is inter-service communication handled between microservices?
**Answer:**  
Services communicate synchronously over HTTP/REST using internal Docker DNS names configured via environment variables (e.g., `SERVICES_USER=http://user-service:8081`, `SERVICES_BATCH=http://batch-service:8085`). For example:
- `api-gateway` calls `user-service` (`/api/v1/auth/state`) via reactive `WebClient` to verify live account state.  
- `user-service` and `assessment-service` reference `SERVICES_BATCH` (`http://batch-service:8085`) when batch context is needed.

### Q10. What happens if a downstream microservice is down when a user hits the API Gateway?
**Answer:**  
- For normal routes, the API Gateway returns a `502 Bad Gateway` / `503 Service Unavailable` without crashing other services.  
- For authentication state checks (`AuthStateValidator`), the gateway is **fail-closed by default** (`LMS_AUTH_STATE_FAIL_OPEN=false`): if `user-service` is unreachable, authenticated requests are rejected with `503` so suspended or revoked tokens cannot slip through.

---

## 2. Microservices Breakdown & Responsibilities (Q11–Q22)

### Q11. List all 6 backend services, their ports, and primary responsibilities.
**Answer:**
| Service | Port | Responsibility |
|---|---|---|
| `api-gateway` | `8080` | Single entry point, JWT validation, anti-spoofing, RBAC (`RouteRolePolicy`), CORS, routing |
| `user-service` | `8081` | Users, BCrypt auth, JWT issuance, password reset/recovery, feedback, notifications, support settings, AI Study Bot (`ChatController`) |
| `course-service` | `8084` | Categories, Courses, Modules, SubModules, ContentItems, Enrollments, Course/Content Progress |
| `batch-service` | `8085` | Batches/cohorts, student-batch enrollment, `TrainerAllocation` |
| `assessment-service` | `8086` | Assessments, Questions, Submissions, Answers, Draft auto-save (`DraftController`), AI question/grading endpoints (`AIController`) |
| `event-service` | `8087` | Live/scheduled events (`Event`) and student `EventRegistration` |

### Q12. Why is `user-service` separate from `api-gateway`?
**Answer:**  
`api-gateway` is a lightweight, reactive (Spring WebFlux / Netty) edge proxy that shouldn't hold heavy JPA/database dependencies or business logic. `user-service` owns the `users`, `support_settings`, `password_reset_audit`, `feedback`, and `notifications` tables, handles BCrypt hashing, and issues JWTs. Keeping them separate ensures clean separation between **edge enforcement** and **identity persistence**.

### Q13. What does `course-service` manage internally?
**Answer:**  
`course-service` manages a 4-level content hierarchy:  
`Category` → `Course` → `CourseModule` → `SubModule` → `ContentItem` (notes, PDFs, PPTs, comparison tables, video references).  
It also manages `Enrollment`, `CourseProgress`, and `ContentProgress` to track learner completion percentages.

### Q14. What does `batch-service` manage and why isn't it merged into `course-service`?
**Answer:**  
`batch-service` manages `Batch` (cohorts with start/end dates, assigned courses, and enrolled student IDs) and `TrainerAllocation` (mapping trainers to batches). Separating batches from courses allows a single course to be delivered across multiple cohorts/batches with different trainers and schedules without coupling cohort scheduling logic to curriculum authoring.

### Q15. What does `assessment-service` manage?
**Answer:**  
`assessment-service` manages:
- `Assessment` & `Question` (MCQ, True/False, Multiple Select, Short Answer, Paragraph, File Upload, Coding)
- `Submission` & `Answer` (student attempts, scores, percentages, evaluation status, evaluator remarks)
- `DraftController` + `AssessmentCacheService` (auto-saving in-progress exam answers)
- `AIController` (backend proxy/integration for AI-assisted features)

### Q16. What does `event-service` manage?
**Answer:**  
`event-service` manages `Event` (workshops, webinars, live sessions, hackathons) via `EventController` and `EventRegistration` (student sign-ups/attendance) via `EventRegistrationController`.

### Q17. How are errors handled consistently across microservices?
**Answer:**  
Each service (`user-service`, `batch-service`, `assessment-service`, `event-service`) defines a `GlobalExceptionHandler` (`@RestControllerAdvice`) that catches `ResponseStatusException`, validation errors, and unexpected exceptions, returning structured JSON error responses with proper HTTP status codes (`400`, `401`, `403`, `404`, `500`) instead of raw stack traces.

### Q18. Why does `user-service` contain `FeedbackController`, `NotificationController`, and `ChatController`?
**Answer:**  
Those features are user-centric (tied to user IDs, roles, and support workflows) and relatively lightweight compared to courses or assessments. Grouping them in `user-service` avoids creating tiny over-fragmented nano-services while keeping the architecture manageable.

### Q19. How does `TrainerAllocationController` in `batch-service` work?
**Answer:**  
It maps trainers (`teacher` role users) to specific batches (`TrainerAllocation` entity). When a trainer logs in, the frontend and backend use these allocations to scope which batches, students, and assessments belong to that trainer.

### Q20. How does `course-service` track student learning progress?
**Answer:**  
Through `Enrollment`, `ContentProgress`, and `CourseProgress` entities (created in Flyway migrations `V11` and `V12`). As a student completes individual `ContentItem`s, `ProgressController` records `ContentProgress` and recalculates overall `CourseProgress`.

### Q21. Why do `api-gateway` and the microservices use different web stacks (WebFlux vs. Spring MVC)?
**Answer:**  
- `api-gateway` uses **Spring Cloud Gateway on Spring WebFlux (Netty)** because an API gateway is I/O-bound and must handle thousands of concurrent proxied connections with non-blocking reactive streams.  
- The downstream microservices use **Spring MVC (Tomcat) + Spring Data JPA** because JPA/JDBC is blocking and Spring MVC provides a straightforward, mature programming model for transactional business logic.

### Q22. How does `user-service` seed initial accounts without overwriting existing user passwords?
**Answer:**  
`DataSeeder` implements `CommandLineRunner`. On startup, it checks `userRepository.findByEmailIgnoreCase(email)`. If the user doesn't exist, it creates them with a BCrypt-hashed password from environment variables (`SEED_ADMIN_PASSWORD`, `SEED_TRAINER_PASSWORD`, `SEED_STUDENT_PASSWORD`). If the user already exists and has a password hash, `DataSeeder` leaves the password untouched; it only backfills null auth columns from legacy databases.

---

## 3. API Gateway, Routing & System Design (Q23–Q32)

### Q23. What is the role of `api-gateway` in this architecture?
**Answer:**  
`api-gateway` (`:8080`) is the **single entry point** for all external traffic. It performs:
1. Header anti-spoofing (stripping client-sent `X-User-*` headers)
2. Public vs. protected route matching (`RouteRolePolicy`)
3. JWT signature, issuer, and expiry validation (`JwtAuthGatewayFilter`)
4. Authoritative account-state verification (`AuthStateValidator`)
5. Role-based authorization (`403` on role mismatch)
6. Injecting verified identity headers (`X-User-Id`, `X-User-Email`, `X-User-Role`, `X-Gateway-Verified: true`)
7. Global CORS handling and HTTP connection pooling (`max-connections: 500`)

### Q24. How do you prevent a malicious client from spoofing `X-User-Id` or `X-User-Role` headers?
**Answer:**  
In `JwtAuthGatewayFilter.filter()`, the very first step removes all spoofable identity headers (`X-User-Id`, `X-User-Email`, `X-User-Name`, `X-User-Role`, `X-Roles`, `X-Tenant-Id`, `X-Gateway-Verified`) from the incoming request. Only after validating the cryptographic JWT signature does the gateway inject fresh, trusted values for those headers before forwarding to downstream services.

### Q25. Why are microservices not exposed directly to the frontend in production?
**Answer:**  
Exposing individual microservices directly would bypass centralized JWT validation, `RouteRolePolicy` RBAC, anti-spoofing header stripping, and unified CORS configuration. Routing everything through `api-gateway` enforces a single security perimeter.

### Q26. How does `RouteRolePolicy` work?
**Answer:**  
`RouteRolePolicy` is a declarative list of `Rule(HttpMethod method, String pattern, Set<String> roles)` evaluated in order (first match wins, specific rules before general ones):
- `PUBLIC` (`null`) → No JWT required (e.g., `POST /api/v1/auth/login`, `GET /api/v1/auth/demo-accounts`).  
- `ANY_AUTHENTICATED` (empty set) → Any valid JWT regardless of role.  
- `ADMIN`, `TEACHER_ADMIN`, `STUDENT` → Caller's role must be in the allowed set, otherwise `403 Forbidden` is returned.

### Q27. How is CORS configured in the system?
**Answer:**  
CORS is configured centrally in `api-gateway/src/main/resources/application.yml` under `spring.cloud.gateway.globalcors` allowing `GET, POST, PUT, DELETE, OPTIONS, PATCH` with `maxAge: 3600`, and `JwtAuthGatewayFilter` explicitly lets `OPTIONS` preflight requests pass through without a JWT.

### Q28. What happens if a client sends an expired or stale Bearer token to `/api/v1/auth/login`?
**Answer:**  
`JwtAuthGatewayFilter` detects that `POST /api/v1/auth/login` is a `PUBLIC` route and explicitly strips `Authorization` and `X-Lms-Token` headers before forwarding to `user-service`, so a stale token in the browser never causes a `401` when the user is trying to log in again.

### Q29. How does `SecurityIdentityFilter` in downstream services trust the gateway?
**Answer:**  
Downstream services use `common-lib`'s `SecurityIdentityFilter` and `PermissionGuard` to read the `X-User-Id`, `X-User-Role`, `X-User-Email`, and `X-Tenant-Id` headers populated by the gateway into `TenantContext`, enabling service-level ownership checks (e.g., `DraftController` verifying `callerId.equals(studentId)`).

### Q30. How does the API Gateway handle high concurrency?
**Answer:**  
- Spring Cloud Gateway runs on non-blocking **Netty** event loops rather than thread-per-request blocking I/O.  
- `application.yml` configures `spring.cloud.gateway.httpclient.pool.max-connections: 500` for downstream connection reuse.  
- `AuthStateValidator` caches `/api/v1/auth/state` responses for `15` seconds (`LMS_AUTH_STATE_CACHE_SECONDS`), avoiding a `user-service` + DB round-trip on every single API call.

### Q31. Why is `X-Gateway: enterprise-lms` added as a default response header?
**Answer:**  
Configured in `api-gateway/src/main/resources/application.yml` (`AddResponseHeader=X-Gateway, enterprise-lms`), it acts as a lightweight diagnostic marker confirming that responses traversed the API Gateway rather than hitting a service directly.

### Q32. How is health monitoring exposed on the gateway?
**Answer:**  
Spring Boot Actuator is configured in `api-gateway/src/main/resources/application.yml` with `management.endpoints.web.exposure.include: health,info,metrics` so orchestrators or load balancers can probe `/actuator/health`.

---

## 4. Authentication, Security, JWT & RBAC (Q33–Q46)

### Q33. Is authentication in this project real or mocked?
**Answer:**  
It is **100% real, backend-enforced authentication**. Passwords are stored as BCrypt hashes in PostgreSQL, verified server-side in `AuthService`, signed into HMAC-SHA256 JWTs by `JwtTokenService`, and cryptographically verified on every request by `JwtAuthGatewayFilter` in `api-gateway`.

### Q34. How are passwords stored in the database?
**Answer:**  
Passwords are never stored in plaintext. `DataSeeder`, user creation, and password resets encode passwords using Spring Security's `BCryptPasswordEncoder`, storing only the salted BCrypt hash in `users.password_hash`. `AuthService` also enforces the BCrypt 72-byte input limit.

### Q35. What signing algorithm and secret requirements are used for JWTs?
**Answer:**  
- **Algorithm:** HMAC-SHA256 (`Keys.hmacShaKeyFor(...)` via JJWT).  
- **Secret validation:** Both `JwtTokenService` (`user-service`) and `JwtAuthGatewayFilter` (`api-gateway`) enforce at startup that `JWT_SECRET` is at least **32 bytes** and does not start with `replace-with`, failing fast if misconfigured.

### Q36. What claims are included inside the JWT payload?
**Answer:**  
Issued by `JwtTokenService.issue(User)`:
- `iss` (`enterprise-lms`)
- `sub` (user UUID)
- `email`, `name`, `role` (uppercase), `roles` (list)
- `tenantId`
- `ver` (`tokenVersion` integer)
- `mcp` (`mustChangePassword` boolean)
- `iat` (issued at) and `exp` (expiration, default 60 minutes via `JWT_ACCESS_TOKEN_MINUTES`)

### Q37. How do you invalidate a JWT immediately if a user changes their password or gets suspended?
**Answer:**  
JWTs are stateless, so we solve immediate revocation using **`tokenVersion` (`ver` claim)** + **`active` flag**:
1. Every user row has `token_version` (starts at `0`).  
2. When a password is changed or reset, `tokenVersion` is incremented in PostgreSQL.  
3. `AuthStateValidator` in `api-gateway` checks `GET /api/v1/auth/state` (cached for 15 seconds) and compares the JWT's `ver` claim against the DB's `tokenVersion`, and checks `active == true`. If they don't match or the user is suspended, the gateway rejects the request with `401 Unauthorized`.

### Q38. Why does `AuthStateValidator` cache `/api/v1/auth/state` for 15 seconds instead of calling `user-service` on every request?
**Answer:**  
Calling `user-service` (and PostgreSQL) on every single API request would create a bottleneck under load. Caching the state per token (keyed by SHA-256 hash of the token) for 15 seconds (`LMS_AUTH_STATE_CACHE_SECONDS=15`) eliminates per-request DB hits while bounding the propagation window for suspensions and password resets to at most 15 seconds.

### Q39. How does the Quick Access login feature work safely?
**Answer:**  
When `LMS_QUICK_ACCESS_ENABLED=true` (development/demo only), `GET /api/v1/auth/demo-accounts` returns the 6 seeded accounts so evaluators can sign in with one click. Even then, clicking a card still executes a real `POST /api/v1/auth/login` and receives a real JWT. In production, setting `LMS_QUICK_ACCESS_ENABLED=false` makes the endpoint return `404`.

### Q40. How do you prevent a Student from logging in through the Admin portal tab?
**Answer:**  
The frontend sends the selected portal tab (`role`) in the `POST /api/v1/auth/login` payload. `AuthService.login()` normalizes both `portalRole` and `user.getRole()` and rejects mismatches, ensuring a student cannot authenticate via the Admin tab.

### Q41. How does password reset / recovery work in this system?
**Answer:**  
- **Admin-assisted resets (Students/Trainers):** There is no external OTP/SMS/email server (`₹0` external dependency). Students/Trainers view the Admin support contact (`SupportSettings`) on the Forgot Password screen, and the Admin resets their password via `POST /api/v1/auth/admin/users/{userId}/temporary-password` (or reset endpoint), which logs an audit entry in `PasswordResetAudit`.  
- **Admin self-service recovery:** `RecoveryService` supports a two-step recovery code flow (`/api/v1/auth/recovery/verify` → single-use reset token → `/api/v1/auth/recovery/reset`).

### Q42. What is `mustChangePassword` (`mcp` claim)?
**Answer:**  
When an Admin creates a new Student/Trainer account or resets a user's password, `mustChangePassword` is set to `true` (whereas seeded demo accounts have `mustChangePassword=false`). It is returned in `LoginResponse` and embedded as `mcp` in the JWT so the portal can prompt the user with a password-change dialog after login.

### Q43. How is defense-in-depth implemented between the Gateway and Microservices?
**Answer:**  
1. **Layer 1 (API Gateway):** Validates JWT signature, checks `AuthStateValidator`, enforces `RouteRolePolicy` URL/method RBAC, and strips spoofed headers.  
2. **Layer 2 (Microservices):** `PermissionGuard` and `TenantContext` (from `common-lib`) enforce fine-grained ownership checks inside controllers (e.g., `DraftController.requireOwnDraft` ensures `callerId.equals(studentId)`).

### Q44. Why are `JWT_SECRET` and `GROQ_API_KEY` stored in `backend/.env` and not committed to Git?
**Answer:**  
Committing secrets to Git exposes signing keys and paid API credentials. `backend/.gitignore` excludes `.env`, while `backend/.env.example` documents required variables safely. Anyone with `JWT_SECRET` could forge valid Admin JWTs, so keeping it in environment variables is mandatory.

### Q45. What happens if `user-service` receives a request with a deleted user's still-unexpired JWT?
**Answer:**  
`AuthStateValidator` calls `/api/v1/auth/state`, `user-service` returns `401` because the subject UUID no longer exists in the `users` table, `AuthStateValidator` throws `StaleTokenException`, and `JwtAuthGatewayFilter` rejects the request with `401 Invalid or expired token`.

### Q46. How does the frontend store and attach the JWT on API requests?
**Answer:**  
`src/services/api.js` stores the active session/token and attaches `Authorization: Bearer <token>` on outgoing requests to `/api/**`. If a `401` is returned, the session can be cleared and the user redirected to login.

---

## 5. PostgreSQL & Structured Database Design (Q47–Q58)

### Q47. Why did you use PostgreSQL instead of a NoSQL database like MongoDB?
**Answer:**  
1. **Relational Integrity:** An LMS is inherently relational — courses have modules, modules have submodules, submodules have content items, submissions have answers, and batches map trainers and students. Foreign keys and cascading deletes prevent orphaned records.  
2. **ACID Transactions:** User creation, password reset audits, enrollment updates, and assessment grading require atomic, consistent transactions.  
3. **Rich Data Types:** PostgreSQL supports UUIDs, `TEXT[]` arrays (used in course metadata), and JSON/JSONB alongside strict relational schemas.

### Q48. How are database schema changes managed safely?
**Answer:**  
`course-service` uses **Flyway** (`src/main/resources/db/migration/V1__...` through `V14__...`) for versioned, repeatable SQL migrations, while other services use **Spring Data JPA / Hibernate** (`ddl-auto: update` in development) to keep entity schemas synchronized with PostgreSQL.

### Q49. What is the purpose of having `V1` through `V14` Flyway migrations in `course-service`?
**Answer:**  
Flyway tracks applied migrations in `flyway_schema_history`. Each versioned file evolves the schema incrementally without dropping data:
- `V1`: Core `courses`, `course_modules`, `submodules`, `content_items` tables  
- `V2`: Sample seed course (`Enterprise Java Microservices`)  
- `V3–V10.3`: Metadata, SEO fields, `categories`, column type fixes (`TEXT[]` arrays, numeric precision)  
- `V11–V13`: `enrollment` and `progress` schemas  
- `V14`: Widening `content_items.storage_ref` column type for longer URLs/refs

### Q50. Why did you widen `storage_ref` and URL columns in later migrations (`V6.1`, `V14`)?
**Answer:**  
Initial `VARCHAR(255)` limits were too short for long Cloudinary URLs, signed URLs, or rich content references, so migrations `V6.1` and `V14` altered those columns to `TEXT` / wider types to prevent truncation errors.

### Q51. How are primary keys generated across entities?
**Answer:**  
Entities like `Submission` and `User` use UUIDs (`@GeneratedValue(strategy = GenerationType.UUID)`), which avoids sequential ID enumeration attacks (e.g., guessing `/users/1`, `/users/2`) and makes distributed ID generation collision-free across microservices.

### Q52. How is the `Submission` → `Answer` relationship modeled in JPA?
**Answer:**  
In `Submission.java`, a `Submission` has a `@OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)` relationship to `List<Answer>` with `@JoinColumn(name = "submission_id")`. Saving a `Submission` atomically persists all its `Answer` rows, and deleting a submission automatically cleans up its child answers.

### Q53. Why is `PostgreSQL` configured with a named Docker volume (`postgres-data`)?
**Answer:**  
In `backend/docker-compose.yml`, `postgres-data:/var/lib/postgresql/data` persists database files outside the container lifecycle. Restarting or rebuilding microservice containers never wipes users, courses, batches, or assessment submissions.

### Q54. How do you ensure services don't crash on startup before PostgreSQL is ready?
**Answer:**  
In `backend/docker-compose.yml`, the `postgres` service defines a `healthcheck` (`pg_isready -U lms -d lms`), and `user-service`, `course-service`, `batch-service`, `assessment-service`, and `event-service` all declare `depends_on: postgres: condition: service_healthy`.

### Q55. Could each microservice have its own separate PostgreSQL database in production?
**Answer:**  
Yes. Currently in local Docker Compose they share the `lms` database instance for resource efficiency, while maintaining logical isolation (each service only accesses its own entities/tables and communicates across boundaries via REST APIs, never cross-service SQL joins). In production, each service can be pointed to its own RDS/PostgreSQL database via `DB_HOST` and `DB_NAME`.

### Q56. How does Hibernate handle large text fields like essay answers, remarks, or code submissions?
**Answer:**  
Columns like `Submission.remarks`, `Question` descriptions, and `Answer` responses use `@Column(columnDefinition = "TEXT")` in JPA so PostgreSQL stores arbitrarily long strings without hitting `VARCHAR(255)` limits.

### Q57. How does `UserRepository` prevent duplicate emails with different casing?
**Answer:**  
Emails are normalized to lowercase (`Locale.ROOT`) on write, and lookups use `findByEmailIgnoreCase(...)` so `Admin@Xebia.com` and `admin@xebia.com` resolve to the same account.

### Q58. How is password reset auditing stored?
**Answer:**  
`user-service` has a `PasswordResetAudit` entity and `PasswordResetAuditRepository`. Whenever an Admin resets a user's password, an audit record is saved and can be queried by Admins via `GET /api/v1/admin/password-resets`.

---

## 6. Redis & Caching Strategy (Q59–Q66)

### Q59. How is Redis set up in the project?
**Answer:**  
Redis (`redis:7-alpine`) is provisioned in `backend/docker-compose.yml` on port `6379` with a `redis-cli ping` healthcheck. `api-gateway` includes `spring-boot-starter-data-redis-reactive` in `pom.xml` and configures `spring.data.redis.host` (`REDIS_HOST: redis`) and `port: 6379` in `application.yml`. `course-service` and `assessment-service` also receive `REDIS_HOST: redis` in Docker Compose.

### Q60. What caching is currently active in the backend?
**Answer:**  
There are two active caching layers:
1. **Gateway Auth-State Cache (`AuthStateValidator.java`):** Caches `/api/v1/auth/state` responses per token (SHA-256 key) with a 15-second TTL (`LMS_AUTH_STATE_CACHE_SECONDS=15`) using a `ConcurrentHashMap` with automatic pruning.  
2. **Exam Draft Auto-Save Cache (`AssessmentCacheService.java`):** Caches active student exam drafts in memory keyed by `draft:{studentId}:{assessmentId}` (`saveDraft`, `getDraft`, `deleteDraft`) so rapid auto-saves during an exam don't hammer PostgreSQL.

### Q61. Why is `AuthStateValidator` caching so important for performance?
**Answer:**  
Because `JwtAuthGatewayFilter` validates account state (`active`, `tokenVersion`) on **every authenticated request**. Without caching, 1,000 concurrent students loading course pages would trigger 1,000 extra HTTP + SQL queries per second to `user-service`. With a 15-second cache, repeated requests from the same user are served in microseconds from memory.

### Q62. Why is Redis important for scaling `AssessmentCacheService` and `AuthStateValidator` horizontally?
**Answer:**  
An in-memory `ConcurrentHashMap` works for a single container instance, but if we run **multiple replicas** of `api-gateway` or `assessment-service` behind a load balancer, instance A's memory is invisible to instance B. Having **Redis (`redis:7-alpine`)** in the stack allows those caches (and rate-limiting / session state) to be shared across all replicas with native Redis TTL expiration (`SETEX`).

### Q63. How would you prevent cache stampedes or stale data in Redis?
**Answer:**  
- **TTL Expiration:** Short TTLs (e.g., 15 seconds for auth state) ensure eventual consistency without manual cache invalidation complexity.  
- **Explicit Eviction on Write:** For exam drafts, `DraftController.deleteDraft` explicitly removes `draft:{studentId}:{assessmentId}` once the student submits the final assessment.

### Q64. Why did you use `redis:7-alpine` in Docker Compose?
**Answer:**  
The Alpine Linux variant of Redis 7 is lightweight (~30–40 MB image size), starts in under a second, supports non-blocking single-threaded in-memory operations with sub-millisecond latency, and includes `redis-cli` for Docker healthchecks.

### Q65. What is the difference between `course-service` PostgreSQL storage and Redis caching?
**Answer:**  
PostgreSQL is the **source of truth** (ACID-compliant, persistent on disk via `postgres-data` volume), whereas Redis/caching is **ephemeral, high-speed memory** for hot read paths (auth state, course catalog lookups) and transient write-heavy state (exam drafts, rate-limiting counters).

### Q66. How does `api-gateway` ensure Redis is ready before starting?
**Answer:**  
In `backend/docker-compose.yml`, `api-gateway` and `assessment-service` both specify `depends_on: redis: condition: service_healthy`, which waits until `redis-cli ping` succeeds.

---

## 7. Unstructured Data, Media & File Storage (Q67–Q73)

### Q67. How do you manage unstructured data such as course images, PDFs, PPTs, and videos?
**Answer:**  
We **never store large binary blobs (BLOBS) inside PostgreSQL**. Instead:
1. Unstructured media (course thumbnails, PDFs, presentations, videos) is uploaded directly from the frontend to **Cloudinary** (`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload` in `ContentManager.jsx`) using `VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET`.  
2. Cloudinary returns a CDN-backed HTTPS URL (`res.cloudinary.com/...`).  
3. Only the lightweight **metadata and URL reference** (`storage_ref` in `ContentItem`, `thumbnail` in `Course`, `avatar` in `User`) is persisted in PostgreSQL.

### Q68. Why is storing URLs in PostgreSQL better than storing files as `BYTEA` / BLOBs in the database?
**Answer:**  
1. **Database Size & Backups:** Storing gigabytes of videos/PDFs bloats PostgreSQL, slows down backups, and wastes expensive DB RAM/buffer pool.  
2. **CDN Delivery:** Serving media from Cloudinary's edge network (`res.cloudinary.com`) offloads bandwidth from our Spring Boot microservices and delivers faster load times globally.  
3. **Transformations:** Cloudinary provides on-the-fly document previews (e.g., `getCloudinaryDocumentPreviewUrl` in `src/lib/cloudinary.js` converts PDF pages to JPG previews).

### Q69. How does `src/lib/cloudinary.js` handle PDF and document previews?
**Answer:**  
`src/lib/cloudinary.js` normalizes Cloudinary document URLs (`normalizeCloudinaryDocumentUrl`) and generates image preview URLs (`getCloudinaryDocumentPreviewUrl`) so students can preview documents cleanly inside the course viewer (`$courseId.jsx`) without broken embeds.

### Q70. What happens if Cloudinary is not configured in an environment?
**Answer:**  
`ContentManager.jsx` checks `isCloudinaryConfigured()` (`VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET`). If missing, it prompts the admin/trainer to either configure those env vars or paste an external Video/YouTube URL directly.

### Q71. How are user avatars handled without relying on broken external stock URLs?
**Answer:**  
`UserAvatar.jsx` renders uploaded profile images (including `data:` URLs from the profile uploader) and gracefully degrades to deterministic initials avatars when no photo is set or an image fails to load.

### Q72. How are Excel/spreadsheet question imports handled?
**Answer:**  
The frontend uses the `xlsx` library (`parseExcelToQuestions` in `QuestionBuilderPanel.jsx`) to parse `.xlsx`/`.csv` files client-side into structured JSON question objects before sending them to `assessment-service` via REST.

### Q73. How are certificates generated for students?
**Answer:**  
`CertificateView.jsx` (`src/routes/student/certificate/$submissionId.jsx`) renders the certificate in the browser using real submission/student/course data and exports it to PDF/image client-side using `html2canvas-pro` and `jspdf`, avoiding heavy server-side PDF rendering load.

---

## 8. Assessments, Mass Submissions & Evaluation (Q74–Q82)

### Q74. When hundreds or thousands of students take and submit an assessment at the same time, how does the system handle it?
**Answer:**  
1. **Draft Auto-Saving (`DraftController`):** During the exam, periodic auto-saves hit `POST /api/v1/assessments/drafts/{studentId}/{assessmentId}`, which writes to fast in-memory cache (`AssessmentCacheService`) instead of executing heavy PostgreSQL transactions on every keystroke.  
2. **Non-Blocking Edge (`api-gateway`):** Netty + connection pooling (`max-connections: 500`) handles high concurrent HTTP traffic without exhausting gateway threads.  
3. **Single Final Write (`SubmissionController`):** Only when the student clicks **Submit** is a single transactional `Submission` + `List<Answer>` persisted to PostgreSQL, and the draft cache entry is deleted.

### Q75. How are `Submission` and `Answer` records structured in PostgreSQL?
**Answer:**  
- `Submission` stores `id` (UUID), `assessmentId`, `studentId`, `status` (`in_progress` / `submitted`), `startedAt`, `submittedAt`, `score`, `percentage`, `timeTaken`, `isEvaluated`, `remarks`, `evaluatedBy`.  
- `Answer` stores each question's response linked via `submission_id` (`@OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)`).

### Q76. What types of questions does `assessment-service` support?
**Answer:**  
It supports **7 question types**: `mcq`, `true_false`, `multiple_select`, `short_answer`, `paragraph`, `file_upload`, and `coding` (with starter code and test cases).

### Q77. How are objective vs. subjective/coding assessments graded?
**Answer:**  
- **Objective (`mcq`, `true_false`, `multiple_select`):** Can be auto-scored deterministically against `correctAnswer` / `correctAnswers`.  
- **Subjective & Coding (`short_answer`, `paragraph`, `coding`):** Trainers can grade manually in `Evaluation.jsx` or click **AI Auto-Evaluate**, which calls `evaluateSubmission` (`aiService.js` / Groq LLM) to suggest `suggestedMarks` (clamped to `[0, maxMarks]`) and remarks for trainer review before publishing.

### Q78. How do you prevent a student from reading or overwriting another student's exam draft?
**Answer:**  
`DraftController` calls `requireOwnDraft(studentId)`: it invokes `guard.requireStudent()` and checks `TenantContext.callerId().equals(studentId)`. Because `callerId` comes from the gateway-verified JWT `sub` claim, any mismatch returns `403 Forbidden`.

### Q79. How are assessments scoped to batches?
**Answer:**  
Assessments store assigned batch IDs so only students enrolled in those batches see and attempt the assessment, and trainers see submissions filtered by their allocated batches.

### Q80. How is coding assessment execution handled?
**Answer:**  
In `src/routes/student/take-coding/$slug.jsx` and `aiService.js` (`evaluateCodeExecution`), students write code in the **Monaco Editor** (`@monaco-editor/react`), and execution/test-case evaluation is simulated/checked against defined test cases.

### Q81. How does `AssessmentBuilder` support bulk question creation?
**Answer:**  
Trainers can create questions in three ways:
1. Manually adding questions per type  
2. Uploading an Excel sheet parsed via `xlsx`  
3. Generating Bloom's Taxonomy-aligned questions via AI (`generateQuestions` in `aiService.js`)

### Q82. What happens to `timeTaken` and `percentage` on submission?
**Answer:**  
`Submission` records `startedAt`, `submittedAt`, and `timeTaken` (in seconds) alongside `score` and `percentage`, which `useAnalyticsData.js` and trainer reports aggregate for pass rates, average scores, and average completion times.

---

## 9. Docker, Containerization & Deployment (Q83–Q90)

### Q83. Why did you use Docker and Docker Compose?
**Answer:**  
1. **Reproducibility ("Works on every machine"):** Bundles Java 21 JRE, Maven build steps, PostgreSQL 16, and Redis 7 into identical containers.  
2. **One-Command Orchestration:** `docker compose up -d --build` starts all 8 containers (`postgres`, `redis`, `api-gateway`, `user-service`, `course-service`, `batch-service`, `assessment-service`, `event-service`) with proper startup ordering (`condition: service_healthy`).  
3. **Service Discovery:** Docker Compose creates an internal bridge network where containers reach each other by service name (`postgres`, `redis`, `user-service`, `batch-service`, etc.).

### Q84. How are the microservice Dockerfiles optimized for image size and build speed?
**Answer:**  
Each service uses a **multi-stage Dockerfile**:
- **Stage 1 (`build`):** Uses `maven:3.9.6-eclipse-temurin-21` with BuildKit cache mount (`--mount=type=cache,target=/root/.m2`) to compile `common-lib` and the target service JAR (`mvn -pl common-lib,<service> -am clean install -DskipTests`).  
- **Stage 2 (`runtime`):** Copies only the compiled `app.jar` into a slim `eclipse-temurin:21-jre` runtime image, excluding Maven and source code from the final production image.

### Q85. Why is `JAVA_TOOL_OPTIONS: -Djava.net.preferIPv4Stack=true` set on `assessment-service`?
**Answer:**  
Inside Docker containers on some hosts, Java's default IPv6 preference can cause timeouts when calling external HTTPS APIs (like Groq AI). Forcing `-Djava.net.preferIPv4Stack=true` ensures reliable outbound IPv4 connections.

### Q86. How are environment variables passed to Docker containers?
**Answer:**  
`backend/docker-compose.yml` reads variables from `backend/.env` (such as `JWT_SECRET`, `SEED_*_PASSWORD`, `GROQ_API_KEY`, `LMS_QUICK_ACCESS_ENABLED`, `LMS_AUTH_STATE_CACHE_SECONDS`) and injects them into each container's `environment:` block with safe defaults where appropriate.

### Q87. What happens if you update code in only one microservice (e.g., `user-service`)?
**Answer:**  
You don't have to rebuild everything—running `docker compose up -d --build user-service` rebuilds and recreates only `user-service` while leaving `postgres`, `redis`, and the other 5 services running undisturbed.

### Q88. Is there also cloud deployment configuration in the repo?
**Answer:**  
Yes, `render.yaml` at the repository root defines a Render Blueprint for deploying the services to the cloud, with sensitive keys like `JWT_SECRET` marked as unsynced environment variables so they are configured securely in the cloud dashboard.

### Q89. Why are all microservice ports (`8080`, `8081`, `8084`–`8087`) mapped in `docker-compose.yml`?
**Answer:**  
Mapping them to `localhost` in development makes it easy to inspect individual services, run Postman collections (`postman/`), or test health endpoints directly, while the frontend routes exclusively through `:8080`.

### Q90. How does `docker-compose.yml` handle container-to-container URLs differently from local Maven runs?
**Answer:**  
In Docker Compose, services use container hostnames (`DB_HOST=postgres`, `REDIS_HOST=redis`, `SERVICES_USER=http://user-service:8081`), whereas when running locally outside Docker they default to `localhost`.

---

## 10. Frontend Architecture, AI Integration & Folder Structure (Q91–Q100)

### Q91. What frontend tech stack did you use and why?
**Answer:**  
- **React 19 + Vite 8:** Fast HMR and modern component architecture.  
- **TanStack Router & TanStack Start:** File-based, type-safe routing (`src/routes/`) with code splitting and SSR support.  
- **TanStack React Query + Zustand + React Context (`LMSContext`):** Server-state caching, lightweight UI store (`useAppStore`), and shared LMS data context.  
- **Tailwind CSS v4 + Radix UI:** Accessible, themeable (Light/Dark mode) UI primitives.  
- **Recharts, Framer Motion, Monaco Editor:** Interactive analytics charts, smooth transitions, and in-browser code editing.

### Q92. Explain the purpose of every major folder in the project root.
**Answer:**
- `src/` — All frontend React source code (routes, pages, components, services, context, utils).  
- `backend/` — Multi-module Spring Boot microservices, `docker-compose.yml`, `.env`, and `pom.xml`.  
- `public/` — Static assets served directly (logos, course images).  
- `docs/` — Architecture and project documentation.  
- `postman/` — Postman API collections for testing endpoints.  
- `.vscode/` / `.tanstack/` — IDE settings and auto-generated TanStack Router metadata.

### Q93. Explain the purpose of each subfolder inside `src/`.
**Answer:**
- `src/routes/` — File-based TanStack Router pages (`/`, `/admin/*`, `/trainer/*`, `/student/*`).  
- `src/pages/` — Full-page React views (e.g., `Login.jsx`, `Evaluation.jsx`, `BatchDetail.jsx`, `StudentDashboard.jsx`).  
- `src/admin/` — Admin-specific pages, components, and Zustand store (`useAppStore`).  
- `src/components/` — Reusable UI components (`ui/`, `layout/`, `assessment-builder/`, `landing/`, `StudentChatbot.jsx`).  
- `src/context/` — `LMSContext.jsx` providing global authenticated user, courses, batches, assessments, and submissions state.  
- `src/services/` — `api.js` centralized HTTP client wrapping all `/api/**` calls with Bearer JWT headers.  
- `src/hooks/` — Custom hooks like `useAnalyticsData.js` and `useMediaQuery.js`.  
- `src/lib/` — Utility libraries like `cloudinary.js` and `image-placeholder.js`.  
- `src/utils/` — Helper modules like `aiService.js`.

### Q94. Explain the purpose of each subfolder inside a typical backend microservice (e.g., `user-service`).
**Answer:**
- `controller/` — REST endpoints (`@RestController`) handling HTTP requests/responses.  
- `service/` — Business logic, transactions, and validation.  
- `repository/` — Spring Data JPA interfaces (`JpaRepository`) for PostgreSQL queries.  
- `model/` or `entity/` — JPA `@Entity` classes mapped to database tables.  
- `dto/` — Request/response Data Transfer Objects (prevents exposing internal entity fields like `passwordHash`).  
- `security/` or `config/` — JWT, password generation, recovery, and Spring configuration.  
- `resources/` — `application.yml` / `application.properties` and Flyway SQL migrations (`db/migration/`).

### Q95. How is AI integrated into the project?
**Answer:**  
AI is powered by **Groq LLM API** (`GROQ_API_KEY`) in two places:
1. **Backend (`ChatController` in `user-service` & `AIController` in `assessment-service`):** Powers the **Student Study Bot** (`StudentChatbot.jsx`) behind `STUDENT` RBAC (`/api/v1/chat/**`) so API keys stay server-side.  
2. **Assessment Authoring & Grading (`src/utils/aiService.js`):** Generates assessment descriptions, Bloom's Taxonomy questions, and AI-assisted grading suggestions for subjective/coding answers.

### Q96. How does `src/services/api.js` keep authentication clean across all API calls?
**Answer:**  
`api.js` centralizes `fetch` calls through a shared request helper that automatically injects `Authorization: Bearer <token>` and `Content-Type: application/json`, parses JSON/error messages consistently, and exposes domain-grouped service objects (`AuthService`, `UserService`, `CourseService`, `BatchService`, `AssessmentService`, `EventService`).

### Q97. How does `useAnalyticsData.js` compute analytics without hardcoded dummy numbers?
**Answer:**  
`useAnalyticsData` reads live `teachers`, `students`, `batches`, `assessments`, and `submissions` arrays from `useLMS()` inside a `useMemo`, dynamically computing `avgScore`, `passRate`, `avgTimeTaken`, difficulty distributions, and per-batch statistics from real backend records.

### Q98. How does Dark Mode work in the frontend?
**Answer:**  
`useDarkMode` and `StudentNavbar` toggle the `dark` class on `document.documentElement` and persist the preference in `localStorage` (`lms_theme`), which Tailwind CSS v4 and custom CSS rules in `styles.css` respond to immediately.

### Q99. How did you verify there is no leftover dummy data in the frontend?
**Answer:**  
All mock files (`dummy-data.js`, `manager-data.js`) and unused mock components (`src/components/manager/`) were removed, `organiser.jsx` mock arrays and `Login.jsx` hardcoded fallback accounts were cleared, `aiService.js` dummy fallbacks were replaced with real error propagation, and `UnifiedSidebar` / `StudentNavbar` were wired to `useLMS()`. Every dashboard and portal now renders live data from PostgreSQL via the Spring Boot APIs.

### Q100. If you had to scale this system to 100,000+ concurrent users, what architectural upgrades would you make?
**Answer:**
1. **Horizontal Scaling + Load Balancer:** Run multiple replicas of `api-gateway` and each microservice behind an Nginx/AWS ALB load balancer.  
2. **Move In-Memory Caches to Distributed Redis:** Migrate `AuthStateValidator` and `AssessmentCacheService` from local `ConcurrentHashMap` to `ReactiveRedisTemplate` / `StringRedisTemplate` using the already-provisioned `redis` container so all replicas share state.  
3. **Async Event-Driven Processing (Kafka / RabbitMQ):** Offload heavy tasks like bulk email/notifications, mass assessment analytics aggregation, and AI grading queues to message brokers.  
4. **Database Read Replicas & Indexing:** Add PostgreSQL read replicas for `course-service` read traffic and composite indexes on `submissions(assessment_id, student_id)` and `enrollments(student_id)`.
