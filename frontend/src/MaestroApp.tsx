import { useApp } from "@modelcontextprotocol/ext-apps/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MaestroTeacher } from "./application/MaestroTeacher";
import { BookPageView } from "./components/BookPageView";
import type { DrawingTool } from "./components/BookPageView";
import { Icon } from "./components/Icon";
import type { IconName } from "./components/Icon";
import { SidePanel } from "./components/SidePanel";
import type { PanelTab } from "./components/SidePanel";
import type {
  AnnotationLayer,
  BookmarkEntry,
  BookOutline,
  BookPage,
  Chapter,
  PageExercise,
  TeachingAction
} from "./domain/book";
import { lessonOfPage } from "./domain/book";
import { MaestroBookService } from "./infrastructure/MaestroBookService";
import { McpHostGateway } from "./infrastructure/McpHostGateway";

type ZoomMode = "width" | "page" | number;

const TOOLS: Array<{ tool: Exclude<DrawingTool, null>; icon: IconName; label: string }> = [
  { tool: "INK", icon: "pen", label: "Stift" },
  { tool: "HIGHLIGHT", icon: "marker", label: "Textmarker" },
  { tool: "TEXT", icon: "text", label: "Text" },
  { tool: "COMMENT", icon: "comment", label: "Kommentar" },
  { tool: "COVER", icon: "cover", label: "Abdecken" },
  { tool: "ERASER", icon: "eraser", label: "Löschen" }
];

const PEN_COLORS: Array<{ argb: number; name: string }> = [
  { argb: 0xff1a3c8c | 0, name: "Blau" },
  { argb: 0xffc0392b | 0, name: "Rot" },
  { argb: 0xff1e8449 | 0, name: "Grün" },
  { argb: 0xff1f2933 | 0, name: "Schwarz" }
];

const EXERCISE_ACTIONS: Array<{ action: TeachingAction; icon: IconName; label: string }> = [
  { action: "EXPLAIN_EXERCISE", icon: "explain", label: "Erklären" },
  { action: "HINT", icon: "hint", label: "Hinweis" },
  { action: "CHECK_ANSWER", icon: "check", label: "Prüfen" },
  { action: "EXPLAIN_MISTAKE", icon: "quiz", label: "Fehler erklären" },
  { action: "SIMILAR_EXAMPLE", icon: "example", label: "Beispiel" },
  { action: "SHOW_SOLUTION", icon: "solution", label: "Lösung" }
];

const PAGE_ACTIONS: Array<{ action: TeachingAction; icon: IconName; label: string }> = [
  { action: "QUIZ", icon: "quiz", label: "Abfragen" },
  { action: "DIALOG", icon: "dialog", label: "Dialog üben" },
  { action: "GRAMMAR_REVIEW", icon: "grammar", label: "Grammatik" },
  { action: "SUGGEST_ACTIVITY", icon: "compass", label: "Was als Nächstes?" }
];

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const ANSWER_SAVE_DELAY = 700;
const ANNOTATION_SAVE_DELAY = 600;
const LAST_PAGE_KEY = "maestro.lastPdfPage";
const ZOOM_KEY = "maestro.zoom";
const CSS_PIXELS_PER_POINT = 96 / 72;

