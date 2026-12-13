package com.aresstack.maestro.mcp.security;

import java.util.Collections;

/**
 * Allow requests only when the operator explicitly selects SECURITY_MODE=none.
 */
public final class AllowAllRequestAuthenticator implements RequestAuthenticator {

    @Override
    public AuthenticationResult authenticate(AuthenticationRequest request) {
        return AuthenticationResult.authenticated("anonymous", Collections.<String>emptySet());
    }
}
