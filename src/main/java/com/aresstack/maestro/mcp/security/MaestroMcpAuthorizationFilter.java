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
            reject(response, result);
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

    private void reject(HttpServletResponse response, AuthenticationResult result) throws IOException {
        response.setStatus(result.statusCode());
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType("application/json");

        String challenge = result.responseHeaders().get("WWW-Authenticate");
        if (challenge == null || challenge.trim().isEmpty()) {
            challenge = "Bearer error=\"invalid_token\"";
        }
        if (resourceMetadataUrl != null && !resourceMetadataUrl.trim().isEmpty()) {
            challenge += ", resource_metadata=\"" + resourceMetadataUrl + "\"";
        }

        response.setHeader("WWW-Authenticate", challenge);
        response.getWriter().write("{\"error\":\"unauthorized\"}");
    }
}
