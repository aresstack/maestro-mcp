package com.aresstack.maestro.mcp.app;

import org.junit.jupiter.api.Test;
import org.springframework.ai.mcp.annotation.McpTool;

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

        assertEquals("ui://maestro/home-v10", MaestroApp.RESOURCE_URI);
        assertEquals(MaestroApp.RESOURCE_URI, uiMetadata.get("resourceUri"));
        assertTrue(((List<?>) uiMetadata.get("visibility")).contains("model"));
    }

    @Test
    void exposesVersionedLaunchTool() throws NoSuchMethodException {
        McpTool launchTool = MaestroApp.class.getMethod("openMaestro").getAnnotation(McpTool.class);

        assertEquals("open_maestro_v10", launchTool.name());
    }

    @Test
    void requestsVisibleAppBorder() {
        Map<String, Object> metadata = new MaestroResourceMetaProvider().getMeta();
        Map<?, ?> uiMetadata = (Map<?, ?>) metadata.get("ui");

        assertEquals(Boolean.TRUE, uiMetadata.get("prefersBorder"));
    }
}
