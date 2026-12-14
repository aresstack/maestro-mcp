package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.tutor.MaestroTutorFacade;
import com.aresstack.maestro.application.workbook.AnswerTransferService;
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
import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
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
import java.util.concurrent.ConcurrentHashMap;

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
    /** So lange wartet ein Ersetzungswunsch auf die Entscheidung des Lernenden. */
    private static final long PENDING_LIFETIME_MILLIS = 60 * 60 * 1000L;

    private final MaestroWorkbookFacade workbook;
    private final MaestroTutorFacade tutor;
    private final LearningIdentityProvider identityProvider;
    private final ObjectMapper objectMapper;
    private final AnswerTransferService transfer;
    private final Map<String, OverwriteRequest> overwrites = new ConcurrentHashMap<String, OverwriteRequest>();

    public MaestroPageWorkTools(
            MaestroWorkbookFacade workbook,
            MaestroTutorFacade tutor,
            LearningIdentityProvider identityProvider,
            ObjectMapper objectMapper) {

        this.workbook = Objects.requireNonNull(workbook, "workbook");
        this.tutor = Objects.requireNonNull(tutor, "tutor");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
        this.transfer = new AnswerTransferService(workbook);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_transfer_answers",
            title = "Antworten von Buchseiten übertragen",
            description = "Transfer the learner's own handwritten answers from scanned or photographed book pages into "
                    + "Maestro; several pages in one call. First call maestro_open_page for every page to get each "
                    + "blank with its fieldId and context, then match the handwriting to the blanks. Copy exactly "
                    + "what the learner wrote, including mistakes; never correct, complete or guess. Choice boxes "
                    + "the learner ticked get the text \"x\". Text that belongs to no blank (free writing, notes) "
                    + "goes into 'notes' with its position in PDF points (origin bottom left). Leave out anything "
                    + "you cannot read with confidence and tell the learner. Only empty blanks are filled. A blank "
                    + "that already holds a different text is never replaced by this tool: it is reported as a "
                    + "conflict and the learner decides in the Maestro app whether to replace it. Report the result "
                    + "to the learner: what was written, what was already there, the conflicts and unknown fields.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String transferAnswers(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "One entry per book page: printedPage (as printed, e.g. \"9\") or "
                    + "pdfPageNumber, the answers (exerciseId, fieldId, text exactly as written) and optional notes "
                    + "(text, x and y in PDF points of the top left corner).") List<PageAnswers> pages) {

        LearningIdentity identity = identity();
        List<AnswerTransferService.PageTransfer> transfers = new ArrayList<AnswerTransferService.PageTransfer>();
        for (PageAnswers page : pages == null ? new ArrayList<PageAnswers>() : pages) {
            List<AnswerTransferService.Answer> answers = new ArrayList<AnswerTransferService.Answer>();
            for (TransferredAnswer answer : page.answers() == null ? new ArrayList<TransferredAnswer>() : page.answers()) {
                answers.add(new AnswerTransferService.Answer(answer.exerciseId(), answer.fieldId(), answer.text()));
            }
            List<AnswerTransferService.Note> notes = new ArrayList<AnswerTransferService.Note>();
            for (PageNote note : page.notes() == null ? new ArrayList<PageNote>() : page.notes()) {
                notes.add(new AnswerTransferService.Note(note.text(), note.x(), note.y()));
            }
            transfers.add(new AnswerTransferService.PageTransfer(
                    resolvePage(courseId, page.printedPage(), page.pdfPageNumber()), answers, notes));
        }
        List<AnswerTransferService.PageResult> results = transfer.transfer(identity, courseId, transfers);

        List<Map<String, Object>> pageResults = new ArrayList<Map<String, Object>>();
        List<OverwriteItem> conflicts = new ArrayList<OverwriteItem>();
        for (AnswerTransferService.PageResult result : results) {
            Map<String, Object> page = new LinkedHashMap<String, Object>();
            page.put("pdfPageNumber", result.pdfPageNumber());
            page.put("printedPage", result.printedLabel());
            List<String> written = new ArrayList<String>();
            List<String> present = new ArrayList<String>();
            List<String> empty = new ArrayList<String>();
            List<String> unknown = new ArrayList<String>();
            List<Map<String, Object>> conflicting = new ArrayList<Map<String, Object>>();
            for (AnswerTransferService.FieldOutcome field : result.fields()) {
                String id = field.exerciseId() + "#" + field.fieldId();
                switch (field.status()) {
                    case WRITTEN -> written.add(id);
                    case ALREADY_PRESENT -> present.add(id);
                    case EMPTY -> empty.add(id);
                    case UNKNOWN_FIELD -> unknown.add(id);
                    case CONFLICT -> {
                        Map<String, Object> item = new LinkedHashMap<String, Object>();
                        item.put("field", id);
                        item.put("inMaestro", field.existing());
                        item.put("onScan", field.text());
                        conflicting.add(item);
                        conflicts.add(new OverwriteItem(String.valueOf(conflicts.size()), result.pdfPageNumber(),
                                result.printedLabel(), field.exerciseId(), field.exerciseNumber(), field.fieldId(),
                                field.existing(), field.text()));
                    }
                    default -> {
                    }
                }
            }
            page.put("written", written);
            page.put("alreadyPresent", present);
            page.put("conflicts", conflicting);
            page.put("unknownFields", unknown);
            page.put("emptyTexts", empty);
            page.put("notesAdded", result.notesAdded());
            page.put("notesAlreadyPresent", result.notesAlreadyPresent());
            pageResults.add(page);
        }

        Map<String, Object> response = new LinkedHashMap<String, Object>();
        response.put("pages", pageResults);
        if (conflicts.isEmpty()) {
            response.put("overwriteConfirmation", "none");
        } else {
            overwrites.put(key(identity, courseId), new OverwriteRequest(UUID.randomUUID().toString(), conflicts));
            response.put("overwriteConfirmation", "The conflicting blanks were NOT changed. The learner decides in "
                    + "the Maestro app for each one whether the scanned text replaces the existing one.");
        }
        return toJson(response);
    }

    /** Ein Ersetzungswunsch, der auf die Entscheidung des Lernenden wartet; {@code null}, wenn keiner offen ist. */
    Map<String, Object> pendingOverwrites(String courseId) {
        OverwriteRequest request = overwrites.get(key(identity(), courseId));
        if (request == null || System.currentTimeMillis() - request.createdAt() > PENDING_LIFETIME_MILLIS) {
            return null;
        }
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("requestId", request.id());
        List<Map<String, Object>> items = new ArrayList<Map<String, Object>>();
        for (OverwriteItem item : request.items()) {
            Map<String, Object> entry = new LinkedHashMap<String, Object>();
            entry.put("id", item.id());
            entry.put("pdfPageNumber", item.pdfPageNumber());
            entry.put("printedPage", item.printedPage());
            entry.put("exerciseId", item.exerciseId());
            entry.put("exerciseNumber", item.exerciseNumber());
            entry.put("fieldId", item.fieldId());
            entry.put("existing", item.existing());
            entry.put("text", item.text());
            items.add(entry);
        }
        result.put("items", items);
        return result;
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = true, idempotentHint = false, openWorldHint = false),
            name = "maestro_app_overwrite_answers",
            title = "Antworten ersetzen",
            description = "Nur für die Maestro-App, nach Entscheidung des Lernenden: ersetzt die gewählten Antworten "
                    + "durch den Text vom Scan; die übrigen bleiben, wie sie sind.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String overwriteAnswers(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "Kennung des Ersetzungswunsches.") String requestId,
            @McpToolParam(description = "Kennungen der Einträge, die ersetzt werden sollen; leer = keine.")
            List<String> replace) {

        LearningIdentity identity = identity();
        OverwriteRequest request = overwrites.get(key(identity, courseId));
        if (request == null || !request.id().equals(requestId)) {
            throw new IllegalArgumentException("Dieser Ersetzungswunsch ist nicht mehr offen.");
        }
        overwrites.remove(key(identity, courseId));
        List<String> replaced = new ArrayList<String>();
        List<String> changedSince = new ArrayList<String>();
        List<Integer> pages = new ArrayList<Integer>();
        for (OverwriteItem item : request.items()) {
            if (replace == null || !replace.contains(item.id())) {
                continue;
            }
            AnswerTransferService.Status status = transfer.overwrite(identity, courseId, item.pdfPageNumber(),
                    item.exerciseId(), item.fieldId(), item.existing(), item.text());
            String id = item.exerciseId() + "#" + item.fieldId();
            if (status == AnswerTransferService.Status.OVERWRITTEN) {
                replaced.add(id);
                if (!pages.contains(item.pdfPageNumber())) {
                    pages.add(item.pdfPageNumber());
                }
            } else {
                changedSince.add(id);
            }
        }
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("replaced", replaced);
        result.put("changedSince", changedSince);
        result.put("changedPages", pages);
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
        return AnswerTransferService.textAnnotation(id, color, left, top, text);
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

    private static String key(LearningIdentity identity, String courseId) {
        return identity.tenantId() + "/" + identity.userId() + "/" + courseId;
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
    public record PageAnswers(@JsonProperty(required = false) String printedPage,
                              @JsonProperty(required = false) Integer pdfPageNumber,
                              List<TransferredAnswer> answers,
                              @JsonProperty(required = false) List<PageNote> notes) {
    }

    private record OverwriteItem(String id, int pdfPageNumber, String printedPage, String exerciseId,
                                 Integer exerciseNumber, String fieldId, String existing, String text) {
    }

    private record OverwriteRequest(String id, List<OverwriteItem> items, long createdAt) {
        OverwriteRequest(String id, List<OverwriteItem> items) {
            this(id, items, System.currentTimeMillis());
        }
    }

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
