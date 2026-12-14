package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.vocabulary.MaestroVocabularyFacade;
import com.aresstack.maestro.application.vocabulary.VocabularyFilter;
import com.aresstack.maestro.application.vocabulary.VocabularyPage;
import com.aresstack.maestro.application.vocabulary.VocabularyPreferences;
import com.aresstack.maestro.application.vocabulary.VocabularyQuery;
import com.aresstack.maestro.domain.vocabulary.VocabularyEntry;
import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import com.aresstack.maestro.mcp.media.MaestroDownloads;
import com.aresstack.maestro.server.api.LearningApiMapper;
import io.modelcontextprotocol.spec.McpSchema;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Vokabelverwaltung für KI und App: alle Vokabeln unabhängig von der Fälligkeit abrufen, als Anki-Datei
 * exportieren, Karten vormerken oder als schwierig markieren und die Vokabelansicht der App steuern. Die Lern- und
 * Wiederholungslogik steckt allein in der {@link MaestroVocabularyFacade}.
 */
@Service
public class MaestroVocabularyTools {

    private static final int DEFAULT_PAGE = 100;
    private static final int MAX_PAGE = 500;
    /** So lange wartet ein Anzeigewunsch der KI darauf, dass die App ihn abholt; danach wäre er überholt. */
    private static final long VIEW_REQUEST_LIFETIME_MILLIS = 2 * 60 * 1000L;

    private final MaestroVocabularyFacade vocabulary;
    private final LearningIdentityProvider identityProvider;
    private final LearningApiMapper mapper;
    private final MaestroDownloads downloads;
    private final ObjectMapper objectMapper;
    private final Map<String, Map<String, Object>> viewRequests = new ConcurrentHashMap<String, Map<String, Object>>();

