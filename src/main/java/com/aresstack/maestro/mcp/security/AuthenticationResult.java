package com.aresstack.maestro.mcp.security;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * Carry the authentication decision and the scopes granted to the caller.
 */
public final class AuthenticationResult {

    private final boolean authenticated;
    private final String subject;
    private final int statusCode;
    private final String errorCode;
    private final Map<String, String> responseHeaders;
    private final Set<String> scopes;

    private AuthenticationResult(boolean authenticated,
                                 String subject,
                                 int statusCode,
                                 String errorCode,
                                 Map<String, String> responseHeaders,
                                 Set<String> scopes) {
        this.authenticated = authenticated;
        this.subject = subject == null ? "" : subject;
        this.statusCode = statusCode;
        this.errorCode = errorCode == null ? "" : errorCode;
        this.responseHeaders = copyHeaders(responseHeaders);
        this.scopes = copyScopes(scopes);
    }

    public static AuthenticationResult authenticated(String subject) {
        return authenticated(subject, Collections.<String>emptySet());
    }

    public static AuthenticationResult authenticated(String subject, Set<String> scopes) {
        return new AuthenticationResult(true, subject, 200, "", Collections.<String, String>emptyMap(), scopes);
    }

    public static AuthenticationResult rejected(int statusCode,
                                                 String errorCode,
                                                 Map<String, String> responseHeaders) {
        return new AuthenticationResult(false, "", statusCode, errorCode, responseHeaders,
                Collections.<String>emptySet());
    }

    public boolean isAuthenticated() {
        return authenticated;
    }

    public String subject() {
        return subject;
    }

    public int statusCode() {
        return statusCode;
    }

    public String errorCode() {
        return errorCode;
    }

    public Map<String, String> responseHeaders() {
        return responseHeaders;
    }

    public Set<String> scopes() {
        return scopes;
    }

    public boolean hasScope(String requiredScope) {
        return requiredScope == null || requiredScope.trim().isEmpty() || scopes.contains(requiredScope);
    }

    private static Map<String, String> copyHeaders(Map<String, String> source) {
        if (source == null || source.isEmpty()) {
            return Collections.emptyMap();
        }
        return Collections.unmodifiableMap(new LinkedHashMap<String, String>(source));
    }

    private static Set<String> copyScopes(Set<String> source) {
        if (source == null || source.isEmpty()) {
            return Collections.emptySet();
        }
        return Collections.unmodifiableSet(new LinkedHashSet<String>(source));
    }
}
