# Maestro MCP

Maestro is a Spanish-learning MCP App. ChatGPT acts as the conversational teacher; the React application provides the interactive learning workspace embedded in the conversation.

The React app does not own course or exercise data. It loads the catalog, lesson pages, structured PDF layout, exercises, saved answers and evaluations from the standalone Maestro REST backend.

## Architecture

```text
ChatGPT
   ↕ MCP Apps host API
maestro-mcp
  ├─ Spring AI MCP gateway
  ├─ React / TypeScript learning workspace
  ├─ MaestroInteractionService
  ├─ MaestroLearningService
  └─ McpHostGateway
        ↕ MCP tools
Maestro REST backend (port 8087)
        ↕
maestro-core
  ├─ domain and application use cases
  ├─ Hueber / PDF.js adapters
  ├─ file-backed lesson and answer repositories
  ├─ Lucene search
  └─ OpenAI answer evaluation
        ↑
  ┌─────┴──────┐
maestro-app  maestro-server
Swing desktop  Spring Boot REST API
```

The `maestro` repository contains the reusable Java domain, application, infrastructure and core modules. Both the Swing desktop app and the standalone REST server compose the same `MaestroCoreFactory`. The desktop app does not start an embedded REST server.

This repository contains only the MCP gateway and the React app. It communicates with `maestro-server` through an HTTP API and does not depend on the Java domain modules. No second course catalog, lesson repository, exercise model or answer store is maintained here.

## Responsibilities

| Component | Responsibility |
|---|---|
| React workspace | Course navigation, page display, exercises and learner input |
| `MaestroInteractionService` | Synchronize selected learning context and start ChatGPT teaching turns |
| `MaestroLearningService` | Coordinate course, material, exercise, answer and evaluation operations |
| `McpHostGateway` | Adapt the official MCP Apps SDK to application-facing operations |
| `MaestroBackendTools` | Expose the REST capabilities as MCP tools |
| `MaestroBackendClient` | Call the independent REST backend |
| `maestro-server` | Host the shared `maestro-core` through HTTP |

### Context synchronization

The React app uses `app.updateModelContext()` when the selected course, lesson, learning section or page changes. This updates the context for the next user turn without starting an assistant response.

The context includes the actual loaded page text, structured layout information, detected exercise candidates, exercises and audio metadata where available. The explicit **Unterricht starten** action uses `app.sendMessage()` after synchronizing the selected context.

### Page and exercise data

The REST API returns a stable DTO contract rather than serializing domain objects directly.

A page response contains:

- PDF page number, printed book page label and extracted text
- Page width, height, rotation and view box
- Original PDF.js text fragments with dimensions, font names, direction, line-break flags and transforms
- Derived text lines and blocks with their original page coordinates
- Detected numbered exercises and lettered subsections with coordinates and review status

The React `PageContent` component displays positioned blocks when available and falls back to the extracted text for older or incomplete imports. **Material aktualisieren** refreshes only the selected lesson, persists the new structure, extracts exercises and rebuilds its Lucene entries.

The exercise workspace displays the detected subsections as separate response fields. It loads previously saved answers, persists edits through the backend and requests AI-assisted evaluation from the same backend use case.

Audio metadata is displayed without exposing the raw Hueber media URL or referrer to the browser or model context. Media playback needs a dedicated authenticated streaming endpoint and is not part of this integration yet.

## MCP tools

| Tool | Purpose |
|---|---|
| `maestro_list_courses` | Load courses and lesson ranges from the backend |
| `maestro_get_tutor_context` | Load the selected lesson page, layout, exercises or audio metadata |
| `maestro_refresh_lesson_material` | Refresh one lesson from Hueber and rebuild its search entries |
| `maestro_list_exercises` | List extracted exercises and their subsections |
| `maestro_load_exercise_answer` | Load previously saved learner responses |
| `maestro_save_exercise_answer` | Persist learner responses |
| `maestro_evaluate_exercise_answer` | Evaluate saved responses through the backend |
| `maestro_search_lesson_content` | Search indexed lesson content and return original PDF locations |

The UI resource is `ui://maestro/home-v3`, referenced by the MCP launch tool `open_maestro_v3`.

## Backend configuration

The MCP gateway defaults to a backend on the same host:

- `MAESTRO_BACKEND_URL=http://127.0.0.1:8087`
- `MAESTRO_BACKEND_API_TOKEN=` (empty for the loopback-only local backend)

For a separately hosted backend, configure `MAESTRO_BACKEND_URL` and the matching `MAESTRO_BACKEND_API_TOKEN`. The REST server binds to loopback by default. A non-loopback bind requires `MAESTRO_API_TOKEN`; API requests must carry the same bearer token.

The MCP gateway binds to loopback by default:

- `SERVER_ADDRESS=127.0.0.1`
- `SERVER_PORT=8086`

The MCP endpoint does not yet validate AresStack Central OAuth/JWT tokens. A reverse proxy alone is not an authorization boundary. Do not expose the MCP endpoint publicly until MCP-side authentication and authorization are implemented.

The current Maestro REST backend is single-learner. Saved answers are not yet partitioned by authenticated user or tenant. Do not share one backend instance between multiple learners until identity propagation and user-scoped repositories are implemented.

**Storage ownership:** Lucene maintains a writer lock for its index directory. Run only one Maestro core instance against a given data directory at a time. The Swing desktop app and REST server are alternative hosts for the same core; stop one before starting the other when both use the default user storage directory.

## Technology

- Java 21
- Spring Boot 4.1.1
- Spring AI 2.1.0
- MCP Streamable HTTP
- MCP Apps UI extension
- React 19, TypeScript and Vite

The React application is bundled into one HTML resource and embedded in the executable Spring Boot JAR.

## Build

Requirements: JDK 21 and Node.js 20 or later.

Run the Gradle wrapper through Bash:

```bash
bash ./gradlew clean build
```

The build installs frontend dependencies, runs the frontend tests and TypeScript checks, bundles the MCP App, runs the Java tests and creates:

```text
build/libs/maestro-mcp-0.2.0-SNAPSHOT.jar
```

Run locally:

```bash
java -jar build/libs/maestro-mcp-0.2.0-SNAPSHOT.jar
```

Default local port: 8086.

- MCP endpoint: `http://127.0.0.1:8086/mcp`
- Health endpoint: `http://127.0.0.1:8086/actuator/health`

Start the standalone REST backend from the `maestro` repository before using the learning workspace.

## AresStack Webserver

The MCP gateway can be published as a managed local application:

- Public address: `maestro.aresstack.de`
- Forward to: `127.0.0.1:8086`
- Backend protocol: HTTP
- Health check: `/actuator/health`

Keep the REST backend on loopback or on a private service network. Do not expose port 8087 publicly.

## MCP App structure

The MCP tool `open_maestro_v3` references the UI resource `ui://maestro/home-v3` through `_meta.ui.resourceUri`. The resource uses the MCP Apps MIME type `text/html;profile=mcp-app`.

## CI

Every push to `main` runs the Gradle build and tests. A successful build updates the rolling GitHub release tagged `snapshot`.
