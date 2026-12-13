package com.aresstack.maestro.mcp.backend;

import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.Objects;

/**
 * Expose backend capabilities to both the ChatGPT model and the embedded React app.
 */
@Service
public class MaestroBackendTools {

    private final MaestroBackendClient backendClient;

    public MaestroBackendTools(MaestroBackendClient backendClient) {
        this.backendClient = Objects.requireNonNull(backendClient, "backendClient");
    }

    @McpTool(
            name = "maestro_list_courses",
            title = "Maestro-Kurse abrufen",
            description = "Load the available Spanish courses and their lesson metadata from the Maestro backend."
    )
    public String listCourses() {
        return backendClient.listCourses();
    }

    @McpTool(
            name = "maestro_get_tutor_context",
            title = "Lernkontext abrufen",
            description = "Load the selected course, lesson, book section, page, exercises or audio metadata. Use this before teaching from course material so that explanations are grounded in the actual imported lesson."
    )
    public String getTutorContext(
            @McpToolParam(description = "Course identifier, for example impresiones-a1.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "One of OVERVIEW, COURSEBOOK, WORKBOOK, COURSEBOOK_SOLUTIONS, WORKBOOK_SOLUTIONS, AUDIO, EXERCISES or GRAMMAR.") String section,
            @McpToolParam(required = false, description = "Optional PDF page number.") Integer pdfPageNumber,
            @McpToolParam(required = false, description = "Optional exercise identifier to return one exercise only.") String exerciseId) {

        return backendClient.getTutorContext(
                courseId,
                lessonNumber,
                section,
                pdfPageNumber,
                exerciseId
        );
    }

    @McpTool(
            name = "maestro_refresh_lesson_material",
            title = "Lernmaterial aktualisieren",
            description = "Refresh one selected lesson from the licensed Hueber source, persist its structured PDF layout and rebuild its Lucene search entries. Requires the backend's configured Hueber credentials."
    )
    public String refreshLessonMaterial(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber) {

        return backendClient.refreshLessonMaterial(courseId, lessonNumber);
    }

    @McpTool(
            name = "maestro_list_exercises",
            title = "Übungen einer Lektion abrufen",
            description = "Load all extracted exercises for a course lesson, including their detected subparts and original PDF locations."
    )
    public String listExercises(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber) {

        return backendClient.listExercises(courseId, lessonNumber);
    }

    @McpTool(
            name = "maestro_load_exercise_answer",
            title = "Gespeicherte Übungsantwort laden",
            description = "Load the learner's previously saved responses for one extracted exercise. The backend returns HTTP 404 when no answer has been saved yet."
    )
    public String loadExerciseAnswer(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "Exercise identifier.") String exerciseId) {

        return backendClient.loadExerciseAnswer(courseId, lessonNumber, exerciseId);
    }

    @McpTool(
            name = "maestro_save_exercise_answer",
            title = "Übungsantwort speichern",
            description = "Persist learner responses for one extracted exercise in the Maestro backend."
    )
    public String saveExerciseAnswer(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "Exercise identifier.") String exerciseId,
            @McpToolParam(description = "Map answer field identifiers to the learner's text responses.") Map<String, String> responses) {

        return backendClient.saveExerciseAnswer(courseId, lessonNumber, exerciseId, responses);
    }

    @McpTool(
            name = "maestro_evaluate_exercise_answer",
            title = "Übungsantwort prüfen",
            description = "Evaluate the previously saved responses for one exercise using the configured AI evaluator. Return the backend's field-level feedback and uncertainty status without inventing an official answer key."
    )
    public String evaluateExerciseAnswer(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "Exercise identifier.") String exerciseId) {

        return backendClient.evaluateExerciseAnswer(courseId, lessonNumber, exerciseId);
    }

    @McpTool(
            name = "maestro_search_lesson_content",
            title = "Lernmaterial durchsuchen",
            description = "Search indexed lesson pages and exercises. Results include the original PDF page, exercise identifier and layout coordinates when available."
    )
    public String searchLessonContent(
            @McpToolParam(description = "Search terms.") String query,
            @McpToolParam(required = false, description = "Optional course identifier.") String courseId,
            @McpToolParam(required = false, description = "Optional one-based lesson number.") Integer lessonNumber,
            @McpToolParam(required = false, description = "Optional source filter: COURSEBOOK or WORKBOOK.") String source,
            @McpToolParam(required = false, description = "Maximum number of results, between 1 and 100.") Integer maxResults) {

        return backendClient.searchLessonContent(query, courseId, lessonNumber, source, maxResults);
    }
}
