# Maestro MCP

Maestro is an experimental Spanish-learning MCP App. ChatGPT acts as the teacher; this service provides the interactive learning surface embedded in the conversation.

## Current scope

The first milestone is deliberately a UI-only click dummy:

- A1 demo course and lesson selector
- Coursebook, workbook, audio, exercises and grammar sections
- A button that sends the selected learning context into the host conversation
- No Hueber integration and no real course content yet

## Technology

- Java 21
- Spring Boot 4.1.1
- Spring AI 2.1.0
- MCP Streamable HTTP
- MCP Apps UI extension
- React 19, TypeScript and Vite

The React application is bundled into one HTML resource and embedded in the executable Spring Boot JAR.

## Build

Requirements: JDK 21 and Node.js 22 or later.

Windows:

    gradlew.bat clean build

Linux:

    ./gradlew clean build

The build installs the frontend dependencies, bundles the MCP App, runs tests and creates:

    build/libs/maestro-mcp-0.1.0-SNAPSHOT.jar

Run locally:

    java -jar build/libs/maestro-mcp-0.1.0-SNAPSHOT.jar

Default local port: 8086.

- MCP endpoint: http://localhost:8086/mcp
- Health endpoint: http://localhost:8086/actuator/health

## AresStack Webserver

For the initial UI-only demo, publish the JAR as a managed local application:

- Public address: maestro.aresstack.de
- Forward to: localhost:8086
- Backend protocol: HTTP
- Health check: /actuator/health

**Security notice:** The initial MCP endpoint has no backend authentication yet. Do not publish it as a production service or enable Central OAuth until JWT validation is implemented. AresStack Central OAuth issues resource-bound JWTs, but the backend must validate the token itself. The webserver proxy alone is not the backend authorization boundary.

## MCP App structure

The MCP tool `open_maestro` references the UI resource `ui://maestro/home` through `_meta.ui.resourceUri`. The resource uses the MCP Apps MIME type `text/html;profile=mcp-app`.

The UI uses the official `@modelcontextprotocol/ext-apps` React SDK. Its “Mit ChatGPT üben” action sends the selected lesson and section into the host conversation. The host model remains responsible for teaching, explaining and correcting.

## CI

Every push to `main` runs the Gradle build and tests. A successful build updates the rolling GitHub release tagged `snapshot`.
