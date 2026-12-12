export interface PageRange {
  firstPage: number;
  lastPage: number;
}

export interface LessonDefinition {
  number: number;
  title: string;
  coursebookPages: PageRange;
  workbookPages: PageRange;
  coursebookSolutionPages: PageRange;
  workbookSolutionPages: PageRange;
}

export interface CourseDefinition {
  id: string;
  title: string;
  publisher: string;
  level: string;
  lessons: LessonDefinition[];
}

export type LearningSection =
  | "overview"
  | "coursebook"
  | "workbook"
  | "audio"
  | "exercises"
  | "solutions"
  | "grammar";

export type SolutionArea = "coursebook" | "workbook";

export interface LearningPageContext {
  area: string;
  pageNumber: number;
  pageCount: number;
  pdfPageNumber: number;
}

export interface LearningContext {
  courseId: string;
  courseTitle: string;
  level: string;
  lessonNumber: number;
  lessonTitle: string;
  section: LearningSection;
  page?: LearningPageContext;
}

export const SECTION_LABELS: Record<LearningSection, string> = {
  overview: "Übersicht",
  coursebook: "Kursbuch",
  workbook: "Arbeitsbuch",
  audio: "Audio",
  exercises: "Übungen",
  solutions: "Lösungen",
  grammar: "Grammatik"
};

export function pageCount(range: PageRange): number {
  return range.lastPage - range.firstPage + 1;
}
