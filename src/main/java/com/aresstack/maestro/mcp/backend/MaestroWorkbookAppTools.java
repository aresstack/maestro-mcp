package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.MaestroLearningFacade;
import com.aresstack.maestro.application.sync.MaestroSyncFacade;
import com.aresstack.maestro.application.sync.SyncReport;
import com.aresstack.maestro.application.workbook.Bookmark;
import com.aresstack.maestro.application.workbook.CourseDocumentOutline;
import com.aresstack.maestro.application.workbook.CourseOutlineEntry;
import com.aresstack.maestro.application.workbook.MaestroWorkbookFacade;
import com.aresstack.maestro.application.workbook.WorkbookPage;
import com.aresstack.maestro.domain.course.CourseDefinition;
import com.aresstack.maestro.domain.course.LessonDefinition;
import com.aresstack.maestro.domain.exercise.Exercise;
import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
import com.aresstack.maestro.mcp.media.MaestroAudioLinks;
import com.aresstack.maestro.server.api.LearningApiMapper;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Werkzeuge für die Buchansicht der eingebetteten Maestro-App: Inhaltsverzeichnis, gerenderte Buchseiten mit
 * Lücken und Markierungen, Speichern von Antworten, Markierungen und Lesezeichen.
 */
@Service
public class MaestroWorkbookAppTools {

    /** Breite einer Standardseite des Lehrwerks in PDF-Punkten; daraus ergibt sich die Auflösung. */
    private static final double REFERENCE_PAGE_WIDTH = 595.0;
    private static final float JPEG_QUALITY = 0.86f;

    private final MaestroWorkbookFacade workbook;
    private final MaestroLearningFacade learning;
    private final LearningIdentityProvider identityProvider;
    private final LearningApiMapper mapper;
    private final ObjectMapper objectMapper;
    private final MaestroAudioLinks audioLinks;
    private final MaestroSyncFacade sync;

