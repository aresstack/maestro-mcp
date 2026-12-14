package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Was die KI angestoßen hat und nur der Lernende entscheiden darf: ein Abgleich mit Hueber oder das Ersetzen schon
 * ausgefüllter Lücken. Die App fragt das regelmäßig ab und zeigt die Rückfrage.
 */
@Service
public class MaestroPendingTools {

    private final MaestroSyncTools sync;
    private final MaestroPageWorkTools pageWork;
    private final ObjectMapper objectMapper;

    public MaestroPendingTools(MaestroSyncTools sync, MaestroPageWorkTools pageWork, ObjectMapper objectMapper) {
        this.sync = Objects.requireNonNull(sync, "sync");
        this.pageWork = Objects.requireNonNull(pageWork, "pageWork");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_pending",
            title = "Offene Rückfragen",
            description = "Nur für die Maestro-App: Rückfragen an den Lernenden, die auf seine Entscheidung warten.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String pending(@McpToolParam(description = "Kurs-ID.") String courseId) {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("sync", sync.pendingSync(courseId));
        result.put("overwrite", pageWork.pendingOverwrites(courseId));
        try {
            return objectMapper.writeValueAsString(result);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Die Maestro-Antwort konnte nicht umgewandelt werden.", exception);
        }
    }
}
