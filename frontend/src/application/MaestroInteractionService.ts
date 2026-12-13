import type { LearningContext } from "../domain/maestro";
import { SECTION_LABELS } from "../domain/maestro";
import type { TutorLearningContext } from "../domain/learningMaterial";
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
    material: TutorLearningContext | null = null
  ): Promise<void> {

    await this.hostGateway.updateModelContext(this.formatContext(context, material));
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
      "Lasse mich möglichst selbst auf die Lösung kommen."
    );
  }

  private formatContext(
    context: LearningContext,
    material: TutorLearningContext | null
  ): string {
    const lines = [
      "Aktueller Maestro-Lernkontext:",
      "Kurs: " + context.courseTitle + " (" + context.level + ")",
      "Kurs-ID: " + context.courseId,
      "Lektion: " + context.lessonNumber + " – " + context.lessonTitle,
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

    lines.push(
      "",
      "Nutze diesen Kontext für die nächste Unterhaltung.",
      "Erfinde keine Inhalte aus dem Buch. Verwende nur Aufgaben- und Seiteninhalte, " +
      "die tatsächlich mitgeliefert oder über verfügbare Maestro-Werkzeuge geladen wurden."
    );

    return lines.join("\n");
  }
}
