package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.workbook.CourseDocumentOutline;
import com.aresstack.maestro.application.workbook.MaestroWorkbookFacade;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Blättert die offene Maestro-App auf eine Buchseite, etwa wenn der Lernende im Chat oder im Live-Unterricht sagt
 * „Geh auf Seite 128“. Die App holt den Wunsch über {@code maestro_app_pending} ab.
 */
@Service
public class MaestroNavigationTools {

    /** Danach wäre ein Blätterwunsch überholt. */
    private static final long LIFETIME_MILLIS = 2 * 60 * 1000L;

    private final MaestroWorkbookFacade workbook;
    private final LearningIdentityProvider identityProvider;
    private final Map<String, Map<String, Object>> requests = new ConcurrentHashMap<String, Map<String, Object>>();

    public MaestroNavigationTools(MaestroWorkbookFacade workbook, LearningIdentityProvider identityProvider) {
        this.workbook = Objects.requireNonNull(workbook, "workbook");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_show_page",
            title = "Buchseite in der App aufschlagen",
            description = "Turn the open Maestro app to a book page, e.g. when the learner says \"go to page 128\" "
                    + "or \"show me exercise 3 on page 17\". Use the page number as printed in the book (printedPage); "
                    + "only use pdfPageNumber if you got it from another Maestro tool. This only navigates; to read the "
                    + "page content use maestro_open_page. Never opens the teacher chat.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String showPage(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(required = false, description = "Page number as printed in the book, e.g. \"128\".")
            String printedPage,
            @McpToolParam(required = false, description = "PDF page number, if known instead.") Integer pdfPageNumber) {

        int page = resolve(courseId, printedPage, pdfPageNumber);
        Map<String, Object> request = new LinkedHashMap<String, Object>();
        request.put("requestId", UUID.randomUUID().toString());
        request.put("pdfPageNumber", page);
        request.put("createdAt", System.currentTimeMillis());
        requests.put(key(identityProvider.currentIdentity(), courseId), request);
        String label = label(courseId, page);
        return "Die Maestro-App schlägt Buchseite " + label + " auf (PDF-Seite " + page + ").";
    }

    /** Ein noch nicht ausgeführter Blätterwunsch; jeder wird nur einmal ausgeliefert. */
    Map<String, Object> pendingNavigation(String courseId) {
        Map<String, Object> request = requests.remove(key(identityProvider.currentIdentity(), courseId));
        if (request == null || System.currentTimeMillis() - (Long) request.get("createdAt") > LIFETIME_MILLIS) {
            return null;
        }
        return request;
    }

    private int resolve(String courseId, String printedPage, Integer pdfPageNumber) {
        Optional<CourseDocumentOutline> outline = workbook.outline(courseId);
        if (printedPage != null && !printedPage.trim().isEmpty()) {
            String wanted = printedPage.trim().replaceFirst("(?i)^(s\\.|seite|page|p\\.)\\s*", "");
            if (outline.isPresent()) {
                for (int page = 1; page <= outline.get().pageCount(); page++) {
                    if (wanted.equalsIgnoreCase(outline.get().printedLabel(page))) {
                        return page;
                    }
                }
            }
            throw new IllegalArgumentException("Die Buchseite " + printedPage + " gibt es in diesem Kurs nicht.");
        }
        if (pdfPageNumber == null || pdfPageNumber < 1
                || outline.isPresent() && pdfPageNumber > outline.get().pageCount()) {
            throw new IllegalArgumentException("Bitte die gedruckte Seitenzahl (printedPage) angeben.");
        }
        return pdfPageNumber;
    }

    private String label(String courseId, int page) {
        Optional<CourseDocumentOutline> outline = workbook.outline(courseId);
        return outline.isPresent() ? outline.get().printedLabel(page) : String.valueOf(page);
    }

    private static String key(LearningIdentity identity, String courseId) {
        return identity.tenantId() + "/" + identity.userId() + "/" + courseId;
    }
}
