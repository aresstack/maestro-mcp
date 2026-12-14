import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "./Icon";

interface AnswerEditorProps {
  /** Lage der angetippten Lücke im Fenster; das Feld öffnet sich direkt darunter oder darüber. */
  anchor: { left: number; top: number; bottom: number };
  initialText: string;
  onCommit: (text: string) => void;
  onClose: () => void;
}

const WIDTH = 420;
const HEIGHT = 132;

/**
 * Ein kleines Schreibfeld direkt an der angetippten Lücke, für den Stift auf dem Tablet. Die Handschrift erkennt das
 * Tablet selbst und schreibt sie ins Feld. Solange es offen ist, fängt eine durchsichtige Fläche alle Berührungen
 * außerhalb ab: Die Hand darf aufliegen, ohne eine andere Lücke zu wählen, die Seite zu verschieben oder das Feld zu
 * schließen. Erst „Übernehmen“ speichert; „Schließen“ verwirft.
 */
export function AnswerEditor({ anchor, initialText, onCommit, onClose }: AnswerEditorProps) {
  const [text, setText] = useState(initialText);
  const [history, setHistory] = useState<string[]>([]);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const change = (next: string) => {
    setHistory(current => [...current, text].slice(-50));
    setText(next);
  };

  const undo = () => {
    setHistory(current => {
      if (current.length > 0) {
        setText(current[current.length - 1]);
      }
      return current.slice(0, -1);
    });
  };

  // Unter der Lücke, wenn dort Platz ist, sonst darüber; immer ganz im Fenster.
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - WIDTH - 8));
  const top = anchor.bottom + 8 + HEIGHT < window.innerHeight
    ? anchor.bottom + 8
    : Math.max(8, anchor.top - HEIGHT - 8);

  // Knöpfe lösen auf pointerdown nicht den Fokuswechsel aus, damit die Eingabe aktiv bleibt.
  const keep = (event: ReactPointerEvent) => event.preventDefault();

  return (
    <div className="mx-input-shield" onPointerDown={event => event.preventDefault()}
      onContextMenu={event => event.preventDefault()}>
      <div className="mx-input-popup" style={{ left, top, width: Math.min(WIDTH, window.innerWidth - 16) }}
        onPointerDown={event => event.stopPropagation()}>
        <div className="mx-input-tools">
          <button type="button" title="Rückgängig" onPointerDown={keep} onClick={undo} disabled={history.length === 0}>
            <Icon name="undo" size={18} />
          </button>
          <button type="button" title="Eingabe leeren" onPointerDown={keep} onClick={() => change("")}>
            <Icon name="eraser" size={18} />
          </button>
          <button type="button" title="Tastatur einblenden" onPointerDown={keep}
            onClick={() => { input.current?.blur(); input.current?.focus(); }}>
            ⌨
          </button>
          <span className="mx-input-spacer" />
          <button type="button" title="Schließen, ohne zu speichern" onPointerDown={keep} onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
          <button type="button" className="mx-input-commit" title="Übernehmen" onPointerDown={keep}
            onClick={() => { onCommit(text.trim()); onClose(); }}>
            <Icon name="check" size={18} /> Übernehmen
          </button>
        </div>
        <input
          ref={input}
          className="mx-input-field"
          value={text}
          lang="es"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={event => change(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") {
              onCommit(text.trim());
              onClose();
            } else if (event.key === "Escape") {
              onClose();
            }
          }}
        />
      </div>
    </div>
  );
}
