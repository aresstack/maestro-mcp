package com.aresstack.maestro.mcp.media;

import com.aresstack.maestro.server.api.AudioStreamController;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.util.Objects;

/**
 * Spielt einen Hörtext über eine signierte Adresse aus {@link MaestroAudioLinks} ab. Die Auslieferung mit
 * Byte-Bereichen übernimmt dieselbe Stelle wie in der REST-Schnittstelle.
 */
@RestController
public class MaestroAudioLinkController {

    private final MaestroAudioLinks links;
    private final AudioStreamController audio;

    public MaestroAudioLinkController(MaestroAudioLinks links, AudioStreamController audio) {
        this.links = Objects.requireNonNull(links, "links");
        this.audio = Objects.requireNonNull(audio, "audio");
    }

    @GetMapping(MaestroAudioLinks.PATH + "{token}")
    public ResponseEntity<StreamingResponseBody> play(
            @PathVariable String token,
            @RequestHeader(value = HttpHeaders.RANGE, required = false) String range) {

        MaestroAudioLinks.Link link = links.verify(token).orElseThrow(() -> new ResponseStatusException(
                HttpStatus.FORBIDDEN, "Die Adresse des Hörtexts ist ungültig oder abgelaufen."));
        return audio.stream(link.courseId(), link.lessonNumber(), link.audioTrackId(), range);
    }
}
