# Maestro MCP

Maestro is an experimental Spanish-learning MCP App. ChatGPT acts as the teacher; the React application provides the interactive learning workspace embedded in the conversation.

## Current scope

- Compact workspace with book and lesson selection
- Independent page positions for coursebook, workbook and both answer-key sections
- Lesson-scoped audio and exercise areas
- Separate answer-key navigation for coursebook and workbook
- Automatic synchronization of the current learning position with the ChatGPT host
- Explicit lesson-start action through the ChatGPT conversation
- No Hueber credentials or live course material connected yet

The initial course catalog mirrors the verified metadata in the maestro-content course definition. It is temporary UI navigation data and will be replaced by the secured Maestro Learning Service catalog.

## Architecture

The MCP App uses the versioned resource URI `ui://maestro/home-v2` so a host cannot accidentally reuse the previously published UI bundle. The launch tool is named `open_maestro_v2` to force a fresh tool definition when the MCP connection is refreshed.

The MCP App is divided into three responsibilities:

| Component | Responsibility |
|---|---|
| React workspace | Navigation, page positions and learner interaction |
| MaestroInteractionService | Coordinate model-context updates and explicit teacher messages |
| McpHostGateway | Adapt the official MCP Apps SDK to the application service |

McpHostGateway runs inside the embedded React application because app.updateModelContext() is a View-to-Host MCP Apps request. The Java MCP server cannot call this host API directly. The Java server publishes the MCP resource and model-visible tools; the UI adapter communicates with the ChatGPT host.

### Context synchronization

The app calls app.updateModelContext() when the selected course, lesson, learning section or page changes. This updates the context for the next user turn without starting a new assistant response. The user can therefore continue either through the Maestro controls or by typing directly into the ChatGPT conversation.

The explicit Unterricht starten action uses app.sendMessage() after synchronizing the context. Ordinary context updates do not create chat messages.

## Existing Maestro domain

The existing aresstack/maestro repository already provides the core domain and application modules:

- CourseDefinition and LessonDefinition describe books, lessons and their page ranges.
- LessonMaterial contains coursebook pages, workbook pages, coursebook solutions, workbook solutions and audio tracks.
- BookPage preserves the PDF page number, printed page label, extracted text and page layout.
- PageLayout and PageStructure preserve positioned PDF text, lines, blocks and exercise candidates.
- Exercise and ExercisePart represent extracted exercises and subsections.
- ExerciseAnswer stores learner responses separately from extracted exercise content.
- AudioTrack stores the title, PDF page reference and media reference.

The existing LoadLessonMaterialUseCase, LoadExercisesUseCase, LoadExerciseAnswerUseCase and SaveExerciseAnswerUseCase provide suitable application boundaries for the future Learning Service. Keep the desktop composition root and Swing UI out of the MCP application.

The current page structure detector is deliberately conservative. Exercise candidates can have reviewRequired=true; the UI and AI must not treat an unreviewed candidate as a fully verified exercise.

## Planned backend integration

The intended boundary is a Maestro Learning Service that reuses the existing domain and application modules. It will expose course metadata, lesson material, page content, audio metadata, extracted exercises, solution pages and learner answers through explicit DTOs.

Prefer reusing the existing maestro-domain, maestro-application and maestro-content Gradle library modules rather than copying their models into this repository. Reuse infrastructure adapters only where their runtime requirements fit the service. In particular, Hueber authentication, KeePass access, local file storage and media delivery need an explicit server-side security design.

Do not connect live Hueber material or expose personal learning data until the backend authorization boundary is implemented and tested. The public MCP endpoint must validate the bearer token itself; a reverse proxy or Central OAuth token issuer alone is not sufficient. Keep Hueber credentials, browser profiles, local storage paths and raw media URLs out of model context and browser-visible DTOs.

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

    build/libs/maestro-mcp-0.2.0-SNAPSHOT.jar

Run locally:

    java -jar build/libs/maestro-mcp-0.2.0-SNAPSHOT.jar

Default local port: 8086.

- MCP endpoint: http://localhost:8086/mcp
- Health endpoint: http://localhost:8086/actuator/health

## AresStack Webserver

For the initial UI-only demo, publish the JAR as a managed local application:

- Public address: maestro.aresstack.de
- Forward to: localhost:8086
- Backend protocol: HTTP
- Health check: /actuator/health

Security notice: The initial MCP endpoint has no backend authentication yet. Do not publish it as a production service or enable Central OAuth until JWT validation is implemented. The proxy alone is not the backend authorization boundary.

## MCP App structure

The MCP tool open_maestro_v2 references the UI resource ui://maestro/home-v2 through _meta.ui.resourceUri. The resource uses the MCP Apps MIME type text/html;profile=mcp-app.

## CI

Every push to main runs the Gradle build and tests. A successful build updates the rolling GitHub release tagged snapshot.
