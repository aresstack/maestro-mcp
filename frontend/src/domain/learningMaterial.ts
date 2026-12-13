export interface PageBounds {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

export interface PageTextItem {
  index: number;
  text: string;
  width: number;
  height: number;
  fontName: string;
  direction: string;
  lineBreakAfter: boolean;
  transform: number[];
}

export interface PageTextLine {
  index: number;
  text: string;
  textItemIndexes: number[];
  bounds: PageBounds;
}

export interface PageTextBlock {
  index: number;
  text: string;
  lineIndexes: number[];
  textItemIndexes: number[];
  bounds: PageBounds;
}

export interface ExercisePartCandidate {
  marker: string;
  heading: string;
  lineIndexes: number[];
  blockIndexes: number[];
  bounds: PageBounds;
}

export interface ExerciseCandidate {
  number: number;
  marker: string;
  heading: string;
  lineIndexes: number[];
  blockIndexes: number[];
  parts: ExercisePartCandidate[];
  bounds: PageBounds;
  reviewRequired: boolean;
}

export interface PageStructure {
  lines: PageTextLine[];
  blocks: PageTextBlock[];
  exercises: ExerciseCandidate[];
}

export interface PageLayout {
  width: number;
  height: number;
  rotation: number;
  viewBox: number[];
  textItems: PageTextItem[];
  structure: PageStructure;
}

export interface LessonPage {
  pdfPageNumber: number;
  printedPageLabel: string;
  text: string;
  layout?: PageLayout;
}

export interface ExercisePart {
  marker: string;
  heading: string;
  contentBlocks: string[];
}

/**
 * Eine Lücke auf der Buchseite; ihre Kennung (z. B. f01) ist der Schlüssel der gespeicherten Antwort.
 */
export interface ExerciseAnswerField {
  id: string;
  pdfPageNumber: number;
  partMarker: string;
  context: string;
}

export interface LessonExercise {
  id: string;
  source: string;
  pdfPageNumber: number;
  printedPageLabel: string;
  number: number;
  marker: string;
  heading: string;
  contentBlocks: string[];
  parts: ExercisePart[];
  answerFields?: ExerciseAnswerField[];
  reviewRequired: boolean;
}

export interface LessonAudioTrack {
  title: string;
  pdfPageNumber: number;
}

export interface TutorLearningContext {
  courseId: string;
  courseTitle: string;
  lessonNumber: number;
  lessonTitle: string;
  section: string;
  materialAvailable: boolean;
  pages: LessonPage[];
  exercises: LessonExercise[];
  audioTracks: LessonAudioTrack[];
}

export interface LessonRefreshSummary {
  courseId: string;
  lessonNumber: number;
  coursebookPageCount: number;
  workbookPageCount: number;
  audioTrackCount: number;
  exerciseCount: number;
  indexedDocumentCount: number;
}

export interface ExerciseFieldEvaluation {
  fieldId: string;
  verdict: string;
  score: number;
  feedback: string;
  correction: string;
}

export interface ExerciseEvaluation {
  exerciseId: string;
  verdict: string;
  score: number;
  feedback: string;
  fieldEvaluations: ExerciseFieldEvaluation[];
  explanation: string;
  model: string;
  evaluatedAtEpochMillis: number;
}

export interface ExerciseAnswer {
  courseId: string;
  lessonNumber: number;
  exerciseId: string;
  responses: Record<string, string>;
  updatedAtEpochMillis: number;
}
