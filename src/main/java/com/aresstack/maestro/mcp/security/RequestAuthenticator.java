package com.aresstack.maestro.mcp.security;

/**
 * Authenticate an incoming request without depending on the HTTP framework.
 */
public interface RequestAuthenticator {

    AuthenticationResult authenticate(AuthenticationRequest request);
}
