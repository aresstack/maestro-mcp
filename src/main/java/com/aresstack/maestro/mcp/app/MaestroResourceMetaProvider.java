package com.aresstack.maestro.mcp.app;

import org.springframework.ai.mcp.annotation.context.MetaProvider;

import java.util.List;
import java.util.Map;

/**
 * Darstellungs- und Sicherheitsangaben der Maestro-Oberfläche: Rahmen, Sicherheitsregeln (CSP) und Herkunft.
 * Die Oberfläche lädt nichts von außen (alles ist eingebettet, Seitenbilder kommen als Daten über die Werkzeuge),
 * deshalb sind die Domainlisten leer. Die Angaben stehen zusätzlich unter den älteren OpenAI-Schlüsseln, weil
 * nicht jede ChatGPT-Oberfläche die neuen kennt.
 */
public class MaestroResourceMetaProvider implements MetaProvider {

    static final String DOMAIN = "https://maestro.aresstack.de";

    @Override
    public Map<String, Object> getMeta() {
        return Map.of(
                "ui", Map.of(
                        "prefersBorder", Boolean.TRUE,
                        "domain", DOMAIN,
                        "csp", Map.of(
                                "connectDomains", List.of(),
                                "resourceDomains", List.of()
                        )
                ),
                // Ohne diese Angabe bieten die ChatGPT-Apps auf dem Handy kein Vollbild an.
                "openai/ui", Map.of("availableDisplayModes", List.of("inline", "fullscreen")),
                "openai/widgetPrefersBorder", Boolean.TRUE,
                "openai/widgetDomain", DOMAIN,
                "openai/widgetCSP", Map.of(
                        "connect_domains", List.of(),
                        "resource_domains", List.of()
                ),
                "openai/widgetDescription", "Maestro: interaktives Spanischbuch mit Lücken zum Ausfüllen, "
                        + "Markierungen, Vokabeltrainer und Lehrer."
        );
    }
}
