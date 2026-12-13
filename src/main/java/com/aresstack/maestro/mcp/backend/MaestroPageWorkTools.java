package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.tutor.MaestroTutorFacade;
import com.aresstack.maestro.application.workbook.CourseDocumentOutline;
import com.aresstack.maestro.application.workbook.MaestroWorkbookFacade;
import com.aresstack.maestro.application.workbook.WorkbookPage;
import com.aresstack.maestro.domain.annotation.AnnotationTool;
import com.aresstack.maestro.domain.annotation.PageAnnotation;
import com.aresstack.maestro.domain.annotation.PageAnnotationLayer;
import com.aresstack.maestro.domain.course.PageBounds;
import com.aresstack.maestro.domain.exercise.AnswerField;
import com.aresstack.maestro.domain.exercise.AnswerFieldEvaluation;
import com.aresstack.maestro.domain.exercise.AnswerVerdict;
import com.aresstack.maestro.domain.exercise.Exercise;
import com.aresstack.maestro.domain.exercise.ExerciseEvaluation;
import com.aresstack.maestro.domain.exercise.MistakeCategory;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Ganze Buchseiten bearbeiten: Antworten von einer eingescannten Seite übertragen und ausgefüllte Antworten in Rot
 * korrigieren, so wie ein Lehrer es im Heft täte.
 */
@Service
public class MaestroPageWorkTools {

    /** Stiftfarbe des Lernenden: dasselbe Blau wie der erste Stift in der App. */
    static final int BLUE = 0xFF1A3C8C;
    /** Korrekturfarbe. */
    static final int RED = 0xFFC0392B;
    /** Schriftgröße, mit der die App Text auf der Seite zeichnet, in PDF-Punkten. */
    private static final double TEXT_SIZE = 10;
    private static final String EVALUATOR = "chatgpt";

    private final MaestroWorkbookFacade workbook;
    private final MaestroTutorFacade tutor;
    private final LearningIdentityProvider identityProvider;
    private final ObjectMapper objectMapper;

