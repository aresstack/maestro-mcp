import type { LessonDefinition, PageRange, SolutionArea } from "../domain/maestro";
import type { LessonPage } from "../domain/learningMaterial";
import { PageWorkspace } from "./PageWorkspace";

interface SolutionsWorkspaceProps {
  lesson: LessonDefinition;
  selectedArea: SolutionArea;
  pageIndexes: {
    coursebook: number;
    workbook: number;
  };
  onAreaChange: (area: SolutionArea) => void;
  onPageChange: (area: SolutionArea, pageIndex: number) => void;
  page: LessonPage | null;
  loading: boolean;
  error: string;
}

export function SolutionsWorkspace({
  lesson,
  selectedArea,
  pageIndexes,
  onAreaChange,
  onPageChange,
  page,
  loading,
  error
}: SolutionsWorkspaceProps) {
  const range: PageRange = selectedArea === "coursebook"
    ? lesson.coursebookSolutionPages
    : lesson.workbookSolutionPages;

  const title = selectedArea === "coursebook" ? "Kursbuch-Lösungen" : "Arbeitsbuch-Lösungen";

  return (
    <div className="solutions-workspace">
      <div className="solution-area-switcher" role="group" aria-label="Lösungsbereich auswählen">
        <button
          type="button"
          className={selectedArea === "coursebook" ? "area-switch active" : "area-switch"}
          aria-pressed={selectedArea === "coursebook"}
          onClick={() => onAreaChange("coursebook")}
        >
          Kursbuch
        </button>
        <button
          type="button"
          className={selectedArea === "workbook" ? "area-switch active" : "area-switch"}
          aria-pressed={selectedArea === "workbook"}
          onClick={() => onAreaChange("workbook")}
        >
          Arbeitsbuch
        </button>
      </div>

      <PageWorkspace
        title={title}
        range={range}
        pageIndex={pageIndexes[selectedArea]}
        onPageChange={(pageIndex) => onPageChange(selectedArea, pageIndex)}
        emptyTitle="Lösungsseite noch nicht importiert"
        emptyDescription="Importiere die ausgewählte Lektion, um die offiziellen Lösungsvorschläge hier nachzuschlagen."
        page={page}
        loading={loading}
        error={error}
      />
    </div>
  );
}
