import { useApp } from "@modelcontextprotocol/ext-apps/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MaestroInteractionService } from "./application/MaestroInteractionService";
import { MaestroLearningService } from "./application/MaestroLearningService";
import { EmptyWorkspace } from "./components/EmptyWorkspace";
import { ExerciseWorkspace } from "./components/ExerciseWorkspace";
import { getCompactCourseSelectorLabel } from "./components/courseSelectorLabel.js";
import { PageWorkspace } from "./components/PageWorkspace";
import { SolutionsWorkspace } from "./components/SolutionsWorkspace";
import { INITIAL_COURSE_CATALOG } from "./data/initialCourseCatalog";
import { pageCount, SECTION_LABELS } from "./domain/maestro";
import type {
  CourseDefinition,
  LearningContext,
  LearningPageContext,
  LearningSection,
  SolutionArea
} from "./domain/maestro";
import type { TutorLearningContext } from "./domain/learningMaterial";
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

function nonEmptyResponses(responses: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  Object.keys(responses).forEach(fieldId => {
    const answer = responses[fieldId].trim();
    if (answer.length > 0) {
      result[fieldId] = answer;
    }
  });
  return result;
}

function MaestroApp() {
  const [courses, setCourses] = useState<CourseDefinition[]>(INITIAL_COURSE_CATALOG);
  const [selectedCourseId, setSelectedCourseId] = useState(INITIAL_COURSE_CATALOG[0].id);
  const [selectedLessonNumber, setSelectedLessonNumber] = useState(1);
  const [activeSection, setActiveSection] = useState<LearningSection>("overview");
  const [pageIndexes, setPageIndexes] = useState<PageIndexes>(INITIAL_PAGE_INDEXES);
  const [solutionArea, setSolutionArea] = useState<SolutionArea>("coursebook");
  const [status, setStatus] = useState("");
  const [contextSyncState, setContextSyncState] = useState<"connecting" | "syncing" | "synced" | "error">("connecting");
  const [tutorContext, setTutorContext] = useState<TutorLearningContext | null>(null);
  const [materialLoading, setMaterialLoading] = useState(false);
  const [materialError, setMaterialError] = useState("");
  const [exerciseResponses, setExerciseResponses] = useState<Record<string, string>>({});
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [exerciseStatus, setExerciseStatus] = useState("");
  const [refreshingMaterial, setRefreshingMaterial] = useState(false);

  const { app, isConnected, error } = useApp({
    appInfo: { name: "Maestro", version: "0.3.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.onerror = (appError) => {
        console.error("Maestro MCP App error", appError);
      };
    }
  });

  const hostGateway = useMemo(
    () => app ? new McpHostGateway(app) : null,
    [app]
  );

  const interactionService = useMemo(
    () => hostGateway ? new MaestroInteractionService(hostGateway) : null,
    [hostGateway]
  );

  const learningService = useMemo(
    () => hostGateway ? new MaestroLearningService(hostGateway) : null,
    [hostGateway]
  );

  useEffect(() => {
    if (!learningService || !isConnected) {
      return;
    }

    let cancelled = false;
    learningService.listCourses()
      .then(loadedCourses => {
        if (cancelled || loadedCourses.length === 0) {
          return;
        }
        setCourses(loadedCourses);
        setSelectedCourseId(currentCourseId =>
          loadedCourses.some(course => course.id === currentCourseId)
            ? currentCourseId
            : loadedCourses[0].id
        );
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setStatus("Der Kurskatalog konnte nicht aus dem Maestro-Backend geladen werden.");
          console.error("Could not load the Maestro course catalog", loadError);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [learningService, isConnected]);

  const selectedCourse = courses.find(course => course.id === selectedCourseId)
    ?? courses[0]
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
    if (!learningService || !isConnected) {
      setTutorContext(null);
      setMaterialLoading(false);
      return;
    }

    let cancelled = false;
    setMaterialLoading(true);
    setMaterialError("");

    learningService.loadTutorContext(learningContext)
      .then(loadedContext => {
        if (!cancelled) {
          setTutorContext(loadedContext);
          setSelectedExerciseId(currentExerciseId =>
            loadedContext.exercises.some(exercise => exercise.id === currentExerciseId)
              ? currentExerciseId
              : loadedContext.exercises[0]?.id ?? ""
          );
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setTutorContext(null);
          // Den genauen Grund anzeigen, damit sich Fehler ohne Entwicklerkonsole eingrenzen lassen.
          const reason = loadError instanceof Error ? loadError.message : String(loadError);
          setMaterialError("Der Lerninhalt konnte nicht aus dem Maestro-Backend geladen werden. Grund: " + reason);
          console.error("Could not load the selected Maestro learning material", loadError);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setMaterialLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [learningService, isConnected, learningContext]);

  const selectedExercise = tutorContext?.exercises.find(
    exercise => exercise.id === selectedExerciseId
  ) ?? tutorContext?.exercises[0] ?? null;

  useEffect(() => {
    if (!interactionService) {
      setContextSyncState("connecting");
      return;
    }

    let cancelled = false;
    setContextSyncState("syncing");

    const timeoutId = window.setTimeout(() => {
      interactionService.synchronizeContext(learningContext, tutorContext, selectedExercise)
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
  }, [interactionService, learningContext, tutorContext, selectedExercise]);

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
      await interactionService.startLesson(learningContext, tutorContext);
      setStatus("Der Unterricht wurde an ChatGPT übergeben. Du kannst auch direkt im Chat schreiben.");
    } catch (startError) {
      console.error("Could not start the Maestro lesson", startError);
      setStatus("Der Unterricht konnte nicht gestartet werden.");
    }
  }, [interactionService, learningContext, tutorContext]);

  const handleRefreshMaterial = useCallback(async () => {
    if (!learningService) {
      setStatus("Das Maestro-Backend ist noch nicht verbunden.");
      return;
    }

    setRefreshingMaterial(true);
    setStatus("Die ausgewählte Lektion wird aus Hueber aktualisiert …");
    try {
      const summary = await learningService.refreshLessonMaterial(
        selectedCourse.id,
        selectedLesson.number
      );
      const refreshedContext = await learningService.loadTutorContext(learningContext);
      setTutorContext(refreshedContext);
      setMaterialError("");
      setStatus(
        "Material aktualisiert: " + summary.coursebookPageCount + " Kursbuchseiten, "
        + summary.workbookPageCount + " Arbeitsbuchseiten, "
        + summary.exerciseCount + " Aufgaben und "
        + summary.indexedDocumentCount + " Suchdokumente."
      );
    } catch (refreshError) {
      setStatus("Das Lernmaterial konnte nicht aktualisiert werden.");
      console.error("Could not refresh the selected Maestro lesson", refreshError);
    } finally {
      setRefreshingMaterial(false);
    }
  }, [learningService, learningContext, selectedCourse.id, selectedLesson.number]);

  const handleSaveExerciseAnswer = useCallback(async () => {
    const responses = nonEmptyResponses(exerciseResponses);
    if (!learningService || !selectedExercise || Object.keys(responses).length === 0) {
      return;
    }

    try {
      await learningService.saveExerciseAnswer(
        selectedCourse.id,
        selectedLesson.number,
        selectedExercise.id,
        responses
      );
      setExerciseStatus("Deine Antwort wurde im Maestro-Backend gespeichert.");
    } catch (saveError) {
      setExerciseStatus("Deine Antwort konnte nicht gespeichert werden.");
      console.error("Could not save the learner answer", saveError);
    }
  }, [
    learningService,
    selectedExercise,
    exerciseResponses,
    selectedCourse.id,
    selectedLesson.number
  ]);

  const handleEvaluateExerciseAnswer = useCallback(async () => {
    const responses = nonEmptyResponses(exerciseResponses);
    if (!learningService || !interactionService || !selectedExercise
      || Object.keys(responses).length === 0) {
      return;
    }

    try {
      await learningService.saveExerciseAnswer(
        selectedCourse.id,
        selectedLesson.number,
        selectedExercise.id,
        responses
      );
      await interactionService.checkExerciseAnswer(
        learningContext,
        tutorContext,
        selectedExercise,
        responses
      );
      setExerciseStatus("Antwort gespeichert und an ChatGPT zur Prüfung übergeben. Die Rückmeldung erscheint im Chat.");
    } catch (evaluationError) {
      setExerciseStatus("Die Antwort konnte nicht an ChatGPT übergeben werden.");
      console.error("Could not request the ChatGPT exercise review", evaluationError);
    }
  }, [
    learningService,
    interactionService,
    learningContext,
    tutorContext,
    selectedExercise,
    exerciseResponses,
    selectedCourse.id,
    selectedLesson.number
  ]);

  useEffect(() => {
    setExerciseResponses({});
    setExerciseStatus("");
  }, [selectedCourseId, selectedLessonNumber, activeSection, selectedExerciseId]);

  useEffect(() => {
    if (!learningService || !selectedExercise) {
      setExerciseResponses({});
      return;
    }

    let cancelled = false;
    setExerciseResponses({});

    learningService.loadExerciseAnswer(
      selectedCourse.id,
      selectedLesson.number,
      selectedExercise.id
    ).then(savedAnswer => {
      if (!cancelled) {
        setExerciseResponses(savedAnswer.responses ?? {});
      }
    }).catch(() => {
      if (!cancelled) {
        setExerciseResponses({});
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    learningService,
    selectedExercise?.id,
    selectedCourse.id,
    selectedLesson.number
  ]);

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
            emptyTitle="Kursbuchseite noch nicht importiert"
            emptyDescription="Importiere die ausgewählte Lektion, um den Originaltext und die erkannte PDF-Struktur anzuzeigen."
            page={tutorContext?.pages[0] ?? null}
            loading={materialLoading}
            error={materialError}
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
            emptyTitle="Arbeitsbuchseite noch nicht importiert"
            emptyDescription="Importiere die ausgewählte Lektion, um den Originaltext und die erkannte PDF-Struktur anzuzeigen."
            page={tutorContext?.pages[0] ?? null}
            loading={materialLoading}
            error={materialError}
          />
        );

      case "audio":
        return tutorContext?.audioTracks.length ? (
          <div className="audio-workspace">
            {tutorContext.audioTracks.map(track => (
              <article className="audio-track-card" key={track.title + "-" + track.pdfPageNumber}>
                <span className="audio-track-icon">♫</span>
                <div>
                  <strong>{track.title}</strong>
                  <span>PDF-Seite {track.pdfPageNumber}</span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyWorkspace
            icon="♫"
            title="Keine Audios geladen"
            description="Für diese Lektion wurden keine Audio-Tracks im Backend gefunden."
            detail="Die Audio-Metadaten werden zusammen mit dem übrigen Lernmaterial importiert."
          />
        );

      case "exercises":
        return (
          <ExerciseWorkspace
            exercises={tutorContext?.exercises ?? []}
            selectedExerciseId={selectedExerciseId}
            responses={exerciseResponses}
            loading={materialLoading}
            status={exerciseStatus}
            onExerciseChange={setSelectedExerciseId}
            onResponseChange={(fieldId, answer) => setExerciseResponses(current => ({
              ...current,
              [fieldId]: answer
            }))}
            onSaveAnswer={() => void handleSaveExerciseAnswer()}
            onEvaluateAnswer={() => void handleEvaluateExerciseAnswer()}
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
            page={tutorContext?.pages[0] ?? null}
            loading={materialLoading}
            error={materialError}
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
        <div className="header-controls">
          <div className="course-selector">
            <select
              id="course-select"
              className="header-select course-select"
              aria-label="Buch auswählen"
              value={selectedCourse.id}
              onChange={(event) => handleCourseChange(event.target.value)}
            >
              {courses.map(course => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
            <span className="course-selector-display" aria-hidden="true">
              {getCompactCourseSelectorLabel(selectedCourse.level)}
            </span>
          </div>

          <select
            id="lesson-select"
            className="header-select lesson-select"
            aria-label="Lektion auswählen"
            value={selectedLesson.number}
            onChange={(event) => handleLessonChange(Number(event.target.value))}
          >
            {selectedCourse.lessons.map(lesson => (
              <option key={lesson.number} value={lesson.number}>
                Lektion {lesson.number} · {lesson.title}
              </option>
            ))}
          </select>

          <button
            className="secondary-button"
            type="button"
            onClick={() => void handleRefreshMaterial()}
            disabled={!learningService || refreshingMaterial || materialLoading}
            title="Importiere die ausgewählte Lektion erneut aus Hueber und baue den Suchindex neu auf."
          >
            {refreshingMaterial ? "Aktualisiere …" : "Material aktualisieren"}
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={() => void handleStartLesson()}
            disabled={!app || materialLoading}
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