function readLastPage(): number {
  try {
    return Number(window.localStorage.getItem(LAST_PAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function rememberLastPage(page: number) {
  remember(LAST_PAGE_KEY, String(page));
}

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Im eingebetteten Rahmen kann der Speicher gesperrt sein; dann gelten beim nächsten Mal die Vorgaben.
  }
}

function readZoom(): ZoomMode {
  try {
    const value = window.localStorage.getItem(ZOOM_KEY);
    return value === "page" ? "page" : value && Number(value) > 0 ? Number(value) : "width";
  } catch {
    return "width";
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function flattenChapters(chapters: Chapter[], depth = 0, result: Array<{ chapter: Chapter; depth: number }> = []) {
  chapters.forEach(chapter => {
    if (depth <= 1) {
      result.push({ chapter, depth });
      flattenChapters(chapter.children, depth + 1, result);
    }
  });
  return result;
}

function MaestroApp() {
  const { app, isConnected, error: connectionError } = useApp({
    appInfo: { name: "Maestro", version: "0.5.0" },
    capabilities: {},
    onAppCreated: createdApp => {
      createdApp.onerror = appError => console.error("Fehler der Maestro-App", appError);
    }
  });
  const gateway = useMemo(() => app ? new McpHostGateway(app) : null, [app]);
  const service = useMemo(() => gateway ? new MaestroBookService(gateway) : null, [gateway]);
  const teacher = useMemo(() => gateway ? new MaestroTeacher(gateway) : null, [gateway]);

  const [courseId, setCourseId] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [outline, setOutline] = useState<BookOutline | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([]);
  const [pageNumber, setPageNumber] = useState(0);
  const [page, setPage] = useState<BookPage | null>(null);
  const [pageError, setPageError] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [tool, setTool] = useState<DrawingTool>(null);
  const [penColor, setPenColor] = useState(PEN_COLORS[0].argb);
  const [zoom, setZoom] = useState<ZoomMode>(readZoom);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("exercises");
  const [fullscreen, setFullscreen] = useState(false);
  const [viewer, setViewer] = useState({ width: 800, height: 900 });
  const [pageInput, setPageInput] = useState("");

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const cache = useRef(new Map<number, BookPage>());
  const undoStacks = useRef(new Map<number, AnnotationLayer[]>());
  const redoStacks = useRef(new Map<number, AnnotationLayer[]>());
  const answerTimers = useRef(new Map<string, { timer: number; run: () => Promise<void> }>());
  const annotationTimer = useRef<{ timer: number; run: () => Promise<void> } | null>(null);

  // Größe des Anzeigebereichs verfolgen, damit „Seitenbreite“ und „Ganze Seite“ passen.
  useEffect(() => {
    const element = viewerRef.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(entries => {
      const rect = entries[0].contentRect;
      setViewer({ width: Math.max(320, rect.width), height: Math.max(320, rect.height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [outline]);

  // Vollbildmodus der ChatGPT-Oberfläche verfolgen; im Vollbild ist Platz für die Seitenleiste.
  useEffect(() => {
    if (!app) {
      return;
    }
    const apply = () => {
      const mode = app.getHostContext()?.displayMode;
      const isFull = mode === "fullscreen";
      setFullscreen(isFull);
      if (isFull) {
        setPanelOpen(true);
      }
    };
    apply();
    app.onhostcontextchanged = apply;
  }, [app]);

  // Kurs und Buchaufbau laden.
  useEffect(() => {
    if (!gateway || !service || !isConnected) {
      return;
    }
    let cancelled = false;
    gateway.callServerTool<Array<{ id: string; title: string; lessons: Array<{ coursebookPages: { firstPage: number } }> }>>(
      "maestro_list_courses", {})
      .then(async courses => {
        const course = courses[0];
        if (!course) {
          throw new Error("Es ist kein Kurs eingerichtet.");
        }
        const loaded = await service.outline(course.id);
        if (cancelled) {
          return;
        }
        setCourseId(course.id);
        setCourseTitle(course.title);
        setOutline(loaded);
        setBookmarks(loaded.bookmarks);
        const last = readLastPage();
        setPageNumber(last >= 1 && last <= loaded.pageCount ? last : loaded.lessons[0]?.coursebookFirstPage ?? 1);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setPageError("Der Kurs konnte nicht geladen werden: " + errorText(loadError));
        }
      });
    return () => { cancelled = true; };
  }, [gateway, service, isConnected]);

  const displayWidth = useMemo(() => {
    if (!page) {
      return Math.min(viewer.width - 24, 900);
    }
    const available = viewer.width - 24;
    if (zoom === "width") {
      return available;
    }
    if (zoom === "page") {
      return Math.min(available, (viewer.height - 16) * page.widthPoints / page.heightPoints);
    }
    return page.widthPoints * CSS_PIXELS_PER_POINT * zoom;
  }, [page, viewer, zoom]);

  const requestWidth = useMemo(() => {
    const wanted = displayWidth * (window.devicePixelRatio || 1);
    return Math.max(600, Math.min(2000, Math.ceil(wanted / 200) * 200));
  }, [displayWidth]);

  const loadPage = useCallback(async (number: number, width: number): Promise<BookPage> => {
    const cached = cache.current.get(number);
    if (cached && cached.image.widthPixels >= width * 0.9) {
      return cached;
    }
    const loaded = await service!.page(courseId, number, width);
    const existing = cache.current.get(number);
    // Bereits geänderte Antworten und Markierungen nicht durch eine schärfere Neuladung überschreiben.
    cache.current.set(number, existing ? { ...loaded, exercises: existing.exercises, annotations: existing.annotations } : loaded);
    return cache.current.get(number)!;
  }, [service, courseId]);

  // Aktuelle Seite laden und die nächste vorab holen.
  useEffect(() => {
    if (!service || !courseId || pageNumber < 1) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setPageError("");
    loadPage(pageNumber, requestWidth)
      .then(loaded => {
        if (cancelled) {
          return;
        }
        setPage(loaded);
        setLoading(false);
        rememberLastPage(pageNumber);
        if (outline && pageNumber < outline.pageCount && !cache.current.has(pageNumber + 1)) {
          loadPage(pageNumber + 1, requestWidth).catch(() => undefined);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setLoading(false);
          setPageError("Die Seite konnte nicht geladen werden: " + errorText(loadError));
        }
      });
    return () => { cancelled = true; };
  }, [service, courseId, pageNumber, requestWidth, loadPage, outline]);

  useEffect(() => {
    remember(ZOOM_KEY, String(zoom));
  }, [zoom]);

  useEffect(() => {
    if (outline && pageNumber > 0) {
      setPageInput(outline.pageLabels[pageNumber - 1] ?? String(pageNumber));
    }
  }, [outline, pageNumber]);

  const lesson = outline && pageNumber > 0 ? lessonOfPage(outline.lessons, pageNumber) : null;
  const pageLabel = outline && pageNumber > 0 ? outline.pageLabels[pageNumber - 1] ?? String(pageNumber) : "";
  const selectedExercise: PageExercise | null =
    page?.exercises.find(exercise => exercise.id === selectedExerciseId) ?? null;

  // ChatGPT den aktuellen Stand mitteilen, damit Fragen im Chat sich auf Seite und Aufgabe beziehen.
  useEffect(() => {
    if (!teacher || !page || page.pdfPageNumber !== pageNumber) {
      return;
    }
    const timer = window.setTimeout(() => {
      teacher.updateContext(courseTitle, lesson ? lesson.number + ". " + lesson.title : "", page, pageLabel,
        selectedExercise).catch(syncError => console.error("Lernstand nicht übertragen", syncError));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [teacher, page, pageNumber, selectedExercise, courseTitle, lesson, pageLabel]);

  const updatePage = useCallback((updated: BookPage) => {
    cache.current.set(updated.pdfPageNumber, updated);
    setPage(current => current && current.pdfPageNumber === updated.pdfPageNumber ? updated : current);
  }, []);

  const flushSaves = useCallback(async () => {
    const pending = [...answerTimers.current.values()];
    answerTimers.current.clear();
    pending.forEach(entry => window.clearTimeout(entry.timer));
    const annotations = annotationTimer.current;
    annotationTimer.current = null;
    if (annotations) {
      window.clearTimeout(annotations.timer);
    }
    await Promise.all([...pending.map(entry => entry.run()), annotations ? annotations.run() : Promise.resolve()]);
  }, []);

  const handleAnswerChange = useCallback((exercise: PageExercise, fieldId: string, text: string) => {
    if (!page || !service) {
      return;
    }
    const updated: BookPage = {
      ...page,
      exercises: page.exercises.map(item => item.id !== exercise.id ? item : {
        ...item,
        answerFields: item.answerFields.map(field => field.id === fieldId ? { ...field, response: text } : field)
      })
    };
    updatePage(updated);
    setSelectedExerciseId(exercise.id);
    const key = page.pdfPageNumber + "#" + exercise.id + "#" + fieldId;
    const existing = answerTimers.current.get(key);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const pdfPage = page.pdfPageNumber;
    const run = () => service.saveAnswer(courseId, pdfPage, exercise.id, fieldId, text)
      .then(() => setStatus("Antwort gespeichert."))
      .catch((saveError: unknown) => setStatus("Antwort nicht gespeichert: " + errorText(saveError)));
    answerTimers.current.set(key, {
      run,
      timer: window.setTimeout(() => { answerTimers.current.delete(key); void run(); }, ANSWER_SAVE_DELAY)
    });
  }, [page, service, courseId, updatePage]);

  const changeLayer = useCallback((layer: AnnotationLayer, recordUndo = true) => {
    if (!page || !service) {
      return;
    }
    const number = page.pdfPageNumber;
    if (recordUndo) {
      const undo = undoStacks.current.get(number) ?? [];
      undo.push(page.annotations);
      undoStacks.current.set(number, undo.slice(-50));
      redoStacks.current.set(number, []);
    }
    updatePage({ ...page, annotations: layer });
    if (annotationTimer.current) {
      window.clearTimeout(annotationTimer.current.timer);
    }
    const run = () => service.saveAnnotations(courseId, number, layer)
      .then(() => setStatus("Markierungen gespeichert."))
      .catch((saveError: unknown) => setStatus("Markierungen nicht gespeichert: " + errorText(saveError)));
    annotationTimer.current = {
      run,
      timer: window.setTimeout(() => { annotationTimer.current = null; void run(); }, ANNOTATION_SAVE_DELAY)
    };
  }, [page, service, courseId, updatePage]);

  const undo = useCallback(() => {
    if (!page) {
      return;
    }
    const stack = undoStacks.current.get(page.pdfPageNumber) ?? [];
    const previous = stack.pop();
    if (previous) {
      const redo = redoStacks.current.get(page.pdfPageNumber) ?? [];
      redo.push(page.annotations);
      redoStacks.current.set(page.pdfPageNumber, redo);
      changeLayer(previous, false);
    }
  }, [page, changeLayer]);

  const redo = useCallback(() => {
    if (!page) {
      return;
    }
    const stack = redoStacks.current.get(page.pdfPageNumber) ?? [];
    const next = stack.pop();
    if (next) {
      const undoStack = undoStacks.current.get(page.pdfPageNumber) ?? [];
      undoStack.push(page.annotations);
      undoStacks.current.set(page.pdfPageNumber, undoStack);
      changeLayer(next, false);
    }
  }, [page, changeLayer]);

  const openPage = useCallback((number: number) => {
    if (!outline) {
      return;
    }
    const target = Math.max(1, Math.min(outline.pageCount, number));
    if (target !== pageNumber) {
      void flushSaves();
      setSelectedExerciseId("");
      setPageNumber(target);
      viewerRef.current?.scrollTo({ top: 0 });
    }
  }, [outline, pageNumber, flushSaves]);

  const submitPageInput = () => {
    if (!outline) {
      return;
    }
    const byLabel = outline.pageLabels.indexOf(pageInput.trim());
    openPage(byLabel >= 0 ? byLabel + 1 : Number(pageInput) || pageNumber);
  };

  const askTeacher = useCallback(async (action: TeachingAction) => {
    if (!teacher || !page) {
      return;
    }
    try {
      await flushSaves();
      await teacher.ask(action, page, pageLabel, EXERCISE_ACTIONS.some(item => item.action === action) ? selectedExercise : null);
      setStatus("Frage an ChatGPT gesendet – die Antwort erscheint im Chat.");
    } catch (askError: unknown) {
      setStatus("ChatGPT konnte nicht gefragt werden: " + errorText(askError));
    }
  }, [teacher, page, pageLabel, selectedExercise, flushSaves]);

  const toggleBookmark = useCallback(async () => {
    if (!service || !page) {
      return;
    }
    const label = "Buchseite " + pageLabel + (lesson ? " · Lektion " + lesson.number : "");
    try {
      const result = await service.toggleBookmark(courseId, page.pdfPageNumber, label);
      setBookmarks(result.bookmarks);
      updatePage({ ...page, bookmarked: result.bookmarked });
    } catch (bookmarkError: unknown) {
      setStatus("Lesezeichen nicht gespeichert: " + errorText(bookmarkError));
    }
  }, [service, page, courseId, pageLabel, lesson, updatePage]);

  const toggleFullscreen = useCallback(async () => {
    if (!app) {
      return;
    }
    try {
      const result = await app.requestDisplayMode({ mode: fullscreen ? "inline" : "fullscreen" });
      setFullscreen(result.mode === "fullscreen");
      setPanelOpen(result.mode === "fullscreen");
    } catch (modeError: unknown) {
      setStatus("Der Vollbildmodus ist hier nicht verfügbar: " + errorText(modeError));
    }
  }, [app, fullscreen]);

  const zoomStep = (direction: number) => {
    const current = typeof zoom === "number" ? zoom
      : page ? displayWidth / (page.widthPoints * CSS_PIXELS_PER_POINT) : 1;
    const next = direction > 0
      ? ZOOM_STEPS.find(step => step > current + 0.01) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
      : [...ZOOM_STEPS].reverse().find(step => step < current - 0.01) ?? ZOOM_STEPS[0];
    setZoom(next);
  };

  // Tastatur: Bild auf/ab blättert, Esc legt das Werkzeug ab, Strg+Z/Strg+Y machen rückgängig.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
      if (event.key === "Escape") {
        setTool(null);
      } else if (!typing && (event.key === "PageDown" || (event.key === "ArrowRight" && event.altKey))) {
        openPage(pageNumber + 1);
      } else if (!typing && (event.key === "PageUp" || (event.key === "ArrowLeft" && event.altKey))) {
        openPage(pageNumber - 1);
      } else if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
      } else if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPage, pageNumber, undo, redo]);

  if (connectionError) {
    return <div className="mx-message">Keine Verbindung zu ChatGPT: {errorText(connectionError)}</div>;
  }
  if (!outline) {
    return (
      <div className="mx-message">
        {pageError || "Maestro wird geladen …"}
      </div>
    );
  }

  const chapters = flattenChapters(outline.chapters);
  const currentChapter = [...chapters].reverse().find(entry => entry.chapter.pdfPageNumber <= pageNumber);

  return (
    <div className={"mx-app" + (fullscreen ? " mx-app--fullscreen" : "")}>
      <header className="mx-toolbar">
        <div className="mx-toolbar-group">
          <button
            type="button"
            className={"mx-tool" + (panelOpen ? " mx-tool--active" : "")}
            title="Seitenleiste ein-/ausblenden"
            onClick={() => setPanelOpen(!panelOpen)}
          >
            <Icon name="sidebar" />
          </button>
          <select
            className="mx-chapter"
            aria-label="Kapitel auswählen"
            value={currentChapter ? String(currentChapter.chapter.pdfPageNumber) : ""}
            onChange={event => openPage(Number(event.target.value))}
          >
            {!currentChapter && <option value="">Kapitel wählen …</option>}
            {chapters.map(({ chapter, depth }, index) => (
              <option key={index} value={chapter.pdfPageNumber}>
                {(depth > 0 ? " " : "") + chapter.title}
              </option>
            ))}
          </select>
        </div>

        <div className="mx-toolbar-group" role="toolbar" aria-label="Werkzeuge">
          {TOOLS.map(item => (
            <button
              key={item.tool}
              type="button"
              className={"mx-tool" + (tool === item.tool ? " mx-tool--active" : "")}
              title={item.label + (tool === item.tool ? " (nochmal klicken oder Esc legt es ab)" : "")}
              aria-pressed={tool === item.tool}
              onClick={() => setTool(tool === item.tool ? null : item.tool)}
            >
              <Icon name={item.icon} />
            </button>
          ))}
          <span className="mx-colors">
            {PEN_COLORS.map(color => (
              <button
                key={color.argb}
                type="button"
                className={"mx-color" + (penColor === color.argb ? " mx-color--active" : "")}
                style={{ background: "#" + ((color.argb >>> 0) & 0xffffff).toString(16).padStart(6, "0") }}
                title={"Stiftfarbe " + color.name}
                onClick={() => setPenColor(color.argb)}
              />
            ))}
          </span>
          <button type="button" className="mx-tool" title="Rückgängig (Strg+Z)" onClick={undo}><Icon name="undo" /></button>
          <button type="button" className="mx-tool" title="Wiederholen (Strg+Y)" onClick={redo}><Icon name="redo" /></button>
        </div>

        <div className="mx-toolbar-group">
          <button
            type="button"
            className={"mx-tool" + (page?.bookmarked ? " mx-tool--active" : "")}
            title="Lesezeichen setzen oder entfernen"
            onClick={() => void toggleBookmark()}
          >
            <Icon name={page?.bookmarked ? "bookmarkFilled" : "bookmark"} />
          </button>
          <button type="button" className="mx-tool" title="Verkleinern" onClick={() => zoomStep(-1)}><Icon name="zoomOut" /></button>
          <button type="button" className="mx-tool" title="Vergrößern" onClick={() => zoomStep(1)}><Icon name="zoomIn" /></button>
          <select
            className="mx-zoom"
            aria-label="Seitengröße"
            value={String(zoom)}
            onChange={event => {
              const value = event.target.value;
              setZoom(value === "width" || value === "page" ? value : Number(value));
            }}
          >
            <option value="width">Seitenbreite</option>
            <option value="page">Ganze Seite</option>
            {ZOOM_STEPS.map(step => <option key={step} value={step}>{Math.round(step * 100)} %</option>)}
            {typeof zoom === "number" && !ZOOM_STEPS.includes(zoom) && <option value={zoom}>{Math.round(zoom * 100)} %</option>}
          </select>
          <button
            type="button"
            className={"mx-tool" + (fullscreen ? " mx-tool--active" : "")}
            title={fullscreen ? "Vollbild verlassen" : "Vollbild"}
            onClick={() => void toggleFullscreen()}
          >
            <Icon name="fullscreen" />
          </button>
        </div>
      </header>

      <div className="mx-body">
        {panelOpen && service && (
          <SidePanel
            tab={panelTab}
            onTabChange={setPanelTab}
            onClose={() => setPanelOpen(false)}
            outline={outline}
            page={page}
            lessonNumber={lesson?.number ?? 0}
            selectedExerciseId={selectedExerciseId}
            onSelectExercise={id => setSelectedExerciseId(id === selectedExerciseId ? "" : id)}
            onOpenPage={number => { openPage(number); if (!fullscreen) { setPanelOpen(false); } }}
            bookmarks={bookmarks}
            service={service}
            onPractiseVocabulary={() => teacher?.say(
              "Frag mich bitte Vokabeln" + (lesson ? " aus Lektion " + lesson.number : "") + " ab. "
              + "[maestro_vocabulary_due: courseId=" + courseId + (lesson ? ", lessonNumber=" + lesson.number : "")
              + "; Ergebnisse mit maestro_vocabulary_review speichern]")}
          />
        )}

        <main className="mx-viewer" ref={viewerRef}>
          {pageError ? (
            <div className="mx-message mx-message--error">{pageError}</div>
          ) : page ? (
            <BookPageView
              page={page}
              layer={page.annotations}
              displayWidth={displayWidth}
              tool={tool}
              penColor={penColor}
              penWidth={1.5}
              highlightColor={0xffffe600 | 0}
              selectedExerciseId={selectedExerciseId}
              onSelectExercise={setSelectedExerciseId}
              onAnswerChange={handleAnswerChange}
              onLayerChange={layer => changeLayer(layer)}
            />
          ) : (
            <div className="mx-message">Seite wird geladen …</div>
          )}
          {loading && page && <div className="mx-loading" aria-live="polite">Lädt …</div>}
        </main>
      </div>

      <footer className="mx-teacher">
        <div className="mx-teacher-actions">
          <span className="mx-teacher-label">
            {selectedExercise ? "Aufgabe " + selectedExercise.number : "Lehrer"}
          </span>
          {selectedExercise && EXERCISE_ACTIONS.map(item => (
            <button key={item.action} type="button" className="mx-chip-button" onClick={() => void askTeacher(item.action)}>
              <Icon name={item.icon} size={16} /> {item.label}
            </button>
          ))}
          {!selectedExercise && (
            <span className="mx-muted mx-teacher-hint">Klick in eine Lücke oder wähle eine Aufgabe, dann hilft dir ChatGPT dabei.</span>
          )}
          <span className="mx-teacher-divider" />
          {PAGE_ACTIONS.map(item => (
            <button
              key={item.action}
              type="button"
              className="mx-chip-button mx-chip-button--quiet"
              title={item.label}
              onClick={() => void askTeacher(item.action)}
            >
              <Icon name={item.icon} size={16} /> <span className="mx-chip-label">{item.label}</span>
            </button>
          ))}
        </div>
        <nav className="mx-pager" aria-label="Seiten">
          <span className="mx-status" role="status">{status}</span>
          <span className="mx-muted">PDF {pageNumber}</span>
          <button type="button" className="mx-flat" title="Vorherige Seite (Bild ↑)" onClick={() => openPage(pageNumber - 1)}>
            <Icon name="previous" size={18} />
          </button>
          <input
            className="mx-page-input"
            aria-label="Buchseite"
            value={pageInput}
            onChange={event => setPageInput(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") { submitPageInput(); } }}
            onBlur={submitPageInput}
          />
          <span className="mx-muted">von {outline.pageCount}</span>
          <button type="button" className="mx-flat" title="Nächste Seite (Bild ↓)" onClick={() => openPage(pageNumber + 1)}>
            <Icon name="next" size={18} />
          </button>
        </nav>
      </footer>
    </div>
  );
}

export default MaestroApp;
