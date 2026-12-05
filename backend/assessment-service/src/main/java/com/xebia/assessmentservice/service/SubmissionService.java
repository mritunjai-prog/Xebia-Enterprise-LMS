package com.xebia.assessmentservice.service;

import com.xebia.assessmentservice.model.Answer;
import com.xebia.assessmentservice.model.Assessment;
import com.xebia.assessmentservice.model.Question;
import com.xebia.assessmentservice.model.Submission;
import com.xebia.assessmentservice.repository.AssessmentRepository;
import com.xebia.assessmentservice.repository.SubmissionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class SubmissionService {
    private static final Logger log = LoggerFactory.getLogger(SubmissionService.class);
    private static final String GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
    private static final HttpClient HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    private static final Set<String> AUTO_CODING_STATUSES =
            Set.of("accepted", "partially accepted", "wrong answer", "compilation error", "time limit exceeded");

    @Autowired
    private SubmissionRepository submissionRepository;

    @Autowired
    private AssessmentRepository assessmentRepository;

    public List<Submission> getAllSubmissions() {
        return submissionRepository.findAll();
    }
    
    public List<Submission> getSubmissionsByStudent(String studentId) {
        return submissionRepository.findByStudentId(studentId);
    }

    /** Single lookup used by ownership-checked grading updates. */
    public Submission getById(String id) {
        return submissionRepository.findById(id).orElse(null);
    }

    public Submission createSubmission(Submission submission) {
        return submissionRepository.save(submission);
    }

    @Transactional
    public Submission createAndEvaluateSubmitted(Submission submission) {
        applyAnswersAndGrade(submission, submission.getAnswers(), submission.getSubmittedAt(), submission.getTimeTaken());
        return submissionRepository.save(submission);
    }

    @Transactional
    public Submission submitAttempt(String id, String callerId, Submission payload) {
        Submission existing = submissionRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Submission not found"));
        if (!callerId.equals(existing.getStudentId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You may only submit your own attempt");
        }
        if ("submitted".equalsIgnoreCase(existing.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This attempt has already been submitted");
        }
        applyAnswersAndGrade(existing, payload.getAnswers(), payload.getSubmittedAt(), payload.getTimeTaken());
        return submissionRepository.save(existing);
    }

    private void applyAnswersAndGrade(Submission target, List<Answer> incomingAnswers, String submittedAt, Integer timeTaken) {
        List<Answer> sanitized = new ArrayList<>();
        if (incomingAnswers != null) {
            for (Answer raw : incomingAnswers) {
                Answer a = new Answer();
                a.setQuestionId(raw.getQuestionId());
                a.setAnswer(raw.getAnswer());
                a.setMarksAwarded(0.0);
                a.setRemarks("");
                sanitized.add(a);
            }
        }
        if (target.getAnswers() == null) {
            target.setAnswers(new ArrayList<>());
        } else {
            target.getAnswers().clear();
        }
        target.getAnswers().addAll(sanitized);

        target.setStatus("submitted");
        target.setSubmittedAt(submittedAt != null && !submittedAt.isBlank() ? submittedAt : Instant.now().toString());
        target.setTimeTaken(timeTaken);
        target.setEvaluatedBy(null);
        target.setRemarks(null);

        Assessment assessment = target.getAssessmentId() == null
                ? null
                : assessmentRepository.findById(target.getAssessmentId()).orElse(null);
        if (assessment == null || assessment.getQuestions() == null) {
            target.setScore(0.0);
            target.setPercentage(0);
            target.setIsEvaluated(false);
            return;
        }

        double score = 0.0;
        boolean needsManual = false;
        boolean usedAi = false;
        boolean negativeMarking = Boolean.TRUE.equals(assessment.getNegativeMarking());
        double negativePct = assessment.getNegativeMarksValue() == null ? 0.0 : assessment.getNegativeMarksValue();

        for (Question q : assessment.getQuestions()) {
            String qType = q.getType() == null ? "" : q.getType().trim().toLowerCase(Locale.ROOT);
            Answer ansObj = sanitized.stream()
                    .filter(sa -> q.getId() != null && q.getId().equals(sa.getQuestionId()))
                    .findFirst()
                    .orElse(null);
            if (ansObj == null) {
                continue;
            }

            double qMarks = q.getMarks() == null ? 0.0 : q.getMarks();
            boolean hasAnswered = hasAnswerValue(ansObj.getAnswer());

            if ("mcq".equals(qType) || "true_false".equals(qType)) {
                String resolved = resolveOption(q.getOptions(), ansObj.getAnswer());
                String rawExpected = extractCorrectAnswerString(q);
                String expected = rawExpected.isEmpty() ? "" : resolveExpectedOption(q.getOptions(), rawExpected);
                if (hasAnswered && !expected.isEmpty() && resolved.equals(expected)) {
                    ansObj.setMarksAwarded(qMarks);
                    score += qMarks;
                } else if (hasAnswered && negativeMarking) {
                    double penalty = (qMarks * negativePct) / 100.0;
                    ansObj.setMarksAwarded(-penalty);
                    score -= penalty;
                }
            } else if ("multi_select".equals(qType) || "multiple_select".equals(qType)) {
                Set<String> expectedSet = extractExpectedMultiSet(q);
                Set<String> providedSet = parseMultiSet(ansObj.getAnswer(), q.getOptions());
                if (!expectedSet.isEmpty() && expectedSet.equals(providedSet)) {
                    ansObj.setMarksAwarded(qMarks);
                    score += qMarks;
                } else if (!providedSet.isEmpty() && negativeMarking) {
                    double penalty = (qMarks * negativePct) / 100.0;
                    ansObj.setMarksAwarded(-penalty);
                    score -= penalty;
                }
            } else if ("coding".equals(qType)) {
                CodingEval codingEval = parseCodingEval(ansObj.getAnswer(), qMarks);
                if (codingEval.awarded != null) {
                    ansObj.setMarksAwarded(codingEval.awarded);
                    score += codingEval.awarded;
                    if (codingEval.statusLabel != null && !codingEval.statusLabel.isBlank()) {
                        ansObj.setRemarks("[Auto-Graded - " + codingEval.statusLabel + "]");
                    }
                } else {
                    AiGradeResult aiRes = gradeCodingWithGroq(q, codingEval.code, codingEval.language, qMarks);
                    if (aiRes != null) {
                        usedAi = true;
                        ansObj.setMarksAwarded(aiRes.score);
                        score += aiRes.score;
                        String statusLabel = aiRes.status != null && !aiRes.status.isBlank() ? aiRes.status : "Evaluated";
                        ansObj.setRemarks("[AI Auto-Graded - " + statusLabel + "] " + aiRes.remarks);
                        // Update JSON answer status/score so UI displays AI evaluation outcome cleanly
                        ansObj.setAnswer(buildCodingAnswerJson(
                                codingEval.code,
                                codingEval.language,
                                statusLabel,
                                aiRes.score,
                                target.getSubmittedAt()));
                    } else {
                        needsManual = true;
                    }
                }
            } else {
                // Subjective / open-ended types: short_answer, paragraph, assignment, essay, file_upload
                if (!hasAnswered) {
                    ansObj.setMarksAwarded(0.0);
                    ansObj.setRemarks("No answer provided.");
                } else {
                    AiGradeResult aiRes = gradeSubjectiveWithGroq(q, qType, ansObj.getAnswer(), qMarks);
                    if (aiRes != null) {
                        usedAi = true;
                        ansObj.setMarksAwarded(aiRes.score);
                        score += aiRes.score;
                        ansObj.setRemarks("[AI Auto-Graded] " + aiRes.remarks);
                    } else {
                        needsManual = true;
                    }
                }
            }
        }

        if (usedAi) {
            target.setEvaluatedBy("AI_AUTO_GRADER");
        }
        int totalMarks = assessment.getMarks() != null ? assessment.getMarks() : 0;
        int pct = totalMarks > 0 ? (int) Math.floor((score / totalMarks) * 100.0) : 0;
        target.setScore(score);
        target.setPercentage(pct);
        target.setIsEvaluated(!needsManual);
    }

    private boolean hasAnswerValue(String answer) {
        if (answer == null) return false;
        String trimmed = answer.trim();
        return !trimmed.isEmpty() && !"[]".equals(trimmed);
    }

    private String resolveOption(List<String> options, String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (options != null && trimmed.matches("\\d+")) {
            int idx = Integer.parseInt(trimmed);
            if (idx >= 0 && idx < options.size() && options.get(idx) != null) {
                return options.get(idx).trim().toLowerCase(Locale.ROOT);
            }
        }
        return trimmed.toLowerCase(Locale.ROOT);
    }

    private String resolveExpectedOption(List<String> options, String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (options != null) {
            for (String opt : options) {
                if (opt != null && opt.trim().equalsIgnoreCase(trimmed)) {
                    return opt.trim().toLowerCase(Locale.ROOT);
                }
            }
        }
        return resolveOption(options, trimmed);
    }

    private Set<String> parseMultiSet(String raw, List<String> options) {
        return parseMultiSet(raw, options, false);
    }

    private Set<String> parseMultiSet(String raw, List<String> options, boolean preferLiteral) {
        Set<String> set = new HashSet<>();
        if (raw == null || raw.isBlank()) return set;
        String trimmed = raw.trim();
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            String inner = trimmed.substring(1, trimmed.length() - 1).trim();
            if (inner.isEmpty()) return set;
            StringBuilder current = new StringBuilder();
            boolean inQuotes = false;
            boolean escaped = false;
            for (int i = 0; i < inner.length(); i++) {
                char c = inner.charAt(i);
                if (escaped) {
                    current.append(c);
                    escaped = false;
                } else if (c == '\\' && inQuotes) {
                    escaped = true;
                } else if (c == '"') {
                    inQuotes = !inQuotes;
                } else if (c == ',' && !inQuotes) {
                    String val = current.toString().trim();
                    if (!val.isBlank() && !"null".equals(val)) {
                        set.add(preferLiteral ? resolveExpectedOption(options, val) : resolveOption(options, val));
                    }
                    current.setLength(0);
                } else {
                    current.append(c);
                }
            }
            String val = current.toString().trim();
            if (!val.isBlank() && !"null".equals(val)) {
                set.add(preferLiteral ? resolveExpectedOption(options, val) : resolveOption(options, val));
            }
            return set;
        }
        for (String part : trimmed.split(",")) {
            if (!part.isBlank()) {
                set.add(preferLiteral ? resolveExpectedOption(options, part) : resolveOption(options, part));
            }
        }
        return set;
    }
    
    private String extractCorrectAnswerString(Question q) {
        if (q.getCorrectAnswer() != null && !q.getCorrectAnswer().isBlank()) {
            return q.getCorrectAnswer().trim();
        }
        Map<String, Object> extra = q.getExtraFields();
        if (extra != null && extra.get("correctAnswer") != null) {
            return String.valueOf(extra.get("correctAnswer")).trim();
        }
        return "";
    }

    private Set<String> extractExpectedMultiSet(Question q) {
        if (q.getCorrectAnswer() != null && !q.getCorrectAnswer().isBlank()) {
            return parseMultiSet(q.getCorrectAnswer(), q.getOptions(), true);
        }
        Map<String, Object> extra = q.getExtraFields();
        if (extra != null) {
            Object rawMulti = extra.get("correctAnswers");
            if (rawMulti instanceof Collection<?> col) {
                Set<String> out = new HashSet<>();
                for (Object item : col) {
                    if (item != null) {
                        String resolved = resolveExpectedOption(q.getOptions(), String.valueOf(item));
                        if (!resolved.isBlank()) {
                            out.add(resolved);
                        }
                    }
                }
                if (!out.isEmpty()) return out;
            } else if (rawMulti != null) {
                Set<String> out = parseMultiSet(String.valueOf(rawMulti), q.getOptions(), true);
                if (!out.isEmpty()) return out;
            }
            if (extra.get("correctAnswer") != null) {
                return parseMultiSet(String.valueOf(extra.get("correctAnswer")), q.getOptions(), true);
            }
        }
        return new HashSet<>();
    }

    private record CodingEval(Double awarded, boolean needsManualReview, String code, String language, String statusLabel) {}
    private record AiGradeResult(double score, String status, String remarks) {}

    private CodingEval parseCodingEval(String rawAnswer, double maxMarks) {
        if (rawAnswer == null || rawAnswer.isBlank()) {
            return new CodingEval(0.0, false, "", "javascript", "No Submission");
        }
        String trimmed = rawAnswer.trim();
        if (!trimmed.startsWith("{")) {
            return new CodingEval(null, true, trimmed, "javascript", "");
        }
        try {
            Map<String, String> fields = parseFlatJsonObject(trimmed);
            String code = fields.getOrDefault("code", "").trim();
            String language = fields.getOrDefault("language", "javascript").trim();
            String rawStatus = fields.getOrDefault("status", "").trim();
            String status = rawStatus.toLowerCase(Locale.ROOT);
            String scoreStr = fields.get("score");
            boolean hasCode = !code.isEmpty() && !"// No submission".equals(code);
            boolean autoEvaluatedStatus = AUTO_CODING_STATUSES.contains(status);
            if (!hasCode) {
                return new CodingEval(0.0, false, code, language, "No Submission");
            }
            if (autoEvaluatedStatus && scoreStr != null && !scoreStr.isBlank() && !"null".equalsIgnoreCase(scoreStr)) {
                double rawScore = Double.parseDouble(scoreStr);
                double clamped = Math.max(0.0, Math.min(maxMarks, rawScore));
                return new CodingEval(clamped, false, code, language, rawStatus);
            }
            return new CodingEval(null, true, code, language, rawStatus);
        } catch (Exception ignored) {
            return new CodingEval(null, true, trimmed, "javascript", "");
        }
    }

    private AiGradeResult gradeCodingWithGroq(Question q, String code, String language, double maxMarks) {
        if (code == null || code.isBlank() || "// No submission".equals(code.trim())) {
            return new AiGradeResult(0.0, "No Submission", "No code submitted.");
        }
        Map<String, Object> extra = q.getExtraFields();
        Object testCases = extra != null
                ? (extra.get("codingTestCases") != null ? extra.get("codingTestCases") : extra.get("testCases"))
                : null;
        String problemDesc = q.getQuestion() != null ? q.getQuestion() : "";
        if (extra != null && extra.get("codingExplanation") != null) {
            problemDesc += "\n" + extra.get("codingExplanation");
        }
        String prompt = "You are a strict automated coding assessment grader.\n"
                + "Problem: " + problemDesc + "\n"
                + "Language: " + (language == null || language.isBlank() ? "javascript" : language) + "\n"
                + "Max Marks: " + maxMarks + "\n"
                + "Test Cases: " + (testCases != null ? String.valueOf(testCases) : "None provided (evaluate correctness against problem statement)") + "\n"
                + "Student Code:\n```\n" + code + "\n```\n\n"
                + "Evaluate whether the code compiles/runs and solves the problem & test cases correctly. Award partial marks if partially correct.\n"
                + "Return ONLY strictly valid JSON with keys: "
                + "\"status\" (\"Accepted\" | \"Partially Accepted\" | \"Wrong Answer\" | \"Compilation Error\"), "
                + "\"score\" (number from 0 to " + maxMarks + "), "
                + "\"remarks\" (concise 1-sentence feedback).";
        return callGroqJsonGrader(prompt, maxMarks);
    }

    private AiGradeResult gradeSubjectiveWithGroq(Question q, String qType, String rawAnswer, double maxMarks) {
        String formattedAnswer = rawAnswer == null ? "" : rawAnswer.trim();
        if ("file_upload".equals(qType) && formattedAnswer.startsWith("{")) {
            Map<String, String> fields = parseFlatJsonObject(formattedAnswer);
            String name = fields.getOrDefault("name", "");
            if (!name.isBlank()) {
                formattedAnswer = "Uploaded file: " + name;
            }
        }
        String rubric = extractCorrectAnswerString(q);
        if (q.getExplanation() != null && !q.getExplanation().isBlank()) {
            rubric = rubric.isEmpty() ? q.getExplanation() : rubric + " | " + q.getExplanation();
        }
        String prompt = "You are a fair automated assessment grader.\n"
                + "Question Type: " + qType + "\n"
                + "Question: " + (q.getQuestion() != null ? q.getQuestion() : "") + "\n"
                + "Expected Answer / Rubric: " + (rubric.isEmpty() ? "Evaluate based on accuracy, completeness, and clarity" : rubric) + "\n"
                + "Student Answer: " + formattedAnswer + "\n"
                + "Max Marks: " + maxMarks + "\n\n"
                + "Grade the student's response from 0 to " + maxMarks + ".\n"
                + "Return ONLY strictly valid JSON with keys: "
                + "\"status\" (\"Evaluated\"), "
                + "\"score\" (number from 0 to " + maxMarks + "), "
                + "\"remarks\" (concise 1-sentence grading feedback).";
        return callGroqJsonGrader(prompt, maxMarks);
    }

    private AiGradeResult callGroqJsonGrader(String userPrompt, double maxMarks) {
        String apiKey = System.getenv("GROQ_API_KEY");
        if (apiKey == null || apiKey.isBlank()) {
            return null;
        }
        String model = System.getenv("GROQ_MODEL");
        if (model == null || model.isBlank()) {
            model = "openai/gpt-oss-120b";
        }
        try {
            String requestBody = "{"
                    + "\"model\":" + jsonQuote(model) + ","
                    + "\"temperature\":0.2,"
                    + "\"response_format\":{\"type\":\"json_object\"},"
                    + "\"messages\":["
                    + "{\"role\":\"system\",\"content\":\"You are an enterprise LMS auto-grader. Respond strictly with valid JSON only.\"},"
                    + "{\"role\":\"user\",\"content\":" + jsonQuote(userPrompt) + "}"
                    + "]}";
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(GROQ_API_URL))
                    .timeout(Duration.ofSeconds(25))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                    .build();
            HttpResponse<String> response = HTTP_CLIENT.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300 || response.body() == null) {
                log.warn("Groq AI grader HTTP {}: {}", response.statusCode(), response.body());
                return null;
            }
            // Extract choices[0].message.content from Groq OpenAI-compatible response
            String body = response.body();
            int msgIdx = body.indexOf("\"message\"");
            if (msgIdx < 0) return null;
            int contentKeyIdx = body.indexOf("\"content\"", msgIdx);
            if (contentKeyIdx < 0) return null;
            int colonIdx = body.indexOf(':', contentKeyIdx);
            int quoteIdx = colonIdx < 0 ? -1 : body.indexOf('"', colonIdx + 1);
            if (quoteIdx < 0) return null;
            String contentJson = readJsonString(body, quoteIdx, new int[1]);
            Map<String, String> parsed = parseFlatJsonObject(contentJson.trim());
            double parsedScore = 0.0;
            String scoreStr = parsed.get("score");
            if (scoreStr == null) scoreStr = parsed.get("suggestedMarks");
            if (scoreStr != null && !scoreStr.isBlank() && !"null".equalsIgnoreCase(scoreStr)) {
                parsedScore = Math.max(0.0, Math.min(maxMarks, Double.parseDouble(scoreStr)));
            }
            String status = parsed.getOrDefault("status", parsed.getOrDefault("finalStatus", "Evaluated"));
            String remarks = parsed.getOrDefault("remarks", "Evaluated by AI.");
            return new AiGradeResult(parsedScore, status, remarks);
        } catch (Exception ex) {
            log.warn("Groq AI grader failed: {}", ex.toString());
            return null;
        }
    }

    private String buildCodingAnswerJson(String code, String language, String status, double score, String submittedAt) {
        return "{"
                + "\"code\":" + jsonQuote(code == null ? "" : code) + ","
                + "\"language\":" + jsonQuote(language == null ? "javascript" : language) + ","
                + "\"status\":" + jsonQuote(status == null ? "Evaluated" : status) + ","
                + "\"score\":" + score + ","
                + "\"submittedAt\":" + jsonQuote(submittedAt == null ? Instant.now().toString() : submittedAt)
                + "}";
    }

    private String jsonQuote(String s) {
        if (s == null) return "\"\"";
        StringBuilder sb = new StringBuilder(s.length() + 16);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        sb.append('"');
        return sb.toString();
    }

    @Transactional
    public Submission autoGradeExistingSubmission(String id) {
        Submission existing = submissionRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Submission not found"));
        List<Answer> snapshot = existing.getAnswers() == null ? List.of() : new ArrayList<>(existing.getAnswers());
        applyAnswersAndGrade(existing, snapshot, existing.getSubmittedAt(), existing.getTimeTaken());
        return submissionRepository.save(existing);
    }

    public Map<String, Map<String, Object>> getSubmissionReview(String submissionId, String callerId, boolean isAdmin, boolean isTeacher) {
        Submission existing = submissionRepository.findById(submissionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Submission not found"));
        if (!isAdmin && !isTeacher) {
            if (!callerId.equals(existing.getStudentId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not allowed to view this result");
            }
            if (!"submitted".equalsIgnoreCase(existing.getStatus())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Answer keys are only available after submitting");
            }
        }
        Assessment assessment = existing.getAssessmentId() == null
                ? null
                : assessmentRepository.findById(existing.getAssessmentId()).orElse(null);
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (assessment == null || assessment.getQuestions() == null) {
            return out;
        }
        for (Question q : assessment.getQuestions()) {
            if (q.getId() == null) continue;
            Map<String, Object> info = new LinkedHashMap<>();
            String ca = extractCorrectAnswerString(q);
            if (!ca.isEmpty()) {
                info.put("correctAnswer", ca);
            }
            Map<String, Object> extra = q.getExtraFields();
            if (extra != null) {
                if (extra.get("correctAnswers") != null) {
                    info.put("correctAnswers", extra.get("correctAnswers"));
                }
                Object tc = extra.get("codingTestCases") != null ? extra.get("codingTestCases") : extra.get("testCases");
                if (tc != null) {
                    info.put("testCases", tc);
                }
                if (extra.get("codingSolution") != null) {
                    info.put("codingSolution", extra.get("codingSolution"));
                }
            }
            if (q.getExplanation() != null && !q.getExplanation().isBlank()) {
                info.put("explanation", q.getExplanation());
            }
            out.put(q.getId(), info);
        }
        return out;
    }

    private Map<String, String> parseFlatJsonObject(String json) {
        Map<String, String> result = new HashMap<>();
        int n = json.length();
        int i = 0;
        while (i < n && Character.isWhitespace(json.charAt(i))) i++;
        if (i >= n || json.charAt(i) != '{') return result;
        i++;
        while (i < n) {
            while (i < n && (Character.isWhitespace(json.charAt(i)) || json.charAt(i) == ',')) i++;
            if (i >= n || json.charAt(i) == '}') break;
            if (json.charAt(i) != '"') break;
            int[] nextIdx = new int[1];
            String key = readJsonString(json, i, nextIdx);
            i = nextIdx[0];
            while (i < n && Character.isWhitespace(json.charAt(i))) i++;
            if (i >= n || json.charAt(i) != ':') break;
            i++;
            while (i < n && Character.isWhitespace(json.charAt(i))) i++;
            if (i >= n) break;
            char c = json.charAt(i);
            if (c == '"') {
                String val = readJsonString(json, i, nextIdx);
                i = nextIdx[0];
                result.put(key, val);
            } else if (c == '{' || c == '[') {
                i = skipBalanced(json, i);
            } else {
                int start = i;
                while (i < n && json.charAt(i) != ',' && json.charAt(i) != '}') i++;
                result.put(key, json.substring(start, i).trim());
            }
        }
        return result;
    }

    private String readJsonString(String s, int quotePos, int[] nextPos) {
        StringBuilder sb = new StringBuilder();
        int i = quotePos + 1;
        int n = s.length();
        while (i < n) {
            char c = s.charAt(i++);
            if (c == '\\' && i < n) {
                char esc = s.charAt(i++);
                switch (esc) {
                    case 'n' -> sb.append('\n');
                    case 'r' -> sb.append('\r');
                    case 't' -> sb.append('\t');
                    case '"' -> sb.append('"');
                    case '\\' -> sb.append('\\');
                    default -> sb.append(esc);
                }
            } else if (c == '"') {
                nextPos[0] = i;
                return sb.toString();
            } else {
                sb.append(c);
            }
        }
        nextPos[0] = n;
        return sb.toString();
    }

    private int skipBalanced(String s, int start) {
        int depth = 0;
        boolean inStr = false;
        boolean esc = false;
        int i = start;
        int n = s.length();
        while (i < n) {
            char c = s.charAt(i++);
            if (esc) {
                esc = false;
            } else if (inStr) {
                if (c == '\\') esc = true;
                else if (c == '"') inStr = false;
            } else if (c == '"') {
                inStr = true;
            } else if (c == '{' || c == '[') {
                depth++;
            } else if (c == '}' || c == ']') {
                depth--;
                if (depth <= 0) return i;
            }
        }
        return n;
    }

    @Transactional
    public Submission updateSubmission(String id, Submission submission) {
        Submission existing = submissionRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Submission not found with id: " + id));
        if (submission.getStatus() != null) existing.setStatus(submission.getStatus());
        if (submission.getScore() != null) existing.setScore(submission.getScore());
        if (submission.getPercentage() != null) existing.setPercentage(submission.getPercentage());
        if (submission.getIsEvaluated() != null) existing.setIsEvaluated(submission.getIsEvaluated());
        existing.setRemarks(submission.getRemarks());
        if (submission.getEvaluatedBy() != null) existing.setEvaluatedBy(submission.getEvaluatedBy());

        if (submission.getAnswers() != null) {
            if (existing.getAnswers() == null) {
                existing.setAnswers(new ArrayList<>());
            }
            Map<String, Answer> existingByQId = new LinkedHashMap<>();
            for (Answer ans : existing.getAnswers()) {
                if (ans.getQuestionId() != null) {
                    existingByQId.put(ans.getQuestionId(), ans);
                }
            }
            for (Answer incoming : submission.getAnswers()) {
                if (incoming.getQuestionId() == null) continue;
                Answer target = existingByQId.get(incoming.getQuestionId());
                if (target != null) {
                    if (incoming.getAnswer() != null) target.setAnswer(incoming.getAnswer());
                    if (incoming.getMarksAwarded() != null) target.setMarksAwarded(incoming.getMarksAwarded());
                    target.setRemarks(incoming.getRemarks());
                } else {
                    Answer created = new Answer();
                    created.setQuestionId(incoming.getQuestionId());
                    created.setAnswer(incoming.getAnswer());
                    created.setMarksAwarded(incoming.getMarksAwarded() != null ? incoming.getMarksAwarded() : 0.0);
                    created.setRemarks(incoming.getRemarks() != null ? incoming.getRemarks() : "");
                    existing.getAnswers().add(created);
                }
            }
        }
        return submissionRepository.save(existing);
    }

    public void deleteSubmission(String id) {
        submissionRepository.deleteById(id);
    }

    public void deleteAllSubmissions() {
        submissionRepository.deleteAll();
    }
}
