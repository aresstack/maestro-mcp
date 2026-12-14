# Maestro MCP

Maestro is a Spanish-learning MCP App. ChatGPT acts as the conversational teacher; the React application provides the interactive learning workspace embedded in the conversation.

## Runtime architecture

There is exactly one web service. The executable Spring Boot application in this repository hosts the REST API, MCP endpoint and embedded React App in the same process.

```text
                         ChatGPT
                            |
                       MCP Apps host
                            |
                 maestro-mcp (8086)
                 Spring Boot application
                   /              \
             REST API             MCP
          /api/v1/*               /
               \                  /
                MaestroLearningFacade
                         |
                    maestro-core
                         |
           domain / application / infrastructure
                         |
              Hueber / PDF.js / Lucene
```

The `maestro` repository is included as a Gradle composite build at `../aresstack/maestro`.

- `maestro-core` is the shared Java library used by the desktop application and the web application.
- `maestro-server` is the REST adapter library. It contains REST controllers, DTO mapping and server-side composition, but it does not start another Spring Boot process.
- `maestro-mcp` is the single Spring Boot host. It includes the REST adapter library, exposes the MCP protocol and serves the React App resource.
- MCP tools call `MaestroLearningFacade` directly. They do not call a second REST server over HTTP.
- The desktop application continues to use the same `maestro-core` library.

There is no second backend process, no `MAESTRO_BACKEND_URL`, and no service on port 8087.

## Responsibilities

| Component | Responsibility |
|---|---|
| React workspace | Course navigation, page display, exercises and learner input |
| `MaestroInteractionService` | Synchronize selected learning context and send teaching or answer-check requests to ChatGPT |
| `MaestroLearningService` | Coordinate course, material, exercise and answer operations through MCP tools |
| `McpHostGateway` | Adapt the official MCP Apps SDK to application-facing operations |
| `MaestroBackendTools` | Expose the shared `MaestroLearningFacade` directly as MCP tools |
| `maestro-server` | Provide REST controllers and DTO mapping as a library |
| `maestro-mcp` | Run the one web service on port 8086 |

### Context synchronization

The React app uses `app.updateModelContext()` when the selected course, lesson, learning section or page changes. This updates the context for the next user turn without starting an assistant response.

The context includes the actual loaded page text, structured layout information, detected exercise candidates, exercises and audio metadata where available. The explicit **Unterricht starten** action uses `app.sendMessage()` after synchronizing the selected context.

### Page and exercise data

The REST API returns stable DTOs rather than serializing domain objects directly.

A page response contains:

- PDF page number, printed book page label and extracted text
- Page width, height, rotation and view box
- Original PDF.js text fragments with dimensions, font names, direction, line-break flags and transforms
- Derived text lines and blocks with their original page coordinates
- Detected numbered exercises and lettered subsections with coordinates and review status

The React `PageContent` component displays positioned blocks when available and falls back to extracted text for older or incomplete imports. **Material aktualisieren** refreshes only the selected lesson, persists the new structure, extracts exercises and rebuilds its Lucene entries.

The exercise workspace displays detected subsections as separate response fields. It loads previously saved answers and persists edits through the shared core.

### Answer checking

The **Mit ChatGPT prüfen** action saves the learner's response and sends the task and answers to the ChatGPT conversation. ChatGPT can load the relevant official solution pages through `maestro_get_tutor_context` and evaluates the answer in the conversation.

The MCP application does not call the OpenAI API and does not require a separate API key. The backend evaluation tool has deliberately been removed from the MCP tool set.

Audio metadata is available through the shared core. Audio playback in the React workspace still requires a dedicated UI integration.

## MCP tools

| Tool | Purpose |
|---|---|
| `maestro_list_courses` | Load courses and lesson ranges from the shared core |
| `maestro_get_tutor_context` | Load selected lesson pages, layout, exercises, audio metadata or official solution pages |
| `maestro_refresh_lesson_material` | Refresh one lesson from Hueber and rebuild its search entries |
| `maestro_list_exercises` | List extracted exercises and their subsections |
| `maestro_load_exercise_answer` | Load previously saved learner responses |
| `maestro_save_exercise_answer` | Persist learner responses |
| `maestro_search_lesson_content` | Search indexed lesson content and return original PDF locations |
| `maestro_teach` | Unterrichtsschritt für ChatGPT als Lehrer vorbereiten (Regeln und Lernkontext) |
| `maestro_record_evaluation` | Bewertung von ChatGPT speichern |
| `maestro_reply` | Antwort des Lehrers in der App anzeigen; im Chat steht danach nur ein kurzer Satz |
| `maestro_open_page`, `maestro_write_answer` | Buchseite mit Lücken lesen, Antwort in eine Lücke schreiben |
| `maestro_progress` | Lernfortschritt und Vorschläge |
| `maestro_vocabulary_due`, `maestro_vocabulary_review`, `maestro_vocabulary_add` | Vokabeltrainer |

