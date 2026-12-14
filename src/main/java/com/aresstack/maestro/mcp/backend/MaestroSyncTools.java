package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentity;
import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.sync.MaestroSyncFacade;
import com.aresstack.maestro.application.sync.SyncChange;
import com.aresstack.maestro.application.sync.SyncPlan;
import com.aresstack.maestro.application.sync.SyncPlanChangedException;
import com.aresstack.maestro.application.sync.SyncReport;
import com.aresstack.maestro.application.sync.SyncResolution;
import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Abgleich mit dem Hueber-Reader in zwei Schritten: Eine Vorschau berechnet alle Änderungen, ohne etwas zu
 * schreiben; ausgeführt wird erst, wenn der Lernende sie in der App bestätigt. Bestätigen können nur Werkzeuge, die
 * ausschließlich die App sieht – die KI kann den Abgleich anstoßen, aber nicht selbst bestätigen.
 */
@Service
public class MaestroSyncTools {

    /** Eine Vorschau gilt nur kurz; danach muss neu geprüft werden. */
    private static final long PLAN_LIFETIME_MILLIS = 30 * 60 * 1000L;

    private final MaestroSyncFacade sync;
    private final LearningIdentityProvider identityProvider;
    private final ObjectMapper objectMapper;
    private final Map<String, Request> requests = new ConcurrentHashMap<String, Request>();

