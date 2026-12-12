import type { LearningContext } from "../domain/maestro";
import { SECTION_LABELS } from "../domain/maestro";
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
  public async synchronizeContext(context: LearningContext): Promise<void> {
    await this.hostGateway.updateModelContext(this.formatContext(context));
  }

  /**
   * Start a lesson after synchronizing the selected learning context.
   */
  public async startLesson(context: LearningContext): Promise<void> {
    await this.synchronizeContext(context);
    await this.hostGateway.sendMessage(
      "Beginne mit mir den Unterricht in der ausgewählten Lektion. " +
      "Übernimm die Rolle meines Spanischlehrers. Erkläre auf Deutsch, " +
      "verwende einfache spanische Beispiele auf A1-Niveau und stelle Rückfragen. " +
      "Lasse mich möglichst selbst auf die Lösung kommen."
    );
  }

  private formatContext(context: LearningContext): string {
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

    lines.push(
      "",
      "Nutze diesen Kontext für die nächste Unterhaltung.",
      "Erfinde keine Inhalte aus dem Buch. Verwende nur Aufgaben- und Seiteninhalte, " +
      "die tatsächlich mitgeliefert oder über verfügbare Maestro-Werkzeuge geladen wurden."
    );

    return lines.join("\n");
  }
}
