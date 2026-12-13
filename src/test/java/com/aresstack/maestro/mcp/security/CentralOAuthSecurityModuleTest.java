package com.aresstack.maestro.mcp.security;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verify the RFC 9728 metadata published for the central AresStack resource server.
 */
class CentralOAuthSecurityModuleTest {

    private static final String ORIGIN = "https://maestro.example.org";

    @Test
    void publishesThePerSiteResourceIdentityAndRequiredScope() {
        CentralOAuthSecurityModule module =
                new CentralOAuthSecurityModule(ORIGIN, ORIGIN, "maestro");

        Map<String, Object> metadata = module.protectedResourceMetadata();

        assertEquals(ORIGIN + "/", metadata.get("resource"));
        assertEquals(Arrays.asList(ORIGIN), metadata.get("authorization_servers"));
        assertEquals(Arrays.asList("maestro"), metadata.get("scopes_supported"));
        assertEquals(Arrays.asList("header"), metadata.get("bearer_methods_supported"));
        assertEquals(
                ORIGIN + "/.well-known/oauth-protected-resource",
                module.resourceMetadataUrl()
        );
    }

    @Test
    void requiresHttpsOriginsAndOneExplicitResourceScope() {
        assertThrows(IllegalArgumentException.class,
                () -> new CentralOAuthSecurityModule("http://maestro.example.org", ORIGIN, "maestro"));
        assertThrows(IllegalArgumentException.class,
                () -> new CentralOAuthSecurityModule(ORIGIN, "https://issuer.example.org/path", "maestro"));
        assertThrows(IllegalArgumentException.class,
                () -> new CentralOAuthSecurityModule(ORIGIN, ORIGIN, "maestro write"));
        assertThrows(IllegalArgumentException.class,
                () -> new CentralOAuthSecurityModule(ORIGIN, ORIGIN, ""));
    }

    @Test
    void explicitNoSecurityModeDoesNotPublishOAuthMetadata() {
        SecurityModule module = new NoSecurityModule();

        assertTrue(module.protectedResourceMetadata().isEmpty());
        assertEquals(null, module.resourceMetadataUrl());
    }
}
