package com.xebia.assessmentservice.controller;

import com.xebia.assessmentservice.service.AIService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/assessments/ai")
public class AIController {

    @Autowired
    private AIService aiService;

    public record CompleteRequest(List<Map<String, String>> messages, String responseFormat) {}

    @PostMapping("/generate-description")
    public Map<String, String> generateDescription(@RequestBody Map<String, String> request) {
        String topic = request.get("topic");
        String result = aiService.generateAssessmentDescription(topic);
        return Map.of("content", result);
    }

    @PostMapping("/complete")
    public Map<String, String> complete(@RequestBody CompleteRequest request) {
        String content = aiService.complete(request.messages(), request.responseFormat());
        return Map.of("content", content);
    }
}
