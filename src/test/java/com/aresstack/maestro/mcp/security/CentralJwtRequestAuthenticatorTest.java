package com.aresstack.maestro.mcp.security;

import com.aresstack.anauthentia.jwt.JwtAccessTokenIssuer;
import com.aresstack.anauthentia.jwt.JwtAccessTokenValidator;
import com.aresstack.anauthentia.jwt.JwtKeyRing;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verify the same issuer, audience, signature, expiry and scope checks as Pyloros and Argos.
 */
class CentralJwtRequestAuthenticatorTest {

    private static final String ISSUER = "https://maestro.example.org";
    private static final String AUDIENCE = ISSUER + "/";
    private static final String REQUIRED_SCOPE = "maestro";

    private final JwtKeyRing keyRing = JwtKeyRing.generate("maestro-test");
    private final JwtAccessTokenIssuer tokenIssuer =
            new JwtAccessTokenIssuer(ISSUER, AUDIENCE, keyRing);
    private final CentralJwtRequestAuthenticator authenticator =
            new CentralJwtRequestAuthenticator(
                    new JwtAccessTokenValidator(ISSUER, AUDIENCE, keyRing.publicJwkSet()),
                    REQUIRED_SCOPE
            );

    @Test
    void acceptsAValidTokenWithTheMaestroScope() {
        Instant now = Instant.now();
        String token = tokenIssuer.generate(
                "chatgpt",
                REQUIRED_SCOPE,
                now,
                now.plus(Duration.ofMinutes(5))
        );

        AuthenticationResult result = authenticate("Bearer " + token);

        assertTrue(result.isAuthenticated());
        assertEquals("chatgpt", result.subject());
        assertTrue(result.hasScope(REQUIRED_SCOPE));
    }

    @Test
    void rejectsMissingMalformedExpiredAndWrongScopeTokens() {
        assertRejected(authenticate(null));
        assertRejected(authenticate("Basic credentials"));
        assertRejected(authenticate("Bearer not-a-jwt"));

        Instant now = Instant.now();
        String wrongScope = tokenIssuer.generate(
                "chatgpt",
                "mcp",
                now,
                now.plus(Duration.ofMinutes(5))
        );
        assertRejected(authenticate("Bearer " + wrongScope));

        Instant expiredAt = now.minus(Duration.ofHours(1));
        String expired = tokenIssuer.generate(
                "chatgpt",
                REQUIRED_SCOPE,
                expiredAt,
                expiredAt.plus(Duration.ofMinutes(5))
        );
        assertRejected(authenticate("Bearer " + expired));
    }

    @Test
    void rejectsTokensSignedByAnUntrustedKey() {
        JwtKeyRing foreignKeyRing = JwtKeyRing.generate("foreign-test");
        JwtAccessTokenIssuer foreignIssuer =
                new JwtAccessTokenIssuer(ISSUER, AUDIENCE, foreignKeyRing);

        Instant now = Instant.now();
        String foreignToken = foreignIssuer.generate(
                "chatgpt",
                REQUIRED_SCOPE,
                now,
                now.plus(Duration.ofMinutes(5))
        );

        assertRejected(authenticate("Bearer " + foreignToken));
    }

    @Test
    void rejectsFixedStaticTokenValues() {
        assertRejected(authenticate("Bearer some-fixed-access-token"));
    }

    private AuthenticationResult authenticate(String authorizationHeader) {
        Map<String, String> headers = new LinkedHashMap<String, String>();
        if (authorizationHeader != null) {
            headers.put("Authorization", authorizationHeader);
        }
        return authenticator.authenticate(new AuthenticationRequest("POST", "/", headers));
    }

    private static void assertRejected(AuthenticationResult result) {
        assertFalse(result.isAuthenticated());
        assertEquals(401, result.statusCode());
        assertTrue(result.responseHeaders().containsKey("WWW-Authenticate"));
        assertTrue(result.scopes().isEmpty());
    }
}
