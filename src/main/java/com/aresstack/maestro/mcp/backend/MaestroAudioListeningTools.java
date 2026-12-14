package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.application.LearningIdentityProvider;
import com.aresstack.maestro.application.MaestroLearningFacade;
import com.aresstack.maestro.application.audio.AudioStream;
import com.aresstack.maestro.application.audio.AudioStreamSource;
import com.aresstack.maestro.application.workbook.MaestroWorkbookFacade;
import com.aresstack.maestro.domain.course.AudioTrack;
import com.aresstack.maestro.domain.course.AudioTranscript;
import com.aresstack.maestro.mcp.app.MaestroAppOnlyToolMetaProvider;
import com.aresstack.maestro.mcp.app.MaestroAppToolMetaProvider;
import io.modelcontextprotocol.spec.McpSchema;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Hörtexte als Audio an ChatGPT geben: als Werkzeugergebnis für die KI und als Daten für die App, die sie einer
 * Nachricht an den Chat anhängt. Ob ChatGPT Audio aus einer App oder einem Werkzeug tatsächlich anhört, ist nicht
 * dokumentiert; diese Werkzeuge machen es prüfbar.
 */
@Service
public class MaestroAudioListeningTools {

    /** Größere Hörtexte übergibt Maestro nicht; ChatGPT reicht so große Werkzeugantworten nicht zuverlässig durch. */
    private static final int MAX_BYTES = 8 * 1024 * 1024;

    private final MaestroWorkbookFacade workbook;
    private final MaestroLearningFacade learning;
    private final AudioStreamSource audio;
    private final LearningIdentityProvider identityProvider;
    private final ObjectMapper objectMapper;

    public MaestroAudioListeningTools(
            MaestroWorkbookFacade workbook,
            MaestroLearningFacade learning,
            AudioStreamSource audio,
            LearningIdentityProvider identityProvider,
            ObjectMapper objectMapper) {

        this.workbook = Objects.requireNonNull(workbook, "workbook");
        this.learning = Objects.requireNonNull(learning, "learning");
        this.audio = Objects.requireNonNull(audio, "audio");
        this.identityProvider = Objects.requireNonNull(identityProvider, "identityProvider");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_listen_audio",
            title = "Hörtext anhören",
            description = "Return an audio track of a book page as audio content so you can listen to it, e.g. to "
                    + "transcribe what is said, explain it or check the learner's answers to a listening exercise. "
                    + "Only describe what you actually hear in the audio; if you receive no audio, say so instead of "
                    + "guessing.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public McpSchema.CallToolResult listen(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "PDF page number the track belongs to.") int pdfPageNumber,
            @McpToolParam(required = false, description = "Track title as printed next to the exercise, e.g. "
                    + "\"Track 1\" or just \"1\"; omit for the first track of the page.") String track) {

        List<AudioTrack> tracks = workbook.openPage(identityProvider.currentIdentity(), courseId, pdfPageNumber)
                .audioTracks();
        AudioTrack chosen = choose(tracks, track);
        byte[] bytes = read(chosen);
        String type = mimeType(chosen);
        return McpSchema.CallToolResult.builder()
                .addTextContent("Hörtext „" + chosen.title() + "“ von PDF-Seite " + pdfPageNumber + " ("
                        + bytes.length / 1024 + " KB, " + type + ").")
                .addContent(new McpSchema.AudioContent(null, Base64.getEncoder().encodeToString(bytes), type))
                .build();
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_audio_data",
            title = "Hörtext-Daten für die App",
            description = "Nur für die Maestro-App: ein Hörtext als Base64, um ihn einer Nachricht an ChatGPT "
                    + "anzuhängen.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String audioData(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "Lektionsnummer.") int lessonNumber,
            @McpToolParam(description = "Kennung des Hörtexts.") String audioTrackId) {

        AudioTrack chosen = learning.findAudioTrack(courseId, lessonNumber, audioTrackId)
                .orElseThrow(() -> new IllegalArgumentException("Unbekannter Hörtext: " + audioTrackId));
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("title", chosen.title());
        result.put("mimeType", mimeType(chosen));
        result.put("data", Base64.getEncoder().encodeToString(read(chosen)));
        return toJson(result);
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_audio_transcript",
            title = "Hörtext-Abschrift",
            description = "Return the machine transcript (Whisper, made locally) of an audio track of a book page, "
                    + "with start and end time of every section. Use it to explain the listening text or to check "
                    + "the learner's answers to a listening exercise. The transcript is made automatically and can "
                    + "contain recognition errors; say so when it matters. If no transcript exists yet, say so "
                    + "instead of guessing what is said.",
            metaProvider = MaestroAppToolMetaProvider.class
    )
    public String transcript(
            @McpToolParam(description = "Course identifier.") String courseId,
            @McpToolParam(description = "PDF page number the track belongs to.") int pdfPageNumber,
            @McpToolParam(required = false, description = "Track title as printed next to the exercise, e.g. "
                    + "\"Track 1\" or just \"1\"; omit for the first track of the page.") String track) {

        List<AudioTrack> tracks = workbook.openPage(identityProvider.currentIdentity(), courseId, pdfPageNumber)
                .audioTracks();
        AudioTrack chosen = choose(tracks, track);
        Optional<AudioTranscript> transcript = learning.findTranscript(courseId, chosen);
        if (!transcript.isPresent()) {
            return "Für „" + chosen.title() + "“ von PDF-Seite " + pdfPageNumber
                    + " gibt es noch keine Abschrift.";
        }
        StringBuilder text = new StringBuilder();
        text.append("Maschinelle Abschrift von „").append(chosen.title()).append("“ (PDF-Seite ")
                .append(pdfPageNumber).append(", Modell ").append(transcript.get().model())
                .append("; kann Erkennungsfehler enthalten):\n");
        for (AudioTranscript.Segment segment : transcript.get().segments()) {
            text.append('[').append(time(segment.startMillis())).append('–').append(time(segment.endMillis()))
                    .append("] ").append(segment.text()).append('\n');
        }
        return text.toString();
    }

