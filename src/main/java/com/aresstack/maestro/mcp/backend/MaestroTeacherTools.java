package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.progress.MaestroProgressFacade;
import com.aresstack.maestro.application.tutor.MaestroTutorFacade;
import com.aresstack.maestro.application.tutor.TutorAction;
import com.aresstack.maestro.application.tutor.TutorPrompt;
import com.aresstack.maestro.application.tutor.TutorRequest;
import com.aresstack.maestro.application.vocabulary.MaestroVocabularyFacade;
import com.aresstack.maestro.application.vocabulary.VocabularyFilter;
import com.aresstack.maestro.application.workbook.MaestroWorkbookFacade;
import com.aresstack.maestro.application.workbook.WorkbookPage;
import com.aresstack.maestro.domain.exercise.AnswerFieldEvaluation;
import com.aresstack.maestro.domain.exercise.AnswerVerdict;
import com.aresstack.maestro.domain.exercise.Exercise;
import com.aresstack.maestro.domain.exercise.ExerciseEvaluation;
import com.aresstack.maestro.domain.exercise.MistakeCategory;
import com.aresstack.maestro.domain.vocabulary.ReviewGrade;
import com.aresstack.maestro.domain.vocabulary.VocabularyEntry;
import com.aresstack.maestro.server.api.LearningApiMapper;
import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Let ChatGPT act as Maestro's teacher: the tools supply the teaching rules, the learner's page, answers,
 * mistakes and vocabulary, and store what ChatGPT assessed. No separate AI API is called.
 */
@Service
public class MaestroTeacherTools {

    private static final String EVALUATOR = "chatgpt";

    private final MaestroTutorFacade tutor;
    private final MaestroWorkbookFacade workbook;
    private final MaestroProgressFacade progress;
    private final MaestroVocabularyFacade vocabulary;
    private final LearningIdentityProvider identityProvider;
    private final LearningApiMapper mapper;
    private final ObjectMapper objectMapper;

