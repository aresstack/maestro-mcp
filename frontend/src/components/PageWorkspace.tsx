import type { PageRange } from "../domain/maestro";
import { pageCount } from "../domain/maestro";
import { EmptyWorkspace } from "./EmptyWorkspace";

interface PageWorkspaceProps {
  title: string;
  range: PageRange;
  pageIndex: number;
  onPageChange: (pageIndex: number) => void;
  emptyTitle: string;
  emptyDescription: string;
}

export function PageWorkspace({
  title,
  range,
  pageIndex,
  onPageChange,
  emptyTitle,
  emptyDescription
}: PageWorkspaceProps) {
  const totalPages = pageCount(range);
  const currentIndex = Math.min(Math.max(pageIndex, 0), totalPages - 1);
  const currentPdfPage = range.firstPage + currentIndex;

  return (
    <div className="page-workspace">
      <div className="page-toolbar">
        <div className="page-position">
          <span className="eyebrow">{title}</span>
          <strong>Seite {currentIndex + 1} von {totalPages}</strong>
          <span>PDF-Seite {currentPdfPage}</span>
        </div>
        <div className="page-controls">
          <button
            className="page-control-button"
            type="button"
            aria-label="Vorherige Seite"
            disabled={currentIndex === 0}
            onClick={() => onPageChange(currentIndex - 1)}
          >
            ←
          </button>
          <button
            className="page-control-button"
            type="button"
            aria-label="Nächste Seite"
            disabled={currentIndex >= totalPages - 1}
            onClick={() => onPageChange(currentIndex + 1)}
          >
            →
          </button>
        </div>
      </div>

      <EmptyWorkspace
        icon="▤"
        title={emptyTitle}
        description={emptyDescription}
        detail="Die Navigation verwendet bereits die verifizierten PDF-Seitenbereiche des ausgewählten Buchs."
      />
    </div>
  );
}
