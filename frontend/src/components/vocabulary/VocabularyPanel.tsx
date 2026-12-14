import { useCallback, useEffect, useRef, useState } from "react";
import type {
  VocabularyFilter,
  VocabularyPreferences,
  VocabularyStatistics,
  VocabularyViewRequest
} from "../../domain/book";
import type { MaestroBookService } from "../../infrastructure/MaestroBookService";
import { Icon } from "../Icon";
import { VocabularyCards } from "./VocabularyCards";
import { VocabularySettings } from "./VocabularySettings";
import { VocabularyTable } from "./VocabularyTable";

interface VocabularyPanelProps {
  service: MaestroBookService;
  courseId: string;
  /** Lektion der aktuellen Buchseite; 0, wenn keine bekannt ist. */
  lessonNumber: number;
  onPractiseVocabulary: () => void;
  /** Wunsch der KI, eine bestimmte Ansicht zu zeigen. */
  request: VocabularyViewRequest | null;
}

/** Bis die gespeicherten Einstellungen geladen sind. */
const DEFAULTS: VocabularyPreferences = {
  view: "CARDS", cardLimit: 20, selection: "DUE_AND_NEW", mode: "GRADED", direction: "SPANISH_TO_GERMAN",
  shuffle: false, tableScope: "LESSON"
};

/**
 * Der Vokabelreiter: Kopfzeile mit den tatsächlichen Zahlen der Lektion, Umschalter Karteikarten/Tabelle und
 * Zahnrad für die Lerneinstellungen. Alle Lernlogik liegt in der Maestro-Library; hier wird nur angezeigt.
 */
export function VocabularyPanel({ service, courseId, lessonNumber, onPractiseVocabulary, request }: VocabularyPanelProps) {
  const [preferences, setPreferences] = useState<VocabularyPreferences>(DEFAULTS);
  const [statistics, setStatistics] = useState<VocabularyStatistics | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [error, setError] = useState("");
  /** Von der KI gewünschte Auswahl für Karten oder Tabelle; gilt bis zum nächsten Wechsel. */
  const [requested, setRequested] = useState<VocabularyViewRequest | null>(null);
  const [version, setVersion] = useState(0);
  const requestedRef = useRef<VocabularyViewRequest | null>(null);
  requestedRef.current = requested;

  useEffect(() => {
    // Ein Wunsch der KI, der vor den gespeicherten Einstellungen eintrifft, behält seine Ansicht.
    service.vocabularyPreferences(courseId)
      .then(loaded => setPreferences(requestedRef.current ? { ...loaded, view: requestedRef.current.view } : loaded))
      .catch(() => undefined);
  }, [service, courseId]);

  useEffect(() => {
    if (!request) {
      return;
    }
    setRequested(request);
    setPreferences(current => ({ ...current, view: request.view }));
  }, [request]);

  // Blättert der Lernende im Buch in eine andere Lektion, folgt der Vokabelreiter wieder dem Buch.
  const shownForLesson = useRef(lessonNumber);
  useEffect(() => {
    if (shownForLesson.current !== lessonNumber) {
      shownForLesson.current = lessonNumber;
      setRequested(null);
    }
  }, [lessonNumber]);

  const lessons = lessonNumber > 0 ? String(lessonNumber) : "";
  const requestedLessons = requested && !requested.allLessons && requested.lessons.length > 0
    ? requested.lessons.join(",") : null;
  const allLessons = requested ? requested.allLessons
    : preferences.view === "TABLE" && preferences.tableScope === "ALL";
  /** Die Zahlen im Kopf gelten für die Lektionen, die gerade gezeigt werden. */
  const shownLessons = requestedLessons ?? (allLessons ? "" : lessons);
  const refreshStatistics = useCallback(() => {
    service.vocabularyStatistics(courseId, shownLessons)
      .then(setStatistics)
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : String(loadError)));
  }, [service, courseId, shownLessons]);
  useEffect(refreshStatistics, [refreshStatistics, version]);

  const change = (changes: Partial<VocabularyPreferences>) => {
    setPreferences(current => ({ ...current, ...changes }));
    service.saveVocabularyPreferences(courseId, changes).then(setPreferences)
      .catch((saveError: unknown) => setError(saveError instanceof Error ? saveError.message : String(saveError)));
  };

  const changed = () => setVersion(value => value + 1);
  const cardSelection: VocabularyFilter = requested?.view === "CARDS" && requested.status
    ? requested.status : preferences.selection;

  return (
    <div className="mx-vocab">
      <div className="mx-vocab-head">
        <span className="mx-muted mx-vocab-counts"
          title={shownLessons ? "Lektion " + shownLessons.split(",").join(", ") : "Alle Lektionen"}>
          {statistics
            ? statistics.total + " Karten · " + statistics.due + " fällig · " + statistics.fresh + " neu · "
              + statistics.difficult + " schwierig · " + statistics.learned + " gelernt"
            : "Vokabeln werden geladen …"}
        </span>
        <div className="mx-segmented" role="group" aria-label="Ansicht">
          <button type="button" aria-pressed={preferences.view === "CARDS"} title="Karteikarten"
            onClick={() => { setRequested(null); change({ view: "CARDS" }); }}>
            <Icon name="cards" size={15} />
          </button>
          <button type="button" aria-pressed={preferences.view === "TABLE"} title="Tabelle"
            onClick={() => { setRequested(null); change({ view: "TABLE" }); }}>
            <Icon name="table" size={15} />
          </button>
        </div>
        <button type="button" className="mx-icon-button" aria-pressed={settingsOpen} title="Lerneinstellungen"
          onClick={() => setSettingsOpen(open => !open)}>
          <Icon name="settings" size={16} />
        </button>
      </div>
      {error && <p className="mx-error" onClick={() => setError("")}>{error}</p>}
      {settingsOpen && <VocabularySettings preferences={preferences} onChange={change} />}
      {preferences.view === "CARDS" ? (
        <VocabularyCards
          service={service}
          courseId={courseId}
          lessons={shownLessons}
          selection={cardSelection}
          preferences={preferences}
          onChanged={changed}
          onPractiseVocabulary={onPractiseVocabulary}
        />
      ) : (
        <VocabularyTable
          service={service}
          courseId={courseId}
          lessonNumber={lessonNumber}
          lessons={requestedLessons}
          allLessons={allLessons}
          onScopeChange={all => { setRequested(null); change({ tableScope: all ? "ALL" : "LESSON" }); }}
          initialStatus={requested?.view === "TABLE" ? requested.status ?? "ALL" : "ALL"}
          initialSearch={requested?.view === "TABLE" ? requested.search : ""}
          requestId={requested?.requestId ?? ""}
          onChanged={changed}
        />
      )}
    </div>
  );
}