    public MaestroPageWorkTools(
            MaestroWorkbookFacade workbook,
            MaestroTutorFacade tutor,
            LearningIdentityProvider identityProvider,
            ObjectMapper objectMapper) {

        this.workbook = Objects.requireNonNull(workbook, "workbook");
        this.tutor = Objects.requireNonNull(tutor, "tutor");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_transfer_answers",
            title = "Antworten von einer Buchseite übertragen",
            description = "Transfer the learner's own handwritten answers from a scanned or photographed book page into "
                    + "Maestro, all answers of one page in one call. First call maestro_open_page for the page to get "
                    + "every blank with its fieldId and context, then match the handwriting to the blanks. Copy exactly "
                    + "what the learner wrote, including mistakes; never correct or complete it. Choice boxes the "
                    + "learner ticked get the text \"x\". Text that belongs to no blank (free writing, notes) goes into "
                    + "'notes' with its position in PDF points (origin bottom left). Leave out anything you cannot read "
                    + "with confidence and tell the learner. Blanks the learner already filled in Maestro are kept "
                    + "unless overwrite is true.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String transferAnswers(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "Page number as printed on the book page, e.g. \"9\".")
            String printedPage,
            @McpToolParam(required = false, description = "PDF page number, if known instead of the printed one.")
            Integer pdfPageNumber,
            @McpToolParam(description = "The learner's answers: exerciseId, fieldId and the text exactly as written.")
            List<TransferredAnswer> answers,
            @McpToolParam(required = false, description = "Learner's text outside the blanks: text, x and y in PDF "
                    + "points of the top left corner (origin bottom left of the page).") List<PageNote> notes,
            @McpToolParam(required = false, description = "Replace answers already entered in Maestro.")
            Boolean overwrite) {

        LearningIdentity identity = identity();
        int pageNumber = resolvePage(courseId, printedPage, pdfPageNumber);
        WorkbookPage page = workbook.openPage(identity, courseId, pageNumber);
        boolean replace = Boolean.TRUE.equals(overwrite);

        List<String> written = new ArrayList<String>();
        List<String> kept = new ArrayList<String>();
        List<String> unknown = new ArrayList<String>();
        for (TransferredAnswer answer : answers == null ? new ArrayList<TransferredAnswer>() : answers) {
            Optional<Exercise> exercise = exercise(page, answer.exerciseId());
            if (!exercise.isPresent() || !field(exercise.get(), answer.fieldId()).isPresent()) {
                unknown.add(answer.exerciseId() + "#" + answer.fieldId());
                continue;
            }
            String text = answer.text() == null ? "" : answer.text().trim();
            String existing = page.response(answer.exerciseId(), answer.fieldId());
            if (text.isEmpty()) {
                continue;
            }
            if (existing != null && !existing.trim().isEmpty() && !replace) {
                kept.add(answer.exerciseId() + "#" + answer.fieldId());
                continue;
            }
            workbook.saveAnswer(identity, exercise.get(), answer.fieldId(), text);
            written.add(answer.exerciseId() + "#" + answer.fieldId());
        }

        PageAnnotationLayer layer = page.annotations();
        int noteCount = 0;
        for (PageNote note : notes == null ? new ArrayList<PageNote>() : notes) {
            if (note.text() == null || note.text().trim().isEmpty()) {
                continue;
            }
            String text = note.text().trim();
            // Gleiche Notiz an gleicher Stelle bekommt dieselbe Kennung: Wiederholen legt sie nicht doppelt an.
            String id = "uebertrag-" + UUID.nameUUIDFromBytes((Math.round(note.x()) + "|" + Math.round(note.y())
                    + "|" + text).getBytes(StandardCharsets.UTF_8));
            layer = layer.with(text(id, BLUE, note.x(), note.y(), text), System.currentTimeMillis());
            noteCount++;
        }
        if (noteCount > 0) {
            workbook.saveAnnotations(identity, layer);
        }

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("pdfPageNumber", pageNumber);
        result.put("printedPage", page.printedLabel());
        result.put("written", written);
        result.put("keptExisting", kept);
        result.put("unknownFields", unknown);
        result.put("notes", noteCount);
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_correct_page",
            title = "Buchseite in Rot korrigieren",
            description = "Correct the learner's answers on one book page like a teacher with a red pen: a red tick "
                    + "behind every correct answer, and for every wrong answer a red line through it with the "
                    + "correction written above. Only assess blanks the learner filled in (maestro_open_page shows "
                    + "them as 'response'); include every filled blank of an exercise you correct and never assess "
                    + "empty ones. Compare with the answer key (maestro_get_tutor_context with the solution pages) "
                    + "where available. The assessment is stored like maestro_record_evaluation and counts for "
                    + "progress and the mistake statistics. Afterwards tell the learner briefly in the chat.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String correctPage(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "Page number as printed on the book page, e.g. \"9\".")
            String printedPage,
            @McpToolParam(required = false, description = "PDF page number, if known instead of the printed one.")
            Integer pdfPageNumber,
            @McpToolParam(description = "Per corrected exercise: exerciseId, optional short feedback in German and "
                    + "one assessment per filled blank: fieldId, verdict (CORRECT, PARTIALLY_CORRECT or INCORRECT), "
                    + "mistakeCategory (GRAMMAR, SPELLING, WORD_CHOICE, CONJUGATION, WORD_ORDER, MISSING_WORD, "
                    + "CONTENT or OTHER; empty when correct), hint and correction (the right answer).")
            List<ExerciseCorrection> exercises) {

        if (exercises == null || exercises.isEmpty()) {
            throw new IllegalArgumentException("Mindestens eine korrigierte Aufgabe ist nötig.");
        }
        LearningIdentity identity = identity();
        int pageNumber = resolvePage(courseId, printedPage, pdfPageNumber);
        WorkbookPage page = workbook.openPage(identity, courseId, pageNumber);
        PageAnnotationLayer layer = page.annotations();
        long now = System.currentTimeMillis();
        List<Map<String, Object>> results = new ArrayList<Map<String, Object>>();

        for (ExerciseCorrection correction : exercises) {
            Exercise exercise = exercise(page, correction.exerciseId()).orElseThrow(() -> new IllegalArgumentException(
                    "Die Aufgabe " + correction.exerciseId() + " steht nicht auf Seite " + page.printedLabel() + "."));
            List<AnswerFieldEvaluation> evaluations = new ArrayList<AnswerFieldEvaluation>();
            for (MaestroTeacherTools.FieldAssessment field : correction.fields()) {
                String response = page.response(exercise.id(), field.fieldId());
                if (response == null || response.trim().isEmpty()) {
                    throw new IllegalArgumentException("Die Lücke " + field.fieldId() + " in Aufgabe "
                            + exercise.number() + " ist leer; korrigiert wird nur, was ausgefüllt ist.");
                }
                AnswerVerdict verdict = AnswerVerdict.valueOf(field.verdict().trim().toUpperCase(Locale.ROOT));
                double score = verdict == AnswerVerdict.CORRECT ? 1 : verdict == AnswerVerdict.PARTIALLY_CORRECT ? 0.5 : 0;
                MistakeCategory category = verdict == AnswerVerdict.CORRECT
                        ? MistakeCategory.NONE : MistakeCategory.parse(field.mistakeCategory());
                evaluations.add(new AnswerFieldEvaluation(field.fieldId(), verdict, score, field.hint(),
                        field.correction(), category));
            }
            ExerciseEvaluation evaluation = tutor.recordEvaluation(identity, courseId, exercise.id(), evaluations,
                    correction.feedback(), EVALUATOR);

            for (AnswerFieldEvaluation field : evaluations) {
                AnswerField blank = field(exercise, field.fieldId()).orElseThrow(() -> new IllegalArgumentException(
                        "Die Lücke " + field.fieldId() + " gehört nicht zu Aufgabe " + exercise.number() + "."));
                layer = mark(layer, exercise.id(), blank, field, now);
            }
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("exerciseId", evaluation.exerciseId());
            item.put("verdict", evaluation.verdict().name());
            item.put("score", evaluation.score());
            results.add(item);
        }
        workbook.saveAnnotations(identity, layer);

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("pdfPageNumber", pageNumber);
        result.put("printedPage", page.printedLabel());
        result.put("exercises", results);
        return toJson(result);
    }

    /**
     * Rote Korrektur einer Lücke: Haken hinter einer richtigen Antwort, sonst Strich durch die Antwort und die
     * Verbesserung darüber. Die Kennungen hängen an Aufgabe und Lücke, so ersetzt eine neue Korrektur die alte.
     */
    static PageAnnotationLayer mark(PageAnnotationLayer layer, String exerciseId, AnswerField blank,
                                    AnswerFieldEvaluation evaluation, long now) {
        String prefix = PageAnnotationLayer.CORRECTION_PREFIX + exerciseId + "-" + blank.id() + "-";
        PageAnnotationLayer cleared = layer
                .without(prefix + "haken", now).without(prefix + "strich", now).without(prefix + "text", now);
        PageBounds box = blank.bounds();
        double middle = (box.bottom() + box.top()) / 2;
        if (evaluation.verdict() == AnswerVerdict.CORRECT) {
            // Auf die obere rechte Ecke der Antwort, wie ein Lehrer es tut; daneben steht oft schon Gedrucktes.
            double x = box.right() - 6;
            double y = box.top();
            double[] tick = {x, y + 1, x + 3, y - 2.5, x + 9, y + 6};
            return cleared.with(new PageAnnotation(prefix + "haken", AnnotationTool.INK, RED, 1.4, tick,
                    new PageBounds(x, y - 2.5, x + 9, y + 6), "", now), now);
        }
        double[] strike = {box.left(), middle, box.right(), middle};
        PageAnnotationLayer struck = cleared.with(new PageAnnotation(prefix + "strich", AnnotationTool.INK, RED, 1.1,
                strike, new PageBounds(box.left(), middle - 1, box.right(), middle + 1), "", now), now);
        String correction = evaluation.correction() == null ? "" : evaluation.correction().trim();
        if (correction.isEmpty()) {
            return struck;
        }
        // Die App setzt die Grundlinie eine Schriftgröße unter die Oberkante: so steht der Text knapp über der Lücke.
        return struck.with(text(prefix + "text", RED, box.left(), box.top() + TEXT_SIZE + 1, correction), now);
    }

    static PageAnnotation text(String id, int color, double left, double top, String text) {
        String[] lines = text.split("\n");
        int longest = 0;
        for (String line : lines) {
            longest = Math.max(longest, line.length());
        }
        PageBounds bounds = new PageBounds(left, top - lines.length * TEXT_SIZE * 1.3,
                left + longest * TEXT_SIZE * 0.55, top);
        return new PageAnnotation(id, AnnotationTool.TEXT, color, 0, new double[0], bounds, text,
                System.currentTimeMillis());
    }

    /** Gedruckte Seitenzahl wie auf dem Scan in die PDF-Seite umrechnen. */
    private int resolvePage(String courseId, String printedPage, Integer pdfPageNumber) {
        if (pdfPageNumber != null && pdfPageNumber > 0) {
            return pdfPageNumber;
        }
        if (printedPage == null || printedPage.trim().isEmpty()) {
            throw new IllegalArgumentException("Bitte die gedruckte Seitenzahl oder die PDF-Seite angeben.");
        }
        String wanted = printedPage.trim();
        Optional<CourseDocumentOutline> outline = workbook.outline(courseId);
        if (outline.isPresent()) {
            for (int page = 1; page <= outline.get().pageCount(); page++) {
                if (wanted.equalsIgnoreCase(outline.get().printedLabel(page))) {
                    return page;
                }
            }
        }
        throw new IllegalArgumentException("Die Buchseite " + wanted + " gibt es in diesem Kurs nicht.");
    }

    private static Optional<Exercise> exercise(WorkbookPage page, String exerciseId) {
        for (Exercise exercise : page.exercises()) {
            if (exercise.id().equals(exerciseId)) {
                return Optional.of(exercise);
            }
        }
        return Optional.empty();
    }

    private static Optional<AnswerField> field(Exercise exercise, String fieldId) {
        for (AnswerField field : exercise.answerFields()) {
            if (field.id().equals(fieldId)) {
                return Optional.of(field);
            }
        }
        return Optional.empty();
    }

    private LearningIdentity identity() {
        return identityProvider.currentIdentity();
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Die Maestro-Antwort konnte nicht umgewandelt werden.", exception);
        }
    }

    /** Eine vom Scan übertragene Antwort. */
    public record TransferredAnswer(String exerciseId, String fieldId, String text) {
    }

    /** Text des Lernenden außerhalb der Lücken; x/y ist die linke obere Ecke in PDF-Punkten. */
    public record PageNote(String text, double x, double y) {
    }

    /** Die Korrektur einer Aufgabe: Bewertung je ausgefüllter Lücke und kurze Rückmeldung. */
    public record ExerciseCorrection(String exerciseId, @JsonProperty(required = false) String feedback,
                                     List<MaestroTeacherTools.FieldAssessment> fields) {
    }
}
