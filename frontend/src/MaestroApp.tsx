import { useApp } from "@modelcontextprotocol/ext-apps/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MaestroInteractionService } from "./application/MaestroInteractionService";
import { EmptyWorkspace } from "./components/EmptyWorkspace";
import { PageWorkspace } from "./components/PageWorkspace";
import { SolutionsWorkspace } from "./components/SolutionsWorkspace";
import { INITIAL_COURSE_CATALOG } from "./data/initialCourseCatalog";
import { pageCount, SECTION_LABELS } from "./domain/maestro";
import type {
  LearningContext,
  LearningPageContext,
  LearningSection,
  SolutionArea
} from "./domain/maestro";
import { McpHostGateway } from "./infrastructure/McpHostGateway";

type PageIndexKey = "coursebook" | "workbook" | "coursebookSolutions" | "workbookSolutions";

interface PageIndexes {
  coursebook: number;
  workbook: number;
  coursebookSolutions: number;
  workbookSolutions: number;
}

const INITIAL_PAGE_INDEXES: PageIndexes = {
  coursebook: 0,
  workbook: 0,
  coursebookSolutions: 0,
  workbookSolutions: 0
};

const SECTION_TABS: Array<{ id: LearningSection; label: string }> = [
  { id: "overview", label: "Übersicht" },
  { id: "coursebook", label: "Kursbuch" },
  { id: "workbook", label: "Arbeitsbuch" },
  { id: "audio", label: "Audio" },
  { id: "exercises", label: "Übungen" },
  { id: "solutions", label: "Lösungen" },
  { id: "grammar", label: "Grammatik" }
];

