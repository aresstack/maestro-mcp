package com.aresstack.maestro.mcp.app;

import org.junit.jupiter.api.Test;
import org.springframework.ai.mcp.annotation.McpTool;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verify the MCP tool and UI resource are linked through the standard metadata.
 */
class MaestroAppMetadataTest {

    @Test
    void linksLaunchToolToMaestroUiResource() {
        Map<String, Object> metadata = new MaestroToolMetaProvider().getMeta();
        Map<?, ?> uiMetadata = (Map<?, ?>) metadata.get("ui");

        assertEquals("ui://maestro/home-v13", MaestroApp.RESOURCE_URI);
        assertEquals("ui://maestro/home-v12", MaestroApp.PREVIOUS_RESOURCE_URI);
        assertEquals("ui://maestro/home-v11", MaestroApp.LEGACY_RESOURCE_URI);
        assertEquals(MaestroApp.RESOURCE_URI, uiMetadata.get("resourceUri"));
        assertTrue(((List<?>) uiMetadata.get("visibility")).contains("model"));
    }

    @Test
    void exposesVersionedLaunchTool() throws NoSuchMethodException {
        McpTool launchTool = MaestroApp.class.getMethod("openMaestro").getAnnotation(McpTool.class);

        assertEquals("open_maestro_v11", launchTool.name());
        assertTrue(launchTool.generateOutputSchema());
    }

    @Test
    void declaresFullscreenAsAnAvailableDisplayMode() {
        Map<String, Object> metadata = new MaestroResourceMetaProvider().getMeta();
        Map<?, ?> displayMetadata = (Map<?, ?>) metadata.get("openai/ui");

        assertEquals(Arrays.asList("inline", "fullscreen"), displayMetadata.get("availableDisplayModes"));
    }

    @Test
    void providesCompletedToolInvocationStatus() {
        Map<String, Object> metadata = new MaestroToolMetaProvider().getMeta();

        assertEquals("Maestro wird geöffnet …", metadata.get("openai/toolInvocation/invoking"));
        assertEquals("Maestro ist geöffnet.", metadata.get("openai/toolInvocation/invoked"));
    }

    @Test
    void requestsVisibleAppBorder() {
        Map<String, Object> metadata = new MaestroResourceMetaProvider().getMeta();
        Map<?, ?> uiMetadata = (Map<?, ?>) metadata.get("ui");

        assertEquals(Boolean.TRUE, uiMetadata.get("prefersBorder"));
    }
}
