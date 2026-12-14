package com.aresstack.maestro.mcp.media;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * Liefert eine angebotene Datei unter ihrer zufälligen Adresse als Download aus.
 */
@RestController
public class MaestroDownloadController {

    private final MaestroDownloads downloads;

    public MaestroDownloadController(MaestroDownloads downloads) {
        this.downloads = Objects.requireNonNull(downloads, "downloads");
    }

    @GetMapping(MaestroDownloads.PATH + "{id}")
    public ResponseEntity<byte[]> download(@PathVariable String id) {
        MaestroDownloads.Download file = downloads.find(id).orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Diese Datei ist nicht mehr verfügbar. Bitte den Export neu anstoßen."));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(file.fileName(), StandardCharsets.UTF_8).build().toString())
                .contentType(MediaType.parseMediaType(file.mimeType() + ";charset=UTF-8"))
                .body(file.content());
    }
}
