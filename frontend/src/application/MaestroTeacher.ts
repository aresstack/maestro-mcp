import type { BookPage, PageExercise, TeachingAction } from "../domain/book";
import type { McpHostGateway } from "../infrastructure/McpHostGateway";

const ACTION_REQUESTS: Record<TeachingAction, string> = {
  EXPLAIN_EXERCISE: "Erkläre mir bitte diese Aufgabe.",
  HINT: "Gib mir bitte einen Hinweis.",
  CHECK_ANSWER: "Prüfe bitte meine Antworten.",
  EXPLAIN_MISTAKE: "Erkläre mir bitte meine Fehler.",
  SHOW_SOLUTION: "Zeig mir bitte die Lösung.",
  SIMILAR_EXAMPLE: "Zeig mir bitte ein ähnliches Beispiel.",
  QUIZ: "Frag mich bitte zu dieser Seite ab.",
  DIALOG: "Übe bitte mit mir einen Dialog zum Thema der Lektion.",
  GRAMMAR_REVIEW: "Wiederhole bitte die Grammatik dieser Lektion mit mir.",
  SUGGEST_ACTIVITY: "Was soll ich als Nächstes lernen?",
  QUESTION: "Ich habe eine Frage."
};

/**
 * Verbindet die App mit ChatGPT als Lehrer: hält den Lernstand im Modellkontext aktuell und schickt
 * Unterrichtswünsche als Nachricht in den Chat.
 */
export class MaestroTeacher {

  private readonly gateway: McpHostGateway;
  private pageContext: string[] = [];
  private audioContext: string[] | null = null;

  public constructor(gateway: McpHostGateway) {
    this.gateway = gateway;
  }

  /**
   * Teilt ChatGPT die aktuelle Seite und Aufgabe mit, ohne eine Antwort auszulösen.
   */
  public async updateContext(
    courseTitle: string,
    lessonTitle: string,
    page: BookPage,
    pageLabel: string,
    exercise: PageExercise | null
  ): Promise<void> {
    const lines = [
      "Aktueller Stand in der Maestro-App:",
      "Kurs: " + courseTitle + " (Kurs-ID " + page.courseId + ")",
      lessonTitle ? "Lektion: " + lessonTitle : "Außerhalb der Lektionen",
      "Seite: Buchseite " + pageLabel + " = PDF-Seite " + page.pdfPageNumber,
      "Aufgaben auf der Seite: " + (page.exercises.length === 0
        ? "keine erkannt"
        : page.exercises.map(item => item.number + " " + item.heading + " (" + item.id + ")").join("; "))
    ];
    if (exercise) {
      lines.push("Ausgewählte Aufgabe: " + exercise.number + " " + exercise.heading + " (ID " + exercise.id + ")");
      const answers = exercise.answerFields
        .filter(field => field.response.trim().length > 0)
        .map(field => field.id + ": " + field.response.trim());
      lines.push("Eingetragene Antworten: " + (answers.length === 0 ? "noch keine" : answers.join(", ")));
    }
    lines.push(
      "Bei Fragen des Lernenden zu dieser Seite oder Aufgabe rufe maestro_teach mit Kurs-ID, PDF-Seite und "
      + "Aufgaben-ID auf und folge den zurückgegebenen Anweisungen.",
      "Will der Lernende auf eine andere Seite („Geh auf Seite 128“), schlage sie mit maestro_show_page "
      + "(printedPage = gedruckte Seitenzahl) in der App auf."
    );
    this.pageContext = lines;
    await this.sendContext();
  }

  /**
   * Teilt ChatGPT mit, welcher Hörtext gerade läuft, an welcher Stelle und was dort gesprochen wird;
   * {@code null}, sobald kein Hörtext mehr geladen ist.
   */
  public async setAudioContext(lines: string[] | null): Promise<void> {
    if (lines === null && this.audioContext === null) {
      return;
    }
    this.audioContext = lines;
    await this.sendContext();
  }

  /** Der Modellkontext wird als Ganzes ersetzt; deshalb immer Seite und Hörtext gemeinsam senden. */
  private async sendContext(): Promise<void> {
    const lines = this.audioContext === null ? this.pageContext : [...this.pageContext, ...this.audioContext];
    if (lines.length > 0) {
      await this.gateway.updateModelContext(lines.join("\n"));
    }
  }

  /**
   * Bittet ChatGPT um einen Unterrichtsschritt; der Wunsch erscheint als Nachricht des Lernenden im Chat.
   */
  public async ask(
    action: TeachingAction,
    page: BookPage,
    pageLabel: string,
    exercise: PageExercise | null
  ): Promise<void> {
    const subject = exercise
      ? "Aufgabe " + exercise.number + " („" + exercise.heading + "“) auf Buchseite " + pageLabel
      : "Buchseite " + pageLabel;
    await this.gateway.sendMessage(ACTION_REQUESTS[action] + " – " + subject + "\n"
      + MaestroTeacher.instruction(action, page, exercise, false));
  }

  /**
   * Eine eigene Frage des Lernenden aus der App an ChatGPT weitergeben.
   */
  public async askQuestion(question: string, page: BookPage, exercise: PageExercise | null): Promise<void> {
    await this.gateway.sendMessage(question + "\n" + MaestroTeacher.instruction("QUESTION", page, exercise, true));
  }

  /**
   * Technischer Hinweis für ChatGPT: Unterricht mit maestro_teach vorbereiten, die Antwort mit maestro_reply in
   * die App schreiben und im Chat nur kurz bestätigen.
   */
  private static instruction(action: TeachingAction, page: BookPage, exercise: PageExercise | null,
                             withQuestion: boolean): string {
    const target = "courseId=" + page.courseId + ", pdfPageNumber=" + page.pdfPageNumber
      + (exercise ? ", exerciseId=" + exercise.id : "");
    return "[Maestro: maestro_teach mit action=" + action + ", " + target
      + (withQuestion ? ", message=<Frage oben>" : "")
      + "; Antwort mit maestro_reply (action=" + action + ", " + target
      + (withQuestion ? ", question=<Frage oben>" : "") + ") in die App schreiben, im Chat nur ein kurzer Satz]";
  }

  public async say(text: string): Promise<void> {
    await this.gateway.sendMessage(text);
  }
}
