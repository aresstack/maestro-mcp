package com.aresstack.maestro.mcp.backend;

import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriBuilder;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Call the REST backend without duplicating Maestro application or domain logic.
 */
public final class MaestroBackendClient {

    private final RestClient restClient;

    public MaestroBackendClient(RestClient restClient) {
        this.restClient = Objects.requireNonNull(restClient, "restClient");
    }

    public String listCourses() {
        return restClient.get()
                .uri("/api/v1/courses")
                .retrieve()
                .body(String.class);
    }

    public String getTutorContext(
            String courseId,
            int lessonNumber,
            String section,
            Integer pdfPageNumber,
            String exerciseId) {

        return restClient.get()
                .uri(uriBuilder -> buildTutorContextUri(
                        uriBuilder,
                        courseId,
                        lessonNumber,
                        section,
                        pdfPageNumber,
                        exerciseId
                ))
                .retrieve()
                .body(String.class);
    }

    public String refreshLessonMaterial(String courseId, int lessonNumber) {
        return restClient.post()
                .uri(
                        "/api/v1/courses/{courseId}/lessons/{lessonNumber}/material/refresh",
                        courseId,
                        lessonNumber
                )
                .retrieve()
                .body(String.class);
    }

    public String listExercises(String courseId, int lessonNumber) {
        return restClient.get()
                .uri("/api/v1/courses/{courseId}/lessons/{lessonNumber}/exercises", courseId, lessonNumber)
                .retrieve()
                .body(String.class);
    }

    public String loadExerciseAnswer(String courseId, int lessonNumber, String exerciseId) {
        return restClient.get()
                .uri(
                        "/api/v1/courses/{courseId}/lessons/{lessonNumber}/exercises/{exerciseId}/answer",
                        courseId,
                        lessonNumber,
                        exerciseId
                )
                .retrieve()
                .body(String.class);
    }

    public String saveExerciseAnswer(
            String courseId,
            int lessonNumber,
            String exerciseId,
            Map<String, String> responses) {

        Map<String, Object> request = new LinkedHashMap<String, Object>();
        request.put("responses", responses == null ? new LinkedHashMap<String, String>() : responses);

        return restClient.put()
                .uri(
                        "/api/v1/courses/{courseId}/lessons/{lessonNumber}/exercises/{exerciseId}/answer",
                        courseId,
                        lessonNumber,
                        exerciseId
                )
                .body(request)
                .retrieve()
                .body(String.class);
    }

    public String evaluateExerciseAnswer(String courseId, int lessonNumber, String exerciseId) {
        return restClient.post()
                .uri(
                        "/api/v1/courses/{courseId}/lessons/{lessonNumber}/exercises/{exerciseId}/evaluation",
                        courseId,
                        lessonNumber,
                        exerciseId
                )
                .retrieve()
                .body(String.class);
    }

    public String searchLessonContent(
            String query,
            String courseId,
            Integer lessonNumber,
            String source,
            Integer maxResults) {

        return restClient.get()
                .uri(uriBuilder -> {
                    uriBuilder.path("/api/v1/search")
                            .queryParam("query", query);
                    if (courseId != null && !courseId.trim().isEmpty()) {
                        uriBuilder.queryParam("courseId", courseId);
                    }
                    if (lessonNumber != null && lessonNumber > 0) {
                        uriBuilder.queryParam("lessonNumber", lessonNumber);
                    }
                    if (source != null && !source.trim().isEmpty()) {
                        uriBuilder.queryParam("source", source);
                    }
                    if (maxResults != null) {
                        uriBuilder.queryParam("maxResults", maxResults);
                    }
                    return uriBuilder.build();
                })
                .retrieve()
                .body(String.class);
    }

    private java.net.URI buildTutorContextUri(
            UriBuilder uriBuilder,
            String courseId,
            int lessonNumber,
            String section,
            Integer pdfPageNumber,
            String exerciseId) {

        uriBuilder.path("/api/v1/courses/{courseId}/lessons/{lessonNumber}/context")
                .queryParam("section", section);
        if (pdfPageNumber != null && pdfPageNumber > 0) {
            uriBuilder.queryParam("pdfPageNumber", pdfPageNumber);
        }
        if (exerciseId != null && !exerciseId.trim().isEmpty()) {
            uriBuilder.queryParam("exerciseId", exerciseId);
        }
        return uriBuilder.build(courseId, lessonNumber);
    }
}
