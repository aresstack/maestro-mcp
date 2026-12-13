import type { ExerciseEvaluation, LessonExercise } from "../domain/learningMaterial";
import { EmptyWorkspace } from "./EmptyWorkspace";

interface ExerciseWorkspaceProps {
  exercises: LessonExercise[];
  selectedExerciseId: string;
  responses: Record<string, string>;
  evaluation: ExerciseEvaluation | null;
  loading: boolean;
  status: string;
  onExerciseChange: (exerciseId: string) => void;
  onResponseChange: (fieldId: string, answer: string) => void;
  onSaveAnswer: () => void;
  onEvaluateAnswer: () => void;
}

export function ExerciseWorkspace({
  exercises,
  selectedExerciseId,
  responses,
  evaluation,
  loading,
  status,
  onExerciseChange,
  onResponseChange,
  onSaveAnswer,
  onEvaluateAnswer
}: ExerciseWorkspaceProps) {
  const selectedExercise = exercises.find(exercise => exercise.id === selectedExerciseId)
    ?? exercises[0];

  if (loading) {
    return <EmptyWorkspace icon="…" title="Übungen werden geladen" description="Maestro lädt die erkannten Aufgaben aus dem Backend." />;
  }

  if (!selectedExercise) {
    return (
      <EmptyWorkspace
        icon="✎"
        title="Noch keine Übungen verfügbar"
        description="Importiere die ausgewählte Lektion über „Material aktualisieren“. Danach erscheinen die erkannten Aufgaben hier."
      />
    );
  }

  const responseFields = selectedExercise.parts.length > 0
    ? selectedExercise.parts.map(part => ({
        id: part.marker,
        label: part.marker + " " + part.heading
      }))
    : [{ id: "main", label: "Deine Antwort" }];

  const hasResponses = Object.values(responses).some(response => response.trim().length > 0);

  return (
    <div className="exercise-workspace">
      <div className="exercise-selector">
        <label htmlFor="exercise-select">Aufgabe auswählen</label>
        <select
          id="exercise-select"
          value={selectedExercise.id}
          onChange={event => onExerciseChange(event.target.value)}
        >
          {exercises.map(exercise => (
            <option key={exercise.id} value={exercise.id}>
              {exercise.source === "COURSEBOOK" ? "Kursbuch" : "Arbeitsbuch"}
              {" · Aufgabe " + exercise.number + " · " + exercise.heading}
            </option>
          ))}
        </select>
      </div>

      <article className="exercise-card">
        <div className="exercise-heading">
          <div>
            <p className="eyebrow">
              {selectedExercise.source === "COURSEBOOK" ? "KURSBUCH" : "ARBEITSBUCH"}
              {" · PDF-SEITE " + selectedExercise.pdfPageNumber}
              {" · BUCHSEITE " + selectedExercise.printedPageLabel}
            </p>
            <h3>{selectedExercise.marker} {selectedExercise.heading}</h3>
          </div>
          {selectedExercise.reviewRequired && (
            <span className="review-label">Manuell prüfen</span>
          )}
        </div>

        {selectedExercise.contentBlocks.map((block, index) => (
          <p className="exercise-prompt" key={index}>{block}</p>
        ))}

        {selectedExercise.parts.map(part => (
          <section className="exercise-part" key={part.marker}>
            <strong>{part.marker} {part.heading}</strong>
            {part.contentBlocks.map((block, index) => (
              <p className="exercise-prompt" key={index}>{block}</p>
            ))}
          </section>
        ))}

        <div className="exercise-response-fields">
          {responseFields.map(field => (
            <div className="exercise-response-field" key={field.id}>
              <label htmlFor={"exercise-answer-" + field.id}>{field.label}</label>
              <textarea
                id={"exercise-answer-" + field.id}
                rows={3}
                value={responses[field.id] ?? ""}
                onChange={event => onResponseChange(field.id, event.target.value)}
                placeholder="Schreibe deine Antwort ..."
              />
            </div>
          ))}
        </div>

        <div className="exercise-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={onSaveAnswer}
            disabled={!hasResponses}
          >
            Antwort speichern
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={onEvaluateAnswer}
            disabled={!hasResponses}
          >
            Antwort prüfen
          </button>
        </div>

        {status && <p className="exercise-status" role="status">{status}</p>}

        {evaluation && (
          <section className="evaluation-panel">
            <p className="eyebrow">KI-PRÜFUNG · {Math.round(evaluation.score * 100)}%</p>
            <h4>{verdictLabel(evaluation.verdict)}</h4>
            <p>{evaluation.feedback}</p>
            {evaluation.fieldEvaluations.map(field => (
              <div className="evaluation-field" key={field.fieldId}>
                <strong>{field.fieldId} · {verdictLabel(field.verdict)}</strong>
                <p>{field.feedback}</p>
                {field.correction && <p><strong>Korrektur:</strong> {field.correction}</p>}
              </div>
            ))}
            {evaluation.explanation && <p>{evaluation.explanation}</p>}
          </section>
        )}
      </article>
    </div>
  );
}

function verdictLabel(verdict: string): string {
  switch (verdict) {
    case "CORRECT":
      return "Richtig";
    case "PARTIALLY_CORRECT":
      return "Teilweise richtig";
    case "INCORRECT":
      return "Noch nicht richtig";
    case "UNCERTAIN":
      return "Nicht sicher bewertbar";
    default:
      return verdict;
  }
}
