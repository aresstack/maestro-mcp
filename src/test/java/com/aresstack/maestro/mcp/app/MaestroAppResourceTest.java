package com.aresstack.maestro.mcp.app;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verify that the compact React workspace is embedded in the application resources.
 */
class MaestroAppResourceTest {

    @Test
    void packagesTheCurrentCompactLearningWorkspace() throws IOException {
        try (InputStream input = getClass().getResourceAsStream("/app/maestro-app.html")) {
            assertNotNull(input, "The bundled MCP App resource must be present in the classpath.");

            String html = new String(input.readAllBytes(), StandardCharsets.UTF_8);

            assertTrue(html.contains("Buch auswählen"), "The compact book selector must be bundled.");
            assertTrue(html.contains("Lektion auswählen"), "The compact lesson selector must be bundled.");
            assertTrue(html.contains("Lösungen"), "The answer-key workspace must be bundled.");
            assertTrue(html.contains("course-selector-display"), "The compact Spanish level selector must be bundled.");
            assertFalse(html.contains("PERSONAL AI LANGUAGE TUTOR"), "The obsolete branding must not be bundled.");
            assertFalse(html.contains("Dein Spanischunterricht."),
                    "The obsolete promotional hero must not be bundled.");
            assertFalse(html.contains("Aktuelle Lektion"),
                    "The obsolete standalone lesson/page selector must not be bundled.");
        }
    }
}