    public MaestroVocabularyTools(MaestroVocabularyFacade vocabulary, LearningIdentityProvider identityProvider,
                                  LearningApiMapper mapper, MaestroDownloads downloads, ObjectMapper objectMapper) {
        this.vocabulary = Objects.requireNonNull(vocabulary, "vocabulary");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.mapper = Objects.requireNonNull(mapper, "mapper");
        this.downloads = Objects.requireNonNull(downloads, "downloads");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_vocabulary_list",
            title = "Vokabeln auflisten",
            description = "List the learner's vocabulary independent of due dates: Spanish term (with article), "
                    + "German translation, lesson and learning status (NEW, DUE, LEARNING, LEARNED; plus "
                    + "'difficult'). Without lesson filter the whole course is returned page by page; 'total' is "
                    + "the number of all matching entries. Use the entry 'id' for maestro_vocabulary_mark.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String list(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "One lesson; omit or 0 for all.") Integer lessonNumber,
            @McpToolParam(required = false, description = "Several lessons, e.g. \"1-5\" or \"2, 4\"; overrides "
                    + "lessonNumber.") String lessons,
            @McpToolParam(required = false, description = "NEW, DUE, DUE_AND_NEW, LEARNING, LEARNED, DIFFICULT or "
                    + "ALL (default).") String status,
            @McpToolParam(required = false, description = "Part of a Spanish or German word; accents are ignored.")
            String search,
            @McpToolParam(required = false, description = "Index of the first entry (default 0).") Integer offset,
            @McpToolParam(required = false, description = "Page size, 1 to 500 (default 100).") Integer limit,
            @McpToolParam(required = false, description = "BOOK (default), TERM, TRANSLATION, STATUS or DUE.")
            String sort,
            @McpToolParam(required = false, description = "Sort descending.") Boolean descending) {

        int start = offset == null ? 0 : Math.max(0, offset);
        int size = limit == null ? DEFAULT_PAGE : Math.max(1, Math.min(MAX_PAGE, limit));
        VocabularyQuery.Sort order = sort == null || sort.trim().isEmpty() ? VocabularyQuery.Sort.BOOK
                : VocabularyQuery.Sort.valueOf(sort.trim().toUpperCase(Locale.ROOT));
        VocabularyQuery query = new VocabularyQuery(lessons(lessonNumber, lessons),
                VocabularyFilter.parse(status, VocabularyFilter.ALL), search, order, Boolean.TRUE.equals(descending),
                start, size);
        return toJson(mapper.vocabularyPage(vocabulary.list(identity(), courseId, ensureDeck(courseId, query)), start));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_vocabulary_export_anki",
            title = "Vokabeln für Anki exportieren",
            description = "Export vocabulary as an Anki import file (UTF-8 text, tab separated: Spanish with article, "
                    + "German, tags with course and lesson, stable id so a re-import updates instead of "
                    + "duplicating). Returns a download link valid for four hours and the file itself; give the "
                    + "learner the link or create a downloadable .txt file from the content. Import in Anki via "
                    + "File › Import.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public McpSchema.CallToolResult exportAnki(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "One lesson; omit or 0 for the whole vocabulary.")
            Integer lessonNumber,
            @McpToolParam(required = false, description = "Several lessons, e.g. \"1-5\"; overrides lessonNumber.")
            String lessons,
            @McpToolParam(required = false, description = "NEW, DUE, DUE_AND_NEW, LEARNING, LEARNED, DIFFICULT or "
                    + "ALL (default).") String status) {

        Set<Integer> selected = lessons(lessonNumber, lessons);
        VocabularyFilter filter = VocabularyFilter.parse(status, VocabularyFilter.ALL);
        ensureDeck(courseId, VocabularyQuery.all());
        String export = vocabulary.exportAnki(identity(), courseId, selected, filter);
        int cards = (int) export.lines().filter(line -> !line.startsWith("#") && !line.isEmpty()).count();
        String fileName = "maestro-" + courseId + (selected.isEmpty() ? "-gesamt" : "-lektion-" + range(selected, "_"))
                + (filter == VocabularyFilter.ALL ? "" : "-" + filter.name().toLowerCase(Locale.ROOT)) + ".txt";
        String url = downloads.offer(fileName, "text/plain", export);
        return McpSchema.CallToolResult.builder()
                .addTextContent("Anki-Export mit " + cards + " Karten (" + (selected.isEmpty() ? "alle Lektionen"
                        : "Lektion " + range(selected)) + "): " + url + " – Datei " + fileName
                        + ", vier Stunden gültig. In Anki über Datei › Importieren einlesen.")
                .addContent(new McpSchema.EmbeddedResource(null,
                        new McpSchema.TextResourceContents("maestro://export/" + fileName, "text/plain", export)))
                .build();
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_vocabulary_mark",
            title = "Vokabel vormerken oder markieren",
            description = "Mark one flashcard: repeat=true schedules it for review now (its progress is kept), "
                    + "difficult=true/false sets the difficult flag. Identify the card by id from "
                    + "maestro_vocabulary_list, or by its Spanish term.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String mark(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "Card id.") String entryId,
            @McpToolParam(required = false, description = "Spanish term, if the id is unknown.") String term,
            @McpToolParam(required = false, description = "Schedule for review now.") Boolean repeat,
            @McpToolParam(required = false, description = "Mark (true) or unmark (false) as difficult.")
            Boolean difficult) {

        LearningIdentity identity = identity();
        String id = entryId != null && !entryId.trim().isEmpty() ? entryId.trim() : findByTerm(courseId, term).id();
        VocabularyEntry entry = null;
        if (Boolean.TRUE.equals(repeat)) {
            entry = vocabulary.scheduleForReview(identity, courseId, id);
        }
        if (difficult != null) {
            entry = vocabulary.markDifficult(identity, courseId, id, difficult);
        }
        if (entry == null) {
            throw new IllegalArgumentException("Bitte repeat oder difficult angeben.");
        }
        return toJson(mapper.vocabulary(entry));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_vocabulary_show",
            title = "Vokabeln in der App zeigen",
            description = "Show the vocabulary in the open Maestro app, e.g. when the learner says \"show me the "
                    + "vocabulary of lesson 3\" or \"quiz me on the new words\": view TABLE lists the words, "
                    + "CARDS starts flashcards. Opens the vocabulary tab of the side panel only, never the teacher "
                    + "chat. Has no effect when the app is not open.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String show(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "TABLE (default) or CARDS.") String view,
            @McpToolParam(required = false, description = "One lesson; omit for the lesson of the current page.")
            Integer lessonNumber,
            @McpToolParam(required = false, description = "\"ALL\" for every lesson, or e.g. \"1-5\".") String lessons,
            @McpToolParam(required = false, description = "NEW, DUE, DUE_AND_NEW, LEARNING, LEARNED, DIFFICULT or ALL.")
            String status,
            @McpToolParam(required = false, description = "Search term for the table.") String search) {

        Map<String, Object> request = new LinkedHashMap<String, Object>();
        request.put("requestId", UUID.randomUUID().toString());
        request.put("view", view == null || view.trim().isEmpty() ? "TABLE" : view.trim().toUpperCase(Locale.ROOT));
        boolean allLessons = lessons != null && "ALL".equalsIgnoreCase(lessons.trim());
        request.put("lessons", allLessons ? List.of() : List.copyOf(lessons(lessonNumber, lessons)));
        request.put("allLessons", allLessons);
        if (status != null && !status.trim().isEmpty()) {
            request.put("status", VocabularyFilter.parse(status, VocabularyFilter.ALL).name());
        }
        request.put("search", search == null ? "" : search.trim());
        request.put("createdAt", System.currentTimeMillis());
        viewRequests.put(key(identity(), courseId), request);
        return "Die Maestro-App zeigt die Vokabeln gleich an (Reiter Vokabeln, " + request.get("view") + ").";
    }

