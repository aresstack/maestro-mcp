package com.aresstack.maestro.mcp.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Protect MCP and REST requests while leaving health and OAuth discovery public.
 */
public final class MaestroMcpAuthorizationFilter extends OncePerRequestFilter {

    public static final String PRINCIPAL_ATTRIBUTE =
            MaestroMcpAuthorizationFilter.class.getName() + ".principal";

    private final RequestAuthenticator authenticator;
    private final String resourceMetadataUrl;

    public MaestroMcpAuthorizationFilter(RequestAuthenticator authenticator, String resourceMetadataUrl) {
        if (authenticator == null) {
            throw new IllegalArgumentException("authenticator must not be null");
        }
        this.authenticator = authenticator;
        this.resourceMetadataUrl = resourceMetadataUrl;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        AuthenticationResult result = authenticator.authenticate(toAuthenticationRequest(request));
        if (!result.isAuthenticated()) {
            reject(request, response, result);
            return;
        }

        request.setAttribute(PRINCIPAL_ATTRIBUTE, result.subject());
        filterChain.doFilter(request, response);
    }

    private AuthenticationRequest toAuthenticationRequest(HttpServletRequest request) {
        Map<String, String> headers = new LinkedHashMap<String, String>();
        Enumeration<String> names = request.getHeaderNames();
        while (names != null && names.hasMoreElements()) {
            String name = names.nextElement();
            headers.put(name, request.getHeader(name));
        }
        return new AuthenticationRequest(request.getMethod(), request.getRequestURI(), headers);
    }

    private void reject(HttpServletRequest request, HttpServletResponse response, AuthenticationResult result)
            throws IOException {
        response.setStatus(result.statusCode());
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(opensInBrowser(request) ? "text/html" : "application/json");

        String challenge = result.responseHeaders().get("WWW-Authenticate");
        if (challenge == null || challenge.trim().isEmpty()) {
            challenge = "Bearer error=\"invalid_token\"";
        }
        if (resourceMetadataUrl != null && !resourceMetadataUrl.trim().isEmpty()) {
            challenge += ", resource_metadata=\"" + resourceMetadataUrl + "\"";
        }

        response.setHeader("WWW-Authenticate", challenge);
        response.getWriter().write(opensInBrowser(request) ? BROWSER_PAGE : "{\"error\":\"unauthorized\"}");
    }

    /**
     * Die ChatGPT-Apps auf dem Handy öffnen beim Tippen auf den App-Titel diese Adresse im Browser. Statt einer
     * nackten Ablehnung erklärt dann eine Seite, dass Maestro in ChatGPT läuft; geschützt bleibt alles wie bisher.
     */
    private static boolean opensInBrowser(HttpServletRequest request) {
        String accept = request.getHeader("Accept");
        return "GET".equals(request.getMethod()) && accept != null && accept.contains("text/html")
                && request.getHeader("Authorization") == null;
    }

    private static final String BROWSER_PAGE = "<!DOCTYPE html><html lang=\"de\"><head><meta charset=\"UTF-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Maestro</title>"
            + "<style>body{margin:0;padding:32px 20px;font:16px/1.5 system-ui,sans-serif;background:#f6f4ef;"
            + "color:#1f2933}main{max-width:520px;margin:0 auto}h1{font-size:22px;margin:0 0 12px}"
            + "a{color:#9c4a1a}</style></head><body><main><h1>Maestro läuft in ChatGPT</h1>"
            + "<p>Diese Adresse ist die geschützte Verbindung zwischen ChatGPT und Maestro und lässt sich nicht "
            + "direkt im Browser öffnen.</p><p>Geh zurück in den Chat. Zum Vergrößern nutze dort den "
            + "Vollbild-Knopf in der Werkzeugleiste von Maestro.</p>"
            + "<p><a href=\"https://chatgpt.com/\">Zu ChatGPT</a></p></main></body></html>";
}