Nur für die App (für ChatGPT unsichtbar): `maestro_app_conversation` (Lehrer-Verlauf), `maestro_app_outline`, `maestro_app_page` (Seitenbild mit Lücken und
Markierungen), `maestro_app_save_answer`, `maestro_app_save_annotations`, `maestro_app_toggle_bookmark`.

## Oberfläche

Die App zeigt das Buch wie das Desktop-Programm: Kapitelauswahl, Seitenwahl, Zoom, Vollbild, Lesezeichen, die
gerenderte Buchseite mit ausfüllbaren Lücken sowie Stift, Textmarker, Text, Kommentar, Abdecken und Löschen mit
Rückgängig/Wiederholen. Die Seitenleiste enthält Aufgaben, Inhalt, Lesezeichen, Vokabeltrainer und Fortschritt;
im Vollbild ist sie dauerhaft sichtbar, im Chat legt sie sich über die Seite. Die Lehrerleiste schickt
Unterrichtswünsche (Erklären, Hinweis, Prüfen, Fehler erklären, Beispiel, Lösung, Abfragen, Dialog, Grammatik,
Was als Nächstes?) als Nachricht an ChatGPT; der Lernstand wird bei jedem Seiten- oder Aufgabenwechsel übertragen.

The current UI resource is `ui://maestro/home-v13`, referenced by the MCP launch tool `open_maestro_v11`. The previous resource addresses `home-v12` and `home-v11` remain available for existing chats.

## Security and service configuration

The same central OAuth authentication protects both the MCP endpoint and REST API:

- `/` (MCP Streamable HTTP) and `/api/v1/*` require a centrally issued bearer token.
- `/api/v1/*` requires the same centrally issued bearer token.
- `/.well-known/oauth-protected-resource` publishes OAuth resource metadata.
- `/actuator/health` remains available for the webserver health check.

The implementation follows the security-module and servlet-filter approach used by Pyloros and Argos and validates AresStack-issued JWTs through the central JWKS endpoint.

| Variable | Purpose |
|---|---|
| `SERVER_HOST` | Bind address; defaults to `127.0.0.1` |
| `SERVER_PORT` | The single service port; defaults to `8086` |
| `SECURITY_MODE` | Defaults to `central-oauth`; `none` is for local development only |
| `PUBLIC_ORIGIN` | Public HTTPS origin, for example `https://maestro.aresstack.de` |
| `CENTRAL_OAUTH_ISSUER` | HTTPS issuer URL of the AresStack central OAuth server |
| `REQUIRED_SCOPE` | OAuth scope assigned to the Maestro service (`maestro`) |
| `MAESTRO_STORAGE_DIRECTORY` | Persistent lesson, answer and index storage |
| `MAESTRO_KEEPASS_PAIRING_DIRECTORY` | KeePassRPC pairing data directory |

The production configuration fails closed when the public origin, central issuer or required scope is missing. Do not use `SECURITY_MODE=none` on a public service. The service expects HTTPS at the public reverse proxy; the internal service connection may use HTTP on loopback.

When launched by the AresStack Webserver, the service environment is derived automatically from the site configuration. The current Maestro entry resolves to port 8086, central OAuth mode, public origin and issuer `https://maestro.aresstack.de`, and required service scope `maestro`. Do not duplicate these values in the managed-service configuration.

The current answer store is single-learner. Do not share one storage directory between multiple independent learners until identity-scoped repositories are introduced.

## AresStack Webserver

Publish this JAR as the one managed Maestro service:

- Public address: `maestro.aresstack.de`
- Forward to: `127.0.0.1:8086`
- Backend protocol: HTTP
- Health check: `/actuator/health`

No second backend service or port 8087 is required.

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

The Maestro repository must be available as a sibling checkout at `../aresstack/maestro`. The local development layout is:

```text
C:/Projects/
  maestro-mcp/
  aresstack/
    maestro/
```

Run the Gradle wrapper through Bash:

```bash
bash ./gradlew clean build
```

The build compiles the shared Maestro modules, builds the frontend, runs frontend and Java tests, and creates:

```text
build/libs/maestro-mcp-0.2.0-SNAPSHOT.jar
```

Run locally:

```bash
java -jar build/libs/maestro-mcp-0.2.0-SNAPSHOT.jar
```

Default local port: 8086.

- MCP endpoint: `http://127.0.0.1:8086/`
- REST API: `http://127.0.0.1:8086/api/v1`
- Health endpoint: `http://127.0.0.1:8086/actuator/health`

For a local-only development run, set `SECURITY_MODE=none`. Keep the default `central-oauth` mode for any externally reachable deployment.

## CI

The GitHub Actions workflow checks out both repositories into the expected sibling layout, verifies that `maestro-server` is a library rather than a second Spring Boot application, builds the shared core and MCP application, runs all tests and updates the rolling snapshot release after a successful build on `main`. Push the matching library change to the Maestro repository main branch before triggering this workflow.
