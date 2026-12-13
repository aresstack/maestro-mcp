import type { LearningContext } from "../domain/maestro";
import { SECTION_LABELS } from "../domain/maestro";
import type { LessonExercise, TutorLearningContext } from "../domain/learningMaterial";
import type { McpHostGateway } from "../infrastructure/McpHostGateway";

/**
 * Coordinate context synchronization and explicit teaching requests with ChatGPT.
 */
export class MaestroInteractionService {

  private readonly hostGateway: McpHostGateway;

  public constructor(hostGateway: McpHostGateway) {
    this.hostGateway = hostGateway;
  }

  /**
   * Update the context for the next user message without starting a new chat turn.
   */
  public async synchronizeContext(
    context: LearningContext,
    material: TutorLearningContext | null = null,
    selectedExercise: LessonExercise | null = null
  ): Promise<void> {

    await this.hostGateway.updateModelContext(this.formatContext(context, material, selectedExercise));
  }

  /**
   * Start a lesson after synchronizing the selected learning context.
   */
  public async startLesson(
    context: LearningContext,
    material: TutorLearningContext | null = null
  ): Promise<void> {

    await this.synchronizeContext(context, material);
    await this.hostGateway.sendMessage(
      "Beginne mit mir den Unterricht in der ausgewählten Lektion. " +
      "Übernimm die Rolle meines Spanischlehrers. Erkläre auf Deutsch, " +
      "verwende einfache spanische Beispiele auf A1-Niveau und stelle Rückfragen. " +
      "Lasse mich möglichst selbst auf die Lösung kommen. " +
      "Lade dafür zuerst mit maestro_teach (action SUGGEST_ACTIVITY, courseId " + context.courseId +
      (context.page ? ", pdfPageNumber " + context.page.pdfPageNumber : "") +
      ") meinen Lernstand und die aktuelle Seite."
    );
  }

  /**
   * Ask ChatGPT to check saved learner responses against the official lesson solutions.
   */
  public async checkExerciseAnswer(
    context: LearningContext,
    material: TutorLearningContext | null,
    exercise: LessonExercise,
    responses: Record<string, string>
  ): Promise<void> {

    await this.synchronizeContext(context, material, exercise);

    const sourceLabel = exercise.source === "COURSEBOOK" ? "Kursbuch" : "Arbeitsbuch";
    const answerLines = Object.keys(responses).map(
      fieldId => fieldId + ": " + responses[fieldId]
    );

    await this.hostGateway.sendMessage(
      "Bitte kontrolliere meine Antwort zu folgender Aufgabe.\n" +
      "Kurs: " + context.courseTitle + "\n" +
      "Lektion: " + context.lessonNumber + " – " + context.lessonTitle + "\n" +
      "Quelle: " + sourceLabel + ", PDF-Seite " + exercise.pdfPageNumber + "\n" +
      "Aufgabe: " + exercise.number + " – " + exercise.heading + "\n\n" +
      "Meine Antworten:\n" + answerLines.join("\n") + "\n\n" +
      "Rufe maestro_teach mit action CHECK_ANSWER, courseId " + context.courseId +
      ", pdfPageNumber " + exercise.pdfPageNumber + " und exerciseId " + exercise.id + " auf. " +
      "Kann der Lösungsschlüssel des Buchs nicht entscheiden, bewerte meine Antworten selbst und " +
      "speichere die Bewertung mit maestro_record_evaluation. Gib mir zuerst Hinweise statt der Lösung."
    );
  }

  private formatContext(
    context: LearningContext,
    material: TutorLearningContext | null,
    selectedExercise: LessonExercise | null
  ): string {
    const lines = [
      "Aktueller Maestro-Lernkontext:",
      "Kurs: " + context.courseTitle + " (" + context.level + ")",
      "Kurs-ID: " + context.courseId,
      "Lektion: " + context.lessonNumber + " - " + context.lessonTitle,
      "Bereich: " + SECTION_LABELS[context.section]
    ];

    if (context.page) {
      lines.push(
        "Teilbereich: " + context.page.area,
        "Seite innerhalb des Bereichs: " + context.page.pageNumber + " von " + context.page.pageCount,
        "PDF-Seite: " + context.page.pdfPageNumber
      );
    }

    if (material) {
      lines.push(
        "",
        "Materialstatus: " + (material.materialAvailable ? "importiert" : "noch nicht importiert")
      );

      material.pages.forEach(page => {
        lines.push(
          "",
          "PDF-Seite " + page.pdfPageNumber + " (Buchseite " + page.printedPageLabel + "):",
          page.text
        );
        if (page.layout) {
          lines.push(
            "Layout: " + page.layout.width + " × " + page.layout.height,
            "Textfragmente: " + page.layout.textItems.length,
            "Textzeilen: " + page.layout.structure.lines.length,
            "Textblöcke: " + page.layout.structure.blocks.length,
            "Erkennungskandidaten: " + page.layout.structure.exercises.length
          );
          page.layout.structure.exercises.forEach(exercise => {
            lines.push(
              "Erkannte Aufgabe " + exercise.number + ": " + exercise.heading
              + (exercise.reviewRequired ? " (manuelle Prüfung erforderlich)" : "")
            );
          });
        }
      });

      material.exercises.forEach(exercise => {
        lines.push(
          "",
          "Aufgabe " + exercise.number + " (" + exercise.source + ", PDF-Seite "
            + exercise.pdfPageNumber + "): " + exercise.heading,
          ...exercise.contentBlocks
        );
        exercise.parts.forEach(part => {
          lines.push(part.marker + " " + part.heading, ...part.contentBlocks);
        });
      });

      material.audioTracks.forEach(track => {
        lines.push(
          "",
          "Audio: " + track.title + " (PDF-Seite " + track.pdfPageNumber + ")"
        );
      });
    }

    if (selectedExercise) {
      lines.push(
        "",
        "Ausgewählte Aufgabe: " + selectedExercise.number + " – " + selectedExercise.heading,
        "Aufgaben-ID: " + selectedExercise.id,
        "PDF-Seite der Aufgabe: " + selectedExercise.pdfPageNumber,
        "Fragt der Lernende nach Hilfe, einem Hinweis oder einer Prüfung, beziehe dich auf diese Aufgabe " +
        "und rufe maestro_teach mit dieser Aufgaben-ID auf."
      );
    }

    lines.push(
      "",
      "Nutze diesen Kontext für die nächste Unterhaltung.",
      "Erfinde keine Inhalte aus dem Buch. Verwende nur Aufgaben- und Seiteninhalte, " +
      "die tatsächlich mitgeliefert oder über verfügbare Maestro-Werkzeuge geladen wurden."
    );

    return lines.join("\n");
  }
}
