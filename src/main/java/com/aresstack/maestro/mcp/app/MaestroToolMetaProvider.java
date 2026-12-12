package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.context.MetaProvider;

import java.util.List;
import java.util.Map;

/**
 * Associate the Maestro launch tool with its interactive UI resource.
 */
public class MaestroToolMetaProvider implements MetaProvider {

    @Override
    public Map<String, Object> getMeta() {
        return Map.of(
                "ui",
                Map.of(
                        "resourceUri", MaestroApp.RESOURCE_URI,
                        "visibility", List.of("model", "app")
                )
        );
    }
}
