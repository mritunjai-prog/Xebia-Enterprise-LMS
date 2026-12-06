package com.xebia.assessmentservice.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class AIService {

    @Value("${groq.api.key:}")
    private String apiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String apiUrl;

    @Value("${groq.model:openai/gpt-oss-120b}")
    private String model;

    public String generateAssessmentDescription(String topic) {
        return complete(
                List.of(Map.of(
                        "role", "user",
                        "content", "Generate a professional assessment description and instructions for a test on: " + topic)),
                "text");
    }

    @SuppressWarnings("unchecked")
    public String complete(List<Map<String, String>> messages, String responseFormat) {
        if (apiKey == null || apiKey.isBlank() || "default".equals(apiKey)) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "AI service is not configured on this server");
        }
        if (messages == null || messages.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "messages must not be empty");
        }

        RestTemplate restTemplate = new RestTemplate();
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(apiKey);

        Map<String, Object> requestBody = new HashMap<>();
        requestBody.put("model", (model == null || model.isBlank()) ? "openai/gpt-oss-120b" : model);
        requestBody.put("messages", messages);
        requestBody.put("temperature", 0.7);
        if ("json".equalsIgnoreCase(responseFormat)) {
            requestBody.put("response_format", Map.of("type", "json_object"));
        }

        HttpEntity<Map<String, Object>> request = new HttpEntity<>(requestBody, headers);
        ResponseEntity<Map> response = restTemplate.postForEntity(apiUrl, request, Map.class);
        if (response.getStatusCode() == HttpStatus.OK && response.getBody() != null) {
            List<Map<String, Object>> choices = (List<Map<String, Object>>) response.getBody().get("choices");
            if (choices != null && !choices.isEmpty()) {
                Map<String, Object> msg = (Map<String, Object>) choices.get(0).get("message");
                if (msg != null && msg.get("content") != null) {
                    return String.valueOf(msg.get("content"));
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty response from AI provider");
    }
}
