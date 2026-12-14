import { useCallback, useEffect, useState } from "react";
import type { VocabularyCard, VocabularyFilter } from "../../domain/book";
import type { MaestroBookService } from "../../infrastructure/MaestroBookService";
import { Icon } from "../Icon";
import { withArticle } from "./VocabularyCards";

interface VocabularyTableProps {
  service: MaestroBookService;
  courseId: string;
  /** Lektion der aktuellen Buchseite; 0, wenn keine bekannt ist. */
  lessonNumber: number;
  /** Von der KI gewünschte Lektionen, z. B. „1,2,3“; sonst {@code null}. */
  lessons: string | null;
  allLessons: boolean;
  onScopeChange: (allLessons: boolean) => void;
  initialStatus: VocabularyFilter;
  initialSearch: string;
  /** Ändert sich, wenn die KI eine neue Ansicht wünscht; setzt Filter und Suche neu. */
  requestId: string;
  onChanged: () => void;
}

type SortKey = "BOOK" | "TERM" | "TRANSLATION" | "STATUS" | "DUE";

const PAGE_SIZE = 200;

const STATUS_FILTERS: { value: VocabularyFilter; label: string }[] = [
  { value: "ALL", label: "Alle" },
  { value: "NEW", label: "Neu" },
  { value: "DUE", label: "Fällig" },
  { value: "LEARNING", label: "In Arbeit" },
  { value: "LEARNED", label: "Gelernt" },
  { value: "DIFFICULT", label: "Schwierig" }
];

/**
 * Alle Vokabeln der Lektion (oder aller Lektionen) unabhängig von der Fälligkeit: sortieren, suchen, nach Lernstand
 * filtern, bearbeiten, eigene Vokabeln anlegen, als schwierig markieren und zur Wiederholung vormerken. Sortierung,
 * Suche und Filter rechnet die Maestro-Library.
 */
