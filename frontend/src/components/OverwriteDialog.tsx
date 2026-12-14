import { useState } from "react";
import type { OverwriteRequest } from "../domain/book";

interface OverwriteDialogProps {
  request: OverwriteRequest;
  onDecide: (replace: string[]) => void;
}

/**
 * Rückfrage nach dem Übertragen vom Scan: In diesen Lücken stand schon etwas anderes. Vorgabe ist Behalten; ersetzt
 * wird nur, was der Lernende hier ausdrücklich wählt.
 */
export function OverwriteDialog({ request, onDecide }: OverwriteDialogProps) {
  const [replace, setReplace] = useState<Record<string, boolean>>({});
  const chosen = request.items.filter(item => replace[item.id]).map(item => item.id);

  return (
    <div className="mx-sync-backdrop" onPointerDown={event => event.stopPropagation()}>
      <div className="mx-sync" role="dialog" aria-modal="true" aria-label="Schon ausgefüllte Lücken">
        <h2 className="mx-sync__title">Schon ausgefüllte Lücken</h2>
        <p className="mx-sync__intro">
          Beim Übertragen vom Scan stand in diesen Lücken schon etwas anderes. Was soll gelten?
        </p>
        {request.items.map(item => (
          <fieldset key={item.id} className="mx-sync__conflict">
            <legend>
              S. {item.printedPage}
              {item.exerciseNumber !== null ? ", Aufgabe " + item.exerciseNumber : ""}, Lücke {item.fieldId}
            </legend>
            <label>
              <input type="radio" name={"ow-" + item.id} checked={!replace[item.id]}
                onChange={() => setReplace(current => ({ ...current, [item.id]: false }))} />
              Behalten: „{item.existing}“
            </label>
            <label>
              <input type="radio" name={"ow-" + item.id} checked={!!replace[item.id]}
                onChange={() => setReplace(current => ({ ...current, [item.id]: true }))} />
              Vom Scan: „{item.text}“
            </label>
          </fieldset>
        ))}
        <div className="mx-sync__buttons">
          <button type="button" onClick={() => onDecide([])}>Alle behalten</button>
          <button type="button" className="mx-sync__confirm" onClick={() => onDecide(chosen)}>
            {chosen.length === 0 ? "Fertig" : chosen.length + " ersetzen"}
          </button>
        </div>
      </div>
    </div>
  );
}
