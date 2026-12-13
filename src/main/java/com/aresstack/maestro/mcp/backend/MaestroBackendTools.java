package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.MaestroLearningFacade;
import com.aresstack.maestro.application.search.LessonContentSource;
import com.aresstack.maestro.application.search.LessonSearchHit;
import com.aresstack.maestro.application.search.LessonSearchQuery;
import com.aresstack.maestro.application.tutor.TutorContextQuery;
import com.aresstack.maestro.application.tutor.TutorSection;
import com.aresstack.maestro.domain.course.CourseDefinition;
import com.aresstack.maestro.domain.exercise.Exercise;
import com.aresstack.maestro.domain.exercise.ExerciseAnswer;
import com.aresstack.maestro.server.api.LessonRefreshResponse;
import com.aresstack.maestro.server.api.MaestroApiMapper;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Expose the shared Maestro core directly to the ChatGPT model and embedded React app.
 */
@Service
public class MaestroBackendTools {

    private final MaestroLearningFacade learning;
    private final LearningIdentityProvider identityProvider;
    private final MaestroApiMapper mapper;
    private final ObjectMapper objectMapper;

    public MaestroBackendTools(
            MaestroLearningFacade learning,
            LearningIdentityProvider identityProvider,
            MaestroApiMapper mapper,
            ObjectMapper objectMapper) {

        this.learning = Objects.requireNonNull(learning, "learning");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.mapper = Objects.requireNonNull(mapper, "mapper");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_list_courses",
            title = "Maestro-Kurse abrufen",
            description = "Load the available Spanish courses and their lesson metadata from the shared Maestro core.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String listCourses() {
        List<MaestroApiMapper.CourseResponse> responses =
                new ArrayList<MaestroApiMapper.CourseResponse>();

        for (CourseDefinition course : learning.listCourses()) {
            responses.add(mapper.toCourseResponse(course));
        }
        return toJson(responses);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_get_tutor_context",
            title = "Lernkontext abrufen",
            description = "Load selected course pages, exercises, audio metadata or official solution pages from the shared Maestro core. Use COURSEBOOK_SOLUTIONS or WORKBOOK_SOLUTIONS when checking a learner's answer against the available answer key.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String getTutorContext(
            @McpToolParam(description = "Course identifier, for example impresiones-a1.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "One of OVERVIEW, COURSEBOOK, WORKBOOK, COURSEBOOK_SOLUTIONS, WORKBOOK_SOLUTIONS, AUDIO, EXERCISES or GRAMMAR.") String section,
            @McpToolParam(required = false, description = "Optional PDF page number.") Integer pdfPageNumber,
            @McpToolParam(required = false, description = "Optional exercise identifier to return one exercise only.") String exerciseId) {

        TutorSection selectedSection = TutorSection.valueOf(section.trim().toUpperCase(Locale.ROOT));
        TutorContextQuery query = new TutorContextQuery(
                courseId,
                lessonNumber,
                selectedSection,
                pdfPageNumber == null ? 0 : pdfPageNumber,
                exerciseId
        );

        return toJson(mapper.toTutorContextResponse(learning.buildTutorContext(query)));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = true),
            name = "maestro_refresh_lesson_material",
            title = "Lernmaterial aktualisieren",
            description = "Refresh one selected lesson from the licensed Hueber source, persist its structured PDF layout and rebuild its Lucene search entries. Requires the configured Hueber credentials.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String refreshLessonMaterial(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber) {

        return toJson(new LessonRefreshResponse(learning.refreshLessonMaterial(courseId, lessonNumber)));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_list_exercises",
            title = "Übungen einer Lektion abrufen",
            description = "Load all extracted exercises for a course lesson, including detected subparts and original PDF locations.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String listExercises(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber) {

        List<MaestroApiMapper.ExerciseResponse> responses =
                new ArrayList<MaestroApiMapper.ExerciseResponse>();

        for (Exercise exercise : learning.loadExercises(courseId, lessonNumber)) {
            responses.add(mapper.toExerciseResponse(exercise));
        }
        return toJson(responses);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_load_exercise_answer",
            title = "Gespeicherte Übungsantwort laden",
            description = "Load the learner's previously saved responses for one extracted exercise. Return an error when no answer has been saved yet.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String loadExerciseAnswer(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "Exercise identifier.") String exerciseId) {

        Exercise exercise = findExercise(courseId, lessonNumber, exerciseId);
        Optional<ExerciseAnswer> answer = learning.loadExerciseAnswer(
                exercise,
                identityProvider.currentIdentity()
        );
        if (!answer.isPresent()) {
            throw new IllegalStateException("No answer has been saved for this exercise.");
        }
        return toJson(mapper.toExerciseAnswerResponse(answer.get()));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_save_exercise_answer",
            title = "Übungsantwort speichern",
            description = "Persist learner responses for one extracted exercise in the shared Maestro core.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String saveExerciseAnswer(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One-based lesson number.") int lessonNumber,
            @McpToolParam(description = "Exercise identifier.") String exerciseId,
            @McpToolParam(description = "Map answer field identifiers to the learner's text responses.") Map<String, String> responses) {

        if (responses == null || responses.isEmpty()) {
            throw new IllegalArgumentException("At least one answer field is required.");
        }

        Exercise exercise = findExercise(courseId, lessonNumber, exerciseId);
        ExerciseAnswer answer = learning.saveExerciseAnswer(
                exercise,
                identityProvider.currentIdentity(),
                responses
        );
        return toJson(mapper.toExerciseAnswerResponse(answer));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_search_lesson_content",
            title = "Lernmaterial durchsuchen",
            description = "Search indexed lesson pages and exercises. Results include original PDF pages, exercise identifiers and layout coordinates when available.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String searchLessonContent(
            @McpToolParam(description = "Search terms.") String query,
            @McpToolParam(required = false, description = "Optional course identifier.") String courseId,
            @McpToolParam(required = false, description = "Optional one-based lesson number.") Integer lessonNumber,
            @McpToolParam(required = false, description = "Optional source filter: COURSEBOOK or WORKBOOK.") String source,
            @McpToolParam(required = false, description = "Maximum number of results, between 1 and 100.") Integer maxResults) {

        LessonContentSource selectedSource = source == null || source.trim().isEmpty()
                ? null
                : LessonContentSource.valueOf(source.trim().toUpperCase(Locale.ROOT));

        List<LessonSearchHit> hits = learning.searchLessonContent(new LessonSearchQuery(
                query,
                courseId,
                lessonNumber == null ? 0 : lessonNumber,
                selectedSource,
                maxResults == null ? 10 : maxResults
        ));

        List<MaestroApiMapper.SearchHitResponse> responses =
                new ArrayList<MaestroApiMapper.SearchHitResponse>();
        for (LessonSearchHit hit : hits) {
            responses.add(mapper.toSearchHitResponse(hit));
        }
        return toJson(responses);
    }

    private Exercise findExercise(String courseId, int lessonNumber, String exerciseId) {
        for (Exercise exercise : learning.loadExercises(courseId, lessonNumber)) {
            if (exercise.id().equals(exerciseId)) {
                return exercise;
            }
        }
        throw new IllegalArgumentException("Unknown exercise: " + exerciseId);
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Could not serialize the Maestro response.", exception);
        }
    }
}
