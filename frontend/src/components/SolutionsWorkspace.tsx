import type { LessonDefinition, PageRange, SolutionArea } from "../domain/maestro";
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
}

export function SolutionsWorkspace({
  lesson,
  selectedArea,
  pageIndexes,
  onAreaChange,
  onPageChange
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
        emptyTitle="Lösungsseite noch nicht geladen"
        emptyDescription="Die offiziellen Lösungsvorschläge werden getrennt von den Übungen angezeigt. Du kannst sie hier auch ohne KI-Unterstützung nachschlagen."
      />
    </div>
  );
}
