package com.aresstack.maestro.mcp.security;

import com.aresstack.anauthentia.jwt.JwtAccessToken;
import com.aresstack.anauthentia.jwt.JwtAccessTokenValidator;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Validate centrally issued AresStack access tokens and require Maestro's own scope.
 */
public final class CentralJwtRequestAuthenticator implements RequestAuthenticator {

    private static final String BEARER_PREFIX = "Bearer ";
    private static final String WWW_AUTHENTICATE_INVALID_TOKEN =
            "Bearer error=\"invalid_token\", error_description=\"The access token is invalid or expired\"";

    private final JwtAccessTokenValidator validator;
    private final String requiredScope;

    public CentralJwtRequestAuthenticator(JwtAccessTokenValidator validator, String requiredScope) {
        if (validator == null) {
            throw new IllegalArgumentException("validator must not be null");
        }
        this.validator = validator;
        this.requiredScope = normalizeRequiredScope(requiredScope);
    }

    @Override
    public AuthenticationResult authenticate(AuthenticationRequest request) {
        String authorization = request.header("Authorization");
        if (authorization == null || !authorization.startsWith(BEARER_PREFIX)) {
            return rejected("missing_token");
        }

        String token = authorization.substring(BEARER_PREFIX.length()).trim();
        Optional<JwtAccessToken> validated = validator.validate(token);
        if (!validated.isPresent() || !validated.get().hasScope(requiredScope)) {
            return rejected("invalid_token");
        }

        JwtAccessToken accessToken = validated.get();
        return AuthenticationResult.authenticated(accessToken.getClientId(), accessToken.getScopes());
    }

    private AuthenticationResult rejected(String errorCode) {
        Map<String, String> headers = new LinkedHashMap<String, String>();
        headers.put("WWW-Authenticate", WWW_AUTHENTICATE_INVALID_TOKEN);
        return AuthenticationResult.rejected(401, errorCode, headers);
    }

    private static String normalizeRequiredScope(String value) {
        String scope = value == null ? "" : value.trim();
        if (scope.isEmpty() || scope.matches(".*\\s+.*")) {
            throw new IllegalArgumentException("REQUIRED_SCOPE must be one nonblank OAuth scope.");
        }
        return scope;
    }
}
