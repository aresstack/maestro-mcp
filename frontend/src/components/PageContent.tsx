import type { CSSProperties } from "react";
import type { LessonPage, PageTextBlock, PageTextItem } from "../domain/learningMaterial";

interface PageContentProps {
  page: LessonPage;
}

export function PageContent({ page }: PageContentProps) {
  const layout = page.layout;
  const positionedBlocks = layout?.structure.blocks.filter(hasVisibleBounds) ?? [];
  const positionedTextItems = layout?.textItems.filter(hasVisibleTransform) ?? [];

  return (
    <article className="page-content">
      <div className="page-content-heading">
        <strong>Buchseite {page.printedPageLabel || "–"}</strong>
        <span>PDF-Seite {page.pdfPageNumber}</span>
      </div>

      {layout && layout.width > 0 && layout.height > 0 && positionedBlocks.length > 0 ? (
        <div
          className="source-page"
          style={{ aspectRatio: layout.width + " / " + layout.height }}
          aria-label={"Strukturierte Darstellung der PDF-Seite " + page.pdfPageNumber}
        >
          {positionedBlocks.map(block => (
            <div
              className="source-page-block"
              key={block.index}
              style={blockPosition(block, layout.width, layout.height)}
            >
              {block.text}
            </div>
          ))}
        </div>
      ) : layout && layout.width > 0 && layout.height > 0 && positionedTextItems.length > 0 ? (
        <div
          className="source-page"
          style={{ aspectRatio: layout.width + " / " + layout.height }}
          aria-label={"Positionierte PDF-Textelemente der Seite " + page.pdfPageNumber}
        >
          {positionedTextItems.map(item => (
            <div
              className="source-page-item"
              key={item.index}
              style={textItemPosition(item, layout.width, layout.height)}
            >
              {item.text}
            </div>
          ))}
        </div>
      ) : (
        <pre className="page-plain-text">{page.text}</pre>
      )}

      {layout && layout.structure.exercises.length > 0 && (
        <section className="page-exercise-candidates">
          <h4>Erkannte Aufgabenbereiche</h4>
          {layout.structure.exercises.map(exercise => (
            <div className="page-exercise-candidate" key={exercise.number}>
              <strong>{exercise.marker} {exercise.heading || "Aufgabe " + exercise.number}</strong>
              <span>
                {exercise.parts.length + " Teilaufgaben"}
                {exercise.reviewRequired ? " · Prüfung erforderlich" : ""}
              </span>
            </div>
          ))}
        </section>
      )}
    </article>
  );
}

function hasVisibleBounds(block: PageTextBlock): boolean {
  return block.bounds.right > block.bounds.left && block.bounds.top > block.bounds.bottom;
}

function hasVisibleTransform(item: PageTextItem): boolean {
  return item.transform.length === 6 && item.text.trim().length > 0;
}

function textItemPosition(
  item: PageTextItem,
  pageWidth: number,
  pageHeight: number
): CSSProperties {
  const x = item.transform[4];
  const baseline = item.transform[5];
  return {
    left: (x / pageWidth) * 100 + "%",
    top: ((pageHeight - baseline - item.height) / pageHeight) * 100 + "%",
    width: (item.width / pageWidth) * 100 + "%",
    height: (item.height / pageHeight) * 100 + "%"
  };
}

function blockPosition(
  block: PageTextBlock,
  pageWidth: number,
  pageHeight: number
): CSSProperties {
  const bounds = block.bounds;
  const top = pageHeight - bounds.top;
  return {
    left: (bounds.left / pageWidth) * 100 + "%",
    top: (top / pageHeight) * 100 + "%",
    width: ((bounds.right - bounds.left) / pageWidth) * 100 + "%",
    height: ((bounds.top - bounds.bottom) / pageHeight) * 100 + "%"
  };
}
