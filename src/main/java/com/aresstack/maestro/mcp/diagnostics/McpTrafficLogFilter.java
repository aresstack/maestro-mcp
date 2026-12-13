package com.aresstack.maestro.mcp.diagnostics;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Schreibt jede Anfrage an den MCP-Endpunkt knapp ins Protokoll: Art der Anfrage, Werkzeug oder Oberfläche,
 * Antwortcode und Dauer. So lässt sich nachvollziehen, ob ein ChatGPT-Gerät die Oberfläche überhaupt anfordert.
 * Inhalte, Antworten und Anmeldedaten werden nicht protokolliert.
 */
public class McpTrafficLogFilter extends OncePerRequestFilter {

    private static final Logger LOGGER = LoggerFactory.getLogger("MCP-Verkehr");
    private static final Pattern METHOD = Pattern.compile("\"method\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern NAME = Pattern.compile("\"name\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern URI = Pattern.compile("\"uri\"\\s*:\\s*\"([^\"]+)\"");
    private static final int MAX_BODY = 1 << 20;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {

        if (!"POST".equals(request.getMethod())) {
            chain.doFilter(request, response);
            LOGGER.info("{} {} -> {}", request.getMethod(), request.getRequestURI(), response.getStatus());
            return;
        }
        byte[] body = request.getInputStream().readNBytes(MAX_BODY);
        long start = System.nanoTime();
        try {
            chain.doFilter(new CachedBodyRequest(request, body), response);
        } finally {
            String text = new String(body, StandardCharsets.UTF_8);
            String method = first(METHOD, text);
            String target = "tools/call".equals(method) ? first(NAME, text)
                    : "resources/read".equals(method) ? first(URI, text) : "";
            String session = request.getHeader("Mcp-Session-Id");
            LOGGER.info("{} {} -> {} in {} ms (Sitzung {}, Client {})",
                    method.isEmpty() ? "POST" : method, target, response.getStatus(),
                    (System.nanoTime() - start) / 1_000_000,
                    session == null ? "-" : session.substring(0, Math.min(8, session.length())),
                    request.getHeader("User-Agent"));
        }
    }

    private static String first(Pattern pattern, String text) {
        Matcher matcher = pattern.matcher(text);
        return matcher.find() ? matcher.group(1) : "";
    }

    /**
     * Gibt den bereits gelesenen Inhalt an die nachfolgenden Filter und den MCP-Server weiter.
     */
    private static final class CachedBodyRequest extends HttpServletRequestWrapper {

        private final byte[] body;

        private CachedBodyRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            final ByteArrayInputStream input = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public int read() {
                    return input.read();
                }

                @Override
                public int read(byte[] buffer, int offset, int length) {
                    return input.read(buffer, offset, length);
                }

                @Override
                public boolean isFinished() {
                    return input.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener listener) {
                    throw new UnsupportedOperationException("Asynchrones Lesen wird nicht unterstützt.");
                }
            };
        }

        @Override
        public BufferedReader getReader() {
            return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
        }

        @Override
        public int getContentLength() {
            return body.length;
        }

        @Override
        public long getContentLengthLong() {
            return body.length;
        }
    }
}
