import { useApp } from "@modelcontextprotocol/ext-apps/react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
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
  Bounds,
  Chapter,
  PageExercise,
  TeachingAction
} from "./domain/book";
import { lessonOfPage } from "./domain/book";
import { MaestroBookService } from "./infrastructure/MaestroBookService";
import { McpHostGateway } from "./infrastructure/McpHostGateway";

type ZoomMode = "width" | "page" | number;

interface ToolDefinition {
  tool: Exclude<DrawingTool, null>;
  icon: IconName;
  label: string;
  description: string;
  key: string;
}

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

const EXERCISE_ACTIONS: Array<{ action: TeachingAction; icon: IconName; label: string; description: string }> = [
  { action: "EXPLAIN_EXERCISE", icon: "explain", label: "Erklären", description: "ChatGPT erklärt, was die Aufgabe verlangt" },
  { action: "HINT", icon: "hint", label: "Hinweis", description: "Ein kleiner Tipp für die nächste offene Lücke" },
  { action: "CHECK_ANSWER", icon: "check", label: "Prüfen", description: "Deine Antworten prüfen lassen" },
  { action: "EXPLAIN_MISTAKE", icon: "quiz", label: "Fehler erklären", description: "Warum eine Antwort falsch ist" },
  { action: "SIMILAR_EXAMPLE", icon: "example", label: "Beispiel", description: "Neue Beispielsätze mit derselben Struktur" },
  { action: "SHOW_SOLUTION", icon: "solution", label: "Lösung", description: "Die Lösung mit Begründung zeigen" }
];

