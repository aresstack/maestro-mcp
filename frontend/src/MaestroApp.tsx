import { useApp } from "@modelcontextprotocol/ext-apps/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { MaestroTeacher } from "./application/MaestroTeacher";
import { AnswerEditor } from "./components/AnswerEditor";
import { AudioTracks } from "./components/AudioTracks";
import { AudioTranscriptBar } from "./components/AudioTranscriptBar";
import { BookPageView } from "./components/BookPageView";
import type { DrawingTool } from "./components/BookPageView";
import { SidePanel } from "./components/SidePanel";
import { OverwriteDialog } from "./components/OverwriteDialog";
import { SyncDialog } from "./components/SyncDialog";
import type { PanelTab } from "./components/SidePanel";
import { TeacherPanel } from "./components/TeacherPanel";
import type { TeachingButton } from "./components/TeacherPanel";
import { Toolbar } from "./components/Toolbar";
import { useTouchGestures } from "./components/useTouchGestures";
import type { Dock, MenuChoice, ToolDefinition } from "./components/Toolbar";
import type {
  AnnotationLayer,
  AudioTrack,
  BookmarkEntry,
  BookOutline,
  BookPage,
  Bounds,
  Lesson,
  Chapter,
  OverwriteRequest,
  PageExercise,
  SyncPlan,
  SyncResolution,
  TeacherMessage,
  TeachingAction,
  VocabularyViewRequest
} from "./domain/book";
import { lessonOfPage } from "./domain/book";
import { MaestroBookService } from "./infrastructure/MaestroBookService";
import { McpHostGateway } from "./infrastructure/McpHostGateway";

type ZoomMode = "width" | "page" | number;

/** Dieselben Werkzeuge und Tastenkürzel wie im Swing-Programm. */
const TOOLS: ToolDefinition[] = [
  { tool: "INK", icon: "pen", label: "Stift", description: "Freihand schreiben und zeichnen", key: "P" },
  { tool: "HIGHLIGHT", icon: "marker", label: "Text markieren", description: "Textstellen farbig hervorheben", key: "M" },
  { tool: "TEXT", icon: "text", label: "Text eingeben", description: "Text an beliebiger Stelle einfügen", key: "T" },
  { tool: "COMMENT", icon: "comment", label: "Kommentieren", description: "Kommentar an eine Stelle heften", key: "K" },
  { tool: "COVER", icon: "cover", label: "Text verbergen", description: "Bereich verdecken, z. B. Lösungen oder Vokabeln", key: "V" },
  { tool: "ERASER", icon: "eraser", label: "Löschen", description: "Eigene Markierungen anklicken, um sie zu löschen", key: "L" }
];

const PEN_COLORS: Array<{ argb: number; name: string }> = [
  { argb: 0xff1a3c8c | 0, name: "Blau" },
  { argb: 0xffc0392b | 0, name: "Rot" },
  { argb: 0xff1e8449 | 0, name: "Grün" },
  { argb: 0xff1f2933 | 0, name: "Schwarz" }
];

const EXERCISE_ACTIONS: TeachingButton[] = [
  { action: "EXPLAIN_EXERCISE", icon: "explain", label: "Erklären", description: "Was die Aufgabe verlangt" },
  { action: "HINT", icon: "hint", label: "Hinweis", description: "Ein kleiner Tipp für die nächste offene Lücke" },
  { action: "CHECK_ANSWER", icon: "check", label: "Prüfen", description: "Deine Antworten prüfen lassen" },
  { action: "EXPLAIN_MISTAKE", icon: "quiz", label: "Fehler erklären", description: "Warum eine Antwort falsch ist" },
  { action: "SIMILAR_EXAMPLE", icon: "example", label: "Beispiel", description: "Neue Beispielsätze mit derselben Struktur" },
  { action: "SHOW_SOLUTION", icon: "solution", label: "Lösung", description: "Die Lösung mit Begründung" }
];

const PAGE_ACTIONS: TeachingButton[] = [
  { action: "QUIZ", icon: "quiz", label: "Abfragen", description: "Fragen zu dieser Seite" },
  { action: "DIALOG", icon: "dialog", label: "Dialog üben", description: "Einen kurzen Rollendialog üben" },
  { action: "GRAMMAR_REVIEW", icon: "grammar", label: "Grammatik", description: "Die Grammatik der Lektion wiederholen" },
  { action: "SUGGEST_ACTIVITY", icon: "compass", label: "Was als Nächstes?", description: "Vorschläge für die nächsten Schritte" }
];

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PAGE_GAP = 16;
const VIEWER_PADDING = 12;
const DEFAULT_ASPECT = 793.7 / 595.3;
const ANSWER_SAVE_DELAY = 700;
const ANNOTATION_SAVE_DELAY = 600;
const REPLY_POLL_INTERVAL = 2500;
const REPLY_TIMEOUT = 180000;
/** So oft holt die App Änderungen aus dem Chat (diktierte Antworten, Bewertungen, Lehrerantworten). */
const SYNC_INTERVAL = 6000;
/** So lange nach einer eigenen Eingabe gilt der Wert in der App, damit ältere Serverstände ihn nicht überschreiben. */
const LOCAL_EDIT_GRACE = 8000;
const CSS_PIXELS_PER_POINT = 96 / 72;
/** Touch-Geräte (Tablet, Handy) schreiben in den Eingabedialog statt in die kleinen Felder auf der Seite. */
const TOUCH_FIRST = window.matchMedia("(pointer: coarse)").matches;
/** Unter dieser Breite (Handy, Tablet hochkant) passt die Werkzeugleiste kompakt in eine Zeile. */
const COMPACT_WIDTH = 900;
const LAST_PAGE_KEY = "maestro.lastPdfPage";
const ZOOM_KEY = "maestro.zoom";
const PANEL_KEY = "maestro.panel";
const PANEL_WIDTH_KEY = "maestro.panelWidth";
const DOCK_KEY = "maestro.dock";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Im eingebetteten Rahmen kann der Speicher gesperrt sein; dann gelten beim nächsten Mal die Vorgaben.
  }
}

function readZoom(): ZoomMode {
  const value = read(ZOOM_KEY);
  return value === "page" ? "page" : value && Number(value) > 0 ? Number(value) : "width";
}

