package com.aresstack.maestro.mcp.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Collections;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verify the servlet adapter protects MCP and REST requests.
 */
class MaestroMcpAuthorizationFilterTest {

    private static final String RESOURCE_METADATA_URL =
            "https://maestro.example.org/.well-known/oauth-protected-resource";

    @Test
    void rejectsUnauthenticatedMcpRequestsWithResourceMetadataDiscovery() throws Exception {
        MaestroMcpAuthorizationFilter filter = new MaestroMcpAuthorizationFilter(
                rejectingAuthenticator(),
                RESOURCE_METADATA_URL
        );

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(401, response.getStatus());
        assertTrue(response.getHeader("WWW-Authenticate").contains(RESOURCE_METADATA_URL));
        assertTrue(response.getContentAsString().contains("unauthorized"));
        assertNull(chain.getRequest());
    }

    @Test
    void rejectsUnauthenticatedRestRequestsWithTheSameCentralAuthorization() throws Exception {
        MaestroMcpAuthorizationFilter filter = new MaestroMcpAuthorizationFilter(
                rejectingAuthenticator(),
                RESOURCE_METADATA_URL
        );

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/courses");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(401, response.getStatus());
        assertTrue(response.getHeader("WWW-Authenticate").contains(RESOURCE_METADATA_URL));
        assertNull(chain.getRequest());
    }

    @Test
    void explainsToABrowserThatMaestroRunsInChatGptWithoutOpeningAnything() throws Exception {
        MaestroMcpAuthorizationFilter filter = new MaestroMcpAuthorizationFilter(
                rejectingAuthenticator(),
                RESOURCE_METADATA_URL
        );

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/");
        request.addHeader("Accept", "text/html,application/xhtml+xml,*/*;q=0.8");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(401, response.getStatus());
        assertTrue(response.getContentType().startsWith("text/html"));
        assertTrue(response.getContentAsString().contains("Maestro läuft in ChatGPT"));
        assertTrue(response.getHeader("WWW-Authenticate").contains(RESOURCE_METADATA_URL));
        assertNull(chain.getRequest());
    }

    @Test
    void forwardsAuthenticatedRequestsAndTheirPrincipal() throws Exception {
        RequestAuthenticator authenticator =
                request -> AuthenticationResult.authenticated("chatgpt");
        MaestroMcpAuthorizationFilter filter =
                new MaestroMcpAuthorizationFilter(authenticator, RESOURCE_METADATA_URL);

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals("chatgpt", request.getAttribute(MaestroMcpAuthorizationFilter.PRINCIPAL_ATTRIBUTE));
        assertEquals(request, chain.getRequest());
        assertEquals(200, response.getStatus());
    }

    @Test
    void explicitNoSecurityModeAllowsLocalDevelopmentRequests() throws Exception {
        MaestroMcpAuthorizationFilter filter =
                new MaestroMcpAuthorizationFilter(new AllowAllRequestAuthenticator(), null);

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(request, chain.getRequest());
        assertEquals("anonymous", request.getAttribute(MaestroMcpAuthorizationFilter.PRINCIPAL_ATTRIBUTE));
    }

    private RequestAuthenticator rejectingAuthenticator() {
        return request -> AuthenticationResult.rejected(
                401,
                "missing_token",
                Collections.singletonMap("WWW-Authenticate", "Bearer error=\"invalid_token\"")
        );
    }
}