    public MaestroSyncTools(MaestroSyncFacade sync, LearningIdentityProvider identityProvider,
                            ObjectMapper objectMapper) {
        this.sync = Objects.requireNonNull(sync, "sync");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = false, openWorldHint = true),
            name = "maestro_synchronize",
            title = "Abgleich mit Hueber vorbereiten",
            description = "Prepare a synchronisation of the learner's answers, drawings and notes with the Hueber "
                    + "reader. This tool changes nothing: it computes what would be uploaded, taken over, deleted or "
                    + "is in conflict, and asks the learner to review and confirm it in the Maestro app. You cannot "
                    + "confirm or carry out the synchronisation yourself; tell the learner to confirm in the app. "
                    + "Check the outcome later with maestro_sync_status. Takes about a minute.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String synchronize(@McpToolParam(description = "Course identifier.") String courseId) {
        Request request = prepare(courseId, "chat");
        SyncPlan plan = request.plan;
        if (plan.isEmpty()) {
            return "Maestro und Hueber sind bereits gleich; es gibt nichts abzugleichen.";
        }
        StringBuilder text = new StringBuilder();
        text.append("Abgleich vorbereitet, aber NICHT ausgeführt. Der Lernende muss ihn in der Maestro-App prüfen und ")
                .append("bestätigen (Fenster „Abgleich mit Hueber“). Geplant: ").append(summary(plan)).append(".\n");
        for (SyncChange change : plan.changes()) {
            text.append("- ").append(line(change)).append('\n');
        }
        return text.toString();
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_sync_status",
            title = "Stand des Abgleichs",
            description = "Whether the learner has confirmed, rejected or not yet answered the last prepared "
                    + "synchronisation with the Hueber reader, and what it changed.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String status(@McpToolParam(description = "Course identifier.") String courseId) {
        Request request = requests.get(key(identity(), courseId));
        if (request == null) {
            return "Es wurde noch kein Abgleich vorbereitet.";
        }
        switch (request.status) {
            case "applied":
                return "Der Lernende hat den Abgleich bestätigt; ausgeführt: " + reportText(request.report) + ".";
            case "rejected":
                return "Der Lernende hat den Abgleich abgelehnt; es wurde nichts geändert.";
            case "failed":
                return "Der Abgleich wurde nicht ausgeführt: " + request.message;
            default:
                return expired(request)
                        ? "Die Vorschau ist abgelaufen, ohne dass der Lernende entschieden hat; nichts wurde geändert."
                        : "Die Bestätigung durch den Lernenden in der Maestro-App steht noch aus.";
        }
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = false, openWorldHint = true),
            name = "maestro_app_sync_preview",
            title = "Abgleich prüfen",
            description = "Nur für die Maestro-App: berechnet die Änderungen eines Abgleichs mit Hueber, ohne etwas "
                    + "zu schreiben.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String appPreview(@McpToolParam(description = "Kurs-ID.") String courseId) {
        return toJson(planJson(prepare(courseId, "app")));
    }

    /** Ein von der KI vorbereiteter Abgleich, der auf Bestätigung wartet; {@code null}, wenn keiner offen ist. */
    Map<String, Object> pendingSync(String courseId) {
        Request request = requests.get(key(identity(), courseId));
        if (request == null || !"pending".equals(request.status) || expired(request) || request.plan.isEmpty()) {
            return null;
        }
        return planJson(request);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = true, idempotentHint = false, openWorldHint = true),
            name = "maestro_app_sync_apply",
            title = "Abgleich ausführen",
            description = "Nur für die Maestro-App, nach Bestätigung durch den Lernenden: führt den geprüften "
                    + "Abgleich mit den gewählten Konfliktentscheidungen aus.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String appApply(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "Kennung der bestätigten Vorschau.") String requestId,
            @McpToolParam(required = false, description = "Konfliktentscheidungen: Kennung der Änderung → MAESTRO, "
                    + "HUEBER oder BOTH.") Map<String, String> decisions) {

        Request request = open(courseId, requestId);
        Map<String, SyncResolution> resolutions = new HashMap<String, SyncResolution>();
        if (decisions != null) {
            for (Map.Entry<String, String> decision : decisions.entrySet()) {
                resolutions.put(decision.getKey(),
                        SyncResolution.valueOf(decision.getValue().trim().toUpperCase(Locale.ROOT)));
            }
        }
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        try {
            SyncReport report = sync.apply(identity(), courseId, request.plan.fingerprint(), resolutions);
            request.status = "applied";
            request.report = report;
            result.put("applied", true);
            result.put("uploaded", report.uploaded());
            result.put("downloaded", report.downloaded());
            result.put("deletedRemotely", report.deletedRemotely());
            result.put("deletedLocally", report.deletedLocally());
            result.put("conflicts", report.conflicts());
            result.put("changedPages", report.changedPages());
        } catch (SyncPlanChangedException exception) {
            request.status = "failed";
            request.message = exception.getMessage();
            result.put("applied", false);
            result.put("message", exception.getMessage());
        }
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_sync_reject",
            title = "Abgleich ablehnen",
            description = "Nur für die Maestro-App: der Lernende lehnt den vorbereiteten Abgleich ab.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String appReject(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "Kennung der Vorschau.") String requestId) {

        Request request = requests.get(key(identity(), courseId));
        if (request != null && request.id.equals(requestId) && "pending".equals(request.status)) {
            request.status = "rejected";
        }
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("rejected", true);
        return toJson(result);
    }

    private Request prepare(String courseId, String requestedBy) {
        SyncPlan plan = sync.preview(identity(), courseId);
        Request request = new Request(UUID.randomUUID().toString(), plan, requestedBy);
        requests.put(key(identity(), courseId), request);
        return request;
    }

    private Request open(String courseId, String requestId) {
        Request request = requests.get(key(identity(), courseId));
        if (request == null || !request.id.equals(requestId)) {
            throw new IllegalArgumentException("Diese Vorschau gibt es nicht mehr. Bitte den Abgleich neu prüfen.");
        }
        if (!"pending".equals(request.status)) {
            throw new IllegalStateException("Über diese Vorschau wurde schon entschieden.");
        }
        if (expired(request)) {
            throw new IllegalStateException("Die Vorschau ist abgelaufen. Bitte den Abgleich neu prüfen.");
        }
        return request;
    }

    private Map<String, Object> planJson(Request request) {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("pending", true);
        result.put("requestId", request.id);
        result.put("requestedBy", request.requestedBy);
        List<Map<String, Object>> changes = new ArrayList<Map<String, Object>>();
        for (SyncChange change : request.plan.changes()) {
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("id", change.id());
            item.put("kind", change.kind().name());
            item.put("pdfPageNumber", change.pdfPageNumber());
            item.put("answer", change.answer());
            item.put("subject", change.subject());
            item.put("maestroText", change.maestroText());
            item.put("hueberText", change.hueberText());
            item.put("inMaestro", change.inMaestro());
            item.put("inHueber", change.inHueber());
            item.put("destructive", change.destructive());
            List<String> options = new ArrayList<String>();
            for (SyncResolution option : change.options()) {
                options.add(option.name());
            }
            item.put("options", options);
            item.put("defaultResolution", change.defaultResolution() == null ? null : change.defaultResolution().name());
            changes.add(item);
        }
        result.put("changes", changes);
        return result;
    }

    private static String summary(SyncPlan plan) {
        List<String> parts = new ArrayList<String>();
        add(parts, plan.count(SyncChange.Kind.UPLOAD), "zu Hueber übertragen");
        add(parts, plan.count(SyncChange.Kind.DOWNLOAD), "in Maestro übernehmen");
        add(parts, plan.count(SyncChange.Kind.DELETE_REMOTE), "bei Hueber löschen");
        add(parts, plan.count(SyncChange.Kind.DELETE_LOCAL), "in Maestro löschen");
        add(parts, plan.count(SyncChange.Kind.CONFLICT), "Konflikte zur Entscheidung");
        return String.join(", ", parts);
    }

    private static void add(List<String> parts, long count, String text) {
        if (count > 0) {
            parts.add(count + " " + text);
        }
    }

    private static String line(SyncChange change) {
        String what = "PDF-Seite " + change.pdfPageNumber() + ", " + change.subject();
        switch (change.kind()) {
            case UPLOAD:
                return what + ": zu Hueber übertragen" + quoted(change.maestroText());
            case DOWNLOAD:
                return what + ": in Maestro übernehmen" + quoted(change.hueberText());
            case DELETE_REMOTE:
                return what + ": bei Hueber löschen" + quoted(change.hueberText());
            case DELETE_LOCAL:
                return what + ": in Maestro löschen";
            default:
                return what + ": Konflikt – Maestro" + quoted(change.maestroText()) + ", Hueber"
                        + quoted(change.hueberText());
        }
    }

    private static String quoted(String text) {
        return text == null ? "" : " „" + text + "“";
    }

    private static String reportText(SyncReport report) {
        return report.uploaded() + " übertragen, " + report.downloaded() + " übernommen, "
                + (report.deletedRemotely() + report.deletedLocally()) + " gelöscht, " + report.conflicts()
                + " Konflikte entschieden";
    }

    private static boolean expired(Request request) {
        return System.currentTimeMillis() - request.createdAt > PLAN_LIFETIME_MILLIS;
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

    /** Eine Vorschau und was aus ihr wurde. */
    private static final class Request {
        private final String id;
        private final SyncPlan plan;
        private final String requestedBy;
        private final long createdAt = System.currentTimeMillis();
        private volatile String status = "pending";
        private volatile SyncReport report;
        private volatile String message;

        private Request(String id, SyncPlan plan, String requestedBy) {
            this.id = id;
            this.plan = plan;
            this.requestedBy = requestedBy;
        }
    }
}
