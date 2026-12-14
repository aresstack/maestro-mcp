import { useState } from "react";
import type { SyncChange, SyncPlan, SyncResolution } from "../domain/book";

interface SyncDialogProps {
  plan: SyncPlan;
  busy: boolean;
  labelOf: (pdfPageNumber: number) => string;
  onConfirm: (decisions: Record<string, SyncResolution>) => void;
  onReject: () => void;
}

const ACTIONS: Record<Exclude<SyncChange["kind"], "CONFLICT">, string> = {
  UPLOAD: "zu Hueber übertragen",
  DOWNLOAD: "in Maestro übernehmen",
  DELETE_REMOTE: "bei Hueber löschen",
  DELETE_LOCAL: "in Maestro löschen"
};

/**
 * Bestätigung eines Abgleichs mit Hueber: zeigt, was übertragen, übernommen und gelöscht würde, und lässt bei
 * Konflikten wählen, welche Fassung gilt. Ohne Bestätigung hier ändert sich nichts – auch nicht, wenn die KI den
 * Abgleich angestoßen hat.
 */
export function SyncDialog({ plan, busy, labelOf, onConfirm, onReject }: SyncDialogProps) {
  const changes = plan.changes ?? [];
  const conflicts = changes.filter(change => change.kind === "CONFLICT");
  const others = changes.filter(change => change.kind !== "CONFLICT");
  const [decisions, setDecisions] = useState<Record<string, SyncResolution>>(() => Object.fromEntries(
    conflicts.map(change => [change.id, change.defaultResolution ?? "MAESTRO"])));
  const [details, setDetails] = useState(others.length <= 6);
  const deletions = others.filter(change => change.kind === "DELETE_LOCAL" || change.kind === "DELETE_REMOTE").length;

  const where = (change: SyncChange) => "S. " + labelOf(change.pdfPageNumber) + " · " + change.subject;

  return (
    <div className="mx-sync-backdrop" onPointerDown={event => event.stopPropagation()}>
      <div className="mx-sync" role="dialog" aria-modal="true" aria-label="Abgleich mit Hueber">
        <h2 className="mx-sync__title">Abgleich mit Hueber</h2>
        <p className="mx-sync__intro">
          {plan.requestedBy === "chat" ? "ChatGPT möchte abgleichen. " : ""}
          Erst mit „Abgleich ausführen“ wird etwas geändert.
        </p>
        <ul className="mx-sync__summary">
          {(["UPLOAD", "DOWNLOAD", "DELETE_REMOTE", "DELETE_LOCAL"] as const).map(kind => {
            const count = others.filter(change => change.kind === kind).length;
            return count > 0 ? <li key={kind}>{count} {ACTIONS[kind]}</li> : null;
          })}
          {conflicts.length > 0 && <li>{conflicts.length} Konflikte – bitte unten entscheiden</li>}
        </ul>
        {deletions > 0 && <p className="mx-sync__warning">{deletions} Elemente werden gelöscht.</p>}

        {others.length > 0 && (
          <button type="button" className="mx-sync__more" onClick={() => setDetails(value => !value)}>
            {details ? "Einzelheiten ausblenden" : "Einzelheiten anzeigen (" + others.length + ")"}
          </button>
        )}
        {details && others.length > 0 && (
          <ul className="mx-sync__list">
            {others.map(change => (
              <li key={change.id} className={change.destructive ? "mx-sync__item--destructive" : undefined}>
                <span className="mx-sync__where">{where(change)}</span>
                {": " + ACTIONS[change.kind as keyof typeof ACTIONS]}
                {quote(change.kind === "DOWNLOAD" || change.kind === "DELETE_REMOTE"
                  ? change.hueberText : change.maestroText)}
              </li>
            ))}
          </ul>
        )}

        {conflicts.map(change => (
          <fieldset key={change.id} className="mx-sync__conflict">
            <legend>{where(change)}</legend>
            {change.options.map(option => (
              <label key={option}>
                <input type="radio" name={change.id} checked={decisions[change.id] === option}
                  onChange={() => setDecisions(current => ({ ...current, [change.id]: option }))} />
                {option === "MAESTRO" ? "Maestro gilt: " + version(change.inMaestro, change.maestroText, change.answer)
                  : option === "HUEBER" ? "Hueber gilt: " + version(change.inHueber, change.hueberText, change.answer)
                    : "Beide Fassungen behalten"}
              </label>
            ))}
          </fieldset>
        ))}

        <div className="mx-sync__buttons">
          <button type="button" onClick={onReject} disabled={busy}>Abbrechen</button>
          <button type="button" className="mx-sync__confirm" disabled={busy} onClick={() => onConfirm(decisions)}>
            {busy ? "Wird ausgeführt …" : "Abgleich ausführen"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Wie eine Fassung im Konflikt beschrieben wird: ihr Text, „leer“ oder „gelöscht“. */
function version(present: boolean, text: string | null, answer: boolean): string {
  if (!present) {
    return answer ? "Lücke leer" : "gelöscht";
  }
  return text ? "„" + text + "“" : "diese Fassung";
}

function quote(text: string | null): string {
  return text ? " „" + text + "“" : "";
}
