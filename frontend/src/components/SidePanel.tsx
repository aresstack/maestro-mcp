import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type {
  BookmarkEntry,
  BookOutline,
  BookPage,
  Chapter,
  ProgressReport,
  VocabularyCard,
  VocabularyStatistics
} from "../domain/book";
import { MISTAKE_LABELS } from "../domain/book";
import type { MaestroBookService } from "../infrastructure/MaestroBookService";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

export type PanelTab = "exercises" | "teacher" | "contents" | "bookmarks" | "vocabulary" | "progress";

const TABS: Array<{ id: PanelTab; label: string; icon: IconName }> = [
  { id: "exercises", label: "Aufgaben", icon: "list" },
  { id: "teacher", label: "Lehrer", icon: "dialog" },
  { id: "contents", label: "Inhalt", icon: "contents" },
  { id: "bookmarks", label: "Lesezeichen", icon: "bookmark" },
  { id: "vocabulary", label: "Vokabeln", icon: "cards" },
  { id: "progress", label: "Fortschritt", icon: "chart" }
];

const VERDICT_LABELS: Record<string, string> = {
  CORRECT: "richtig",
  PARTIALLY_CORRECT: "teilweise richtig",
  INCORRECT: "noch nicht richtig",
  UNCERTAIN: "ungeprüft"
};

interface SidePanelProps {
  tab: PanelTab;
  onTabChange: (tab: PanelTab) => void;
  outline: BookOutline;
  page: BookPage | null;
  lessonNumber: number;
  selectedExerciseId: string;
  onSelectExercise: (exerciseId: string) => void;
  onOpenPage: (pdfPageNumber: number) => void;
  bookmarks: BookmarkEntry[];
  service: MaestroBookService;
  onPractiseVocabulary: () => void;
  /** Der Lehrer-Chat; er füllt den Tab „Lehrer“ ganz aus. */
  teacher: ReactNode;
  /** Nur gesetzt, wenn die Seitenleiste den ganzen Bildschirm einnimmt: zurück zum Buch. */
  onClose?: () => void;
}

/**
 * Die Seitenleiste wie im Swing-Programm: Aufgaben der Seite, Lehrer, Inhalt, Lesezeichen, Vokabeltrainer,
 * Fortschritt.
 */
export function SidePanel(props: SidePanelProps) {
  return (
    <aside className="mx-panel" aria-label="Seitenleiste">
      <div className="mx-panel-tabs" role="tablist">
        {TABS.map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={props.tab === tab.id}
            className={"mx-panel-tab" + (props.tab === tab.id ? " mx-panel-tab--active" : "")}
            title={tab.label}
            onClick={() => props.onTabChange(tab.id)}
          >
            <Icon name={tab.icon} size={18} />
            <span>{tab.label}</span>
          </button>
        ))}
        {props.onClose && (
          <button type="button" className="mx-panel-tab mx-panel-close" title="Zurück zum Buch" onClick={props.onClose}>
            <Icon name="close" size={18} />
            <span>Buch</span>
          </button>
        )}
      </div>
      {props.tab === "teacher" && props.teacher}
      <div className="mx-panel-body" hidden={props.tab === "teacher"}>
        {props.tab === "exercises" && <ExercisesPanel {...props} />}
        {props.tab === "contents" && <ContentsPanel {...props} />}
        {props.tab === "bookmarks" && <BookmarksPanel {...props} />}
        {props.tab === "vocabulary" && <VocabularyPanel {...props} />}
        {props.tab === "progress" && <ProgressPanel {...props} />}
      </div>
    </aside>
  );
}

