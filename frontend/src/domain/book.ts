/**
 * Datentypen der Buchansicht, wie sie die Maestro-Werkzeuge liefern.
 * Koordinaten sind PDF-Punkte mit Ursprung unten links.
 */

export interface Bounds {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

export interface Chapter {
  title: string;
  pdfPageNumber: number;
  children: Chapter[];
}

export interface Lesson {
  number: number;
  title: string;
  coursebookFirstPage: number;
  coursebookLastPage: number;
  workbookFirstPage: number;
  workbookLastPage: number;
  /** Seiten des Lektionswortschatzes im Anhang, falls das Buch einen hat. */
  vocabularyFirstPage?: number;
  vocabularyLastPage?: number;
}

export interface BookmarkEntry {
  pdfPageNumber: number;
  label: string;
}

export interface BookOutline {
  courseId: string;
  title: string;
  documentAvailable: boolean;
  pageCount: number;
  pageLabels: string[];
  chapters: Chapter[];
  lessons: Lesson[];
  /** Lektion jeder PDF-Seite (Index = Seite − 1, 0 = keine), vom Server nach der Kursdefinition bestimmt. */
  pageLessons?: number[];
  bookmarks: BookmarkEntry[];
}

export interface FieldEvaluation {
  fieldId: string;
  verdict: "CORRECT" | "PARTIALLY_CORRECT" | "INCORRECT" | "UNCERTAIN";
  /** Hinweis zur Selbstkorrektur; die Lösung selbst liefert der Server der App nicht. */
  hint: string;
  mistakeCategory: string;
}

export interface ExerciseEvaluation {
  verdict: string;
  score: number;
  feedback: string;
  fields: FieldEvaluation[];
}

export interface AnswerField {
  id: string;
  partMarker: string;
  context: string;
  /** BLANK: Schreiblinie; CHOICE: Ankreuzfeld, die Antwort „x“ heißt angekreuzt. */
  kind?: "BLANK" | "CHOICE";
  bounds: Bounds;
  hidden: boolean;
  response: string;
}

export interface PageExercise {
  id: string;
  number: number;
  heading: string;
  type: string;
  bounds: Bounds;
  answerFields: AnswerField[];
  evaluation: ExerciseEvaluation | null;
}

export type AnnotationTool = "INK" | "HIGHLIGHT" | "TEXT" | "COMMENT" | "COVER";

export interface Annotation {
  id: string;
  tool: AnnotationTool;
  argbColor: number;
  strokeWidth: number;
  points: number[];
  bounds: Bounds;
  text: string;
  createdAtEpochMillis: number;
}

export interface AnnotationLayer {
  annotations: Annotation[];
  hiddenAnswerFieldKeys: string[];
}

export interface AudioTrack {
  id: string;
  title: string;
  /** Lage des Audio-Symbols im Hueber-Reader als Bruchteil der Seite von oben links, falls bekannt. */
  pageX?: number;
  pageY?: number;
}

/** Maschinelle Abschrift eines Hörtexts; die Zeiten sind Millisekunden ab Beginn. */
export interface AudioTranscript {
  available: boolean;
  model?: string;
  segments?: { startMillis: number; endMillis: number; text: string }[];
}

/** Eine Änderung, die ein Abgleich mit Hueber vornehmen würde. */
export interface SyncChange {
  id: string;
  kind: "UPLOAD" | "DOWNLOAD" | "DELETE_REMOTE" | "DELETE_LOCAL" | "CONFLICT";
  pdfPageNumber: number;
  answer: boolean;
  subject: string;
  maestroText: string | null;
  hueberText: string | null;
  inMaestro: boolean;
  inHueber: boolean;
  destructive: boolean;
  options: SyncResolution[];
  defaultResolution: SyncResolution | null;
}

export type SyncResolution = "MAESTRO" | "HUEBER" | "BOTH";

/** Geprüfter, noch nicht ausgeführter Abgleich; {@code requestedBy} sagt, ob die KI oder die App ihn anstieß. */
export interface SyncPlan {
  pending: boolean;
  requestId?: string;
  requestedBy?: "chat" | "app";
  changes?: SyncChange[];
}

/** Lücken, in denen beim Übertragen vom Scan schon etwas anderes stand; der Lernende entscheidet. */
export interface OverwriteRequest {
  requestId: string;
  items: {
    id: string;
    pdfPageNumber: number;
    printedPage: string;
    exerciseId: string;
    exerciseNumber: number | null;
    fieldId: string;
    existing: string;
    text: string;
  }[];
}

export interface SyncResult {
  applied: boolean;
  message?: string;
  uploaded?: number;
  downloaded?: number;
  deletedRemotely?: number;
  deletedLocally?: number;
  conflicts?: number;
  changedPages?: number[];
}

export interface BookPage {
  courseId: string;
  pdfPageNumber: number;
  printedLabel: string;
  lessonNumber: number;
  section: string;
  exercises: PageExercise[];
  annotations: AnnotationLayer;
  audioTracks: AudioTrack[];
  widthPoints: number;
  heightPoints: number;
  bookmarked: boolean;
  image: {
    mimeType: string;
    widthPixels: number;
    heightPixels: number;
    data: string;
  };
}

export interface VocabularyCard {
  id: string;
  lessonNumber: number;
  term: string;
  translation: string;
  article: string;
  example: string;
  repetitions: number;
  intervalDays: number;
  dueAtEpochMillis: number;
  /** Noch nie geübt; zählt nicht als fällig. */
  isNew: boolean;
  /** Lernstand nach dem Wiederholungsalgorithmus der Maestro-Library. */
  status: VocabularyStatus;
  statusLabel: string;
  learned: boolean;
  difficult: boolean;
}

export type VocabularyStatus = "NEW" | "DUE" | "LEARNING" | "LEARNED";

/** Kartenauswahl für Lerneinheit und Tabelle; die Bedeutung legt die Maestro-Library fest. */
export type VocabularyFilter = "DUE_AND_NEW" | "DUE" | "NEW" | "LEARNING" | "LEARNED" | "DIFFICULT" | "ALL";

export interface VocabularyPage {
  /** Alle passenden Karten, unabhängig davon, wie viele geladen sind. */
  total: number;
  offset: number;
  entries: VocabularyCard[];
}

/** Lerneinstellungen; der Server speichert sie je Lernendem. */
export interface VocabularyPreferences {
  view: "CARDS" | "TABLE";
  /** Karten je Lerneinheit; 0 für alle. */
  cardLimit: number;
  selection: VocabularyFilter;
  mode: "GRADED" | "PREVIEW";
  direction: "SPANISH_TO_GERMAN" | "GERMAN_TO_SPANISH";
  shuffle: boolean;
  tableScope: "LESSON" | "ALL";
}

/** Wunsch der KI, die Vokabeln in der App zu zeigen (maestro_vocabulary_show). */
export interface VocabularyViewRequest {
  requestId: string;
  view: "CARDS" | "TABLE";
  lessons: number[];
  allLessons: boolean;
  status?: VocabularyFilter;
  search: string;
}

export interface LessonProgress {
  lessonNumber: number;
  title: string;
  /** Ob Maestro die Lektion schon eingelesen hat; sonst gibt es noch keine Aufgabendaten. */
  imported: boolean;
  /** Erste Kursbuchseite der Lektion, um sie aus der Übersicht zu öffnen. */
  firstPdfPageNumber: number;
  exercises: number;
  answered: number;
  evaluated: number;
  correct: number;
  partiallyCorrect: number;
  incorrect: number;
  averageScore: number;
  completed: boolean;
}

export interface LearningSuggestion {
  kind: string;
  text: string;
  lessonNumber: number;
  pdfPageNumber: number;
  exerciseId: string | null;
}

export interface ProgressReport {
  lessons: LessonProgress[];
  mistakes: Record<string, number>;
  vocabulary: { total: number; fresh: number; due: number; learned: number; difficult: number };
  suggestions: LearningSuggestion[];
}

/** Ein Eintrag im Verlauf des Lehrers. */
export interface TeacherMessage {
  role: "LEARNER" | "TEACHER";
  text: string;
  action: string;
  pdfPageNumber: number;
  exerciseId: string | null;
  createdAtEpochMillis: number;
}

/** Die Unterrichtsschritte, die ChatGPT als Lehrer über maestro_teach vorbereitet. */
export type TeachingAction =
  | "EXPLAIN_EXERCISE"
  | "HINT"
  | "CHECK_ANSWER"
  | "EXPLAIN_MISTAKE"
  | "SHOW_SOLUTION"
  | "SIMILAR_EXAMPLE"
  | "QUIZ"
  | "DIALOG"
  | "GRAMMAR_REVIEW"
  | "SUGGEST_ACTIVITY"
  | "QUESTION";

export const MISTAKE_LABELS: Record<string, string> = {
  GRAMMAR: "Grammatik",
  SPELLING: "Rechtschreibung",
  WORD_CHOICE: "Wortwahl",
  CONJUGATION: "Verbkonjugation",
  WORD_ORDER: "Satzstellung",
  MISSING_WORD: "fehlendes Wort",
  CONTENT: "inhaltlich falsch",
  OTHER: "sonstiger Fehler"
};

/**
 * Die Lektion einer PDF-Seite, wie der Server sie aus der Kursdefinition bestimmt (Kursbuch, Arbeitsbuch,
 * Lösungen, Lektionswortschatz). Die App rechnet die Zuordnung nicht selbst nach.
 */
export function lessonOfPage(outline: BookOutline, pdfPageNumber: number): Lesson | null {
  const number = outline.pageLessons?.[pdfPageNumber - 1] ?? 0;
  return number > 0 ? outline.lessons.find(lesson => lesson.number === number) ?? null : null;
}

/** Neue, fällige und gelernte Karten einer Lektion. */
export interface VocabularyStatistics {
  total: number;
  fresh: number;
  due: number;
  learned: number;
  difficult: number;
}
