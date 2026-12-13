package com.aresstack.maestro.mcp.security;

import com.aresstack.anauthentia.jwt.JwtAccessTokenValidator;

import java.net.MalformedURLException;
import java.net.URI;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Validate AresStack central OAuth tokens without running a local authorization server.
 */
public final class CentralOAuthSecurityModule implements SecurityModule {

    private final RequestAuthenticator authenticator;
    private final Map<String, Object> protectedResourceMetadata;
    private final String resourceMetadataUrl;

    public CentralOAuthSecurityModule(String publicOrigin,
                                      String centralOauthIssuer,
                                      String requiredScope) {
        String normalizedPublicOrigin = requireHttpsOrigin("PUBLIC_ORIGIN", publicOrigin);
        String normalizedIssuer = requireHttpsOrigin("CENTRAL_OAUTH_ISSUER", centralOauthIssuer);
        String normalizedScope = normalizeRequiredScope(requiredScope);

        this.authenticator = new CentralJwtRequestAuthenticator(
                createValidator(normalizedIssuer),
                normalizedScope
        );
        this.protectedResourceMetadata = createProtectedResourceMetadata(
                normalizedPublicOrigin,
                normalizedIssuer,
                normalizedScope
        );
        this.resourceMetadataUrl = normalizedPublicOrigin + "/.well-known/oauth-protected-resource";
    }

    @Override
    public RequestAuthenticator authenticator() {
        return authenticator;
    }

    @Override
    public Map<String, Object> protectedResourceMetadata() {
        return protectedResourceMetadata;
    }

    @Override
    public String resourceMetadataUrl() {
        return resourceMetadataUrl;
    }

    private static JwtAccessTokenValidator createValidator(String issuer) {
        try {
            URI jwksUri = URI.create(issuer + "/.well-known/jwks.json");
            return JwtAccessTokenValidator.forRemoteJwks(
                    issuer,
                    issuer + "/",
                    jwksUri.toURL()
            );
        } catch (MalformedURLException | IllegalArgumentException invalidIssuer) {
            throw new IllegalArgumentException(
                    "Invalid CENTRAL_OAUTH_ISSUER: " + issuer,
                    invalidIssuer
            );
        }
    }

    private static Map<String, Object> createProtectedResourceMetadata(
            String publicOrigin,
            String issuer,
            String requiredScope) {
        Map<String, Object> metadata = new LinkedHashMap<String, Object>();

        // AresStack issues per-site tokens with the public site origin as audience.
        metadata.put("resource", publicOrigin + "/");
        metadata.put("authorization_servers", Collections.singletonList(issuer));
        metadata.put("scopes_supported", Collections.singletonList(requiredScope));
        metadata.put("bearer_methods_supported", Collections.singletonList("header"));

        return Collections.unmodifiableMap(metadata);
    }

    private static String requireHttpsOrigin(String name, String value) {
        String origin = normalizeOrigin(value);
        if (origin.isEmpty()) {
            throw new IllegalArgumentException(name + " is required with SECURITY_MODE=central-oauth.");
        }

        try {
            URI uri = URI.create(origin);
            if (!"https".equalsIgnoreCase(uri.getScheme())
                    || uri.getHost() == null
                    || uri.getHost().trim().isEmpty()
                    || uri.getUserInfo() != null
                    || uri.getQuery() != null
                    || uri.getFragment() != null
                    || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())) {
                throw new IllegalArgumentException(name + " must be an HTTPS origin, not a path: " + origin);
            }
            return origin;
        } catch (IllegalArgumentException invalidOrigin) {
            throw new IllegalArgumentException("Invalid " + name + ": " + origin, invalidOrigin);
        }
    }

    private static String normalizeOrigin(String value) {
        String origin = value == null ? "" : value.trim();
        while (origin.endsWith("/")) {
            origin = origin.substring(0, origin.length() - 1);
        }
        return origin;
    }

    private static String normalizeRequiredScope(String value) {
        String scope = value == null ? "" : value.trim();
        if (scope.isEmpty() || scope.matches(".*\\s+.*")) {
            throw new IllegalArgumentException("REQUIRED_SCOPE must be one nonblank OAuth scope.");
        }
        return scope;
    }
}