    public MaestroTeacherTools(
            MaestroTutorFacade tutor,
            MaestroWorkbookFacade workbook,
            MaestroProgressFacade progress,
            MaestroVocabularyFacade vocabulary,
            LearningIdentityProvider identityProvider,
            LearningApiMapper mapper,
            ObjectMapper objectMapper) {

        this.tutor = Objects.requireNonNull(tutor, "tutor");
        this.workbook = Objects.requireNonNull(workbook, "workbook");
        this.progress = Objects.requireNonNull(progress, "progress");
        this.vocabulary = Objects.requireNonNull(vocabulary, "vocabulary");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.mapper = Objects.requireNonNull(mapper, "mapper");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_teach",
            title = "Unterrichtsschritt vorbereiten",
            description = "Call this before every teaching reply. Returns Maestro's teaching rules for the requested "
                    + "step and the learner's full context: lesson, page text, the selected exercise with the "
                    + "learner's answers per blank, the latest assessment, the book's answer key and the learner "
                    + "profile (frequent mistakes, weak lessons, difficult words). Follow 'instructions' exactly when "
                    + "you answer; in particular give hints before solutions and never reveal a solution marked "
                    + "'nicht verraten'. CHECK_ANSWER compares the saved answers with the book's answer key first; "
                    + "if the assessment is UNCERTAIN or missing, assess the answers yourself and store your "
                    + "assessment with maestro_record_evaluation before replying.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String teach(
            @McpToolParam(description = "Course identifier, for example impresiones-a1.") String courseId,
            @McpToolParam(description = "One of QUESTION, EXPLAIN_EXERCISE, HINT, CHECK_ANSWER, EXPLAIN_MISTAKE, "
                    + "SHOW_SOLUTION, SIMILAR_EXAMPLE, QUIZ, DIALOG, GRAMMAR_REVIEW, SUGGEST_ACTIVITY.") String action,
            @McpToolParam(required = false, description = "PDF page the learner is working on.") Integer pdfPageNumber,
            @McpToolParam(required = false, description = "Exercise identifier; required for exercise-specific "
                    + "steps such as HINT or CHECK_ANSWER.") String exerciseId,
            @McpToolParam(required = false, description = "The learner's own question, if any.") String message) {

        TutorAction step = TutorAction.valueOf(action.trim().toUpperCase(Locale.ROOT));
        String question = message == null || message.trim().isEmpty() ? step.label() : message.trim();
        TutorPrompt prompt = tutor.prepare(identity(), new TutorRequest(courseId,
                pdfPageNumber == null ? 0 : pdfPageNumber, blankToNull(exerciseId), step, question));

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("action", step.name());
        result.put("instructions", prompt.instructions());
        result.put("learningContext", prompt.learningContext());
        result.put("reply", "Schreibe deine Antwort an den Lernenden mit maestro_reply (gleiche action, courseId, "
                + "pdfPageNumber und exerciseId); die Maestro-App zeigt sie an. Im Chat genügt danach ein einziger "
                + "kurzer Satz, z. B. „Meine Antwort steht in Maestro.“");
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_reply",
            title = "Antwort in Maestro anzeigen",
            description = "Show your reply to the learner inside the Maestro app. Use it for every reply to a learning "
                    + "request (explanation, hint, check, solution, quiz question, dialog line, suggestion). The app is "
                    + "the learner's main screen; afterwards write only one short sentence in the chat. Markdown with "
                    + "**bold**, lists and short paragraphs is supported.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String reply(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "The teaching action you answered, e.g. HINT or CHECK_ANSWER; QUESTION for "
                    + "free questions.") String action,
            @McpToolParam(description = "Your reply to the learner in German (Markdown).") String text,
            @McpToolParam(required = false, description = "PDF page the reply refers to.") Integer pdfPageNumber,
            @McpToolParam(required = false, description = "Exercise identifier the reply refers to.") String exerciseId,
            @McpToolParam(required = false, description = "The learner's own question, if they asked one.")
            String question) {

        TutorAction step = TutorAction.valueOf(action.trim().toUpperCase(Locale.ROOT));
        String asked = question == null || question.trim().isEmpty() ? step.label() : question.trim();
        com.aresstack.maestro.domain.tutor.TutorMessage stored = tutor.recordReply(identity(), new TutorRequest(courseId,
                pdfPageNumber == null ? 0 : pdfPageNumber, blankToNull(exerciseId), step, asked), text);
        return toJson(mapper.message(stored));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_conversation",
            title = "Lehrer-Verlauf für die App laden",
            description = "Nur für die Maestro-App: die letzten Fragen und Antworten des Lehrers.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String conversation(@McpToolParam(description = "Kurs-ID.") String courseId) {
        List<com.aresstack.maestro.domain.tutor.TutorMessage> history = tutor.history(identity(), courseId);
        List<Map<String, Object>> result = new ArrayList<Map<String, Object>>();
        for (com.aresstack.maestro.domain.tutor.TutorMessage message
                : history.subList(Math.max(0, history.size() - 60), history.size())) {
            result.add(mapper.message(message));
        }
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_record_evaluation",
            title = "Bewertung speichern",
            description = "Store your assessment of the learner's answers to one exercise, one entry per blank. "
                    + "Maestro uses it for progress, the mistake statistics and the learner profile. 'hint' must "
                    + "help the learner find the mistake without giving the solution away; 'correction' holds the "
                    + "correct answer and is only shown when the learner asks for the solution.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String recordEvaluation(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "Exercise identifier.") String exerciseId,
            @McpToolParam(description = "One assessment per answer field: fieldId (e.g. f01), verdict "
                    + "(CORRECT, PARTIALLY_CORRECT or INCORRECT), mistakeCategory (GRAMMAR, SPELLING, WORD_CHOICE, "
                    + "CONJUGATION, WORD_ORDER, MISSING_WORD, CONTENT or OTHER; empty when correct), hint and "
                    + "correction.") List<FieldAssessment> fields,
            @McpToolParam(required = false, description = "Short overall feedback in German.") String feedback) {

        if (fields == null || fields.isEmpty()) {
            throw new IllegalArgumentException("At least one assessed answer field is required.");
        }
        List<AnswerFieldEvaluation> evaluations = new ArrayList<AnswerFieldEvaluation>();
        for (FieldAssessment field : fields) {
            AnswerVerdict verdict = AnswerVerdict.valueOf(field.verdict().trim().toUpperCase(Locale.ROOT));
            double score = verdict == AnswerVerdict.CORRECT ? 1 : verdict == AnswerVerdict.PARTIALLY_CORRECT ? 0.5 : 0;
            MistakeCategory category = verdict == AnswerVerdict.CORRECT
                    ? MistakeCategory.NONE
                    : MistakeCategory.parse(field.mistakeCategory());
            evaluations.add(new AnswerFieldEvaluation(field.fieldId(), verdict, score, field.hint(),
                    field.correction(), category));
        }
        ExerciseEvaluation evaluation =
                tutor.recordEvaluation(identity(), courseId, exerciseId, evaluations, feedback, EVALUATOR);

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("exerciseId", evaluation.exerciseId());
        result.put("verdict", evaluation.verdict().name());
        result.put("score", evaluation.score());
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_open_page",
            title = "Buchseite öffnen",
            description = "Load one book page as the learner sees it in Maestro: its exercises with every answer "
                    + "blank (position in PDF points, origin bottom left), the learner's text in each blank, the "
                    + "latest assessment per exercise, the learner's own notes on the page and the audio tracks. "
                    + "This only reads the page; to turn the app to a page use maestro_show_page.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String openPage(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "PDF page number.") int pdfPageNumber) {

        WorkbookPage page = workbook.openPage(identity(), courseId, pdfPageNumber);
        Map<String, Object> result = mapper.page(page);
        // Pen strokes are coordinates only; the written notes are what matters for teaching.
        result.remove("annotations");
        result.put("notes", page.annotations().writtenTexts());
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_write_answer",
            title = "Antwort in eine Lücke schreiben",
            description = "Write the learner's answer into one blank of an exercise, e.g. when the learner dictates "
                    + "it in the chat. An earlier assessment of the exercise is discarded when the text changes.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String writeAnswer(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "PDF page of the exercise.") int pdfPageNumber,
            @McpToolParam(description = "Exercise identifier.") String exerciseId,
            @McpToolParam(description = "Answer field identifier, for example f01.") String fieldId,
            @McpToolParam(description = "The learner's text; empty clears the blank.") String text) {

        LearningIdentity identity = identity();
        for (Exercise exercise : workbook.openPage(identity, courseId, pdfPageNumber).exercises()) {
            if (exercise.id().equals(exerciseId)) {
                workbook.saveAnswer(identity, exercise, fieldId, text == null ? "" : text);
                return openPage(courseId, pdfPageNumber);
            }
        }
        throw new IllegalArgumentException("The exercise " + exerciseId + " is not on PDF page " + pdfPageNumber + ".");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_progress",
            title = "Lernfortschritt abrufen",
            description = "Load the learner's progress per lesson, frequent mistake categories, exercises to repeat, "
                    + "vocabulary statistics and concrete suggestions what to learn next.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String progress(@McpToolParam(description = "Course identifier.") String courseId) {
        LearningIdentity identity = identity();
        Map<String, Object> result = new LinkedHashMap<String, Object>(mapper.progress(progress.report(identity, courseId)));
        result.put("learnerProfile", progress.learnerProfile(identity, courseId));
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_vocabulary_due",
            title = "Fällige Vokabeln abrufen",
            description = "Load flashcards to quiz the learner (spaced repetition): by default due reviews first, "
                    + "then new cards. 'selection' picks e.g. only NEW or DIFFICULT cards. On first use the "
                    + "vocabulary lists of the book are imported. Ask the learner one card at a time and report "
                    + "each result with maestro_vocabulary_review. To list words without quizzing use "
                    + "maestro_vocabulary_list.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String vocabularyDue(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "Limit to one lesson; 0 or empty for all lessons.")
            Integer lessonNumber,
            @McpToolParam(required = false, description = "Maximum number of cards, 1 to 50 (default 10).")
            Integer limit,
            @McpToolParam(required = false, description = "Several lessons, e.g. \"1-5\"; overrides lessonNumber.")
            String lessons,
            @McpToolParam(required = false, description = "DUE_AND_NEW (default), DUE, NEW, DIFFICULT, LEARNED, "
                    + "LEARNING or ALL.") String selection) {

        LearningIdentity identity = identity();
        if (vocabulary.deck(identity, courseId, 0).isEmpty()) {
            vocabulary.importFromBook(identity, courseId);
        }
        int count = limit == null ? 10 : Math.max(1, Math.min(50, limit));
        Set<Integer> selected = lessons != null && !lessons.trim().isEmpty() ? LearningApiMapper.lessons(lessons)
                : LearningApiMapper.lessons(lessonNumber == null ? "" : String.valueOf(lessonNumber));
        return toJson(entries(vocabulary.studyCards(identity, courseId, selected,
                VocabularyFilter.parse(selection, VocabularyFilter.DUE_AND_NEW), count, false).entries()));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_vocabulary_statistics",
            title = "Vokabelstand einer Lektion",
            description = "Nur für die Maestro-App: neue, fällige, gelernte und schwierige Karten einer Lektion.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String vocabularyStatistics(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(required = false, description = "Lektion; 0 oder leer für alle.") Integer lessonNumber,
            @McpToolParam(required = false, description = "Mehrere Lektionen, z. B. \"1-5\"; leer für alle.")
            String lessons) {

        LearningIdentity identity = identity();
        if (vocabulary.deck(identity, courseId, 0).isEmpty()) {
            vocabulary.importFromBook(identity, courseId);
        }
        Set<Integer> selected = lessons != null ? LearningApiMapper.lessons(lessons)
                : LearningApiMapper.lessons(lessonNumber == null ? "" : String.valueOf(lessonNumber));
        return toJson(mapper.vocabularyStatistics(vocabulary.statistics(identity, courseId, selected)));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_vocabulary_review",
            title = "Vokabelabfrage bewerten",
            description = "Record how well the learner remembered one flashcard; this schedules its next review.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String vocabularyReview(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "Flashcard identifier from maestro_vocabulary_due.") String entryId,
            @McpToolParam(description = "AGAIN (not remembered), HARD, GOOD or EASY.") String grade) {

        ReviewGrade reviewGrade = ReviewGrade.valueOf(grade.trim().toUpperCase(Locale.ROOT));
        return toJson(mapper.vocabulary(vocabulary.review(identity(), courseId, entryId, reviewGrade)));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_vocabulary_add",
            title = "Vokabel hinzufügen",
            description = "Add a word or phrase from the conversation to the learner's flashcards.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String vocabularyAdd(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "Lesson the word belongs to; 0 if none.") Integer lessonNumber,
            @McpToolParam(description = "Spanish word or phrase.") String term,
            @McpToolParam(description = "German translation.") String translation,
            @McpToolParam(required = false, description = "Optional Spanish example sentence.") String example) {

        return toJson(mapper.vocabulary(vocabulary.addEntry(identity(), courseId,
                lessonNumber == null ? 0 : lessonNumber, term, translation, example == null ? "" : example)));
    }

    /**
     * ChatGPT's assessment of one answer blank.
     *
     * @param verdict         CORRECT, PARTIALLY_CORRECT or INCORRECT
     * @param mistakeCategory GRAMMAR, SPELLING, WORD_CHOICE, CONJUGATION, WORD_ORDER, MISSING_WORD, CONTENT or OTHER
     */
    public record FieldAssessment(
            String fieldId,
            String verdict,
            String mistakeCategory,
            String hint,
            String correction) {
    }

    private List<Map<String, Object>> entries(List<VocabularyEntry> entries) {
        List<Map<String, Object>> result = new ArrayList<Map<String, Object>>();
        for (VocabularyEntry entry : entries) {
            result.add(mapper.vocabulary(entry));
        }
        return result;
    }

    private LearningIdentity identity() {
        return identityProvider.currentIdentity();
    }

    private static String blankToNull(String value) {
        return value == null || value.trim().isEmpty() ? null : value.trim();
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Could not serialize the Maestro response.", exception);
        }
    }
}
