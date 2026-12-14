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

    /** Die Adresse ist ChatGPTs Cache-Schlüssel; nach Umbauten der Oberfläche bekommt sie eine neue Nummer. */
    public static final String RESOURCE_URI = "ui://maestro/home-v13";
    /** Vorherige Adresse für bereits geöffnete Chats und zwischengespeicherte Werkzeugaufrufe. */
    public static final String PREVIOUS_RESOURCE_URI = "ui://maestro/home-v12";
    /** Älteste weiterhin unterstützte Adresse. */
    public static final String LEGACY_RESOURCE_URI = "ui://maestro/home-v11";

    private final Resource appResource;

    public MaestroApp(@Value("classpath:/app/maestro-app.html") Resource appResource) {
        this.appResource = Objects.requireNonNull(appResource, "appResource");
    }

    @McpResource(
            uri = RESOURCE_URI,
            name = "Maestro Lernoberfläche",
            description = "Interactive Spanish learning workspace with coursebook, workbook, audio, exercises and answer keys.",
            mimeType = "text/html;profile=mcp-app",
            metaProvider = MaestroResourceMetaProvider.class
    )
    public String getLearningSurface() throws IOException {
        try (InputStream input = appResource.getInputStream()) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @McpResource(
            uri = PREVIOUS_RESOURCE_URI,
            name = "Maestro Lernoberfläche (vorherige Adresse)",
            description = "Interactive Spanish learning workspace with coursebook, workbook, audio, exercises and answer keys.",
            mimeType = "text/html;profile=mcp-app",
            metaProvider = MaestroResourceMetaProvider.class
    )
    public String getLearningSurfaceAtPreviousAddress() throws IOException {
        return getLearningSurface();
    }

    @McpResource(
            uri = LEGACY_RESOURCE_URI,
            name = "Maestro Lernoberfläche (ältere Adresse)",
            description = "Interactive Spanish learning workspace with coursebook, workbook, audio, exercises and answer keys.",
            mimeType = "text/html;profile=mcp-app",
            metaProvider = MaestroResourceMetaProvider.class
    )
    public String getLearningSurfaceAtLegacyAddress() throws IOException {
        return getLearningSurface();
    }

    @McpTool(
            generateOutputSchema = true,
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "open_maestro_v11",
            title = "Maestro öffnen",
            description = "Open the interactive Spanish learning workspace. Call this tool FIRST and ALONE in your turn: do not call any other tool before it in the same reply, because the ChatGPT mobile apps only display the workspace then. Use it when the learner wants to study a course, lesson, coursebook page, workbook exercise, audio track, answer key or grammar topic. The app synchronizes its current learning position with the chat, so the learner may also ask questions or request answer checks directly in the conversation.",
            metaProvider = MaestroToolMetaProvider.class
    )
    public MaestroLaunchResult openMaestro() {
        return new MaestroLaunchResult(
                "maestro",
                "open",
                "Maestro ist geöffnet. Berücksichtige bei jeder anschließenden Unterhaltung den aktuellen Lernkontext und übernimm die Rolle des Spanischlehrers."
        );
    }
}