    public MaestroWorkbookAppTools(
            MaestroWorkbookFacade workbook,
            MaestroLearningFacade learning,
            LearningIdentityProvider identityProvider,
            LearningApiMapper mapper,
            ObjectMapper objectMapper,
            MaestroAudioLinks audioLinks,
            MaestroSyncFacade sync) {

        this.workbook = Objects.requireNonNull(workbook, "workbook");
        this.learning = Objects.requireNonNull(learning, "learning");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.mapper = Objects.requireNonNull(mapper, "mapper");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
        this.audioLinks = Objects.requireNonNull(audioLinks, "audioLinks");
        this.sync = Objects.requireNonNull(sync, "sync");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_outline",
            title = "Buchaufbau für die App laden",
            description = "Nur für die Maestro-App: Seitenzahl, gedruckte Seitennummern, Inhaltsverzeichnis, "
                    + "Lektionen und Lesezeichen eines Kurses.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String outline(@McpToolParam(description = "Kurs-ID, z. B. impresiones-a1.") String courseId) {
        CourseDefinition course = course(courseId);
        Optional<CourseDocumentOutline> outline = workbook.outline(courseId);
        int pageCount = outline.isPresent() ? outline.get().pageCount() : course.pdfPageCount();

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("courseId", course.id());
        result.put("title", course.title());
        result.put("documentAvailable", outline.isPresent());
        result.put("pageCount", pageCount);
        List<String> labels = new ArrayList<String>();
        for (int page = 1; page <= pageCount; page++) {
            labels.add(outline.isPresent() ? outline.get().printedLabel(page) : String.valueOf(page));
        }
        result.put("pageLabels", labels);
        result.put("chapters", outline.isPresent() ? chapters(outline.get().entries()) : new ArrayList<Object>());
        List<Object> lessons = new ArrayList<Object>();
        for (LessonDefinition lesson : course.lessons()) {
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("number", lesson.number());
            item.put("title", lesson.title());
            item.put("coursebookFirstPage", lesson.coursebookPages().firstPage());
            item.put("coursebookLastPage", lesson.coursebookPages().lastPage());
            item.put("workbookFirstPage", lesson.workbookPages().firstPage());
            item.put("workbookLastPage", lesson.workbookPages().lastPage());
            lessons.add(item);
        }
        result.put("lessons", lessons);
        result.put("bookmarks", bookmarks(identity(), courseId));
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_page",
            title = "Buchseite für die App laden",
            description = "Nur für die Maestro-App: eine Buchseite als Bild mit ihren Aufgaben, Lücken, Antworten, "
                    + "Bewertungen und Markierungen.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String page(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "PDF-Seitennummer.") int pdfPageNumber,
            @McpToolParam(required = false, description = "Gewünschte Bildbreite in Pixeln (600 bis 2000).")
            Integer widthPixels) {

        LearningIdentity identity = identity();
        WorkbookPage page = workbook.openPage(identity, courseId, pdfPageNumber);
        int width = widthPixels == null ? 1200 : Math.max(600, Math.min(2000, widthPixels));
        float dpi = (float) (width * 72.0 / REFERENCE_PAGE_WIDTH);
        BufferedImage image = workbook.renderPage(courseId, pdfPageNumber, dpi);

        Map<String, Object> result = new LinkedHashMap<String, Object>(mapper.page(page));
        result.put("widthPoints", image.getWidth() * 72.0 / dpi);
        result.put("heightPoints", image.getHeight() * 72.0 / dpi);
        result.put("bookmarked", workbook.isBookmarked(identity, courseId, pdfPageNumber));
        Map<String, Object> picture = new LinkedHashMap<String, Object>();
        picture.put("mimeType", "image/jpeg");
        picture.put("widthPixels", image.getWidth());
        picture.put("heightPixels", image.getHeight());
        picture.put("data", Base64.getEncoder().encodeToString(jpeg(image)));
        result.put("image", picture);
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_page_state",
            title = "Lernstand der sichtbaren Seiten laden",
            description = "Nur für die Maestro-App: Aufgaben, Antworten, Bewertungen und Markierungen einiger Seiten "
                    + "ohne Bild, damit die App Änderungen aus dem Chat übernimmt.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String pageState(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "PDF-Seitennummern, höchstens acht.") List<Integer> pdfPageNumbers) {

        LearningIdentity identity = identity();
        List<Object> pages = new ArrayList<Object>();
        for (Integer number : pdfPageNumbers.subList(0, Math.min(8, pdfPageNumbers.size()))) {
            pages.add(mapper.page(workbook.openPage(identity, courseId, number)));
        }
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("pages", pages);
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_audio_url",
            title = "Hörtext für die App freigeben",
            description = "Nur für die Maestro-App: eine signierte, einige Stunden gültige Adresse, unter der die "
                    + "App den Hörtext abspielt.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String audioUrl(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "Lektionsnummer.") int lessonNumber,
            @McpToolParam(description = "Kennung des Hörtexts.") String audioTrackId) {

        learning.findAudioTrack(courseId, lessonNumber, audioTrackId)
                .orElseThrow(() -> new IllegalArgumentException("Unbekannter Hörtext: " + audioTrackId));
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("url", audioLinks.create(courseId, lessonNumber, audioTrackId));
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = true),
            name = "maestro_app_sync",
            title = "Mit Hueber abgleichen",
            description = "Nur für die Maestro-App: Antworten und Markierungen mit dem Hueber-Reader abgleichen. Bei "
                    + "Antworten gewinnt Maestro, bei widersprüchlichen Zeichnungen bleiben beide Fassungen erhalten.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String synchronize(@McpToolParam(description = "Kurs-ID.") String courseId) {
        SyncReport report = sync.synchronize(identity(), courseId);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("uploaded", report.uploaded());
        result.put("downloaded", report.downloaded());
        result.put("deletedRemotely", report.deletedRemotely());
        result.put("deletedLocally", report.deletedLocally());
        result.put("conflicts", report.conflicts());
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_app_save_answer",
            title = "Antwort aus der App speichern",
            description = "Nur für die Maestro-App: den Text einer Lücke speichern.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String saveAnswer(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "PDF-Seite der Aufgabe.") int pdfPageNumber,
            @McpToolParam(description = "Aufgaben-ID.") String exerciseId,
            @McpToolParam(description = "Kennung der Lücke, z. B. f01.") String fieldId,
            @McpToolParam(description = "Text der Lücke; leer löscht ihn.") String text) {

        LearningIdentity identity = identity();
        for (Exercise exercise : workbook.openPage(identity, courseId, pdfPageNumber).exercises()) {
            if (exercise.id().equals(exerciseId)) {
                workbook.saveAnswer(identity, exercise, fieldId, text == null ? "" : text);
                Map<String, Object> result = new LinkedHashMap<String, Object>();
                result.put("saved", true);
                return toJson(result);
            }
        }
        throw new IllegalArgumentException("Die Aufgabe " + exerciseId + " steht nicht auf Seite " + pdfPageNumber + ".");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_app_save_annotations",
            title = "Markierungen aus der App speichern",
            description = "Nur für die Maestro-App: alle Stiftstriche, Markierungen, Texte und Abdeckungen einer Seite "
                    + "speichern.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String saveAnnotations(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "PDF-Seitennummer.") int pdfPageNumber,
            @McpToolParam(description = "Die Markierungsebene der Seite: annotations und hiddenAnswerFieldKeys.")
            Map<String, Object> layer) {

        workbook.saveAnnotations(identity(), mapper.layer(courseId, pdfPageNumber, layer));
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("saved", true);
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false),
            name = "maestro_app_toggle_bookmark",
            title = "Lesezeichen umschalten",
            description = "Nur für die Maestro-App: ein Lesezeichen für die Seite setzen oder entfernen.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String toggleBookmark(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "PDF-Seitennummer.") int pdfPageNumber,
            @McpToolParam(description = "Bezeichnung des Lesezeichens.") String label) {

        LearningIdentity identity = identity();
        boolean bookmarked = workbook.toggleBookmark(identity, courseId, pdfPageNumber, label);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("bookmarked", bookmarked);
        result.put("bookmarks", bookmarks(identity, courseId));
        return toJson(result);
    }

    private List<Object> chapters(List<CourseOutlineEntry> entries) {
        List<Object> result = new ArrayList<Object>();
        for (CourseOutlineEntry entry : entries) {
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("title", entry.title());
            item.put("pdfPageNumber", entry.pdfPageNumber());
            item.put("children", chapters(entry.children()));
            result.add(item);
        }
        return result;
    }

    private List<Object> bookmarks(LearningIdentity identity, String courseId) {
        List<Object> result = new ArrayList<Object>();
        for (Bookmark bookmark : workbook.bookmarks(identity, courseId)) {
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("pdfPageNumber", bookmark.pdfPageNumber());
            item.put("label", bookmark.label());
            result.add(item);
        }
        return result;
    }

    private CourseDefinition course(String courseId) {
        for (CourseDefinition course : learning.listCourses()) {
            if (course.id().equals(courseId)) {
                return course;
            }
        }
        throw new IllegalArgumentException("Unbekannter Kurs: " + courseId);
    }

    private static byte[] jpeg(BufferedImage image) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (MemoryCacheImageOutputStream output = new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(output);
            ImageWriteParam parameters = writer.getDefaultWriteParam();
            parameters.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            parameters.setCompressionQuality(JPEG_QUALITY);
            writer.write(null, new IIOImage(image, null, null), parameters);
        } catch (IOException exception) {
            throw new UncheckedIOException("Die Seite konnte nicht als Bild kodiert werden.", exception);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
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
}
