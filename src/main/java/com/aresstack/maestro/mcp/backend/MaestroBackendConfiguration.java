package com.aresstack.maestro.mcp.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

/**
 * Configure the MCP gateway as a client of the independent Maestro REST backend.
 */
@Configuration
public class MaestroBackendConfiguration {

    @Bean
    public RestClient maestroBackendRestClient(
            @Value("${maestro.backend.base-url:http://127.0.0.1:8087}") String baseUrl,
            @Value("${maestro.backend.api-token:}") String apiToken) {

        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestInterceptor((request, body, execution) -> {
                    if (apiToken != null && !apiToken.trim().isEmpty()) {
                        request.getHeaders().setBearerAuth(apiToken);
                    }
                    return execution.execute(request, body);
                })
                .build();
    }

    @Bean
    public MaestroBackendClient maestroBackendClient(RestClient maestroBackendRestClient) {
        return new MaestroBackendClient(maestroBackendRestClient);
    }
}
