package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.McpResource;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * Publish the Maestro learning surface as an MCP App and expose its launch tool.
 */
@Service
public class MaestroApp {

    public static final String RESOURCE_URI = "ui://maestro/home";

    private final Resource appResource;

    public MaestroApp(@Value("classpath:/app/maestro-app.html") Resource appResource) {
        this.appResource = Objects.requireNonNull(appResource, "appResource");
    }

    @McpResource(
            uri = RESOURCE_URI,
            name = "Maestro Lernoberfläche",
            description = "Interactive Spanish learning workspace for the current lesson.",
            mimeType = "text/html;profile=mcp-app",
            metaProvider = MaestroResourceMetaProvider.class
    )
    public String getLearningSurface() throws IOException {
        try (InputStream input = appResource.getInputStream()) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @McpTool(
            name = "open_maestro",
            title = "Maestro öffnen",
            description = "Open the interactive Spanish learning workspace. Use it when the learner wants to select a course, lesson, book section, audio activity, exercise or grammar topic.",
            metaProvider = MaestroToolMetaProvider.class
    )
    public String openMaestro() {
        return "Maestro ist geöffnet. Der Lernende kann eine Lektion und einen Lernbereich auswählen. Übernimm anschließend die Rolle des Spanischlehrers.";
    }
}
