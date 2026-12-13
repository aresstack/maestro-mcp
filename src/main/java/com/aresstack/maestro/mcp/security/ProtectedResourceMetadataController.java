package com.aresstack.maestro.mcp.security;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Publish RFC 9728 metadata for clients discovering the protected MCP resource.
 */
@RestController
public class ProtectedResourceMetadataController {

    private final SecurityModule securityModule;

    public ProtectedResourceMetadataController(SecurityModule securityModule) {
        this.securityModule = securityModule;
    }

    @GetMapping(
            value = "/.well-known/oauth-protected-resource",
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ResponseEntity<Map<String, Object>> getProtectedResourceMetadata() {
        Map<String, Object> metadata = securityModule.protectedResourceMetadata();
        if (metadata.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(metadata);
    }
}
