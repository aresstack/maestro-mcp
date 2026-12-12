import type { CourseDefinition } from "../domain/maestro";

/**
 * Keep this temporary navigation catalog aligned with maestro-content/impresiones-a1.json.
 * Replace it with the Learning Service catalog when the secured backend is connected.
 */
export const INITIAL_COURSE_CATALOG: CourseDefinition[] = [
  {
    id: "impresiones-a1",
    title: "Impresiones A1",
    publisher: "Hueber",
    level: "A1",
    lessons: [
      {
        number: 1,
        title: "¡Hola, ¿qué tal?",
        coursebookPages: { firstPage: 13, lastPage: 20 },
        workbookPages: { firstPage: 121, lastPage: 125 },
        coursebookSolutionPages: { firstPage: 261, lastPage: 262 },
        workbookSolutionPages: { firstPage: 283, lastPage: 284 }
      },
      {
        number: 2,
        title: "El español y yo",
        coursebookPages: { firstPage: 21, lastPage: 28 },
        workbookPages: { firstPage: 126, lastPage: 130 },
        coursebookSolutionPages: { firstPage: 263, lastPage: 263 },
        workbookSolutionPages: { firstPage: 285, lastPage: 286 }
      },
      {
        number: 3,
        title: "Trabajo aquí",
        coursebookPages: { firstPage: 29, lastPage: 36 },
        workbookPages: { firstPage: 131, lastPage: 135 },
        coursebookSolutionPages: { firstPage: 264, lastPage: 264 },
        workbookSolutionPages: { firstPage: 287, lastPage: 288 }
      },
      {
        number: 4,
        title: "¡Me gustan las tapas!",
        coursebookPages: { firstPage: 37, lastPage: 44 },
        workbookPages: { firstPage: 136, lastPage: 140 },
        coursebookSolutionPages: { firstPage: 265, lastPage: 265 },
        workbookSolutionPages: { firstPage: 289, lastPage: 290 }
      },
      {
        number: 5,
        title: "En familia",
        coursebookPages: { firstPage: 49, lastPage: 56 },
        workbookPages: { firstPage: 141, lastPage: 145 },
        coursebookSolutionPages: { firstPage: 267, lastPage: 267 },
        workbookSolutionPages: { firstPage: 291, lastPage: 292 }
      },
      {
        number: 6,
        title: "Mi barrio",
        coursebookPages: { firstPage: 57, lastPage: 64 },
        workbookPages: { firstPage: 146, lastPage: 150 },
        coursebookSolutionPages: { firstPage: 268, lastPage: 269 },
        workbookSolutionPages: { firstPage: 293, lastPage: 295 }
      },
      {
        number: 7,
        title: "Mi día a día",
        coursebookPages: { firstPage: 65, lastPage: 72 },
        workbookPages: { firstPage: 151, lastPage: 155 },
        coursebookSolutionPages: { firstPage: 270, lastPage: 270 },
        workbookSolutionPages: { firstPage: 296, lastPage: 297 }
      }
    ]
  }
];
