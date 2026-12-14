import { useCallback, useEffect, useState } from "react";
import type { VocabularyCard, VocabularyFilter, VocabularyPreferences } from "../../domain/book";
import type { MaestroBookService } from "../../infrastructure/MaestroBookService";
import { Icon } from "../Icon";

interface VocabularyCardsProps {
  service: MaestroBookService;
  courseId: string;
  /** Lektionen der Einheit, z. B. „9“; leer für alle. */
  lessons: string;
  selection: VocabularyFilter;
  preferences: VocabularyPreferences;
  /** Nach einer Bewertung oder Markierung, damit die Zahlen im Kopf stimmen. */
  onChanged: () => void;
  onPractiseVocabulary: () => void;
}

const GRADES: { value: string; label: string; className: string }[] = [
  { value: "AGAIN", label: "Nochmal", className: "mx-grade--again" },
  { value: "HARD", label: "Schwer", className: "mx-grade--hard" },
  { value: "GOOD", label: "Gut", className: "mx-grade--good" },
  { value: "EASY", label: "Leicht", className: "mx-grade--easy" }
];

/** Stellt den Artikel voran, außer das Wort beginnt schon damit (z. B. „El español y yo“). */
export function withArticle(card: VocabularyCard): string {
  const article = card.article.trim();
  if (!article || card.term.toLowerCase().startsWith(article.toLowerCase() + " ")) {
    return card.term;
  }
  return article + " " + card.term;
}

/**
 * Karteikarten einer Lerneinheit. Vor und zurück geht immer, auch ohne Bewertung; bewertet wird nur im
 * bewerteten Lernen, die Vorschau ändert nichts am Lernstand.
 */
export function VocabularyCards(props: VocabularyCardsProps) {
  const { service, courseId, lessons, selection, preferences, onChanged, onPractiseVocabulary } = props;
  const [cards, setCards] = useState<VocabularyCard[] | null>(null);
  const [total, setTotal] = useState(0);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [graded, setGraded] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setCards(null);
    setError("");
    service.vocabularyCards(courseId, lessons, selection, preferences.cardLimit, preferences.shuffle)
      .then(page => { setCards(page.entries); setTotal(page.total); setIndex(0); setRevealed(false); setGraded({}); })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : String(loadError)));
  }, [service, courseId, lessons, selection, preferences.cardLimit, preferences.shuffle]);
  useEffect(load, [load]);

  const go = (step: number) => {
    setIndex(current => Math.max(0, Math.min((cards?.length ?? 1) - 1, current + step)));
    setRevealed(false);
  };

  const grade = async (card: VocabularyCard, value: string) => {
    setBusy(true);
    try {
      const updated = await service.review(courseId, card.id, value);
      setCards(current => current ? current.map(item => item.id === card.id ? { ...item, ...updated } : item) : current);
      setGraded(current => ({ ...current, [card.id]: value }));
      onChanged();
      go(1);
    } catch (gradeError: unknown) {
      setError(gradeError instanceof Error ? gradeError.message : String(gradeError));
    } finally {
      setBusy(false);
    }
  };

  const toggleDifficult = async (card: VocabularyCard) => {
    try {
      const updated = await service.markVocabulary(courseId, card.id, { difficult: !card.difficult });
      setCards(current => current ? current.map(item => item.id === card.id ? { ...item, ...updated } : item) : current);
      onChanged();
    } catch (markError: unknown) {
      setError(markError instanceof Error ? markError.message : String(markError));
    }
  };

  if (error) {
    return <p className="mx-error">{error}</p>;
  }
  if (!cards) {
    return <p className="mx-muted">Karten werden geladen …</p>;
  }
  const card = cards[index];
  const germanFirst = preferences.direction === "GERMAN_TO_SPANISH";
  const preview = preferences.mode === "PREVIEW";
  return (
    <>
      <p className="mx-muted mx-vocab-session">
        {cards.length === 0 ? "Keine Karten für diese Auswahl."
          : "Karte " + (index + 1) + " von " + cards.length
            + (total > cards.length ? " (" + total + " passen zur Auswahl)" : "")
            + (preview ? " · Vorschau" : "")}
      </p>
      {card ? (
        <div className="mx-card">
          <div className="mx-card-state">
            {card.statusLabel}{card.difficult ? " · schwierig" : ""}{graded[card.id] ? " · bewertet" : ""}
            <button type="button" className={"mx-card-flag" + (card.difficult ? " mx-card-flag--on" : "")}
              title={card.difficult ? "Nicht mehr als schwierig markieren" : "Als schwierig markieren"}
              onClick={() => void toggleDifficult(card)}>★</button>
          </div>
          <div className="mx-card-term">{germanFirst ? card.translation : withArticle(card)}</div>
          {revealed ? (
            <>
              <div className="mx-card-translation">{germanFirst ? withArticle(card) : card.translation}</div>
              {card.example && <div className="mx-card-example">{card.example}</div>}
              {!preview && (
                <div className="mx-grades">
                  {GRADES.map(item => (
                    <button key={item.value} type="button" disabled={busy} className={"mx-grade " + item.className}
                      onClick={() => void grade(card, item.value)}>{item.label}</button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <button type="button" className="mx-button mx-button--primary" onClick={() => setRevealed(true)}>
              Lösung zeigen
            </button>
          )}
          <div className="mx-card-nav">
            <button type="button" className="mx-icon-button" disabled={index === 0} title="Vorherige Karte"
              onClick={() => go(-1)}><Icon name="previous" size={16} /></button>
            <button type="button" className="mx-icon-button" disabled={index >= cards.length - 1} title="Nächste Karte"
              onClick={() => go(1)}><Icon name="next" size={16} /></button>
          </div>
        </div>
      ) : (
        <p className="mx-muted">Für diese Auswahl ist nichts zu tun. ¡Muy bien!</p>
      )}
      {cards.length > 0 && index >= cards.length - 1 && (
        <button type="button" className="mx-button" onClick={load}>Neue Einheit</button>
      )}
      <button type="button" className="mx-button" onClick={onPractiseVocabulary}>
        <Icon name="dialog" size={16} /> Mit ChatGPT Vokabeln üben
      </button>
    </>
  );
}