    /**
     * Ein Anzeigewunsch der KI, den die App noch nicht abgeholt hat; {@code null}, wenn keiner offen ist. Jeder Wunsch
     * wird nur einmal ausgeliefert, damit eine später geöffnete App ihn nicht noch einmal ausführt.
     */
    Map<String, Object> pendingView(String courseId) {
        Map<String, Object> request = viewRequests.remove(key(identity(), courseId));
        if (request == null
                || System.currentTimeMillis() - (Long) request.get("createdAt") > VIEW_REQUEST_LIFETIME_MILLIS) {
            return null;
        }
        return request;
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_app_vocabulary_cards",
            title = "Karten einer Lerneinheit",
            description = "Nur für die Maestro-App: die Karten einer Lerneinheit nach Auswahl und Anzahl.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String cards(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(required = false, description = "Lektionen, z. B. \"9\"; leer für alle.") String lessons,
            @McpToolParam(required = false, description = "Kartenauswahl.") String selection,
            @McpToolParam(required = false, description = "Karten je Einheit; 0 für alle.") Integer limit,
            @McpToolParam(required = false, description = "Zufällige Reihenfolge.") Boolean shuffle) {

        ensureDeck(courseId, VocabularyQuery.all());
        VocabularyPage page = vocabulary.studyCards(identity(), courseId, LearningApiMapper.lessons(lessons),
                VocabularyFilter.parse(selection, VocabularyFilter.DUE_AND_NEW), limit == null ? 0 : limit,
                Boolean.TRUE.equals(shuffle));
        return toJson(mapper.vocabularyPage(page, 0));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_vocabulary_preferences",
            title = "Lerneinstellungen lesen",
            description = "Nur für die Maestro-App: die gespeicherten Lerneinstellungen des Vokabeltrainers.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String preferences(@McpToolParam(description = "Kurs-ID.") String courseId) {
        return toJson(mapper.vocabularyPreferences(vocabulary.preferences(identity(), courseId)));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_vocabulary_save_preferences",
            title = "Lerneinstellungen speichern",
            description = "Nur für die Maestro-App: Lerneinstellungen ändern; fehlende Angaben bleiben, wie sie sind.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String savePreferences(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(required = false, description = "CARDS oder TABLE.") String view,
            @McpToolParam(required = false, description = "Karten je Einheit; 0 für alle.") Integer cardLimit,
            @McpToolParam(required = false, description = "Kartenauswahl.") String selection,
            @McpToolParam(required = false, description = "GRADED oder PREVIEW.") String mode,
            @McpToolParam(required = false, description = "SPANISH_TO_GERMAN oder GERMAN_TO_SPANISH.")
            String direction,
            @McpToolParam(required = false, description = "Zufällige Reihenfolge.") Boolean shuffle,
            @McpToolParam(required = false, description = "LESSON oder ALL.") String tableScope) {

        Map<String, Object> values = new LinkedHashMap<String, Object>();
        values.put("view", view);
        values.put("cardLimit", cardLimit);
        values.put("selection", selection);
        values.put("mode", mode);
        values.put("direction", direction);
        values.put("shuffle", shuffle);
        values.put("tableScope", tableScope);
        LearningIdentity identity = identity();
        VocabularyPreferences updated = mapper.vocabularyPreferences(values, vocabulary.preferences(identity, courseId));
        vocabulary.savePreferences(identity, courseId, updated);
        return toJson(mapper.vocabularyPreferences(updated));
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_app_vocabulary_save",
            title = "Vokabel speichern",
            description = "Nur für die Maestro-App: eine eigene Vokabel anlegen oder eine vorhandene ändern; der "
                    + "Lernstand bleibt erhalten.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String save(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(required = false, description = "Kennung zum Ändern; leer zum Anlegen.") String entryId,
            @McpToolParam(required = false, description = "Lektion für neue Vokabeln; 0 für keine.") Integer lessonNumber,
            @McpToolParam(description = "Spanisch, mit Artikel.") String term,
            @McpToolParam(description = "Deutsch.") String translation,
            @McpToolParam(required = false, description = "Beispielsatz.") String example) {

        if (term == null || term.trim().isEmpty() || translation == null || translation.trim().isEmpty()) {
            throw new IllegalArgumentException("Spanisch und Deutsch dürfen nicht leer sein.");
        }
        LearningIdentity identity = identity();
        VocabularyEntry entry = entryId == null || entryId.trim().isEmpty()
                ? vocabulary.addEntry(identity, courseId, lessonNumber == null ? 0 : lessonNumber, term.trim(),
                translation.trim(), example == null ? "" : example.trim())
                : vocabulary.updateEntry(identity, courseId, entryId.trim(), term.trim(), translation.trim(),
                example == null ? "" : example.trim());
        return toJson(mapper.vocabulary(entry));
    }

    /** Beim ersten Zugriff wird die Wortliste des Buchs übernommen, wie beim Abfragen fälliger Karten. */
    private VocabularyQuery ensureDeck(String courseId, VocabularyQuery query) {
        LearningIdentity identity = identity();
        if (vocabulary.deck(identity, courseId, 0).isEmpty()) {
            vocabulary.importFromBook(identity, courseId);
        }
        return query;
    }

    private VocabularyEntry findByTerm(String courseId, String term) {
        if (term == null || term.trim().isEmpty()) {
            throw new IllegalArgumentException("Bitte entryId oder term angeben.");
        }
        VocabularyPage matches = vocabulary.list(identity(), courseId, new VocabularyQuery(null,
                VocabularyFilter.ALL, term, VocabularyQuery.Sort.BOOK, false, 0, 0));
        for (VocabularyEntry entry : matches.entries()) {
            if (entry.term().equalsIgnoreCase(term.trim())) {
                return entry;
            }
        }
        if (matches.total() == 1) {
            return matches.entries().get(0);
        }
        throw new IllegalArgumentException(matches.total() == 0 ? "Keine Vokabel „" + term + "“ gefunden."
                : "„" + term + "“ passt auf " + matches.total() + " Vokabeln; bitte die id aus "
                + "maestro_vocabulary_list angeben.");
    }

    private static Set<Integer> lessons(Integer lessonNumber, String lessons) {
        if (lessons != null && !lessons.trim().isEmpty() && !"ALL".equalsIgnoreCase(lessons.trim())) {
            return LearningApiMapper.lessons(lessons);
        }
        return LearningApiMapper.lessons(lessonNumber == null ? "" : String.valueOf(lessonNumber));
    }

    /** „3“, „1-5“ oder „2, 4“ für den Text. */
    private static String range(Set<Integer> lessons) {
        return range(lessons, ", ");
    }

    private static String range(Set<Integer> lessons, String separator) {
        int first = lessons.iterator().next();
        int last = first;
        for (int lesson : lessons) {
            last = lesson;
        }
        if (lessons.size() == 1) {
            return String.valueOf(first);
        }
        return last - first + 1 == lessons.size() ? first + "-" + last
                : String.join(separator, lessons.stream().map(String::valueOf).toList());
    }

    private LearningIdentity identity() {
        return identityProvider.currentIdentity();
    }

    private static String key(LearningIdentity identity, String courseId) {
        return identity.tenantId() + "/" + identity.userId() + "/" + courseId;
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Die Maestro-Antwort konnte nicht umgewandelt werden.", exception);
        }
    }
}