export function VocabularyTable(props: VocabularyTableProps) {
  const { service, courseId, lessonNumber, lessons, allLessons, onScopeChange, requestId, onChanged } = props;
  const [status, setStatus] = useState<VocabularyFilter>(props.initialStatus);
  const [search, setSearch] = useState(props.initialSearch);
  const [query, setQuery] = useState(props.initialSearch);
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "BOOK", descending: false });
  const [entries, setEntries] = useState<VocabularyCard[] | null>(null);
  const [total, setTotal] = useState(0);
  const [editing, setEditing] = useState<{ id: string; term: string; translation: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setStatus(props.initialStatus);
    setSearch(props.initialSearch);
    setQuery(props.initialSearch);
    // Nur ein neuer Wunsch der KI setzt Filter zurück, nicht jede Darstellung.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  // Suche nach kurzer Pause, nicht bei jedem Tastendruck.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const scope = lessons ?? (allLessons || lessonNumber <= 0 ? "" : String(lessonNumber));
  const load = useCallback(async (offset: number) => {
    try {
      const page = await service.vocabularyList(courseId, {
        lessons: scope, status, search: query, offset, limit: PAGE_SIZE, sort: sort.key, descending: sort.descending
      });
      setTotal(page.total);
      setEntries(current => offset === 0 || !current ? page.entries : [...current, ...page.entries]);
      setError("");
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    }
  }, [service, courseId, scope, status, query, sort]);
  useEffect(() => { setEntries(null); void load(0); }, [load]);

  const replace = (updated: VocabularyCard) =>
    setEntries(current => current ? current.map(entry => entry.id === updated.id ? { ...entry, ...updated } : entry) : current);

  const act = async (action: () => Promise<VocabularyCard>) => {
    try {
      replace(await action());
      onChanged();
    } catch (actionError: unknown) {
      setError(actionError instanceof Error ? actionError.message : String(actionError));
    }
  };

  const saveEdit = async () => {
    if (!editing || !editing.term.trim() || !editing.translation.trim()) {
      return;
    }
    const isNew = editing.id === "";
    try {
      const saved = await service.saveVocabulary(courseId, {
        entryId: isNew ? undefined : editing.id,
        lessonNumber: isNew ? Math.max(0, lessonNumber) : 0,
        term: editing.term.trim(),
        translation: editing.translation.trim()
      });
      setEditing(null);
      if (isNew) {
        await load(0);
      } else {
        replace(saved);
      }
      onChanged();
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    }
  };

  const header = (key: SortKey, label: string, className = "") => (
    <th className={className}>
      <button type="button" className="mx-sort" onClick={() => setSort(current =>
        ({ key, descending: current.key === key ? !current.descending : false }))}>
        {label}{sort.key === key ? (sort.descending ? " ▼" : " ▲") : ""}
      </button>
    </th>
  );

  const editRow = (id: string) => editing && editing.id === id ? (
    <tr key={"edit-" + id} className="mx-vocab-edit">
      <td colSpan={5}>
        <input aria-label="Spanisch" placeholder="Spanisch, mit Artikel" value={editing.term}
          onChange={event => setEditing({ ...editing, term: event.target.value })} />
        <input aria-label="Deutsch" placeholder="Deutsch" value={editing.translation}
          onChange={event => setEditing({ ...editing, translation: event.target.value })}
          onKeyDown={event => { if (event.key === "Enter") { void saveEdit(); } }} />
        <button type="button" className="mx-button mx-button--primary" onClick={() => void saveEdit()}>Speichern</button>
        <button type="button" className="mx-button" onClick={() => setEditing(null)}>Abbrechen</button>
      </td>
    </tr>
  ) : null;

  return (
    <div className="mx-vocab-table">
      <div className="mx-vocab-filters">
        <input type="search" placeholder="Suchen (Spanisch oder Deutsch)" value={search}
          onChange={event => setSearch(event.target.value)} />
        <select value={status} onChange={event => setStatus(event.target.value as VocabularyFilter)} aria-label="Lernstatus">
          {STATUS_FILTERS.map(filter => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
        </select>
        <div className="mx-segmented" role="group" aria-label="Lektionen">
          <button type="button" aria-pressed={!allLessons && !lessons} disabled={lessonNumber <= 0}
            onClick={() => onScopeChange(false)}>{lessonNumber > 0 ? "Lektion " + lessonNumber : "Lektion"}</button>
          <button type="button" aria-pressed={allLessons && !lessons} onClick={() => onScopeChange(true)}>Alle</button>
        </div>
        <button type="button" className="mx-icon-button" title="Eigene Vokabel hinzufügen"
          onClick={() => setEditing({ id: "", term: "", translation: "" })}><Icon name="plus" size={16} /></button>
      </div>
      {lessons && <p className="mx-muted">Lektionen {lessons.split(",").join(", ")} (auf Wunsch der KI)</p>}
      {error && <p className="mx-error" onClick={() => setError("")}>{error}</p>}
      {!entries ? <p className="mx-muted">Vokabeln werden geladen …</p> : (
        <>
          <p className="mx-muted">{total === entries.length ? total : entries.length + " von " + total} Vokabeln</p>
          <table className="mx-table">
            <thead>
              <tr>
                {header("TERM", "Spanisch")}
                {header("TRANSLATION", "Deutsch")}
                {header("STATUS", "Status")}
                {header("DUE", "Nächste", "mx-col-due")}
                <th className="mx-col-actions" aria-label="Aktionen" />
              </tr>
            </thead>
            <tbody>
              {editRow("")}
              {entries.map(entry => [
                <tr key={entry.id}>
                  <td className="mx-col-term">{withArticle(entry)}</td>
                  <td>{entry.translation}</td>
                  <td className={"mx-status mx-status--" + entry.status.toLowerCase()}>
                    {entry.statusLabel}{entry.difficult ? " ★" : ""}
                    <span className="mx-due-inline">{dueText(entry)}</span>
                  </td>
                  <td className="mx-col-due">{dueText(entry)}</td>
                  <td className="mx-col-actions">
                    <button type="button" className={"mx-card-flag" + (entry.difficult ? " mx-card-flag--on" : "")}
                      title={entry.difficult ? "Nicht mehr schwierig" : "Als schwierig markieren"}
                      onClick={() => void act(() => service.markVocabulary(courseId, entry.id, { difficult: !entry.difficult }))}>★</button>
                    <button type="button" className="mx-icon-button" title="Zur Wiederholung vormerken"
                      disabled={entry.isNew || entry.status === "DUE"}
                      onClick={() => void act(() => service.markVocabulary(courseId, entry.id, { repeat: true }))}>
                      <Icon name="repeat" size={14} />
                    </button>
                    <button type="button" className="mx-icon-button" title="Bearbeiten"
                      onClick={() => setEditing({ id: entry.id, term: entry.term, translation: entry.translation })}>
                      <Icon name="pen" size={14} />
                    </button>
                  </td>
                </tr>,
                editRow(entry.id)
              ])}
            </tbody>
          </table>
          {entries.length < total && (
            <button type="button" className="mx-button" onClick={() => void load(entries.length)}>
              Weitere {Math.min(PAGE_SIZE, total - entries.length)} laden
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Nächste Wiederholung: „–“ für neue Karten, „jetzt“, „morgen“ oder das Datum. */
function dueText(entry: VocabularyCard): string {
  if (entry.isNew) {
    return "–";
  }
  const days = Math.ceil((entry.dueAtEpochMillis - Date.now()) / 86_400_000);
  if (days <= 0) {
    return "jetzt";
  }
  if (days === 1) {
    return "morgen";
  }
  return new Date(entry.dueAtEpochMillis).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
}
