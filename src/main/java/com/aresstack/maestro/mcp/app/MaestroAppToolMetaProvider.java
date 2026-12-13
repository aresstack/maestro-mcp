package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.context.MetaProvider;

import java.util.List;
import java.util.Map;

/**
 * Gibt ein Werkzeug für Aufrufe aus der eingebetteten Maestro-App frei; ChatGPT lässt die App sonst nur das
 * Modell, nicht aber die App selbst diese Werkzeuge aufrufen.
 */
public class MaestroAppToolMetaProvider implements MetaProvider {

    @Override
    public Map<String, Object> getMeta() {
        return Map.of(
                "ui", Map.of("visibility", List.of("model", "app")),
                "openai/widgetAccessible", true
        );
    }
}
