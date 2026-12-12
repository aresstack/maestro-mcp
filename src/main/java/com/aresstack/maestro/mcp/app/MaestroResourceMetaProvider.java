package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.context.MetaProvider;

import java.util.Map;

/**
 * Declare the rendering preferences for the Maestro MCP App resource.
 */
public class MaestroResourceMetaProvider implements MetaProvider {

    @Override
    public Map<String, Object> getMeta() {
        return Map.of(
                "ui",
                Map.of("prefersBorder", Boolean.TRUE)
        );
    }
}
