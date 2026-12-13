package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.context.MetaProvider;

import java.util.List;
import java.util.Map;

/**
 * Verknüpft das Startwerkzeug mit der Maestro-Oberfläche, unter dem neuen Schlüssel {@code ui.resourceUri} und dem
 * älteren {@code openai/outputTemplate}, das die ChatGPT-Apps für Handy und Tablet ebenfalls auswerten.
 */
public class MaestroToolMetaProvider implements MetaProvider {

    @Override
    public Map<String, Object> getMeta() {
        return Map.of(
                "ui", Map.of(
                        "resourceUri", MaestroApp.RESOURCE_URI,
                        "visibility", List.of("model", "app")
                ),
                "openai/outputTemplate", MaestroApp.RESOURCE_URI,
                "openai/widgetAccessible", Boolean.TRUE,
                "openai/toolInvocation/invoking", "Maestro wird geöffnet …",
                "openai/toolInvocation/invoked", "Maestro ist geöffnet."
        );
    }
}
