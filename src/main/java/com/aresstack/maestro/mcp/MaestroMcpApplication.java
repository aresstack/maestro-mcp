package com.aresstack.maestro.mcp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Start the Maestro MCP server and its embedded MCP App.
 */
@SpringBootApplication(scanBasePackages = {
        "com.aresstack.maestro.mcp",
        "com.aresstack.maestro.server"
})
public class MaestroMcpApplication {

    public static void main(String[] args) {
        SpringApplication.run(MaestroMcpApplication.class, args);
    }
}
