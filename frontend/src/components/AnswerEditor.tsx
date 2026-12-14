import { useEffect, useRef, useState } from "react";
import type { AnswerField, BookPage, PageExercise } from "../domain/book";
import { Icon } from "./Icon";

interface AnswerEditorProps {
  page: BookPage;
  exercise: PageExercise;
  pageLabel: string;
  /** Die Lücke, die beim Öffnen den Fokus bekommt. */
  focusFieldId: string;
  /** Lücken, die der Lernende als „kein Antwortfeld“ ausgeblendet hat. */
  hiddenFieldIds: string[];
  onChange: (fieldId: string, text: string) => void;
  onClose: () => void;
}

/** So viel Seite links und rechts der Lücke zeigt der Ausschnitt, in PDF-Punkten. */
const SNIPPET_MARGIN_X = 170;
const SNIPPET_MARGIN_Y = 9;

const SPECIAL = ["á", "é", "í", "ó", "ú", "ü", "ñ", "¿", "¡", "Á", "É", "Í", "Ó", "Ú", "Ñ"];

/**
 * Eingabefenster über der Buchseite, wie die Übungsdialoge im Hueber-Reader: große Felder für alle Lücken einer
 * Übung, eine Leiste mit spanischen Sonderzeichen und „Fertig“ oder „Abbrechen“. Das Fenster liegt außerhalb des
 * Buchbetrachters, damit die Handschrift-Erkennung des Tablets in die Felder schreiben kann, statt die Seite zu
 * verschieben. Gespeichert wird bei jeder Änderung; „Abbrechen“ stellt den Stand beim Öffnen wieder her.
 */
export function AnswerEditor({ page, exercise, pageLabel, focusFieldId, hiddenFieldIds, onChange, onClose }: AnswerEditorProps) {
  const fields = exercise.answerFields.filter(field => field.kind !== "CHOICE" && !hiddenFieldIds.includes(field.id));
  const original = useRef(new Map(fields.map(field => [field.id, field.response])));
  const inputs = useRef(new Map<string, HTMLTextAreaElement>());
  const [active, setActive] = useState(focusFieldId);

  useEffect(() => {
    const input = inputs.current.get(focusFieldId) ?? inputs.current.values().next().value;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [focusFieldId]);

  const insert = (text: string) => {
    const input = inputs.current.get(active);
    if (!input) {
      return;
    }
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    onChange(active, input.value.slice(0, start) + text + input.value.slice(end));
    window.requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const cancel = () => {
    fields.forEach(field => {
      const before = original.current.get(field.id) ?? "";
      if (field.response !== before) {
        onChange(field.id, before);
      }
    });
    onClose();
  };

  return (
    <div className="mx-editor-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) { onClose(); } }}>
      <div className="mx-editor" role="dialog" aria-label={"Aufgabe " + exercise.number + " bearbeiten"}>
        <div className="mx-editor-head">
          <span className="mx-teacher-label">Aufgabe {exercise.number} · Buchseite {pageLabel}</span>
          <span className="mx-editor-title">{exercise.heading}</span>
        </div>

        {/* Oben statt unten, damit die schreibende Hand sie nicht verdeckt. */}
        <div className="mx-editor-keys" aria-label="Sonderzeichen">
          {SPECIAL.map(letter => (
            <button key={letter} type="button" className="mx-editor-key"
              onPointerDown={event => event.preventDefault()} onClick={() => insert(letter)}>
              {letter}
            </button>
          ))}
          <button type="button" className="mx-editor-key mx-editor-key--wide" title="Feld leeren"
            onPointerDown={event => event.preventDefault()} onClick={() => onChange(active, "")}>
            <Icon name="eraser" size={16} /> Leeren
          </button>
        </div>

        <div className="mx-editor-fields">
          {fields.map(field => (
            <label key={field.id} className={"mx-editor-field" + (field.id === active ? " mx-editor-field--active" : "")}>
              <Snippet page={page} field={field} />
              <textarea
                ref={element => { if (element) { inputs.current.set(field.id, element); } }}
                rows={1}
                value={field.response}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                lang="es"
                onFocus={() => setActive(field.id)}
                onChange={event => onChange(field.id, event.target.value.replace(/\n/g, " "))}
              />
            </label>
          ))}
          {fields.length === 0 && <p className="mx-muted">Diese Übung hat keine Lücken zum Schreiben.</p>}
        </div>

        <div className="mx-editor-actions">
          <button type="button" className="mx-chip-button" onClick={cancel}>Abbrechen</button>
          <button type="button" className="mx-chip-button mx-chip-button--primary" onClick={onClose}>Fertig</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Der Ausschnitt der Buchseite um eine Lücke, mit der Lücke markiert: So sieht man auch in Tabellen und Listen,
 * welches Feld man gerade ausfüllt.
 */
function Snippet({ page, field }: { page: BookPage; field: AnswerField }) {
  const b = field.bounds;
  const left = Math.max(0, b.left - SNIPPET_MARGIN_X);
  const right = Math.min(page.widthPoints, b.right + SNIPPET_MARGIN_X);
  const top = Math.min(page.heightPoints, b.top + SNIPPET_MARGIN_Y);
  const bottom = Math.max(0, b.bottom - SNIPPET_MARGIN_Y);
  const width = right - left;
  const height = top - bottom;
  const percent = (value: number, total: number) => (total <= 0 ? 0 : value / total * 100) + "%";
  return (
    <div
      className="mx-editor-snippet"
      aria-hidden="true"
      style={{
        aspectRatio: width + " / " + height,
        backgroundImage: "url(data:" + page.image.mimeType + ";base64," + page.image.data + ")",
        backgroundSize: (page.widthPoints / width * 100) + "% auto",
        backgroundPosition: percent(left, page.widthPoints - width) + " "
          + percent(page.heightPoints - top, page.heightPoints - height)
      }}
    >
      <span
        className="mx-editor-snippet-mark"
        style={{
          left: (b.left - left) / width * 100 + "%",
          top: (top - b.top) / height * 100 + "%",
          width: (b.right - b.left) / width * 100 + "%",
          height: (b.top - b.bottom) / height * 100 + "%"
        }}
      />
    </div>
  );
}
