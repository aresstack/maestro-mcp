package com.aresstack.maestro.mcp.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Select central OAuth authentication for the MCP endpoint and REST API.
 */
@Configuration
public class MaestroSecurityConfiguration {

    @Bean
    public SecurityModule maestroSecurityModule(
            @Value("${security.mode:central-oauth}") String securityMode,
            @Value("${public.origin:}") String publicOrigin,
            @Value("${oauth.central-issuer:}") String centralOauthIssuer,
            @Value("${security.required-scope:}") String requiredScope) {

        if ("none".equalsIgnoreCase(securityMode)) {
            return new NoSecurityModule();
        }
        if ("central-oauth".equalsIgnoreCase(securityMode)) {
            return new CentralOAuthSecurityModule(publicOrigin, centralOauthIssuer, requiredScope);
        }
        throw new IllegalArgumentException(
                "SECURITY_MODE must be 'central-oauth' or 'none': " + securityMode
        );
    }

    @Bean
    public FilterRegistrationBean<MaestroMcpAuthorizationFilter> maestroMcpAuthorizationFilter(
            SecurityModule securityModule) {
        FilterRegistrationBean<MaestroMcpAuthorizationFilter> registration =
                new FilterRegistrationBean<MaestroMcpAuthorizationFilter>();

        registration.setFilter(new MaestroMcpAuthorizationFilter(
                securityModule.authenticator(),
                securityModule.resourceMetadataUrl()
        ));
        // Match the MCP endpoint at the application root and protect the REST API.
        registration.addUrlPatterns("", "/api/v1", "/api/v1/*");
        registration.setName("maestroMcpAuthorizationFilter");
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
        registration.setAsyncSupported(true);

        return registration;
    }
    @Bean
    public SecurityFilterChain maestroHttpSecurityFilterChain(HttpSecurity http) throws Exception {
        http.csrf(csrf -> csrf.disable())
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .logout(logout -> logout.disable())
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers("/actuator/health", "/actuator/health/**",
                                "/.well-known/oauth-protected-resource", "/",
                                "/api/v1", "/api/v1/**",
                                // Signierte Hörtext-Adressen prüfen ihre Signatur selbst.
                                "/media/audio/*",
                                // Angebotene Dateien liegen unter zufälligen, nur kurz gültigen Adressen.
                                "/media/download/*").permitAll()
                        .anyRequest().denyAll());
        return http.build();
    }
}
