import type { CourseDefinition, LearningContext } from "../domain/maestro";
import type {
  ExerciseAnswer,
  ExerciseEvaluation,
  LessonRefreshSummary,
  TutorLearningContext
} from "../domain/learningMaterial";
import { McpHostGateway } from "../infrastructure/McpHostGateway";

/**
 * Coordinate course, material, exercise and evaluation operations through the backend.
 */
export class MaestroLearningService {

  private readonly hostGateway: McpHostGateway;

  public constructor(hostGateway: McpHostGateway) {
    this.hostGateway = hostGateway;
  }

  public listCourses(): Promise<CourseDefinition[]> {
    return this.hostGateway.callServerTool<CourseDefinition[]>("maestro_list_courses", {});
  }

  public loadTutorContext(context: LearningContext): Promise<TutorLearningContext> {
    return this.hostGateway.callServerTool<TutorLearningContext>(
      "maestro_get_tutor_context",
      {
        courseId: context.courseId,
        lessonNumber: context.lessonNumber,
        section: this.backendSection(context),
        pdfPageNumber: context.page?.pdfPageNumber ?? 0
      }
    );
  }

  public refreshLessonMaterial(courseId: string, lessonNumber: number): Promise<LessonRefreshSummary> {
    return this.hostGateway.callServerTool<LessonRefreshSummary>(
      "maestro_refresh_lesson_material",
      { courseId, lessonNumber }
    );
  }

  public loadExerciseAnswer(
    courseId: string,
    lessonNumber: number,
    exerciseId: string
  ): Promise<ExerciseAnswer> {

    return this.hostGateway.callServerTool<ExerciseAnswer>(
      "maestro_load_exercise_answer",
      { courseId, lessonNumber, exerciseId }
    );
  }

  public saveExerciseAnswer(
    courseId: string,
    lessonNumber: number,
    exerciseId: string,
    responses: Record<string, string>
  ): Promise<ExerciseAnswer> {

    return this.hostGateway.callServerTool<ExerciseAnswer>(
      "maestro_save_exercise_answer",
      { courseId, lessonNumber, exerciseId, responses }
    );
  }

  public evaluateExerciseAnswer(
    courseId: string,
    lessonNumber: number,
    exerciseId: string
  ): Promise<ExerciseEvaluation> {

    return this.hostGateway.callServerTool<ExerciseEvaluation>(
      "maestro_evaluate_exercise_answer",
      { courseId, lessonNumber, exerciseId }
    );
  }

  private backendSection(context: LearningContext): string {
    if (context.section === "solutions") {
      return context.page?.area === "Kursbuch-Lösungen"
        ? "COURSEBOOK_SOLUTIONS"
        : "WORKBOOK_SOLUTIONS";
    }
    return context.section.toUpperCase();
  }
}