function ExercisesPanel({ page, selectedExerciseId, onSelectExercise }: SidePanelProps) {
  if (!page) {
    return <p className="mx-muted">Seite wird geladen …</p>;
  }
  if (page.exercises.length === 0) {
    return <p className="mx-muted">Auf dieser Seite wurden keine Aufgaben erkannt.</p>;
  }
  return (
    <ul className="mx-list">
      {page.exercises.map(exercise => {
        const shown = exercise.answerFields
          .filter(field => !page.annotations.hiddenAnswerFieldKeys.includes(exercise.id + "#" + field.id));
        const fields = shown.filter(field => field.kind !== "CHOICE");
        const filled = fields.filter(field => field.response.trim()).length;
        const choices = shown.filter(field => field.kind === "CHOICE");
        const checked = choices.filter(field => field.response.trim()).length;
        const verdict = exercise.evaluation?.verdict;
        return (
          <li key={exercise.id}>
            <button
              type="button"
              className={"mx-list-item" + (exercise.id === selectedExerciseId ? " mx-list-item--active" : "")}
              onClick={() => onSelectExercise(exercise.id)}
            >
              <span className="mx-list-title">{exercise.number}. {exercise.heading}</span>
              <span className="mx-list-meta">
                {fields.length > 0 && filled + " von " + fields.length + " Lücken"}
                {choices.length > 0 && checked + " angekreuzt"}
                {fields.length === 0 && choices.length === 0 && "freie Antwort"}
                {verdict && (
                  <span className={"mx-verdict mx-verdict--" + verdict.toLowerCase()}>
                    {VERDICT_LABELS[verdict] ?? verdict}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function flatten(chapters: Chapter[], depth: number, result: Array<{ chapter: Chapter; depth: number }>) {
  chapters.forEach(chapter => {
    result.push({ chapter, depth });
    flatten(chapter.children, depth + 1, result);
  });
  return result;
}

function ContentsPanel({ outline, page, onOpenPage }: SidePanelProps) {
  const entries = flatten(outline.chapters, 0, []);
  if (entries.length === 0) {
    return (
      <ul className="mx-list">
        {outline.lessons.map(lesson => (
          <li key={lesson.number}>
            <button type="button" className="mx-list-item" onClick={() => onOpenPage(lesson.coursebookFirstPage)}>
              <span className="mx-list-title">Lektion {lesson.number}: {lesson.title}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="mx-list mx-list--dense">
      {entries.map(({ chapter, depth }, index) => (
        <li key={index}>
          <button
            type="button"
            className={"mx-list-item" + (page?.pdfPageNumber === chapter.pdfPageNumber ? " mx-list-item--active" : "")}
            style={{ paddingLeft: 10 + depth * 14 }}
            onClick={() => onOpenPage(chapter.pdfPageNumber)}
          >
            <span className="mx-list-title">{chapter.title}</span>
            <span className="mx-list-meta">S. {outline.pageLabels[chapter.pdfPageNumber - 1] ?? chapter.pdfPageNumber}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function BookmarksPanel({ bookmarks, outline, onOpenPage }: SidePanelProps) {
  if (bookmarks.length === 0) {
    return <p className="mx-muted">Noch keine Lesezeichen. Setze eins mit dem Lesezeichen-Knopf oben.</p>;
  }
  return (
    <ul className="mx-list">
      {[...bookmarks].sort((a, b) => a.pdfPageNumber - b.pdfPageNumber).map(bookmark => (
        <li key={bookmark.pdfPageNumber}>
          <button type="button" className="mx-list-item" onClick={() => onOpenPage(bookmark.pdfPageNumber)}>
            <span className="mx-list-title">{bookmark.label}</span>
            <span className="mx-list-meta">Buchseite {outline.pageLabels[bookmark.pdfPageNumber - 1]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function VocabularyPanel({ service, outline, lessonNumber, onPractiseVocabulary }: SidePanelProps) {
  const [cards, setCards] = useState<VocabularyCard[] | null>(null);
  const [statistics, setStatistics] = useState<VocabularyStatistics | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCards(null);
    setError("");
    setStatistics(null);
    service.vocabularyStatistics(outline.courseId, lessonNumber)
      .then(loaded => { if (!cancelled) { setStatistics(loaded); } })
      .catch(() => undefined);
    service.dueCards(outline.courseId, lessonNumber, 20)
      .then(loaded => { if (!cancelled) { setCards(loaded); setRevealed(false); } })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : String(loadError));
        }
      });
    return () => { cancelled = true; };
  }, [service, outline.courseId, lessonNumber]);

  const grade = async (value: string) => {
    if (!cards || cards.length === 0) {
      return;
    }
    setBusy(true);
    try {
      await service.review(outline.courseId, cards[0].id, value);
      setCards(cards.slice(1));
      service.vocabularyStatistics(outline.courseId, lessonNumber).then(setStatistics).catch(() => undefined);
      setRevealed(false);
    } catch (reviewError: unknown) {
      setError(reviewError instanceof Error ? reviewError.message : String(reviewError));
    } finally {
      setBusy(false);
    }
  };

  const scope = lessonNumber > 0 ? "Lektion " + lessonNumber : "alle Lektionen";
  const counts = statistics ? statistics.due + " fällig · " + statistics.fresh + " neu · " + statistics.learned
    + " gelernt · " + statistics.total + " Karten" : cards ? cards.length + " Karten zum Üben" : "";
  if (error) {
    return <p className="mx-error">{error}</p>;
  }
  if (!cards) {
    return <p className="mx-muted">Vokabeln werden geladen …</p>;
  }
  const card = cards[0];
  return (
    <div className="mx-vocab">
      <p className="mx-muted">{scope}: {counts}</p>
      {card ? (
        <div className="mx-card">
          <div className="mx-card-state">{card.isNew ? "neu" : "fällig"}{card.difficult ? " · schwierig" : ""}</div>
          <div className="mx-card-term">{withArticle(card)}</div>
          {revealed ? (
            <>
              <div className="mx-card-translation">{card.translation}</div>
              {card.example && <div className="mx-card-example">{card.example}</div>}
              <div className="mx-grades">
                <button type="button" disabled={busy} className="mx-grade mx-grade--again" onClick={() => grade("AGAIN")}>Nochmal</button>
                <button type="button" disabled={busy} className="mx-grade mx-grade--hard" onClick={() => grade("HARD")}>Schwer</button>
                <button type="button" disabled={busy} className="mx-grade mx-grade--good" onClick={() => grade("GOOD")}>Gut</button>
                <button type="button" disabled={busy} className="mx-grade mx-grade--easy" onClick={() => grade("EASY")}>Leicht</button>
              </div>
            </>
          ) : (
            <button type="button" className="mx-button mx-button--primary" onClick={() => setRevealed(true)}>
              Lösung zeigen
            </button>
          )}
        </div>
      ) : (
        <p className="mx-muted">Für heute ist alles wiederholt. ¡Muy bien!</p>
      )}
      <button type="button" className="mx-button" onClick={onPractiseVocabulary}>
        <Icon name="dialog" size={16} /> Mit ChatGPT Vokabeln üben
      </button>
    </div>
  );
}

/** Stellt den Artikel voran, außer das Wort beginnt schon damit (z. B. „El español y yo“). */
function withArticle(card: VocabularyCard): string {
  const article = card.article.trim();
  if (!article || card.term.toLowerCase().startsWith(article.toLowerCase() + " ")) {
    return card.term;
  }
  return article + " " + card.term;
}

function ProgressPanel({ service, outline, onOpenPage, lessonNumber }: SidePanelProps) {
  const [report, setReport] = useState<ProgressReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    service.progress(outline.courseId)
      .then(loaded => { if (!cancelled) { setReport(loaded); } })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : String(loadError));
        }
      });
    return () => { cancelled = true; };
  }, [service, outline.courseId]);

  if (error) {
    return <p className="mx-error">{error}</p>;
  }
  if (!report) {
    return <p className="mx-muted">Fortschritt wird geladen …</p>;
  }
  const mistakes = Object.entries(report.mistakes).filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  return (
    <div className="mx-progress">
      {report.suggestions.length > 0 && (
        <section>
          <h4>Als Nächstes</h4>
          <ul className="mx-list">
            {report.suggestions.map((suggestion, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="mx-list-item"
                  disabled={suggestion.pdfPageNumber <= 0}
                  onClick={() => onOpenPage(suggestion.pdfPageNumber)}
                >
                  <span className="mx-list-title">{suggestion.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h4>Lektionen</h4>
        {report.lessons.map(lesson => {
          const share = lesson.exercises > 0 ? lesson.answered / lesson.exercises : 0;
          // Ohne Import gibt es keine Aufgabendaten – das ist etwas anderes als „noch nichts bearbeitet“.
          const state = !lesson.imported ? "noch nicht eingelesen"
            : lesson.answered + "/" + lesson.exercises
                + (lesson.averageScore >= 0 ? " · " + Math.round(lesson.averageScore * 100) + " %" : "");
          return (
            <button
              type="button"
              key={lesson.lessonNumber}
              className={"mx-progress-row" + (lesson.lessonNumber === lessonNumber ? " mx-progress-row--current" : "")}
              disabled={lesson.firstPdfPageNumber <= 0}
              title={"Lektion " + lesson.lessonNumber + " öffnen"}
              onClick={() => onOpenPage(lesson.firstPdfPageNumber)}
            >
              <div className="mx-progress-label">
                <span>{lesson.lessonNumber}. {lesson.title}</span>
                <span className="mx-list-meta">{state}</span>
              </div>
              <div className="mx-bar"><div className="mx-bar-fill" style={{ width: Math.round(share * 100) + "%" }} /></div>
            </button>
          );
        })}
      </section>
      <section>
        <h4>Vokabeln</h4>
        <p className="mx-muted">
          {report.vocabulary.learned} gelernt · {report.vocabulary.due} fällig · {report.vocabulary.difficult} schwierig
          {" "}· {report.vocabulary.total} insgesamt
        </p>
      </section>
      {mistakes.length > 0 && (
        <section>
          <h4>Häufige Fehler</h4>
          <ul className="mx-chips">
            {mistakes.map(([category, count]) => (
              <li key={category} className="mx-chip">{MISTAKE_LABELS[category] ?? category}: {count}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
