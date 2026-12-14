package com.aresstack.maestro.mcp.media;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.Objects;
import java.util.Optional;

/**
 * Signierte, kurzlebige Adressen für Hörtexte. Die Oberfläche in ChatGPT darf Audio nur von freigegebenen
 * https-Adressen abspielen und kann dabei keine Anmeldung mitschicken; die Signatur ersetzt sie für genau einen
 * Hörtext und eine begrenzte Zeit. Der Schlüssel entsteht bei jedem Start neu, alte Adressen verfallen damit.
 */
@Service
public class MaestroAudioLinks {

    /** So lange gilt eine Adresse; genug für eine Übungseinheit, ohne dauerhaft offen zu sein. */
    static final long LIFETIME_MILLIS = 4 * 60 * 60 * 1000L;
    static final String PATH = "/media/audio/";

    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();

    private final byte[] key;
    private final String baseUrl;
    private final Clock clock;

    @Autowired
    public MaestroAudioLinks(
            @Value("${public.origin:}") String publicOrigin,
            @Value("${server.port:8086}") int port) {
        this(randomKey(), publicOrigin == null || publicOrigin.trim().isEmpty()
                ? "http://127.0.0.1:" + port : publicOrigin.trim(), Clock.systemUTC());
    }

    MaestroAudioLinks(byte[] key, String baseUrl, Clock clock) {
        this.key = Objects.requireNonNull(key, "key").clone();
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** Die abspielbare Adresse eines Hörtexts. */
    public String create(String courseId, int lessonNumber, String audioTrackId) {
        long expires = clock.millis() + LIFETIME_MILLIS;
        String payload = courseId + "|" + lessonNumber + "|" + audioTrackId + "|" + expires;
        String token = ENCODER.encodeToString(payload.getBytes(StandardCharsets.UTF_8)) + "." + sign(payload);
        return baseUrl + PATH + token;
    }

    /** Prüft Signatur und Ablauf; liefert den Hörtext nur für gültige, nicht verfallene Adressen. */
    public Optional<Link> verify(String token) {
        int dot = token == null ? -1 : token.indexOf('.');
        if (dot <= 0) {
            return Optional.empty();
        }
        String payload;
        try {
            payload = new String(DECODER.decode(token.substring(0, dot)), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
        byte[] expected = sign(payload).getBytes(StandardCharsets.US_ASCII);
        byte[] given = token.substring(dot + 1).getBytes(StandardCharsets.US_ASCII);
        if (!MessageDigest.isEqual(expected, given)) {
            return Optional.empty();
        }
        String[] parts = payload.split("\\|", -1);
        if (parts.length != 4) {
            return Optional.empty();
        }
        try {
            if (Long.parseLong(parts[3]) < clock.millis()) {
                return Optional.empty();
            }
            return Optional.of(new Link(parts[0], Integer.parseInt(parts[1]), parts[2]));
        } catch (NumberFormatException exception) {
            return Optional.empty();
        }
    }

    private String sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return ENCODER.encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("HmacSHA256 ist nicht verfügbar.", exception);
        }
    }

    private static byte[] randomKey() {
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        return key;
    }

    /** Ein freigegebener Hörtext. */
    public record Link(String courseId, int lessonNumber, String audioTrackId) {
    }
}
