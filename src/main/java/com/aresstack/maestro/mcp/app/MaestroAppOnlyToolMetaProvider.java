package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.context.MetaProvider;

import java.util.List;
import java.util.Map;

/**
 * Kennzeichnet Werkzeuge, die nur die eingebettete Maestro-App aufruft (Seitenbilder, Markierungen speichern);
 * ChatGPT selbst bekommt sie nicht angeboten.
 */
public class MaestroAppOnlyToolMetaProvider implements MetaProvider {

    @Override
    public Map<String, Object> getMeta() {
        return Map.of(
                "ui", Map.of("visibility", List.of("app")),
                "openai/widgetAccessible", true
        );
    }
}