    @McpTool(
            annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false),
            name = "maestro_app_audio_transcript",
            title = "Hörtext-Abschrift für die App",
            description = "Nur für die Maestro-App: die Abschrift eines Hörtexts mit Zeitmarken für die "
                    + "mitlaufende Hervorhebung.",
            metaProvider = MaestroAppOnlyToolMetaProvider.class
    )
    public String appTranscript(
            @McpToolParam(description = "Kurs-ID.") String courseId,
            @McpToolParam(description = "Lektionsnummer.") int lessonNumber,
            @McpToolParam(description = "Kennung des Hörtexts.") String audioTrackId) {

        Optional<AudioTranscript> transcript = learning.findTranscript(courseId, lessonNumber, audioTrackId);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("available", transcript.isPresent());
        if (transcript.isPresent()) {
            result.put("model", transcript.get().model());
            List<Map<String, Object>> segments = new ArrayList<Map<String, Object>>();
            for (AudioTranscript.Segment segment : transcript.get().segments()) {
                Map<String, Object> item = new LinkedHashMap<String, Object>();
                item.put("startMillis", segment.startMillis());
                item.put("endMillis", segment.endMillis());
                item.put("text", segment.text());
                segments.add(item);
            }
            result.put("segments", segments);
        }
        return toJson(result);
    }

    private static String time(long millis) {
        long seconds = millis / 1000;
        return String.format(Locale.ROOT, "%d:%02d.%d", seconds / 60, seconds % 60, millis % 1000 / 100);
    }

    private static AudioTrack choose(List<AudioTrack> tracks, String wanted) {
        if (tracks.isEmpty()) {
            throw new IllegalArgumentException("Auf dieser Seite gibt es keinen Hörtext.");
        }
        if (wanted == null || wanted.trim().isEmpty()) {
            return tracks.get(0);
        }
        String key = wanted.trim().toLowerCase(Locale.ROOT).replace("track", "").trim();
        List<String> titles = new ArrayList<String>();
        for (AudioTrack track : tracks) {
            String title = track.title().toLowerCase(Locale.ROOT);
            if (title.equals(wanted.trim().toLowerCase(Locale.ROOT)) || title.replace("track", "").trim().equals(key)) {
                return track;
            }
            titles.add(track.title());
        }
        throw new IllegalArgumentException("Den Hörtext " + wanted + " gibt es auf dieser Seite nicht; vorhanden: "
                + String.join(", ", titles) + ".");
    }

    private byte[] read(AudioTrack track) {
        try (AudioStream stream = audio.open(track, null); InputStream content = stream.content()) {
            byte[] bytes = content.readNBytes(MAX_BYTES + 1);
            if (bytes.length > MAX_BYTES) {
                throw new IllegalArgumentException("Der Hörtext ist für die Übergabe an ChatGPT zu groß.");
            }
            return bytes;
        } catch (IOException exception) {
            throw new UncheckedIOException("Der Hörtext konnte nicht gelesen werden.", exception);
        }
    }

    private static String mimeType(AudioTrack track) {
        return track.assetPath().toLowerCase(Locale.ROOT).endsWith(".wav") ? "audio/wav" : "audio/mpeg";
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException exception) {
            throw new IllegalStateException("Die Maestro-Antwort konnte nicht umgewandelt werden.", exception);
        }
    }
}
