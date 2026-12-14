package com.aresstack.maestro.mcp.media;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Dateien, die die KI dem Lernenden zum Herunterladen anbietet, etwa ein Anki-Export. Jede Datei bekommt eine
 * zufällige, nicht erratbare Adresse, die einige Stunden gilt; danach ist sie vergessen.
 */
@Component
public class MaestroDownloads {

    static final long LIFETIME_MILLIS = 4 * 60 * 60 * 1000L;
    static final String PATH = "/media/download/";
    private static final int MAX_FILES = 50;

    private final String baseUrl;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Download> files = new ConcurrentHashMap<String, Download>();

    @Autowired
    public MaestroDownloads(
            @Value("${public.origin:}") String publicOrigin,
            @Value("${server.port:8086}") int port) {
        this(publicOrigin == null || publicOrigin.trim().isEmpty()
                ? "http://127.0.0.1:" + port : publicOrigin.trim(), Clock.systemUTC());
    }

    MaestroDownloads(String baseUrl, Clock clock) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /**
     * Legt eine Textdatei (UTF-8) ab und liefert ihre Adresse.
     */
    public String offer(String fileName, String mimeType, String text) {
        long now = clock.millis();
        files.values().removeIf(file -> file.expires < now);
        if (files.size() >= MAX_FILES) {
            files.entrySet().stream().min((one, other) -> Long.compare(one.getValue().expires, other.getValue().expires))
                    .ifPresent(oldest -> files.remove(oldest.getKey()));
        }
        byte[] token = new byte[24];
        random.nextBytes(token);
        String id = Base64.getUrlEncoder().withoutPadding().encodeToString(token);
        files.put(id, new Download(fileName, mimeType, text.getBytes(StandardCharsets.UTF_8), now + LIFETIME_MILLIS));
        return baseUrl + PATH + id;
    }

    public Optional<Download> find(String id) {
        Download file = id == null ? null : files.get(id);
        if (file == null || file.expires < clock.millis()) {
            return Optional.empty();
        }
        return Optional.of(file);
    }

    /** Eine angebotene Datei. */
    public static final class Download {
        private final String fileName;
        private final String mimeType;
        private final byte[] content;
        private final long expires;

        Download(String fileName, String mimeType, byte[] content, long expires) {
            this.fileName = fileName;
            this.mimeType = mimeType;
            this.content = content;
            this.expires = expires;
        }

        public String fileName() {
            return fileName;
        }

        public String mimeType() {
            return mimeType;
        }

        public byte[] content() {
            return content.clone();
        }
    }
}
