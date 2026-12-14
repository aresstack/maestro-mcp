package com.aresstack.maestro.mcp.media;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Die signierten Adressen der Hörtexte.
 */
class MaestroAudioLinksTest {

    private static final byte[] KEY = new byte[32];

    @Test
    void aFreshLinkUnlocksExactlyItsTrack() {
        MaestroAudioLinks links = links(1_000);
        String url = links.create("impresiones-a1", 1, "track-13");

        assertTrue(url.startsWith("https://maestro.example.org/media/audio/"));
        MaestroAudioLinks.Link link = links.verify(token(url)).orElseThrow();
        assertEquals(new MaestroAudioLinks.Link("impresiones-a1", 1, "track-13"), link);
    }

    @Test
    void aTamperedLinkIsRejected() {
        MaestroAudioLinks links = links(1_000);
        String token = token(links.create("impresiones-a1", 1, "track-13"));
        String other = token(links.create("impresiones-a1", 1, "track-14"));

        // Inhalt des einen mit der Signatur des anderen.
        String forged = token.substring(0, token.indexOf('.')) + other.substring(other.indexOf('.'));
        assertFalse(links.verify(forged).isPresent());
        assertFalse(links.verify("kaputt").isPresent());
    }

    @Test
    void anExpiredLinkIsRejected() {
        String token = token(links(1_000).create("impresiones-a1", 1, "track-13"));

        assertFalse(links(1_000 + MaestroAudioLinks.LIFETIME_MILLIS + 1).verify(token).isPresent());
    }

    private static MaestroAudioLinks links(long now) {
        return new MaestroAudioLinks(KEY, "https://maestro.example.org/",
                Clock.fixed(Instant.ofEpochMilli(now), ZoneOffset.UTC));
    }

    private static String token(String url) {
        return url.substring(url.lastIndexOf('/') + 1);
    }
}
