package com.aresstack.maestro.mcp.diagnostics;

import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.mcp.annotation.McpResource;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.ai.mcp.annotation.context.MetaProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Fehlersuche für die Darstellung in ChatGPT: eine winzige Test-Oberfläche ohne Bibliotheken, ein Werkzeug, mit
 * dem sie ihren Befund an den Server meldet, und die Mitschrift aller MCP-Anfragen.
 */
@Service
public class MaestroDiagnostics {

    public static final String RESOURCE_URI = "ui://maestro/diagnose-v1";
    private static final Logger LOGGER = LoggerFactory.getLogger("Maestro-Diagnose");

    private final Resource page;

    public MaestroDiagnostics(@Value("classpath:/app/diagnose.html") Resource page) {
        this.page = Objects.requireNonNull(page, "page");
    }

    @McpResource(
            uri = RESOURCE_URI,
            name = "Maestro-Diagnose",
            description = "Leichtgewichtige Test-Oberfläche für die Fehlersuche bei der Darstellung.",
            mimeType = "text/html;profile=mcp-app",
            metaProvider = DiagnoseResourceMeta.class
    )
    public String diagnosePage() throws IOException {
        try (InputStream input = page.getInputStream()) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false,
                    idempotentHint = true, openWorldHint = false),
            name = "maestro_diagnose",
            title = "Maestro-Diagnose",
            description = "Show a tiny test surface that checks whether this device can display Maestro. Call it "
                    + "FIRST and ALONE in your reply, only when the learner asks for the Maestro diagnosis.",
            metaProvider = DiagnoseToolMeta.class
    )
    public String diagnose() {
        LOGGER.info("Diagnose-Oberfläche angefordert.");
        return "Die Maestro-Diagnose ist geöffnet. Sie prüft Darstellung, Verbindung und Werkzeugaufruf.";
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false,
                    idempotentHint = true, openWorldHint = false),
            name = "maestro_diagnose_report",
            title = "Diagnosebericht",
            description = "Nur für die Maestro-Diagnose: Befund der Test-Oberfläche an den Server melden.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String report(@McpToolParam(description = "Befund der Test-Oberfläche.") Map<String, Object> report) {
        LOGGER.info("Bericht der Test-Oberfläche: {}", report);
        return "{\"received\":true}";
    }

    /**
     * Die Mitschrift sitzt vor der Anmeldeprüfung, damit auch abgewiesene Anfragen erscheinen.
     */
    @Bean
    public FilterRegistrationBean<McpTrafficLogFilter> mcpTrafficLogFilter() {
        FilterRegistrationBean<McpTrafficLogFilter> registration = new FilterRegistrationBean<McpTrafficLogFilter>();
        registration.setFilter(new McpTrafficLogFilter());
        registration.addUrlPatterns("", "/");
        registration.setName("mcpTrafficLogFilter");
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        registration.setAsyncSupported(true);
        return registration;
    }

    public static class DiagnoseResourceMeta implements MetaProvider {
        @Override
        public Map<String, Object> getMeta() {
            return Map.of(
                    "ui", Map.of("prefersBorder", Boolean.TRUE),
                    "openai/ui", Map.of("availableDisplayModes", List.of("inline", "fullscreen"))
            );
        }
    }

    public static class DiagnoseToolMeta implements MetaProvider {
        @Override
        public Map<String, Object> getMeta() {
            return Map.of(
                    "ui", Map.of("resourceUri", RESOURCE_URI, "visibility", List.of("model", "app")),
                    "openai/outputTemplate", RESOURCE_URI,
                    "openai/widgetAccessible", Boolean.TRUE
            );
        }
    }
}
