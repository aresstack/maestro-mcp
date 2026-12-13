package com.aresstack.maestro.mcp.security;

import org.junit.jupiter.api.Test;
import org.springframework.boot.web.servlet.FilterRegistrationBean;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verify the authorization filter covers the root MCP endpoint and REST API.
 */
class MaestroSecurityConfigurationTest {

    @Test
    void registersAuthorizationForRootMcpEndpointAndRestApi() {
        MaestroSecurityConfiguration configuration = new MaestroSecurityConfiguration();

        FilterRegistrationBean<MaestroMcpAuthorizationFilter> registration =
                configuration.maestroMcpAuthorizationFilter(new NoSecurityModule());

        assertTrue(registration.getUrlPatterns().contains(""));
        assertTrue(registration.getUrlPatterns().contains("/api/v1"));
        assertTrue(registration.getUrlPatterns().contains("/api/v1/*"));
        assertFalse(registration.getUrlPatterns().contains("/mcp"));
    }
}