const PAGE_ACTIONS: Array<{ action: TeachingAction; icon: IconName; label: string; description: string }> = [
  { action: "QUIZ", icon: "quiz", label: "Abfragen", description: "ChatGPT fragt dich zu dieser Seite ab" },
  { action: "DIALOG", icon: "dialog", label: "Dialog üben", description: "Einen kurzen Rollendialog zur Lektion üben" },
  { action: "GRAMMAR_REVIEW", icon: "grammar", label: "Grammatik", description: "Die Grammatik der Lektion wiederholen" },
  { action: "SUGGEST_ACTIVITY", icon: "compass", label: "Was als Nächstes?", description: "Vorschläge, was du als Nächstes lernen solltest" }
];

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PAGE_GAP = 16;
const VIEWER_PADDING = 12;
const DEFAULT_ASPECT = 793.7 / 595.3;
const ANSWER_SAVE_DELAY = 700;
const ANNOTATION_SAVE_DELAY = 600;
const CSS_PIXELS_PER_POINT = 96 / 72;
const LAST_PAGE_KEY = "maestro.lastPdfPage";
const ZOOM_KEY = "maestro.zoom";
const PANEL_KEY = "maestro.panel";
const PANEL_WIDTH_KEY = "maestro.panelWidth";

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
    appInfo: { name: "Maestro", version: "0.6.0" },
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
  const [pages, setPages] = useState<Record<number, BookPage>>({});
  const [pageErrors, setPageErrors] = useState<Record<number, string>>({});
  const [loadError, setLoadError] = useState("");
  const [status, setStatus] = useState("");
  const [currentPage, setCurrentPage] = useState(0);
  const [selection, setSelection] = useState<{ page: number; exerciseId: string } | null>(null);
  const [tool, setTool] = useState<DrawingTool>(null);
  const [penColor, setPenColor] = useState(PEN_COLORS[0].argb);
  const [zoom, setZoom] = useState<ZoomMode>(readZoom);
  const [panelOpen, setPanelOpen] = useState(read(PANEL_KEY) === "open");
  const [panelWidth, setPanelWidth] = useState(Math.max(260, Math.min(460, Number(read(PANEL_WIDTH_KEY)) || 300)));
  const [panelTab, setPanelTab] = useState<PanelTab>("exercises");
  const [fullscreen, setFullscreen] = useState(false);
  const [viewer, setViewer] = useState({ width: 800, height: 700 });
  const [scrollTop, setScrollTop] = useState(0);
  const [pageInput, setPageInput] = useState("");

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const pagesRef = useRef<Record<number, BookPage>>({});
  const loading = useRef(new Set<number>());
  const undoStacks = useRef(new Map<number, AnnotationLayer[]>());
  const redoStacks = useRef(new Map<number, AnnotationLayer[]>());
  const answerTimers = useRef(new Map<string, { timer: number; run: () => Promise<void> }>());
  const annotationTimers = useRef(new Map<number, { timer: number; run: () => Promise<void> }>());
  const startPage = useRef(0);
  const previousSlot = useRef(0);

  const storePage = useCallback((page: BookPage) => {
    pagesRef.current = { ...pagesRef.current, [page.pdfPageNumber]: page };
    setPages(pagesRef.current);
  }, []);

  // Größe des Anzeigebereichs verfolgen, damit „Seitenbreite“ und „Ganze Seite“ passen.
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

  // Vollbildmodus der ChatGPT-Oberfläche verfolgen; im Vollbild ist Platz für die Seitenleiste.
  useEffect(() => {
    if (!app) {
      return;
    }
    const apply = () => {
      const isFull = app.getHostContext()?.displayMode === "fullscreen";
      setFullscreen(isFull);
      if (isFull) {
        setPanelOpen(true);
      }
    };
    apply();
    app.onhostcontextchanged = apply;
  }, [app]);

  useEffect(() => { remember(ZOOM_KEY, String(zoom)); }, [zoom]);
  useEffect(() => { remember(PANEL_KEY, panelOpen ? "open" : "closed"); }, [panelOpen]);
  useEffect(() => { remember(PANEL_WIDTH_KEY, String(panelWidth)); }, [panelWidth]);

  // Kurs und Buchaufbau laden.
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
        setCourseId(course.id);
        setCourseTitle(course.title);
        setBookmarks(loaded.bookmarks);
        setCurrentPage(startPage.current);
        setOutline(loaded);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError("Der Kurs konnte nicht geladen werden: " + errorText(error));
        }
      });
    return () => { cancelled = true; };
  }, [gateway, service, isConnected]);

  // Seitenmaße: alle Seiten stehen untereinander, wie in einem Dokumentbetrachter.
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
  const slot = pageHeight + PAGE_GAP;
  const pageCount = outline?.pageCount ?? 0;

  const requestWidth = useMemo(() => {
    const wanted = displayWidth * (window.devicePixelRatio || 1);
    return Math.max(600, Math.min(2000, Math.ceil(wanted / 200) * 200));
  }, [displayWidth]);

  // Beim ersten Anzeigen zur Startseite springen; bei Zoomänderungen an derselben Stelle bleiben.
  useLayoutEffect(() => {
    const element = viewerRef.current;
    if (!element || !outline) {
      return;
    }
    if (previousSlot.current === 0) {
      element.scrollTop = (startPage.current - 1) * slot;
    } else if (Math.abs(previousSlot.current - slot) > 0.5) {
      element.scrollTop = element.scrollTop / previousSlot.current * slot;
    }
    previousSlot.current = slot;
    setScrollTop(element.scrollTop);
  }, [slot, outline]);

  const handleScroll = useCallback(() => {
    const element = viewerRef.current;
    if (element) {
      setScrollTop(element.scrollTop);
    }
  }, []);

  const firstVisible = Math.max(1, Math.floor((scrollTop - VIEWER_PADDING) / slot) + 1);
  const lastVisible = Math.min(pageCount, Math.floor((scrollTop + viewer.height) / slot) + 1);
  const renderFirst = Math.max(1, firstVisible - 1);
  const renderLast = Math.min(pageCount, lastVisible + 1);

  // Die Seite, die den oberen Teil des Fensters füllt, gilt als aktuelle Seite.
  useEffect(() => {
    if (!outline) {
      return;
    }
    const page = Math.max(1, Math.min(pageCount, Math.floor((scrollTop + viewer.height * 0.3) / slot) + 1));
    setCurrentPage(page);
  }, [scrollTop, slot, viewer.height, pageCount, outline]);

  useEffect(() => {
    if (currentPage > 0) {
      remember(LAST_PAGE_KEY, String(currentPage));
      setPageInput(outline?.pageLabels[currentPage - 1] ?? String(currentPage));
    }
  }, [currentPage, outline]);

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
          // Bereits geänderte Antworten und Markierungen nicht durch eine schärfere Neuladung überschreiben.
          storePage(existing ? { ...loaded, exercises: existing.exercises, annotations: existing.annotations } : loaded);
        })
        .catch((error: unknown) => setPageErrors(current => ({ ...current, [number]: errorText(error) })))
        .finally(() => loading.current.delete(number));
    });
  }, [service, courseId, outline, renderFirst, renderLast, requestWidth, currentPage, storePage]);

  const lesson = outline && currentPage > 0 ? lessonOfPage(outline.lessons, currentPage) : null;
  const contextPageNumber = selection?.page ?? currentPage;
  const contextPage = pages[contextPageNumber] ?? null;
  const selectedExercise: PageExercise | null = selection
    ? pages[selection.page]?.exercises.find(exercise => exercise.id === selection.exerciseId) ?? null
    : null;
  const labelOf = useCallback((number: number) => outline?.pageLabels[number - 1] ?? String(number), [outline]);

  // ChatGPT den aktuellen Stand mitteilen, damit Fragen im Chat sich auf Seite und Aufgabe beziehen.
  useEffect(() => {
    if (!teacher || !contextPage) {
      return;
    }
    const timer = window.setTimeout(() => {
      const lessonOfContext = outline ? lessonOfPage(outline.lessons, contextPage.pdfPageNumber) : null;
      teacher.updateContext(courseTitle, lessonOfContext ? lessonOfContext.number + ". " + lessonOfContext.title : "",
        contextPage, labelOf(contextPage.pdfPageNumber), selectedExercise)
        .catch(error => console.error("Lernstand nicht übertragen", error));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [teacher, contextPage, selectedExercise, courseTitle, outline, labelOf]);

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
    const existing = answerTimers.current.get(key);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const run = () => service.saveAnswer(courseId, page.pdfPageNumber, exercise.id, fieldId, text)
      .then(() => setStatus("Antwort gespeichert."))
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
    const existing = annotationTimers.current.get(pageNumber);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const run = () => service.saveAnnotations(courseId, pageNumber, layer)
      .then(() => setStatus("Markierungen gespeichert."))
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
    element.scrollTo({ top: (target - 1) * slot + offset });
  }, [outline, slot, flushSaves]);

  const submitPageInput = () => {
    if (!outline) {
      return;
    }
    const byLabel = outline.pageLabels.indexOf(pageInput.trim());
    const target = byLabel >= 0 ? byLabel + 1 : Number(pageInput) || currentPage;
    if (target !== currentPage) {
      scrollToPage(target);
    }
  };

  /** Aufgabe auswählen; aus der Seitenleiste heraus wird sie auf der Buchseite angesteuert. */
  const selectExercise = useCallback((pageNumber: number, exerciseId: string, reveal: boolean) => {
    setSelection(exerciseId ? { page: pageNumber, exerciseId } : null);
    const exercise = pagesRef.current[pageNumber]?.exercises.find(item => item.id === exerciseId);
    if (reveal && exercise && viewerRef.current) {
      const page = pagesRef.current[pageNumber];
      const area = exerciseArea(exercise);
      const top = (page.heightPoints - area.top) / page.heightPoints * pageHeight;
      viewerRef.current.scrollTo({ top: (pageNumber - 1) * slot + Math.max(0, top - 40), behavior: "smooth" });
    }
  }, [pageHeight, slot]);

  const askTeacher = useCallback(async (action: TeachingAction, withExercise: boolean) => {
    if (!teacher || !contextPage) {
      return;
    }
    try {
      await flushSaves();
      await teacher.ask(action, contextPage, labelOf(contextPage.pdfPageNumber), withExercise ? selectedExercise : null);
      setStatus("Frage an ChatGPT gesendet – die Antwort erscheint im Chat.");
    } catch (error: unknown) {
      setStatus("ChatGPT konnte nicht gefragt werden: " + errorText(error));
    }
  }, [teacher, contextPage, selectedExercise, flushSaves, labelOf]);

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

  const toggleFullscreen = useCallback(async () => {
    if (!app) {
      return;
    }
    try {
      const result = await app.requestDisplayMode({ mode: fullscreen ? "inline" : "fullscreen" });
      setFullscreen(result.mode === "fullscreen");
      setPanelOpen(result.mode === "fullscreen");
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
        scrollToPage(currentPage + 1);
      } else if (event.key === "PageUp") {
        event.preventDefault();
        scrollToPage(currentPage - 1);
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
  }, [scrollToPage, currentPage, undoOrRedo]);

  if (connectionError) {
    return <div className="mx-message">Keine Verbindung zu ChatGPT: {errorText(connectionError)}</div>;
  }
  if (!outline) {
    return <div className="mx-message">{loadError || "Maestro wird geladen …"}</div>;
  }

  const chapters = flattenChapters(outline.chapters);
  const currentChapter = [...chapters].reverse().find(entry => entry.chapter.pdfPageNumber <= currentPage);
  const current = pages[currentPage];
  const stripWidth = Math.max(availableWidth, displayWidth) + 2 * VIEWER_PADDING;
  const slots: number[] = [];
  for (let number = renderFirst; number <= renderLast; number++) {
    slots.push(number);
  }

  return (
    <div className={"mx-app" + (fullscreen ? " mx-app--fullscreen" : "")}>
      <header className="mx-toolbar">
        <div className="mx-toolbar-group">
          <button
            type="button"
            className={"mx-tool" + (panelOpen ? " mx-tool--active" : "")}
            title="Seitenleiste ein-/ausblenden: Aufgaben, Inhalt, Lesezeichen, Vokabeln, Fortschritt"
            onClick={() => setPanelOpen(!panelOpen)}
          >
            <Icon name="sidebar" />
          </button>
          <select
            className="mx-chapter"
            aria-label="Kapitel auswählen"
            title="Zu einem Kapitel oder einer Lektion springen"
            value={currentChapter ? String(currentChapter.chapter.pdfPageNumber) : ""}
            onChange={event => scrollToPage(Number(event.target.value))}
          >
            {!currentChapter && <option value="">Kapitel wählen …</option>}
            {chapters.map(({ chapter, depth }, index) => (
              <option key={index} value={chapter.pdfPageNumber}>{(depth > 0 ? "  " : "") + chapter.title}</option>
            ))}
          </select>
        </div>

        <div className="mx-toolbar-group" role="toolbar" aria-label="Werkzeuge">
          {TOOLS.map(item => (
            <button
              key={item.tool}
              type="button"
              className={"mx-tool" + (tool === item.tool ? " mx-tool--active" : "")}
              title={item.label + " (Taste " + item.key + "): " + item.description
                + (tool === item.tool ? ". Nochmal klicken oder Esc legt das Werkzeug ab." : "")}
              aria-pressed={tool === item.tool}
              onClick={() => setTool(tool === item.tool ? null : item.tool)}
            >
              <Icon name={item.icon} />
            </button>
          ))}
          <span className="mx-separator" />
          <span className="mx-colors" role="radiogroup" aria-label="Stiftfarbe">
            {PEN_COLORS.map(color => (
              <button
                key={color.argb}
                type="button"
                role="radio"
                aria-checked={penColor === color.argb}
                className={"mx-color" + (penColor === color.argb ? " mx-color--active" : "")}
                style={{ background: "#" + ((color.argb >>> 0) & 0xffffff).toString(16).padStart(6, "0") }}
                title={"Farbe für Stift und Text: " + color.name}
                onClick={() => setPenColor(color.argb)}
              />
            ))}
          </span>
          <span className="mx-separator" />
          <button type="button" className="mx-tool" title="Rückgängig (Strg+Z)" onClick={() => undoOrRedo(true)}><Icon name="undo" /></button>
          <button type="button" className="mx-tool" title="Wiederholen (Strg+Y)" onClick={() => undoOrRedo(false)}><Icon name="redo" /></button>
        </div>

        <div className="mx-toolbar-group">
          <button
            type="button"
            className={"mx-tool" + (current?.bookmarked ? " mx-tool--active" : "")}
            title={current?.bookmarked ? "Lesezeichen dieser Seite entfernen" : "Lesezeichen für diese Seite setzen"}
            onClick={() => void toggleBookmark()}
          >
            <Icon name={current?.bookmarked ? "bookmarkFilled" : "bookmark"} />
          </button>
          <span className="mx-separator" />
          <button type="button" className="mx-tool" title="Verkleinern" onClick={() => zoomStep(-1)}><Icon name="zoomOut" /></button>
          <button type="button" className="mx-tool" title="Vergrößern" onClick={() => zoomStep(1)}><Icon name="zoomIn" /></button>
          <select
            className="mx-zoom"
            aria-label="Seitengröße"
            title="Seitengröße"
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
            title={fullscreen ? "Vollbild verlassen" : "Vollbild: mehr Platz für Buch und Seitenleiste"}
            onClick={() => void toggleFullscreen()}
          >
            <Icon name="fullscreen" />
          </button>
        </div>
      </header>

      <div className="mx-body">
        {panelOpen && service && (
          <>
            <div className="mx-panel-frame" style={{ width: panelWidth, flexBasis: panelWidth }}>
              <SidePanel
                tab={panelTab}
                onTabChange={setPanelTab}
                outline={outline}
                page={current ?? null}
                lessonNumber={lesson?.number ?? 0}
                selectedExerciseId={selection?.page === currentPage ? selection.exerciseId : ""}
                onSelectExercise={id => selectExercise(currentPage, selection?.exerciseId === id ? "" : id, true)}
                onOpenPage={number => { scrollToPage(number); if (!fullscreen && viewer.width < 700) { setPanelOpen(false); } }}
                bookmarks={bookmarks}
                service={service}
                onPractiseVocabulary={() => teacher?.say(
                  "Frag mich bitte Vokabeln" + (lesson ? " aus Lektion " + lesson.number : "") + " ab. "
                  + "[maestro_vocabulary_due: courseId=" + courseId + (lesson ? ", lessonNumber=" + lesson.number : "")
                  + "; Ergebnisse mit maestro_vocabulary_review speichern]")}
              />
            </div>
            <div
              className="mx-splitter"
              role="separator"
              aria-orientation="vertical"
              title="Breite der Seitenleiste ändern"
              onPointerDown={startResize}
            />
          </>
        )}

        <main className="mx-viewer" ref={viewerRef} onScroll={handleScroll}>
          <div className="mx-strip" style={{ height: pageCount * slot + 2 * VIEWER_PADDING, width: stripWidth }}>
            {slots.map(number => {
              const page = pages[number];
              const top = VIEWER_PADDING + (number - 1) * slot;
              return (
                <div
                  key={number}
                  className="mx-slot"
                  style={{ top, width: displayWidth, height: pageHeight, left: Math.max(VIEWER_PADDING, (stripWidth - displayWidth) / 2) }}
                >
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
                      onLayerChange={layer => changeLayer(number, layer)}
                    />
                  ) : (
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

      <footer className="mx-teacher">
        <div className="mx-teacher-actions">
          <span className="mx-teacher-label">
            {selectedExercise ? "Aufgabe " + selectedExercise.number : "Lehrer"}
          </span>
          {selectedExercise && EXERCISE_ACTIONS.map(item => (
            <button
              key={item.action}
              type="button"
              className="mx-chip-button"
              title={item.description}
              onClick={() => void askTeacher(item.action, true)}
            >
              <Icon name={item.icon} size={16} /> {item.label}
            </button>
          ))}
          {!selectedExercise && (
            <span className="mx-muted mx-teacher-hint">Klick in eine Lücke oder wähle eine Aufgabe, dann hilft dir ChatGPT dabei.</span>
          )}
          <span className="mx-teacher-divider" />
          {PAGE_ACTIONS.map(item => (
            <Fragment key={item.action}>
              <button
                type="button"
                className="mx-chip-button mx-chip-button--quiet"
                title={item.label + ": " + item.description}
                onClick={() => void askTeacher(item.action, false)}
              >
                <Icon name={item.icon} size={16} /> <span className="mx-chip-label">{item.label}</span>
              </button>
            </Fragment>
          ))}
        </div>
        <nav className="mx-pager" aria-label="Seiten">
          <span className="mx-status" role="status">{status}</span>
          <button type="button" className="mx-flat" title="Vorherige Seite (Bild ↑)" onClick={() => scrollToPage(currentPage - 1)}>
            <Icon name="previous" size={18} />
          </button>
          <label className="mx-page-label">
            Buchseite
            <input
              className="mx-page-input"
              aria-label="Buchseite"
              value={pageInput}
              onChange={event => setPageInput(event.target.value)}
              onKeyDown={event => { if (event.key === "Enter") { submitPageInput(); } }}
              onBlur={submitPageInput}
            />
          </label>
          <span className="mx-muted">PDF-Seite {currentPage} von {pageCount}</span>
          <button type="button" className="mx-flat" title="Nächste Seite (Bild ↓)" onClick={() => scrollToPage(currentPage + 1)}>
            <Icon name="next" size={18} />
          </button>
        </nav>
      </footer>
    </div>
  );
}

export default MaestroApp;
