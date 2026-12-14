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
 * Was die KI angestoßen hat und die App aufgreifen soll: ein Abgleich mit Hueber oder das Ersetzen schon
 * ausgefüllter Lücken, die der Lernende entscheiden muss, und Wünsche, die Vokabeln zu zeigen. Die App fragt das
 * regelmäßig ab.
 */
@Service
public class MaestroPendingTools {

    private final MaestroSyncTools sync;
    private final MaestroPageWorkTools pageWork;
    private final MaestroVocabularyTools vocabulary;
    private final MaestroNavigationTools navigation;
    private final ObjectMapper objectMapper;

    public MaestroPendingTools(MaestroSyncTools sync, MaestroPageWorkTools pageWork, MaestroVocabularyTools vocabulary,
                               MaestroNavigationTools navigation, ObjectMapper objectMapper) {
        this.navigation = Objects.requireNonNull(navigation, "navigation");
        this.vocabulary = Objects.requireNonNull(vocabulary, "vocabulary");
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
        result.put("vocabulary", vocabulary.pendingView(courseId));
        result.put("navigate", navigation.pendingNavigation(courseId));
        try {
            return objectMapper.writeValueAsString(result);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Die Maestro-Antwort konnte nicht umgewandelt werden.", exception);
        }
    }
}
