import { useState } from "react";
import type { VocabularyFilter, VocabularyPreferences } from "../../domain/book";

interface VocabularySettingsProps {
  preferences: VocabularyPreferences;
  onChange: (changes: Partial<VocabularyPreferences>) => void;
}

const LIMITS = [10, 20, 50];

export const SELECTIONS: { value: VocabularyFilter; label: string }[] = [
  { value: "DUE_AND_NEW", label: "Fällige und neue Karten" },
  { value: "DUE", label: "Nur fällige Wiederholungen" },
  { value: "NEW", label: "Nur neue Karten" },
  { value: "DIFFICULT", label: "Schwierige Karten" },
  { value: "LEARNED", label: "Gelernte Karten" },
  { value: "ALL", label: "Alle Karten der Lektion" }
];

/**
 * Kompakte Lerneinstellungen unter dem Zahnrad, eingeklappt im Vokabelreiter statt in einem Dialog. Jede Änderung
 * speichert der Server sofort für den Lernenden.
 */
export function VocabularySettings({ preferences, onChange }: VocabularySettingsProps) {
  const custom = preferences.cardLimit > 0 && !LIMITS.includes(preferences.cardLimit);
  const [customLimit, setCustomLimit] = useState(custom ? String(preferences.cardLimit) : "30");
  const limitChoice = preferences.cardLimit === 0 ? "ALL" : custom ? "CUSTOM" : String(preferences.cardLimit);

  return (
    <div className="mx-vocab-settings">
      <label>
        <span>Karten je Einheit</span>
        <select value={limitChoice} onChange={event => {
          const value = event.target.value;
          if (value === "CUSTOM") {
            onChange({ cardLimit: Math.max(1, Number(customLimit) || 30) });
          } else {
            onChange({ cardLimit: value === "ALL" ? 0 : Number(value) });
          }
        }}>
          {LIMITS.map(limit => <option key={limit} value={String(limit)}>{limit} Karten</option>)}
          <option value="ALL">Alle Karten</option>
          <option value="CUSTOM">Eigene Anzahl …</option>
        </select>
      </label>
      {limitChoice === "CUSTOM" && (
        <label>
          <span>Anzahl</span>
          <input type="number" min={1} max={999} value={customLimit}
            onChange={event => setCustomLimit(event.target.value)}
            onBlur={() => onChange({ cardLimit: Math.max(1, Math.min(999, Number(customLimit) || 1)) })} />
        </label>
      )}
      <label>
        <span>Kartenauswahl</span>
        <select value={preferences.selection}
          onChange={event => onChange({ selection: event.target.value as VocabularyFilter })}>
          {SELECTIONS.map(selection => <option key={selection.value} value={selection.value}>{selection.label}</option>)}
        </select>
      </label>
      <label>
        <span>Lernmodus</span>
        <select value={preferences.mode}
          onChange={event => onChange({ mode: event.target.value as VocabularyPreferences["mode"] })}>
          <option value="GRADED">Bewertetes Lernen</option>
          <option value="PREVIEW">Vorschau – ohne Bewertung</option>
        </select>
      </label>
      <label>
        <span>Richtung</span>
        <select value={preferences.direction}
          onChange={event => onChange({ direction: event.target.value as VocabularyPreferences["direction"] })}>
          <option value="SPANISH_TO_GERMAN">Spanisch → Deutsch</option>
          <option value="GERMAN_TO_SPANISH">Deutsch → Spanisch</option>
        </select>
      </label>
      <label className="mx-vocab-check">
        <input type="checkbox" checked={preferences.shuffle} onChange={event => onChange({ shuffle: event.target.checked })} />
        <span>Zufällige Reihenfolge</span>
      </label>
      <p className="mx-muted">
        {preferences.mode === "PREVIEW"
          ? "Vorschau: Karten durchblättern, ohne dass sich Lernstand oder Termine ändern."
          : "Bewertungen bestimmen nach dem Wiederholungsalgorithmus, wann eine Karte wiederkommt."}
      </p>
    </div>
  );
}
