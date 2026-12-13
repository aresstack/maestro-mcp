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
    void packagesTheBookWorkspace() throws IOException {
        try (InputStream input = getClass().getResourceAsStream("/app/maestro-app.html")) {
            assertNotNull(input, "Die gebündelte App-Oberfläche muss im Klassenpfad liegen.");

            String html = new String(input.readAllBytes(), StandardCharsets.UTF_8);

            assertTrue(html.contains("maestro_app_page"), "Die Buchseiten müssen über maestro_app_page geladen werden.");
            assertTrue(html.contains("Kapitel auswählen"), "Die Kapitelauswahl muss enthalten sein.");
            assertTrue(html.contains("Seitenbreite"), "Die Zoomauswahl muss enthalten sein.");
            assertTrue(html.contains("maestro_teach"), "Die Lehrerleiste muss ChatGPT über maestro_teach anleiten.");
            assertTrue(html.contains("Vokabeln"), "Der Vokabeltrainer muss enthalten sein.");
            assertFalse(html.contains("Aktuelle Lektion"), "Der alte Klick-Dummy darf nicht mehr enthalten sein.");
        }
    }
}
