import type {
  AnnotationLayer,
  BookOutline,
  BookmarkEntry,
  BookPage,
  ProgressReport,
  TeacherMessage,
  VocabularyCard
} from "../domain/book";
import type { McpHostGateway } from "./McpHostGateway";

/**
 * Ruft die Maestro-Werkzeuge für Buchansicht, Fortschritt und Vokabeln auf.
 */
export class MaestroBookService {

  private readonly gateway: McpHostGateway;

  public constructor(gateway: McpHostGateway) {
    this.gateway = gateway;
  }

  public outline(courseId: string): Promise<BookOutline> {
    return this.gateway.callServerTool<BookOutline>("maestro_app_outline", { courseId });
  }

  public page(courseId: string, pdfPageNumber: number, widthPixels: number): Promise<BookPage> {
    return this.gateway.callServerTool<BookPage>("maestro_app_page", { courseId, pdfPageNumber, widthPixels });
  }

  /** Aufgaben, Antworten, Bewertungen und Markierungen einiger Seiten ohne Bild. */
  public pageState(courseId: string, pdfPageNumbers: number[]): Promise<{ pages: Omit<BookPage, "image">[] }> {
    return this.gateway.callServerTool("maestro_app_page_state", { courseId, pdfPageNumbers });
  }

  /** Eine signierte Adresse, unter der die App den Hörtext abspielen darf. */
  public audioUrl(courseId: string, lessonNumber: number, audioTrackId: string): Promise<{ url: string }> {
    return this.gateway.callServerTool("maestro_app_audio_url", { courseId, lessonNumber, audioTrackId });
  }

  /** Ein Hörtext als Base64, um ihn einer Nachricht an ChatGPT anzuhängen. */
  public audioData(courseId: string, lessonNumber: number, audioTrackId: string): Promise<{
    title: string; mimeType: string; data: string;
  }> {
    return this.gateway.callServerTool("maestro_app_audio_data", { courseId, lessonNumber, audioTrackId });
  }

  public async saveAnswer(
    courseId: string,
    pdfPageNumber: number,
    exerciseId: string,
    fieldId: string,
    text: string
  ): Promise<void> {
    await this.gateway.callServerTool("maestro_app_save_answer", {
      courseId, pdfPageNumber, exerciseId, fieldId, text
    });
  }

  public async saveAnnotations(courseId: string, pdfPageNumber: number, layer: AnnotationLayer): Promise<void> {
    await this.gateway.callServerTool("maestro_app_save_annotations", {
      courseId,
      pdfPageNumber,
      layer: { annotations: layer.annotations, hiddenAnswerFieldKeys: layer.hiddenAnswerFieldKeys }
    });
  }

  public toggleBookmark(
    courseId: string,
    pdfPageNumber: number,
    label: string
  ): Promise<{ bookmarked: boolean; bookmarks: BookmarkEntry[] }> {
    return this.gateway.callServerTool("maestro_app_toggle_bookmark", { courseId, pdfPageNumber, label });
  }

  /** Antworten und Markierungen mit dem Hueber-Reader abgleichen; dauert etwa eine Minute. */
  public syncWithHueber(courseId: string): Promise<{
    uploaded: number; downloaded: number; deletedRemotely: number; deletedLocally: number; conflicts: number;
  }> {
    return this.gateway.callServerTool("maestro_app_sync", { courseId });
  }

  public conversation(courseId: string): Promise<TeacherMessage[]> {
    return this.gateway.callServerTool<TeacherMessage[]>("maestro_app_conversation", { courseId });
  }

  public progress(courseId: string): Promise<ProgressReport> {
    return this.gateway.callServerTool<ProgressReport>("maestro_progress", { courseId });
  }

  public dueCards(courseId: string, lessonNumber: number, limit: number): Promise<VocabularyCard[]> {
    return this.gateway.callServerTool<VocabularyCard[]>("maestro_vocabulary_due", {
      courseId, lessonNumber, limit
    });
  }

  public review(courseId: string, entryId: string, grade: string): Promise<VocabularyCard> {
    return this.gateway.callServerTool<VocabularyCard>("maestro_vocabulary_review", { courseId, entryId, grade });
  }
}
