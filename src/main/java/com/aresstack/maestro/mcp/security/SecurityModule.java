package com.aresstack.maestro.mcp.security;

import java.util.Map;

/**
 * Group one authentication strategy with its public resource metadata.
 */
public interface SecurityModule {

    RequestAuthenticator authenticator();

    Map<String, Object> protectedResourceMetadata();

    String resourceMetadataUrl();
}
