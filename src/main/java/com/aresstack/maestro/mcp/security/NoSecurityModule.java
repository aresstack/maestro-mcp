package com.aresstack.maestro.mcp.security;

import java.util.Collections;
import java.util.Map;

/**
 * Provide the explicit local-development mode without publishing OAuth metadata.
 */
public final class NoSecurityModule implements SecurityModule {

    private final RequestAuthenticator authenticator = new AllowAllRequestAuthenticator();

    @Override
    public RequestAuthenticator authenticator() {
        return authenticator;
    }

    @Override
    public Map<String, Object> protectedResourceMetadata() {
        return Collections.emptyMap();
    }

    @Override
    public String resourceMetadataUrl() {
        return null;
    }
}