function MaestroApp() {
  const [selectedCourseId, setSelectedCourseId] = useState(INITIAL_COURSE_CATALOG[0].id);
  const [selectedLessonNumber, setSelectedLessonNumber] = useState(1);
  const [activeSection, setActiveSection] = useState<LearningSection>("overview");
  const [pageIndexes, setPageIndexes] = useState<PageIndexes>(INITIAL_PAGE_INDEXES);
  const [solutionArea, setSolutionArea] = useState<SolutionArea>("coursebook");
  const [status, setStatus] = useState("");
  const [contextSyncState, setContextSyncState] = useState<"connecting" | "syncing" | "synced" | "error">("connecting");

  const { app, isConnected, error } = useApp({
    appInfo: { name: "Maestro", version: "0.2.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.onerror = (appError) => {
        console.error("Maestro MCP App error", appError);
      };
    }
  });

  const interactionService = useMemo(
    () => app ? new MaestroInteractionService(new McpHostGateway(app)) : null,
    [app]
  );

  const selectedCourse = INITIAL_COURSE_CATALOG.find(course => course.id === selectedCourseId)
    ?? INITIAL_COURSE_CATALOG[0];

  const selectedLesson = selectedCourse.lessons.find(lesson => lesson.number === selectedLessonNumber)
    ?? selectedCourse.lessons[0];

  const pageContext = useMemo<LearningPageContext | undefined>(() => {
    if (activeSection === "coursebook") {
      return {
        area: "Kursbuch",
        pageNumber: pageIndexes.coursebook + 1,
        pageCount: pageCount(selectedLesson.coursebookPages),
        pdfPageNumber: selectedLesson.coursebookPages.firstPage + pageIndexes.coursebook
      };
    }

    if (activeSection === "workbook") {
      return {
        area: "Arbeitsbuch",
        pageNumber: pageIndexes.workbook + 1,
        pageCount: pageCount(selectedLesson.workbookPages),
        pdfPageNumber: selectedLesson.workbookPages.firstPage + pageIndexes.workbook
      };
    }

    if (activeSection === "solutions") {
      const isCoursebook = solutionArea === "coursebook";
      const range = isCoursebook
        ? selectedLesson.coursebookSolutionPages
        : selectedLesson.workbookSolutionPages;
      const index = isCoursebook ? pageIndexes.coursebookSolutions : pageIndexes.workbookSolutions;

      return {
        area: isCoursebook ? "Kursbuch-Lösungen" : "Arbeitsbuch-Lösungen",
        pageNumber: index + 1,
        pageCount: pageCount(range),
        pdfPageNumber: range.firstPage + index
      };
    }

    return undefined;
  }, [activeSection, pageIndexes, selectedLesson, solutionArea]);

  const learningContext = useMemo<LearningContext>(() => ({
    courseId: selectedCourse.id,
    courseTitle: selectedCourse.title,
    level: selectedCourse.level,
    lessonNumber: selectedLesson.number,
    lessonTitle: selectedLesson.title,
    section: activeSection,
    page: pageContext
  }), [activeSection, pageContext, selectedCourse, selectedLesson]);

  useEffect(() => {
    if (!interactionService) {
      setContextSyncState("connecting");
      return;
    }

    let cancelled = false;
    setContextSyncState("syncing");

    const timeoutId = window.setTimeout(() => {
      interactionService.synchronizeContext(learningContext)
        .then(() => {
          if (!cancelled) {
            setContextSyncState("synced");
          }
        })
        .catch((syncError: unknown) => {
          console.error("Could not synchronize the Maestro learning context", syncError);
          if (!cancelled) {
            setContextSyncState("error");
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [interactionService, learningContext]);

  const resetPagePositions = useCallback(() => {
    setPageIndexes({ ...INITIAL_PAGE_INDEXES });
    setSolutionArea("coursebook");
  }, []);

  const handleCourseChange = useCallback((courseId: string) => {
    setSelectedCourseId(courseId);
    setSelectedLessonNumber(1);
    resetPagePositions();
    setStatus("");
  }, [resetPagePositions]);

  const handleLessonChange = useCallback((lessonNumber: number) => {
    setSelectedLessonNumber(lessonNumber);
    resetPagePositions();
    setStatus("");
  }, [resetPagePositions]);

  const handlePageChange = useCallback((
    key: PageIndexKey,
    nextPageIndex: number,
    range: { firstPage: number; lastPage: number }
  ) => {
    const maximumIndex = pageCount(range) - 1;
    const safeIndex = Math.min(Math.max(nextPageIndex, 0), maximumIndex);

    setPageIndexes(current => ({
      ...current,
      [key]: safeIndex
    }));
  }, []);

  const handleStartLesson = useCallback(async () => {
    if (!interactionService) {
      setStatus("Die Verbindung zu ChatGPT wird noch hergestellt.");
      return;
    }

    try {
      setStatus("");
      await interactionService.startLesson(learningContext);
      setStatus("Der Unterricht wurde an ChatGPT übergeben. Du kannst auch direkt im Chat schreiben.");
    } catch (startError) {
      console.error("Could not start the Maestro lesson", startError);
      setStatus("Der Unterricht konnte nicht gestartet werden.");
    }
  }, [interactionService, learningContext]);

  const renderActiveSection = () => {
    switch (activeSection) {
      case "coursebook":
        return (
          <PageWorkspace
            title="Kursbuch"
            range={selectedLesson.coursebookPages}
            pageIndex={pageIndexes.coursebook}
            onPageChange={(pageIndex) => handlePageChange(
              "coursebook",
              pageIndex,
              selectedLesson.coursebookPages
            )}
            emptyTitle="Kursbuchseite noch nicht geladen"
            emptyDescription="Die ausgewählte Seite wird hier mit dem Originaltext, dem PDF-Layout und den erkannten Aufgaben angezeigt, sobald der Learning Service angebunden ist."
          />
        );

      case "workbook":
        return (
          <PageWorkspace
            title="Arbeitsbuch"
            range={selectedLesson.workbookPages}
            pageIndex={pageIndexes.workbook}
            onPageChange={(pageIndex) => handlePageChange(
              "workbook",
              pageIndex,
              selectedLesson.workbookPages
            )}
            emptyTitle="Arbeitsbuchseite noch nicht geladen"
            emptyDescription="Hier erscheinen später die Originalaufgaben mit interaktiven Antwortfeldern und Stifteingabe."
          />
        );

      case "audio":
        return (
          <EmptyWorkspace
            icon="♫"
            title="Audios dieser Lektion"
            description="Die Hueber-Audios gehören zur ausgewählten Lektion und werden unabhängig von der aktuellen Buchseite gesammelt angezeigt."
            detail="Die AudioTrack-Daten enthalten bereits Titel, PDF-Seitenbezug und Medienreferenz."
          />
        );

      case "exercises":
        return (
          <EmptyWorkspace
            icon="✎"
            title="Übungen dieser Lektion"
            description="Die erkannten Übungen aus Kursbuch und Arbeitsbuch werden hier zusammengeführt. Antworten und handschriftliche Eingaben erhalten eine eigene Speicherung."
            detail="Noch nicht bestätigte Übungskandidaten bleiben als prüfbedürftig gekennzeichnet."
          />
        );

      case "solutions":
        return (
          <SolutionsWorkspace
            lesson={selectedLesson}
            selectedArea={solutionArea}
            pageIndexes={{
              coursebook: pageIndexes.coursebookSolutions,
              workbook: pageIndexes.workbookSolutions
            }}
            onAreaChange={setSolutionArea}
            onPageChange={(area, pageIndex) => handlePageChange(
              area === "coursebook" ? "coursebookSolutions" : "workbookSolutions",
              pageIndex,
              area === "coursebook"
                ? selectedLesson.coursebookSolutionPages
                : selectedLesson.workbookSolutionPages
            )}
          />
        );

      case "grammar":
        return (
          <EmptyWorkspace
            icon="Aa"
            title="Grammatik"
            description="Hier entsteht dein persönliches Grammatik-Nachschlagewerk mit Erklärungen, Beispielen und Übungen passend zur aktuellen Lektion."
          />
        );

      case "overview":
      default:
        return (
          <OverviewWorkspace
            lessonTitle={selectedLesson.title}
            lessonNumber={selectedLesson.number}
            coursebookPageCount={pageCount(selectedLesson.coursebookPages)}
            workbookPageCount={pageCount(selectedLesson.workbookPages)}
            coursebookSolutionPageCount={pageCount(selectedLesson.coursebookSolutionPages)}
            workbookSolutionPageCount={pageCount(selectedLesson.workbookSolutionPages)}
            onSelectSection={setActiveSection}
          />
        );
    }
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">M</div>
          <div className="brand-copy">
            <p className="eyebrow">PERSONAL AI LANGUAGE TUTOR</p>
            <h1>Maestro</h1>
          </div>
        </div>

        <div className="header-controls">
          <div className="context-field course-field">
            <label htmlFor="course-select">BUCH</label>
            <select
              id="course-select"
              value={selectedCourse.id}
              onChange={(event) => handleCourseChange(event.target.value)}
            >
              {INITIAL_COURSE_CATALOG.map(course => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
          </div>

          <div className="context-field lesson-field">
            <label htmlFor="lesson-select">LEKTION</label>
            <select
              id="lesson-select"
              value={selectedLesson.number}
              onChange={(event) => handleLessonChange(Number(event.target.value))}
            >
              {selectedCourse.lessons.map(lesson => (
                <option key={lesson.number} value={lesson.number}>
                  Unidad {lesson.number} · {lesson.title}
                </option>
              ))}
            </select>
          </div>

          <span className="level-chip">
            <span className="level-dot" />
            ESPAÑOL · {selectedCourse.level}
          </span>

          <button
            className="primary-button"
            type="button"
            onClick={() => void handleStartLesson()}
            disabled={!app}
          >
            Unterricht starten <span aria-hidden="true">↗</span>
          </button>
        </div>
      </header>

      <nav className="section-navigation" aria-label="Lernbereiche">
        {SECTION_TABS.map(tab => (
          <button
            key={tab.id}
            type="button"
            className={activeSection === tab.id ? "section-tab active" : "section-tab"}
            onClick={() => {
              setActiveSection(tab.id);
              setStatus("");
            }}
            aria-pressed={activeSection === tab.id}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section className="workspace">
        <div className="workspace-heading">
          <div>
            <p className="eyebrow">UNIDAD {selectedLesson.number} · {selectedLesson.title}</p>
            <h2>{SECTION_LABELS[activeSection]}</h2>
          </div>
          <div className={"connection-state " + (isConnected ? "connected" : "connecting")}>
            <span className="connection-dot" />
            {contextSyncState === "synced"
              ? "Lernkontext synchronisiert"
              : contextSyncState === "error"
                ? "Kontext-Synchronisierung fehlgeschlagen"
                : contextSyncState === "syncing"
                  ? "Synchronisiere Lernkontext"
                  : "Verbinde mit ChatGPT"}
          </div>
        </div>

        {renderActiveSection()}

        {status && <div className="status-message" role="status">{status}</div>}
        {error && (
          <div className="connection-message" role="alert">
            Die Verbindung zur Chat-Oberfläche konnte nicht hergestellt werden: {error.message}
          </div>
        )}
      </section>
    </main>
  );
}

interface OverviewWorkspaceProps {
  lessonTitle: string;
  lessonNumber: number;
  coursebookPageCount: number;
  workbookPageCount: number;
  coursebookSolutionPageCount: number;
  workbookSolutionPageCount: number;
  onSelectSection: (section: LearningSection) => void;
}

function OverviewWorkspace({
  lessonTitle,
  lessonNumber,
  coursebookPageCount,
  workbookPageCount,
  coursebookSolutionPageCount,
  workbookSolutionPageCount,
  onSelectSection
}: OverviewWorkspaceProps) {
  return (
    <div className="overview-workspace">
      <div className="lesson-summary">
        <span className="summary-number">UNIDAD {lessonNumber}</span>
        <h3>{lessonTitle}</h3>
        <p>Wähle einen Lernbereich. Deine Position im Kursbuch und Arbeitsbuch bleibt beim Wechsel erhalten.</p>
      </div>

      <div className="overview-grid">
        <button className="overview-card" type="button" onClick={() => onSelectSection("coursebook")}>
          <span className="overview-card-icon">▤</span>
          <span className="overview-card-title">Kursbuch</span>
          <span className="overview-card-detail">{coursebookPageCount} Seiten in dieser Lektion</span>
        </button>
        <button className="overview-card" type="button" onClick={() => onSelectSection("workbook")}>
          <span className="overview-card-icon">✎</span>
          <span className="overview-card-title">Arbeitsbuch</span>
          <span className="overview-card-detail">{workbookPageCount} Seiten in dieser Lektion</span>
        </button>
        <button className="overview-card" type="button" onClick={() => onSelectSection("audio")}>
          <span className="overview-card-icon">♫</span>
          <span className="overview-card-title">Audio</span>
          <span className="overview-card-detail">Hörmaterial der Lektion</span>
        </button>
        <button className="overview-card" type="button" onClick={() => onSelectSection("exercises")}>
          <span className="overview-card-icon">✓</span>
          <span className="overview-card-title">Übungen</span>
          <span className="overview-card-detail">Aufgaben und deine Antworten</span>
        </button>
        <button className="overview-card" type="button" onClick={() => onSelectSection("solutions")}>
          <span className="overview-card-icon">☷</span>
          <span className="overview-card-title">Lösungen</span>
          <span className="overview-card-detail">
            {coursebookSolutionPageCount + workbookSolutionPageCount} Lösungsseiten
          </span>
        </button>
        <button className="overview-card" type="button" onClick={() => onSelectSection("grammar")}>
          <span className="overview-card-icon">Aa</span>
          <span className="overview-card-title">Grammatik</span>
          <span className="overview-card-detail">Erklärungen und Nachschlagewerk</span>
        </button>
      </div>
    </div>
  );
}

export default MaestroApp;
