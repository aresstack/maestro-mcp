import type { PageRange } from "../domain/maestro";
import { pageCount } from "../domain/maestro";
import type { LessonPage } from "../domain/learningMaterial";
import { EmptyWorkspace } from "./EmptyWorkspace";
import { PageContent } from "./PageContent";

interface PageWorkspaceProps {
  title: string;
  range: PageRange;
  pageIndex: number;
  onPageChange: (pageIndex: number) => void;
  emptyTitle: string;
  emptyDescription: string;
  page: LessonPage | null;
  loading: boolean;
  error: string;
}

export function PageWorkspace({
  title,
  range,
  pageIndex,
  onPageChange,
  emptyTitle,
  emptyDescription,
  page,
  loading,
  error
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

      {loading ? (
        <EmptyWorkspace
          icon="…"
          title="Seite wird geladen"
          description="Maestro lädt den Originaltext und die gespeicherte PDF-Struktur aus dem Backend."
        />
      ) : error ? (
        <EmptyWorkspace
          icon="!"
          title="Seite konnte nicht geladen werden"
          description={error}
        />
      ) : page ? (
        <PageContent page={page} />
      ) : (
        <EmptyWorkspace
          icon="▤"
          title={emptyTitle}
          description={emptyDescription}
          detail="Die Navigation verwendet die verifizierten PDF-Seitenbereiche aus dem Backend."
        />
      )}
    </div>
  );
}