/** Auf breiten Bildschirmen steht die Werkzeugleiste links, damit die Höhe dem Buch bleibt. */
function readDock(): Dock {
  const value = read(DOCK_KEY);
  if (value === "top" || value === "left" || value === "right") {
    return value;
  }
  return window.innerWidth > window.innerHeight * 1.3 ? "left" : "top";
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

function exerciseArea(exercise: PageExercise): Bounds {
  let area = exercise.bounds;
  exercise.answerFields.forEach(field => {
    area = area.right > area.left && area.top > area.bottom
      ? {
          left: Math.min(area.left, field.bounds.left), bottom: Math.min(area.bottom, field.bounds.bottom),
          right: Math.max(area.right, field.bounds.right), top: Math.max(area.top, field.bounds.top)
        }
      : field.bounds;
  });
  return area;
}

function MaestroApp() {
  const { app, isConnected, error: connectionError } = useApp({
    appInfo: { name: "Maestro", version: "0.9.0" },
    capabilities: { availableDisplayModes: ["inline", "fullscreen"] },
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
  const [pages, setPages] = useState<Record<number, BookPage>>({});
  const [pageErrors, setPageErrors] = useState<Record<number, string>>({});
  const [loadError, setLoadError] = useState("");
  const [status, setStatus] = useState("");
  const [currentPage, setCurrentPage] = useState(0);
  const [selection, setSelection] = useState<{ page: number; exerciseId: string } | null>(null);
  const [tool, setTool] = useState<DrawingTool>(null);
  const [penColor, setPenColor] = useState(PEN_COLORS[0].argb);
  const [zoom, setZoom] = useState<ZoomMode>(readZoom);
  const [dock, setDock] = useState<Dock>(readDock);
  const [dragging, setDragging] = useState<Dock | null>(null);
  const [compact, setCompact] = useState(window.innerWidth < COMPACT_WIDTH);
  /** Offener Eingabedialog: Seite, Übung und die Lücke, die den Fokus bekommt. */
  const [editor, setEditor] = useState<{
    page: number; exerciseId: string; fieldId: string; anchor: { left: number; top: number; bottom: number };
  } | null>(null);
  const [panelOpen, setPanelOpen] = useState(read(PANEL_KEY) === "open");
  const [panelWidth, setPanelWidth] = useState(Math.max(260, Math.min(460, Number(read(PANEL_WIDTH_KEY)) || 300)));
  const [panelTab, setPanelTab] = useState<PanelTab>("exercises");
  const [vocabularyRequest, setVocabularyRequest] = useState<VocabularyViewRequest | null>(null);
  const [messages, setMessages] = useState<TeacherMessage[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncPlan, setSyncPlan] = useState<SyncPlan | null>(null);
  /** Vorschauen, über die schon entschieden wurde; sie sollen nicht erneut aufgehen. */
  const decidedSyncs = useRef(new Set<string>());
  const syncPlanRef = useRef<SyncPlan | null>(null);
  syncPlanRef.current = syncPlan;
  const [overwrite, setOverwrite] = useState<OverwriteRequest | null>(null);
  const overwriteRef = useRef<OverwriteRequest | null>(null);
  overwriteRef.current = overwrite;
  const [fullscreen, setFullscreen] = useState(false);
  const [bottomInset, setBottomInset] = useState(0);
  const [viewer, setViewer] = useState({ width: 800, height: 700 });
  const [scrollTop, setScrollTop] = useState(0);

  const appRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  /** Scrollstand, den der nächste Umbruch nach einem Zwei-Finger-Zoom einnehmen soll. */
  const pendingScroll = useRef<{ top: number; left: number } | null>(null);
  const pagesRef = useRef<Record<number, BookPage>>({});
  const loading = useRef(new Set<number>());
  const undoStacks = useRef(new Map<number, AnnotationLayer[]>());
  const redoStacks = useRef(new Map<number, AnnotationLayer[]>());
  const answerTimers = useRef(new Map<string, { timer: number; run: () => Promise<void> }>());
  const annotationTimers = useRef(new Map<number, { timer: number; run: () => Promise<void> }>());
  const localEdits = useRef(new Map<string, number>());
  const startPage = useRef(0);
  const anchorPage = useRef(0);
  const laidOut = useRef(false);

  const storePage = useCallback((page: BookPage) => {
    pagesRef.current = { ...pagesRef.current, [page.pdfPageNumber]: page };
    setPages(pagesRef.current);
  }, []);

  // Größe des Anzeigebereichs verfolgen, damit Seitenbreite, ganze Seite und Spaltenzahl passen.
  useEffect(() => {
    const element = viewerRef.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(entries => {
      const rect = entries[0].contentRect;
      setViewer({ width: Math.max(280, rect.width), height: Math.max(280, rect.height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [outline]);

  // Vollbildmodus der ChatGPT-Oberfläche verfolgen.
  useEffect(() => {
    if (!app) {
      return;
    }
    // ChatGPT legt seine Eingabeleiste über den unteren Rand; der gemeldete Sicherheitsabstand hält ihn frei.
    const apply = () => {
      const context = app.getHostContext();
      setFullscreen(context?.displayMode === "fullscreen");
      setBottomInset(context?.safeAreaInsets?.bottom ?? 0);
    };
    apply();
    app.onhostcontextchanged = apply;
  }, [app]);

  // Fehlersuche Vollbild: einmal festhalten, welchen Anzeigemodus und welche Maße ChatGPT der App meldet.
  useEffect(() => {
    if (!app || !isConnected) {
      return;
    }
    const context = app.getHostContext();
    const openai = (window as unknown as { openai?: Record<string, unknown> }).openai;
    const rawResponseMetadata = openai?.toolResponseMetadata;
    const responseMetadata = rawResponseMetadata && typeof rawResponseMetadata === "object"
      ? rawResponseMetadata as Record<string, unknown> : null;
    void app.callServerTool({ name: "maestro_diagnose_report", arguments: { report: {
      source: "Maestro-App beim Start",
      device: navigator.userAgent,
      window: window.innerWidth + " × " + window.innerHeight + " px, Pixeldichte " + (window.devicePixelRatio || 1),
      hostInfo: JSON.stringify(app.getHostVersion() ?? null),
      hostCapabilities: JSON.stringify(app.getHostCapabilities() ?? null),
      windowOpenaiFunctions: openai
        ? Object.keys(openai).filter(key => typeof openai[key] === "function").join(", ") : "-",
      hostContext: JSON.stringify({
        displayMode: context?.displayMode, availableDisplayModes: context?.availableDisplayModes,
        platform: context?.platform, containerDimensions: context?.containerDimensions,
        safeAreaInsets: context?.safeAreaInsets, deviceCapabilities: context?.deviceCapabilities
      }),
      windowOpenai: JSON.stringify(openai ? {
        displayMode: openai.displayMode, maxHeight: openai.maxHeight, safeArea: openai.safeArea,
        requestDisplayMode: typeof openai.requestDisplayMode,
        toolOutput: openai.toolOutput ?? null,
        toolResponseMetadata: responseMetadata ? {
          status: responseMetadata.status,
          hasCallToolResult: responseMetadata.call_tool_result != null,
          hasMcpToolResult: responseMetadata.mcp_tool_result != null
        } : null
      } : null)
    } } }).catch(() => undefined);
  }, [app, isConnected]);

  useEffect(() => {
    const update = () => setCompact(window.innerWidth < COMPACT_WIDTH);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  // Die kompakte Leiste steht immer oben, damit dem Buch die volle Breite bleibt.
  const layoutDock: Dock = compact ? "top" : dock;

  useEffect(() => { remember(ZOOM_KEY, String(zoom)); }, [zoom]);
  useEffect(() => { remember(PANEL_KEY, panelOpen ? "open" : "closed"); }, [panelOpen]);
  useEffect(() => { remember(PANEL_WIDTH_KEY, String(panelWidth)); }, [panelWidth]);
  useEffect(() => { remember(DOCK_KEY, dock); }, [dock]);

  // Kurs, Buchaufbau und Lehrer-Verlauf laden.
  useEffect(() => {
    if (!gateway || !service || !isConnected) {
      return;
    }
    let cancelled = false;
    gateway.callServerTool<Array<{ id: string; title: string }>>("maestro_list_courses", {})
      .then(async courses => {
        const course = courses[0];
        if (!course) {
          throw new Error("Es ist kein Kurs eingerichtet.");
        }
        const loaded = await service.outline(course.id);
        if (cancelled) {
          return;
        }
        const last = Number(read(LAST_PAGE_KEY)) || 0;
        startPage.current = last >= 1 && last <= loaded.pageCount ? last : loaded.lessons[0]?.coursebookFirstPage ?? 1;
        anchorPage.current = startPage.current;
        setCourseId(course.id);
        setCourseTitle(course.title);
        setBookmarks(loaded.bookmarks);
        setCurrentPage(startPage.current);
        setOutline(loaded);
        service.conversation(course.id).then(history => { if (!cancelled) { setMessages(history); } })
          .catch(() => undefined);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError("Der Kurs konnte nicht geladen werden: " + errorText(error));
        }
      });
    return () => { cancelled = true; };
  }, [gateway, service, isConnected]);

  // Seitenmaße: Seiten stehen in Zeilen untereinander; wenn die Breite reicht, mehrere nebeneinander.
  const sample = Object.values(pages)[0];
  const aspect = sample ? sample.heightPoints / sample.widthPoints : DEFAULT_ASPECT;
  const pageWidthPoints = sample ? sample.widthPoints : 595.3;
  const availableWidth = viewer.width - 2 * VIEWER_PADDING;
  const displayWidth = zoom === "width"
    ? availableWidth
    : zoom === "page"
      ? Math.min(availableWidth, (viewer.height - 2 * VIEWER_PADDING) / aspect)
      : pageWidthPoints * CSS_PIXELS_PER_POINT * zoom;
  const pageHeight = displayWidth * aspect;
  const columns = Math.max(1, Math.floor((availableWidth + PAGE_GAP) / (displayWidth + PAGE_GAP)));
  const row = pageHeight + PAGE_GAP;
  const pageCount = outline?.pageCount ?? 0;
  const rowCount = Math.ceil(pageCount / columns);
  const rowOf = useCallback((page: number) => Math.floor((page - 1) / columns), [columns]);

  const displayWidthRef = useRef(displayWidth);
  displayWidthRef.current = displayWidth;

  // Zwei Finger zoomen um den Punkt zwischen den Fingern; Wischen öffnet und schließt die Seitenleiste.
  useTouchGestures({
    viewer: viewerRef,
    panel: panelRef,
    currentWidth: () => displayWidthRef.current,
    onPinch: (startWidth, scale, focusX, focusY) => {
      const element = viewerRef.current;
      const naturalWidth = pageWidthPoints * CSS_PIXELS_PER_POINT;
      const width = Math.max(naturalWidth * 0.4, Math.min(naturalWidth * 3, startWidth * scale));
      const factor = width / displayWidthRef.current;
      if (!element || Math.abs(factor - 1) < 0.01) {
        return;
      }
      pendingScroll.current = {
        top: (element.scrollTop + focusY) * factor - focusY,
        left: (element.scrollLeft + focusX) * factor - focusX
      };
      setZoom(width / naturalWidth);
    },
    swipeEnabled: () => tool === null,
    onDoubleTap: y => {
      // Zurück auf Seitenbreite; die angetippte Stelle bleibt auf derselben Höhe im Bild.
      const element = viewerRef.current;
      if (!element) {
        return;
      }
      const factor = availableWidth / displayWidthRef.current;
      pendingScroll.current = { top: (element.scrollTop + y) * factor - y, left: 0 };
      setZoom("width");
    },
    onOpenPanel: () => setPanelOpen(true),
    onClosePanel: () => setPanelOpen(false),
    attachKey: String(Boolean(outline)) + panelOpen
  });

  const requestWidth = useMemo(() => {
    const wanted = displayWidth * (window.devicePixelRatio || 1);
    return Math.max(600, Math.min(2000, Math.ceil(wanted / 200) * 200));
  }, [displayWidth]);

  // Beim ersten Anzeigen zur Startseite springen; bei Zoom- oder Spaltenwechsel bei derselben Seite bleiben.
  useLayoutEffect(() => {
    const element = viewerRef.current;
    if (!element || !outline) {
      return;
    }
    if (pendingScroll.current) {
      element.scrollTop = Math.max(0, pendingScroll.current.top);
      element.scrollLeft = Math.max(0, pendingScroll.current.left);
      pendingScroll.current = null;
    } else {
      element.scrollTop = rowOf(anchorPage.current || startPage.current) * row;
    }
    laidOut.current = true;
    setScrollTop(element.scrollTop);
  }, [row, columns, outline, rowOf]);

  const handleScroll = useCallback(() => {
    const element = viewerRef.current;
    if (element) {
      setScrollTop(element.scrollTop);
    }
  }, []);

  const firstRow = Math.max(0, Math.floor((scrollTop - VIEWER_PADDING) / row));
  const lastRow = Math.min(rowCount - 1, Math.floor((scrollTop + viewer.height) / row));
  const renderFirst = Math.max(1, (firstRow - 1) * columns + 1);
  const renderLast = Math.min(pageCount, (lastRow + 2) * columns);

  // Die erste Seite der Zeile im oberen Fensterdrittel gilt als aktuelle Seite.
  useEffect(() => {
    if (!outline || !laidOut.current) {
      return;
    }
    const currentRow = Math.max(0, Math.min(rowCount - 1, Math.floor((scrollTop + viewer.height * 0.3) / row)));
    const page = Math.min(pageCount, currentRow * columns + 1);
    setCurrentPage(page);
    anchorPage.current = page;
  }, [scrollTop, row, viewer.height, pageCount, outline, columns, rowCount]);

  useEffect(() => {
    if (currentPage > 0) {
      remember(LAST_PAGE_KEY, String(currentPage));
    }
  }, [currentPage]);

  // Sichtbare Seiten und ihre Nachbarn laden; schärfer nachladen, wenn gezoomt wurde.
  useEffect(() => {
    if (!service || !courseId || !outline) {
      return;
    }
    const wanted: number[] = [];
    const center = currentPage || renderFirst;
    for (let number = renderFirst; number <= renderLast; number++) {
      wanted.push(number);
    }
    wanted.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
    wanted.forEach(number => {
      const cached = pagesRef.current[number];
      if ((cached && cached.image.widthPixels >= requestWidth * 0.9) || loading.current.has(number)) {
        return;
      }
      loading.current.add(number);
      service.page(courseId, number, requestWidth)
        .then(loaded => {
          const existing = pagesRef.current[number];
          storePage(existing ? { ...loaded, exercises: existing.exercises, annotations: existing.annotations } : loaded);
        })
        .catch((error: unknown) => setPageErrors(current => ({ ...current, [number]: errorText(error) })))
        .finally(() => loading.current.delete(number));
    });
  }, [service, courseId, outline, renderFirst, renderLast, requestWidth, currentPage, storePage]);

  // Auf Seiten ohne Lektion (Vorspann, Panorama, Grammatik) bleibt die zuletzt gelesene Lektion gewählt, statt auf
  // „alle Lektionen“ zurückzufallen; Buch, Vokabeln, Lehrer und Fortschritt nutzen dieselbe Lektion.
  const pageLesson = outline && currentPage > 0 ? lessonOfPage(outline, currentPage) : null;
  const [knownLesson, setKnownLesson] = useState<Lesson | null>(null);
  useEffect(() => {
    if (pageLesson && pageLesson.number !== knownLesson?.number) {
      setKnownLesson(pageLesson);
    }
  }, [pageLesson, knownLesson]);
  const lesson = pageLesson ?? knownLesson;
  const contextPageNumber = selection?.page ?? currentPage;
  const contextPage = pages[contextPageNumber] ?? null;
  const selectedExercise: PageExercise | null = selection
    ? pages[selection.page]?.exercises.find(exercise => exercise.id === selection.exerciseId) ?? null
    : null;
  const labelOf = useCallback((number: number) => outline?.pageLabels[number - 1] ?? String(number), [outline]);

  // ChatGPT den aktuellen Stand mitteilen, damit auch Fragen im Chat sich auf Seite und Aufgabe beziehen.
  useEffect(() => {
    if (!teacher || !contextPage) {
      return;
    }
    const timer = window.setTimeout(() => {
      const lessonOfContext = (outline ? lessonOfPage(outline, contextPage.pdfPageNumber) : null) ?? lesson;
      teacher.updateContext(courseTitle, lessonOfContext ? lessonOfContext.number + ". " + lessonOfContext.title : "",
        contextPage, labelOf(contextPage.pdfPageNumber), selectedExercise)
        .catch(error => console.error("Lernstand nicht übertragen", error));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [teacher, contextPage, selectedExercise, courseTitle, outline, labelOf, lesson]);

  const flushSaves = useCallback(async () => {
    const pending = [...answerTimers.current.values(), ...annotationTimers.current.values()];
    answerTimers.current.clear();
    annotationTimers.current.clear();
    pending.forEach(entry => window.clearTimeout(entry.timer));
    await Promise.all(pending.map(entry => entry.run()));
  }, []);

  const handleAnswerChange = useCallback((page: BookPage, exercise: PageExercise, fieldId: string, text: string) => {
    if (!service) {
      return;
    }
    const current = pagesRef.current[page.pdfPageNumber] ?? page;
    storePage({
      ...current,
      exercises: current.exercises.map(item => item.id !== exercise.id ? item : {
        ...item,
        answerFields: item.answerFields.map(field => field.id === fieldId ? { ...field, response: text } : field)
      })
    });
    setSelection({ page: page.pdfPageNumber, exerciseId: exercise.id });
    const key = page.pdfPageNumber + "#" + exercise.id + "#" + fieldId;
    localEdits.current.set(key, Date.now());
    const existing = answerTimers.current.get(key);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const run = () => service.saveAnswer(courseId, page.pdfPageNumber, exercise.id, fieldId, text)
      .then(() => setStatus(""))
      .catch((error: unknown) => setStatus("Antwort nicht gespeichert: " + errorText(error)));
    answerTimers.current.set(key, {
      run,
      timer: window.setTimeout(() => { answerTimers.current.delete(key); void run(); }, ANSWER_SAVE_DELAY)
    });
  }, [service, courseId, storePage]);

  const changeLayer = useCallback((pageNumber: number, layer: AnnotationLayer, recordUndo = true) => {
    const page = pagesRef.current[pageNumber];
    if (!page || !service) {
      return;
    }
    if (recordUndo) {
      const undo = undoStacks.current.get(pageNumber) ?? [];
      undo.push(page.annotations);
      undoStacks.current.set(pageNumber, undo.slice(-50));
      redoStacks.current.set(pageNumber, []);
    }
    storePage({ ...page, annotations: layer });
    localEdits.current.set(String(pageNumber), Date.now());
    const existing = annotationTimers.current.get(pageNumber);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const run = () => service.saveAnnotations(courseId, pageNumber, layer)
      .then(() => setStatus(""))
      .catch((error: unknown) => setStatus("Markierungen nicht gespeichert: " + errorText(error)));
    annotationTimers.current.set(pageNumber, {
      run,
      timer: window.setTimeout(() => { annotationTimers.current.delete(pageNumber); void run(); }, ANNOTATION_SAVE_DELAY)
    });
  }, [service, courseId, storePage]);

  const undoOrRedo = useCallback((undo: boolean) => {
    const pageNumber = contextPageNumber;
    const page = pagesRef.current[pageNumber];
    if (!page) {
      return;
    }
    const from = (undo ? undoStacks : redoStacks).current.get(pageNumber) ?? [];
    const to = (undo ? redoStacks : undoStacks).current.get(pageNumber) ?? [];
    const layer = from.pop();
    if (layer) {
      to.push(page.annotations);
      (undo ? redoStacks : undoStacks).current.set(pageNumber, to);
      changeLayer(pageNumber, layer, false);
    }
  }, [contextPageNumber, changeLayer]);

  const scrollToPage = useCallback((number: number, offset = 0) => {
    const element = viewerRef.current;
    if (!element || !outline) {
      return;
    }
    const target = Math.max(1, Math.min(outline.pageCount, number));
    void flushSaves();
    element.scrollTo({ top: rowOf(target) * row + offset });
  }, [outline, row, rowOf, flushSaves]);
  // Für Blätterwünsche der KI aus der Abfrageschleife, die nicht bei jeder Größenänderung neu startet.
  const scrollToPageRef = useRef(scrollToPage);
  scrollToPageRef.current = scrollToPage;

  const openPageByLabel = (value: string) => {
    if (!outline) {
      return;
    }
    const byLabel = outline.pageLabels.indexOf(value);
    scrollToPage(byLabel >= 0 ? byLabel + 1 : Number(value) || currentPage);
  };

  /** Aufgabe auswählen; aus der Seitenleiste heraus wird sie auf der Buchseite angesteuert. */
  const selectExercise = useCallback((pageNumber: number, exerciseId: string, reveal: boolean) => {
    setSelection(exerciseId ? { page: pageNumber, exerciseId } : null);
    const exercise = pagesRef.current[pageNumber]?.exercises.find(item => item.id === exerciseId);
    if (reveal && exercise && viewerRef.current) {
      const page = pagesRef.current[pageNumber];
      const area = exerciseArea(exercise);
      const top = (page.heightPoints - area.top) / page.heightPoints * pageHeight;
      viewerRef.current.scrollTo({ top: rowOf(pageNumber) * row + Math.max(0, top - 40), behavior: "smooth" });
    }
  }, [pageHeight, row, rowOf]);

  /** Eine neue Antwort des Lehrers sofort zeigen: Seitenleiste auf, Tab „Lehrer“. */
  const showTeacher = useCallback(() => {
    setPanelOpen(true);
    setPanelTab("teacher");
  }, []);

  /** Zeitpunkt der neuesten Lehrerantwort laut Server; danach eintreffende Antworten sind neu. */
  const latestTeacherReply = (history: TeacherMessage[]) => history
    .filter(message => message.role === "TEACHER")
    .reduce((latest, message) => Math.max(latest, message.createdAtEpochMillis), 0);

  /**
   * Nach einer Frage an ChatGPT den Verlauf abfragen, bis eine neuere Antwort des Lehrers da ist; ChatGPT schreibt
   * sie mit maestro_reply in Maestro. Verglichen wird der Zeitpunkt, nicht die Anzahl, weil der Server nur die
   * letzten Einträge liefert.
   */
  const awaitReply = useCallback(async (repliedBefore: number) => {
    if (!service) {
      return;
    }
    setWaiting(true);
    const deadline = Date.now() + REPLY_TIMEOUT;
    try {
      while (Date.now() < deadline) {
        await new Promise(resolve => window.setTimeout(resolve, REPLY_POLL_INTERVAL));
        const history = await service.conversation(courseId);
        if (latestTeacherReply(history) > repliedBefore) {
          setMessages(history);
          showTeacher();
          setStatus("");
          return;
        }
      }
      setStatus("Der Lehrer hat noch nicht geantwortet – seine Antwort steht eventuell im Chat.");
    } catch (error: unknown) {
      setStatus("Antwort des Lehrers konnte nicht geladen werden: " + errorText(error));
    } finally {
      setWaiting(false);
    }
  }, [service, courseId, showTeacher]);

  /** Den aktuellen Stand des Verlaufs vom Server holen, bevor ChatGPT gefragt wird. */
  const replyBaseline = useCallback(async () => {
    if (!service) {
      return 0;
    }
    try {
      return latestTeacherReply(await service.conversation(courseId));
    } catch {
      return latestTeacherReply(messages);
    }
  }, [service, courseId, messages]);

  const visibleRef = useRef({ first: 0, last: 0, waiting: false, repliedAt: 0 });
  visibleRef.current = { first: renderFirst, last: renderLast, waiting, repliedAt: latestTeacherReply(messages) };

  /**
   * Änderungen aus dem Chat übernehmen: Was ChatGPT dort einträgt oder bewertet, erscheint ohne Neuladen. Werte,
   * die der Lernende gerade selbst bearbeitet, bleiben unangetastet.
   */
  useEffect(() => {
    if (!service || !courseId) {
      return;
    }
    let busy = false;
    let tick = 0;
    const recent = (key: string) => Date.now() - (localEdits.current.get(key) ?? 0) < LOCAL_EDIT_GRACE;
    const sync = async () => {
      if (busy || document.visibilityState === "hidden") {
        return;
      }
      busy = true;
      tick++;
      try {
        const { first, last, waiting: awaiting, repliedAt } = visibleRef.current;
        const numbers: number[] = [];
        for (let number = first; number <= last && numbers.length < 8; number++) {
          if (pagesRef.current[number]) {
            numbers.push(number);
          }
        }
        if (numbers.length > 0) {
          const focusedKey = (document.activeElement as HTMLElement | null)?.dataset?.fieldKey ?? "";
          const state = await service.pageState(courseId, numbers);
          state.pages.forEach(fresh => {
            const local = pagesRef.current[fresh.pdfPageNumber];
            if (!local) {
              return;
            }
            const exercises = fresh.exercises.map(exercise => {
              const mine = local.exercises.find(item => item.id === exercise.id);
              return !mine ? exercise : {
                ...exercise,
                answerFields: exercise.answerFields.map(field => {
                  const key = fresh.pdfPageNumber + "#" + exercise.id + "#" + field.id;
                  const own = mine.answerFields.find(item => item.id === field.id);
                  const keepOwn = own && (key === focusedKey || recent(key) || answerTimers.current.has(key));
                  return keepOwn ? { ...field, response: own.response } : field;
                })
              };
            });
            const annotations = annotationTimers.current.has(fresh.pdfPageNumber)
              || recent(String(fresh.pdfPageNumber)) ? local.annotations : fresh.annotations;
            if (JSON.stringify(exercises) !== JSON.stringify(local.exercises)
              || JSON.stringify(annotations) !== JSON.stringify(local.annotations)) {
              storePage({ ...local, exercises, annotations });
            }
          });
        }
        // Ein Abgleich, den die KI vorbereitet hat, wartet auf Bestätigung durch den Lernenden.
        // Bei jedem Durchlauf, damit ein Wunsch aus dem Live-Unterricht („Zeige mir die Vokabeln …“) bald erscheint.
        const pending = await service.pending(courseId);
        if (!syncPlanRef.current && !overwriteRef.current) {
          if (pending.sync?.requestId && !decidedSyncs.current.has(pending.sync.requestId)) {
            setSyncPlan(pending.sync);
          } else if (pending.overwrite && !decidedSyncs.current.has(pending.overwrite.requestId)) {
            setOverwrite(pending.overwrite);
          }
        }
        // „Geh auf Seite 128“: die KI blättert das Buch um; die Seitenleiste bleibt, wie sie ist.
        if (pending.navigate && !decidedSyncs.current.has(pending.navigate.requestId)) {
          decidedSyncs.current.add(pending.navigate.requestId);
          scrollToPageRef.current(pending.navigate.pdfPageNumber);
        }
        if (pending.vocabulary && !decidedSyncs.current.has(pending.vocabulary.requestId)) {
          decidedSyncs.current.add(pending.vocabulary.requestId);
          setVocabularyRequest(pending.vocabulary);
          setPanelTab("vocabulary");
          setPanelOpen(true);
        }
        // Lehrerantworten, die im Chat ausgelöst wurden; während die App selbst wartet, fragt awaitReply ab.
        if (!awaiting && tick % 2 === 0) {
          const history = await service.conversation(courseId);
          if (latestTeacherReply(history) > repliedAt) {
            setMessages(history);
            showTeacher();
          }
        }
      } catch (error: unknown) {
        console.warn("Abgleich mit dem Chat fehlgeschlagen", error);
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(() => { void sync(); }, SYNC_INTERVAL);
    return () => window.clearInterval(timer);
  }, [service, courseId, storePage, showTeacher]);

  /**
   * Praxistest: einen Hörtext als Audio an ChatGPT schicken. Erst als Nachricht mit Audio-Anhang; nimmt ChatGPT
   * die nicht an und bietet window.openai.uploadFile, dann als hochgeladene Datei mit einer Textnachricht.
   */
  const sendAudioToChat = useCallback(async (track: AudioTrack, lessonNumber: number, pageLabel: string) => {
    if (!service || !gateway) {
      return;
    }
    setPanelOpen(true);
    setPanelTab("teacher");
    setStatus("Hörtext „" + track.title + "“ wird an ChatGPT geschickt …");
    try {
      const audio = await service.audioData(courseId, lessonNumber, track.id);
      const prompt = "Hör dir diesen Hörtext an („" + track.title + "“, Buchseite " + pageLabel + ") und schreib "
        + "wörtlich auf Spanisch ab, was gesagt wird. Wenn bei dir kein Audio ankommt, sag das bitte ausdrücklich, "
        + "statt zu raten. [Maestro-Test: Audio direkt an ChatGPT]";
      const direct = await gateway.sendAudioMessage(prompt, audio.data, audio.mimeType);
      if (direct.accepted) {
        setStatus("ChatGPT hat die Nachricht mit Audio angenommen. Schau im Chat, ob es den Hörtext wirklich "
          + "abschreibt oder nur rät.");
        return;
      }
      const openai = (window as unknown as {
        openai?: {
          uploadFile?: (file: File) => Promise<{ fileId?: string } | undefined>;
          sendFollowUpMessage?: (args: { prompt: string }) => Promise<void>;
        };
      }).openai;
      if (openai?.uploadFile && openai.sendFollowUpMessage) {
        const bytes = Uint8Array.from(atob(audio.data), letter => letter.charCodeAt(0));
        const uploaded = await openai.uploadFile(new File([bytes], track.title + ".mp3", { type: audio.mimeType }));
        await openai.sendFollowUpMessage({ prompt: prompt + " (Datei " + (uploaded?.fileId ?? "?") + ")" });
        setStatus("Audio als Nachricht abgelehnt (" + direct.detail + "); stattdessen als Datei hochgeladen.");
        return;
      }
      setStatus("ChatGPT nimmt kein Audio aus der App an (" + direct.detail + ") und bietet keinen Datei-Upload.");
    } catch (error: unknown) {
      setStatus("Hörtext konnte nicht an ChatGPT geschickt werden: " + errorText(error));
    }
  }, [service, gateway, courseId]);

  const askTeacher = useCallback(async (action: TeachingAction, withExercise: boolean) => {
    if (!teacher || !contextPage) {
      return;
    }
    try {
      await flushSaves();
      setPanelOpen(true);
      setPanelTab("teacher");
      const baseline = await replyBaseline();
      await teacher.ask(action, contextPage, labelOf(contextPage.pdfPageNumber), withExercise ? selectedExercise : null);
      void awaitReply(baseline);
    } catch (error: unknown) {
      setStatus("ChatGPT konnte nicht gefragt werden: " + errorText(error));
    }
  }, [teacher, contextPage, selectedExercise, flushSaves, labelOf, awaitReply, replyBaseline]);

  const toggleBookmark = useCallback(async () => {
    const page = pagesRef.current[currentPage];
    if (!service || !page) {
      return;
    }
    const label = "Buchseite " + labelOf(currentPage) + (lesson ? " · Lektion " + lesson.number : "");
    try {
      const result = await service.toggleBookmark(courseId, currentPage, label);
      setBookmarks(result.bookmarks);
      storePage({ ...page, bookmarked: result.bookmarked });
    } catch (error: unknown) {
      setStatus("Lesezeichen nicht gespeichert: " + errorText(error));
    }
  }, [service, currentPage, courseId, lesson, labelOf, storePage]);

  /** Seiten neu vom Server holen, z. B. nach einem Abgleich. */
  const reloadPages = useCallback(async (numbers: number[]) => {
    if (!service || !courseId) {
      return;
    }
    const loaded = numbers.filter(number => pagesRef.current[number]);
    for (let index = 0; index < loaded.length; index += 8) {
      const state = await service.pageState(courseId, loaded.slice(index, index + 8));
      state.pages.forEach(fresh => {
        const local = pagesRef.current[fresh.pdfPageNumber];
        if (local) {
          storePage({ ...local, exercises: fresh.exercises, annotations: fresh.annotations });
        }
      });
    }
  }, [service, courseId, storePage]);

  /** Prüfen, was ein Abgleich mit dem Hueber-Reader ändern würde; ausgeführt wird erst nach Bestätigung. */
  const syncWithHueber = useCallback(async () => {
    if (!service || !courseId || syncing) {
      return;
    }
    setSyncing(true);
    setStatus("Abgleich mit Hueber wird geprüft – das dauert etwa eine Minute …");
    try {
      await flushSaves();
      const plan = await service.syncPreview(courseId);
      if (!plan.changes || plan.changes.length === 0) {
        setStatus("Abgleich mit Hueber: alles ist schon gleich.");
      } else {
        setStatus("");
        setSyncPlan(plan);
      }
    } catch (error: unknown) {
      setStatus("Abgleich mit Hueber fehlgeschlagen: " + errorText(error));
    } finally {
      setSyncing(false);
    }
  }, [service, courseId, syncing, flushSaves]);

  const confirmSync = useCallback(async (decisions: Record<string, SyncResolution>) => {
    if (!service || !courseId || !syncPlan?.requestId) {
      return;
    }
    const requestId = syncPlan.requestId;
    decidedSyncs.current.add(requestId);
    setSyncing(true);
    setStatus("Abgleich mit Hueber läuft – das dauert etwa eine Minute …");
    try {
      await flushSaves();
      const result = await service.syncApply(courseId, requestId, decisions);
      setSyncPlan(null);
      if (!result.applied) {
        setStatus("Abgleich nicht ausgeführt: " + (result.message ?? "unbekannter Grund"));
        return;
      }
      await reloadPages(Object.keys(pagesRef.current).map(Number));
      setStatus("Abgleich mit Hueber: " + result.uploaded + " übertragen, " + result.downloaded + " übernommen, "
        + ((result.deletedRemotely ?? 0) + (result.deletedLocally ?? 0)) + " gelöscht"
        + (result.conflicts ? ", " + result.conflicts + " Konflikte wie gewählt gelöst" : "") + ".");
    } catch (error: unknown) {
      setSyncPlan(null);
      setStatus("Abgleich mit Hueber fehlgeschlagen: " + errorText(error));
    } finally {
      setSyncing(false);
    }
  }, [service, courseId, syncPlan, flushSaves, reloadPages]);

  /** Entscheidung über schon ausgefüllte Lücken: nur die gewählten werden durch den Scan ersetzt. */
  const decideOverwrite = useCallback(async (replace: string[]) => {
    if (!service || !courseId || !overwrite) {
      return;
    }
    decidedSyncs.current.add(overwrite.requestId);
    setOverwrite(null);
    try {
      const result = await service.overwriteAnswers(courseId, overwrite.requestId, replace);
      await reloadPages(result.changedPages);
      setStatus(result.replaced.length === 0 ? "Vorhandene Antworten behalten."
        : result.replaced.length + " Antworten durch den Scan ersetzt"
          + (result.changedSince.length > 0 ? ", " + result.changedSince.length
            + " nicht, weil sie inzwischen geändert wurden" : "") + ".");
    } catch (error: unknown) {
      setStatus("Antworten nicht ersetzt: " + errorText(error));
    }
  }, [service, courseId, overwrite, reloadPages]);

  const rejectSync = useCallback(() => {
    const requestId = syncPlan?.requestId;
    setSyncPlan(null);
    if (service && courseId && requestId) {
      decidedSyncs.current.add(requestId);
      service.syncReject(courseId, requestId).catch(error => console.error("Ablehnung nicht übertragen", error));
      setStatus("Abgleich abgebrochen – nichts wurde geändert.");
    }
  }, [service, courseId, syncPlan]);

  const toggleFullscreen = useCallback(async () => {
    if (!app) {
      return;
    }
    const wanted = fullscreen ? "inline" : "fullscreen";
    // Die ChatGPT-Apps auf dem Handy setzen das Vollbild zuverlässiger über ihre eigene Schnittstelle um.
    const openai = (window as unknown as {
      openai?: { requestDisplayMode?: (args: { mode: string }) => Promise<{ mode?: string } | undefined> };
    }).openai;
    if (openai?.requestDisplayMode) {
      try {
        const granted = await openai.requestDisplayMode({ mode: wanted });
        setFullscreen((granted?.mode ?? wanted) === "fullscreen");
        return;
      } catch (error: unknown) {
        console.warn("Vollbild über window.openai nicht möglich", error);
      }
    }
    try {
      const result = await app.requestDisplayMode({ mode: wanted });
      setFullscreen(result.mode === "fullscreen");
      if (result.mode !== wanted) {
        setStatus("ChatGPT hat den Vollbildmodus abgelehnt (Anzeige bleibt „" + result.mode + "“).");
      }
    } catch (error: unknown) {
      setStatus("Der Vollbildmodus ist hier nicht verfügbar: " + errorText(error));
    }
  }, [app, fullscreen]);

  const zoomStep = (direction: number) => {
    const current = displayWidth / (pageWidthPoints * CSS_PIXELS_PER_POINT);
    const next = direction > 0
      ? ZOOM_STEPS.find(step => step > current + 0.01) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
      : [...ZOOM_STEPS].reverse().find(step => step < current - 0.01) ?? ZOOM_STEPS[0];
    setZoom(next);
  };

  // Werkzeugleiste am Griff an den oberen, linken oder rechten Rand ziehen.
  const startDockDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const zoneFor = (x: number, y: number): Dock => {
      const rect = appRef.current!.getBoundingClientRect();
      if (y - rect.top < rect.height * 0.2) {
        return "top";
      }
      return x - rect.left < rect.width / 2 ? "left" : "right";
    };
    setDragging(dock);
    const move = (moveEvent: PointerEvent) => setDragging(zoneFor(moveEvent.clientX, moveEvent.clientY));
    const stop = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      setDock(zoneFor(upEvent.clientX, upEvent.clientY));
      setDragging(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  // Seitenleiste mit der Maus breiter oder schmaler ziehen.
  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const startX = event.clientX;
    const startWidth = panelWidth;
    const move = (moveEvent: PointerEvent) => {
      setPanelWidth(Math.max(260, Math.min(460, startWidth + moveEvent.clientX - startX)));
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  // Tastatur wie im Swing-Programm: Werkzeuge per Buchstabe, Esc legt ab, Bild auf/ab blättert.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
      if (event.key === "Escape") {
        setTool(null);
        return;
      }
      if (typing) {
        return;
      }
      if (event.key === "PageDown") {
        event.preventDefault();
        scrollToPage(currentPage + columns);
      } else if (event.key === "PageUp") {
        event.preventDefault();
        scrollToPage(currentPage - columns);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoOrRedo(true);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        undoOrRedo(false);
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const match = TOOLS.find(item => item.key === event.key.toUpperCase());
        if (match) {
          setTool(current => current === match.tool ? null : match.tool);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scrollToPage, currentPage, columns, undoOrRedo]);

  if (connectionError) {
    return <div className="mx-message">Keine Verbindung zu ChatGPT: {errorText(connectionError)}</div>;
  }
  if (!outline) {
    return <div className="mx-message">{loadError || "Maestro wird geladen …"}</div>;
  }

  const chapters = flattenChapters(outline.chapters);
  const currentChapter = [...chapters].reverse().find(entry => entry.chapter.pdfPageNumber <= currentPage);
  const chapterChoices: MenuChoice[] = chapters.map(({ chapter, depth }) => ({
    value: String(chapter.pdfPageNumber), label: chapter.title, indent: depth > 0
  }));
  const zoomChoices: MenuChoice[] = [
    { value: "width", label: "Seitenbreite" },
    { value: "page", label: "Ganze Seite" },
    ...ZOOM_STEPS.map(step => ({ value: String(step), label: Math.round(step * 100) + " %" })),
    ...(typeof zoom === "number" && !ZOOM_STEPS.includes(zoom)
      ? [{ value: String(zoom), label: Math.round(zoom * 100) + " %" }] : [])
  ];
  const current = pages[currentPage];
  const rowWidth = columns * displayWidth + (columns - 1) * PAGE_GAP;
  const stripWidth = Math.max(availableWidth, rowWidth) + 2 * VIEWER_PADDING;
  const rowLeft = Math.max(VIEWER_PADDING, (stripWidth - rowWidth) / 2);
  const slots: number[] = [];
  for (let number = renderFirst; number <= renderLast; number++) {
    slots.push(number);
  }

  const toolbar = (
    <Toolbar
      dock={layoutDock}
      compact={compact}
      onDockDrag={startDockDrag}
      panelOpen={panelOpen}
      onTogglePanel={() => setPanelOpen(!panelOpen)}
      chapters={chapterChoices}
      chapter={currentChapter ? String(currentChapter.chapter.pdfPageNumber) : ""}
      onChapter={value => scrollToPage(Number(value))}
      tools={TOOLS}
      tool={tool}
      onTool={setTool}
      colors={PEN_COLORS}
      color={penColor}
      onColor={setPenColor}
      onUndo={() => undoOrRedo(true)}
      onRedo={() => undoOrRedo(false)}
      bookmarked={current?.bookmarked ?? false}
      onBookmark={() => void toggleBookmark()}
      syncing={syncing}
      onSync={() => void syncWithHueber()}
      onZoomStep={zoomStep}
      zooms={zoomChoices}
      zoom={String(zoom)}
      onZoom={value => setZoom(value === "width" || value === "page" ? value : Number(value))}
      fullscreen={fullscreen}
      onFullscreen={() => void toggleFullscreen()}
      pageLabel={labelOf(currentPage)}
      pdfPage={currentPage}
      pageCount={pageCount}
      onPageInput={openPageByLabel}
      onPreviousPage={() => scrollToPage(currentPage - columns)}
      onNextPage={() => scrollToPage(currentPage + columns)}
    />
  );

  return (
    <div ref={appRef} className={"mx-app mx-app--dock-" + layoutDock + (fullscreen ? " mx-app--fullscreen" : "")}
      style={bottomInset > 0 ? { paddingBottom: bottomInset } : undefined}>
      {layoutDock !== "right" && toolbar}

      <div className="mx-body">
        {panelOpen && service && (
          <>
            <div className={"mx-panel-frame" + (compact ? " mx-panel-frame--full" : "")} ref={panelRef}
              style={compact ? undefined : { width: panelWidth, flexBasis: panelWidth }}>
              <SidePanel
                tab={panelTab}
                onTabChange={setPanelTab}
                outline={outline}
                page={current ?? null}
                lessonNumber={lesson?.number ?? 0}
                selectedExerciseId={selection?.page === currentPage ? selection.exerciseId : ""}
                onSelectExercise={id => selectExercise(currentPage, selection?.exerciseId === id ? "" : id, true)}
                onOpenPage={number => { scrollToPage(number); if (viewer.width < 600) { setPanelOpen(false); } }}
                bookmarks={bookmarks}
                service={service}
                onClose={compact ? () => setPanelOpen(false) : undefined}
                vocabularyRequest={vocabularyRequest}
                onPractiseVocabulary={() => teacher?.say(
                  "Frag mich bitte Vokabeln" + (lesson ? " aus Lektion " + lesson.number : "") + " ab. "
                  + "[Maestro: maestro_vocabulary_due mit courseId=" + courseId
                  + (lesson ? ", lessonNumber=" + lesson.number : "")
                  + "; Ergebnisse mit maestro_vocabulary_review speichern; Fragen und Rückmeldungen mit "
                  + "maestro_reply (action=QUIZ) in die App schreiben]")}
                teacher={
                  <TeacherPanel
                    exercise={selectedExercise}
                    pageLabel={labelOf(contextPageNumber)}
                    exerciseActions={EXERCISE_ACTIONS}
                    pageActions={PAGE_ACTIONS}
                    messages={messages}
                    waiting={waiting}
                    status={status}
                    onAction={(action, withExercise) => void askTeacher(action, withExercise)}
                    extraActions={contextPage && contextPage.lessonNumber > 0
                      ? contextPage.audioTracks.map(track => ({
                          key: "audio-" + track.id,
                          label: "▶ " + track.title + " an ChatGPT schicken (Test)",
                          onClick: () => void sendAudioToChat(track, contextPage.lessonNumber,
                            labelOf(contextPage.pdfPageNumber))
                        }))
                      : []}
                  />
                }
              />
            </div>
            <div className="mx-splitter" role="separator" aria-orientation="vertical"
              title="Breite der Seitenleiste ändern" onPointerDown={startResize} />
          </>
        )}

        {status && !(panelOpen && panelTab === "teacher") && (
          <div className="mx-toast" role="status" onClick={() => setStatus("")}>{status}</div>
        )}
        {service && <AudioTranscriptBar service={service} teacher={teacher} />}
        {overwrite && !syncPlan && (
          <OverwriteDialog key={overwrite.requestId} request={overwrite}
            onDecide={replace => void decideOverwrite(replace)} />
        )}
        {syncPlan && (
          <SyncDialog key={syncPlan.requestId} plan={syncPlan} busy={syncing} labelOf={labelOf}
            onConfirm={decisions => void confirmSync(decisions)} onReject={rejectSync} />
        )}
        <main className="mx-viewer" ref={viewerRef} onScroll={handleScroll}>
          <div className="mx-strip" style={{ height: rowCount * row + 2 * VIEWER_PADDING, width: stripWidth }}>
            {slots.map(number => {
              const page = pages[number];
              const top = VIEWER_PADDING + rowOf(number) * row;
              const left = rowLeft + ((number - 1) % columns) * (displayWidth + PAGE_GAP);
              return (
                <div key={number} className="mx-slot" style={{ top, left, width: displayWidth, height: pageHeight }}>
                  {page ? (
                    <BookPageView
                      page={page}
                      layer={page.annotations}
                      displayWidth={displayWidth}
                      tool={tool}
                      penColor={penColor}
                      penWidth={1.5}
                      highlightColor={0xffffe600 | 0}
                      selectedExerciseId={selection?.page === number ? selection.exerciseId : ""}
                      onSelectExercise={id => selectExercise(number, id, false)}
                      onAnswerChange={(exercise, fieldId, text) => handleAnswerChange(page, exercise, fieldId, text)}
                      onOpenEditor={TOUCH_FIRST && tool === null
                        ? (exercise, fieldId, anchor) => setEditor({ page: number, exerciseId: exercise.id, fieldId,
                          anchor: { left: anchor.left, top: anchor.top, bottom: anchor.bottom } })
                        : undefined}
                      onLayerChange={layer => changeLayer(number, layer)}
                    />
                  ) : null}
                  {page && service && page.audioTracks.length > 0 && page.lessonNumber > 0 && (
                    <AudioTracks service={service} courseId={courseId} lessonNumber={page.lessonNumber}
                      pdfPageNumber={page.pdfPageNumber} tracks={page.audioTracks} />
                  )}
                  {!page && (
                    <div className="mx-placeholder">
                      {pageErrors[number]
                        ? "Seite " + labelOf(number) + " konnte nicht geladen werden: " + pageErrors[number]
                        : "Buchseite " + labelOf(number) + " wird geladen …"}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </main>

      </div>

      {layoutDock === "right" && toolbar}
      {dragging && <div className={"mx-dock-hint mx-dock-hint--" + dragging} aria-hidden="true" />}
      {editor && pages[editor.page] && (() => {
        const page = pages[editor.page];
        const exercise = page.exercises.find(item => item.id === editor.exerciseId);
        const field = exercise?.answerFields.find(item => item.id === editor.fieldId);
        return exercise && field ? (
          <AnswerEditor
            anchor={editor.anchor}
            initialText={field.response}
            onCommit={text => handleAnswerChange(page, exercise, field.id, text)}
            onClose={() => setEditor(null)}
          />
        ) : null;
      })()}
    </div>
  );
}

export default MaestroApp;
