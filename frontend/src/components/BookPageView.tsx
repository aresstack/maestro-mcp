import { useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Annotation, AnnotationLayer, Bounds, BookPage, FieldEvaluation, PageExercise } from "../domain/book";
import { Icon } from "./Icon";

/** Zeichenwerkzeug; {@code null} heißt: Lücken ausfüllen und Aufgaben auswählen. */
export type DrawingTool = "INK" | "HIGHLIGHT" | "TEXT" | "COMMENT" | "COVER" | "ERASER" | null;

const TEXT_SIZE = 10;
const COMMENT_SIZE = 14;
const HIGHLIGHT_OPACITY = 0.35;

interface BookPageViewProps {
  page: BookPage;
  layer: AnnotationLayer;
  displayWidth: number;
  tool: DrawingTool;
  penColor: number;
  penWidth: number;
  highlightColor: number;
  selectedExerciseId: string;
  onSelectExercise: (exerciseId: string) => void;
  onAnswerChange: (exercise: PageExercise, fieldId: string, text: string) => void;
  onLayerChange: (layer: AnnotationLayer) => void;
  /** Touch-Geräte: Lücken öffnen den Eingabedialog statt der winzigen Felder auf der Seite. */
  onOpenEditor?: (exercise: PageExercise, fieldId: string) => void;
}

interface TextDraft {
  tool: "TEXT" | "COMMENT";
  x: number;
  y: number;
  text: string;
}

export function cssColor(argb: number, alpha?: number): string {
  const value = argb >>> 0;
  const a = alpha ?? ((value >>> 24) & 0xff) / 255;
  return "rgba(" + ((value >>> 16) & 0xff) + "," + ((value >>> 8) & 0xff) + "," + (value & 0xff) + "," + a + ")";
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "a-" + Date.now() + "-" + Math.round(Math.random() * 1e9);
}

function boundsOf(points: number[]): Bounds {
  const xs = points.filter((_, index) => index % 2 === 0);
  const ys = points.filter((_, index) => index % 2 === 1);
  return { left: Math.min(...xs), bottom: Math.min(...ys), right: Math.max(...xs), top: Math.max(...ys) };
}

function union(a: Bounds, b: Bounds): Bounds {
  return {
    left: Math.min(a.left, b.left), bottom: Math.min(a.bottom, b.bottom),
    right: Math.max(a.right, b.right), top: Math.max(a.top, b.top)
  };
}

function hasArea(bounds: Bounds): boolean {
  return bounds.right > bounds.left && bounds.top > bounds.bottom;
}

function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hits(annotation: Annotation, x: number, y: number, radius: number): boolean {
  if (annotation.tool === "INK" || annotation.tool === "HIGHLIGHT") {
    const p = annotation.points;
    const tolerance = radius + annotation.strokeWidth / 2;
    if (p.length === 2) {
      return Math.hypot(p[0] - x, p[1] - y) <= tolerance;
    }
    for (let index = 0; index + 3 < p.length; index += 2) {
      if (distanceToSegment(x, y, p[index], p[index + 1], p[index + 2], p[index + 3]) <= tolerance) {
        return true;
      }
    }
    return false;
  }
  const b = annotation.bounds;
  return x >= b.left - radius && x <= b.right + radius && y >= b.bottom - radius && y <= b.top + radius;
}

/**
 * Eine Buchseite wie im Swing-Programm: Seitenbild, Lücken zum Ausfüllen, Markierungen und Zeichenwerkzeuge.
 */
export function BookPageView({
  page,
  layer,
  displayWidth,
  tool,
  penColor,
  penWidth,
  highlightColor,
  selectedExerciseId,
  onSelectExercise,
  onAnswerChange,
  onLayerChange,
  onOpenEditor
}: BookPageViewProps) {
  const overlay = useRef<SVGSVGElement | null>(null);
  const [stroke, setStroke] = useState<number[] | null>(null);
  /** Finger auf der Zeichenfläche; ab dem zweiten wird gezoomt statt gezeichnet. */
  const pointers = useRef(new Set<number>());
  const [coverStart, setCoverStart] = useState<[number, number] | null>(null);
  const [coverEnd, setCoverEnd] = useState<[number, number] | null>(null);
  const [draft, setDraft] = useState<TextDraft | null>(null);

  const width = page.widthPoints;
  const height = page.heightPoints;
  const scale = displayWidth / width;
  const displayHeight = height * scale;

  const toPage = (event: ReactPointerEvent): [number, number] => {
    const rect = overlay.current!.getBoundingClientRect();
    return [
      (event.clientX - rect.left) / rect.width * width,
      height - (event.clientY - rect.top) / rect.height * height
    ];
  };

  const box = (bounds: Bounds) => ({
    left: (bounds.left / width * 100) + "%",
    top: ((height - bounds.top) / height * 100) + "%",
    width: ((bounds.right - bounds.left) / width * 100) + "%",
    height: ((bounds.top - bounds.bottom) / height * 100) + "%"
  });

  const add = (annotation: Annotation) => {
    onLayerChange({ ...layer, annotations: [...layer.annotations, annotation] });
  };

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.add(event.pointerId);
    if (pointers.current.size > 1) {
      // Ein zweiter Finger heißt Zoomen: den angefangenen Strich verwerfen.
      setStroke(null);
      setCoverStart(null);
      setCoverEnd(null);
      return;
    }
    if (!tool || draft) {
      return;
    }
    const [x, y] = toPage(event);
    if (tool === "INK" || tool === "HIGHLIGHT") {
      overlay.current!.setPointerCapture(event.pointerId);
      setStroke([x, y]);
    } else if (tool === "COVER") {
      overlay.current!.setPointerCapture(event.pointerId);
      setCoverStart([x, y]);
      setCoverEnd([x, y]);
    } else if (tool === "ERASER") {
      const radius = 6 / scale;
      const hit = [...layer.annotations].reverse().find(annotation => hits(annotation, x, y, radius));
      if (hit) {
        onLayerChange({ ...layer, annotations: layer.annotations.filter(annotation => annotation.id !== hit.id) });
      }
    } else if (tool === "TEXT" || tool === "COMMENT") {
      setDraft({ tool, x, y, text: "" });
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (stroke) {
      const [x, y] = toPage(event);
      const lastX = stroke[stroke.length - 2];
      const lastY = stroke[stroke.length - 1];
      if (Math.hypot(x - lastX, y - lastY) * scale >= 1.5) {
        setStroke([...stroke, x, y]);
      }
    } else if (coverStart) {
      setCoverEnd(toPage(event));
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(event.pointerId);
    if (stroke) {
      const highlight = tool === "HIGHLIGHT";
      add({
        id: newId(),
        tool: highlight ? "HIGHLIGHT" : "INK",
        argbColor: highlight ? highlightColor : penColor,
        strokeWidth: highlight ? 10 : penWidth,
        points: stroke,
        bounds: boundsOf(stroke),
        text: "",
        createdAtEpochMillis: Date.now()
      });
      setStroke(null);
    } else if (coverStart && coverEnd) {
      const bounds: Bounds = {
        left: Math.min(coverStart[0], coverEnd[0]), right: Math.max(coverStart[0], coverEnd[0]),
        bottom: Math.min(coverStart[1], coverEnd[1]), top: Math.max(coverStart[1], coverEnd[1])
      };
      if ((bounds.right - bounds.left) * scale > 4 && (bounds.top - bounds.bottom) * scale > 4) {
        add({
          id: newId(), tool: "COVER", argbColor: 0xfff7f3e8 | 0, strokeWidth: 0, points: [],
          bounds, text: "", createdAtEpochMillis: Date.now()
        });
      }
      setCoverStart(null);
      setCoverEnd(null);
    }
  };

  /** Rechtsklick auf eine falsch erkannte Lücke blendet sie aus; „Rückgängig“ und der Einblende-Knopf holen sie zurück. */
  const hideField = (event: ReactMouseEvent, exercise: PageExercise, fieldId: string) => {
    event.preventDefault();
    onLayerChange({ ...layer, hiddenAnswerFieldKeys: [...layer.hiddenAnswerFieldKeys, exercise.id + "#" + fieldId] });
  };

  const commitDraft = () => {
    if (draft && draft.text.trim()) {
      const lines = draft.text.split("\n").length;
      const bounds: Bounds = draft.tool === "COMMENT"
        ? { left: draft.x, bottom: draft.y - COMMENT_SIZE, right: draft.x + COMMENT_SIZE, top: draft.y }
        : {
            left: draft.x,
            bottom: draft.y - lines * TEXT_SIZE * 1.3,
            right: draft.x + Math.max(...draft.text.split("\n").map(line => line.length)) * TEXT_SIZE * 0.55,
            top: draft.y
          };
      add({
        id: newId(), tool: draft.tool, argbColor: draft.tool === "COMMENT" ? 0xffffdd46 | 0 : penColor,
        strokeWidth: 0, points: [], bounds, text: draft.text.trim(), createdAtEpochMillis: Date.now()
      });
    }
    setDraft(null);
  };

  const polyline = (points: number[]) => {
    const coordinates: string[] = [];
    for (let index = 0; index + 1 < points.length; index += 2) {
      coordinates.push(points[index] + "," + (height - points[index + 1]));
    }
    if (coordinates.length === 1) {
      coordinates.push((points[0] + 0.1) + "," + (height - points[1]));
    }
    return coordinates.join(" ");
  };

  const renderAnnotation = (annotation: Annotation) => {
    const b = annotation.bounds;
    switch (annotation.tool) {
      case "INK":
      case "HIGHLIGHT": {
        const highlight = annotation.tool === "HIGHLIGHT";
        return (
          <polyline
            key={annotation.id}
            points={polyline(annotation.points)}
            fill="none"
            stroke={cssColor(annotation.argbColor, highlight ? HIGHLIGHT_OPACITY : undefined)}
            strokeWidth={Math.max(annotation.strokeWidth, 0.6)}
            strokeLinecap={highlight ? "butt" : "round"}
            strokeLinejoin="round"
          />
        );
      }
      case "COVER":
        return (
          <rect
            key={annotation.id}
            x={b.left} y={height - b.top} width={b.right - b.left} height={b.top - b.bottom}
            fill={cssColor(annotation.argbColor, 1)} stroke="#9a9a9a" strokeWidth={0.6} strokeDasharray="3 2"
          />
        );
      case "COMMENT":
        return (
          <g key={annotation.id}>
            <title>{annotation.text}</title>
            <rect
              x={b.left} y={height - b.top} width={COMMENT_SIZE} height={COMMENT_SIZE} rx={2}
              fill="#ffdd46" stroke="#aa8214" strokeWidth={0.8}
            />
            {[1, 2, 3].map(line => (
              <line
                key={line} x1={b.left + 3.5} x2={b.left + COMMENT_SIZE - 3.5}
                y1={height - b.top + line * COMMENT_SIZE / 4} y2={height - b.top + line * COMMENT_SIZE / 4}
                stroke="#aa8214" strokeWidth={0.8}
              />
            ))}
          </g>
        );
      case "TEXT":
      default:
        return (
          <text
            key={annotation.id} x={b.left} y={height - b.top + TEXT_SIZE}
            fontSize={TEXT_SIZE} fill={cssColor(annotation.argbColor, 1)} fontFamily="system-ui, sans-serif"
          >
            {annotation.text.split("\n").map((line, index) => (
              <tspan key={index} x={b.left} dy={index === 0 ? 0 : TEXT_SIZE * 1.3}>{line}</tspan>
            ))}
          </text>
        );
    }
  };

  const selectedExercise = page.exercises.find(exercise => exercise.id === selectedExerciseId) ?? null;
  let highlightArea: Bounds | null = null;
  if (selectedExercise) {
    let area = selectedExercise.bounds;
    selectedExercise.answerFields.forEach(field => {
      area = hasArea(area) ? union(area, field.bounds) : field.bounds;
    });
    highlightArea = hasArea(area) ? area : null;
  }

  return (
    <div
      className={"mx-page" + (tool ? " mx-page--drawing" : "")}
      style={{ width: displayWidth, height: displayHeight }}
    >
      <img
        className="mx-page-image"
        src={"data:" + page.image.mimeType + ";base64," + page.image.data}
        alt={"Buchseite " + page.printedLabel}
        draggable={false}
      />

      {highlightArea && (
        <div className="mx-exercise-highlight" style={box({
          left: highlightArea.left - 6, right: highlightArea.right + 6,
          bottom: highlightArea.bottom - 4, top: highlightArea.top + 4
        })} />
      )}

      <svg className="mx-annotations" viewBox={"0 0 " + width + " " + height} preserveAspectRatio="none">
        {layer.annotations.map(renderAnnotation)}
      </svg>

      {page.exercises.map(exercise => exercise.answerFields
        .filter(field => !layer.hiddenAnswerFieldKeys.includes(exercise.id + "#" + field.id))
        .map(field => {
          const evaluation: FieldEvaluation | undefined =
            exercise.evaluation?.fields.find(item => item.fieldId === field.id);
          const state = evaluation ? evaluation.verdict.toLowerCase() : field.response.trim() ? "filled" : "empty";
          const tooltip = [
            field.partMarker ? "Teil " + field.partMarker : "",
            evaluation?.hint ?? ""
          ].filter(Boolean).join(" – ");
          if (field.kind === "CHOICE") {
            const checked = field.response.trim().length > 0;
            return (
              <button
                key={exercise.id + "#" + field.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                className={"mx-choice mx-choice--" + (evaluation ? evaluation.verdict.toLowerCase() : checked ? "checked" : "empty")
                  + (exercise.id === selectedExerciseId ? " mx-choice--selected" : "")}
                style={box(field.bounds)}
                title={[field.context ? "Ankreuzen: " + field.context : "Ankreuzen", tooltip].filter(Boolean).join(" – ")}
                aria-label={"Aufgabe " + exercise.number + ", " + (field.context || field.id)}
                onClick={() => {
                  onSelectExercise(exercise.id);
                  onAnswerChange(exercise, field.id, checked ? "" : "x");
                }}
                onContextMenu={event => hideField(event, exercise, field.id)}
              >
                {checked && (
                  <svg viewBox="0 0 10 10" aria-hidden="true">
                    <path d="M2 2L8 8M8 2L2 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                )}
              </button>
            );
          }
          return (
            <input
              key={exercise.id + "#" + field.id}
              className={"mx-blank mx-blank--" + state
                + (exercise.id === selectedExerciseId ? " mx-blank--selected" : "")}
              style={{ ...box(field.bounds), fontSize: Math.max(9, (field.bounds.top - field.bounds.bottom) * scale * 0.68) }}
              value={field.response}
              data-field-key={page.pdfPageNumber + "#" + exercise.id + "#" + field.id}
              title={tooltip || undefined}
              spellCheck={false}
              autoComplete="off"
              aria-label={"Aufgabe " + exercise.number + ", Lücke " + field.id}
              readOnly={onOpenEditor !== undefined}
              inputMode={onOpenEditor ? "none" : undefined}
              onClick={() => onOpenEditor?.(exercise, field.id)}
              onFocus={() => onSelectExercise(exercise.id)}
              onChange={event => onAnswerChange(exercise, field.id, event.target.value)}
              onContextMenu={event => hideField(event, exercise, field.id)}
            />
          );
        }))}

      <svg
        ref={overlay}
        className="mx-draw-surface"
        viewBox={"0 0 " + width + " " + height}
        preserveAspectRatio="none"
        style={{ pointerEvents: tool ? "auto" : "none", cursor: tool === "ERASER" ? "not-allowed" : tool ? "crosshair" : "default" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {stroke && (
          <polyline
            points={polyline(stroke)} fill="none"
            stroke={tool === "HIGHLIGHT" ? cssColor(highlightColor, HIGHLIGHT_OPACITY) : cssColor(penColor)}
            strokeWidth={tool === "HIGHLIGHT" ? 10 : penWidth} strokeLinecap="round" strokeLinejoin="round"
          />
        )}
        {coverStart && coverEnd && (
          <rect
            x={Math.min(coverStart[0], coverEnd[0])} y={height - Math.max(coverStart[1], coverEnd[1])}
            width={Math.abs(coverEnd[0] - coverStart[0])} height={Math.abs(coverEnd[1] - coverStart[1])}
            fill="rgba(247,243,232,0.85)" stroke="#9a9a9a" strokeDasharray="3 2" strokeWidth={0.6}
          />
        )}
      </svg>

      {/* Wie im Hueber-Reader: ein Knopf an jeder Übung mit Lücken öffnet den Eingabedialog. */}
      {onOpenEditor && page.exercises.map(exercise => {
        const blanks = exercise.answerFields.filter(field => field.kind !== "CHOICE"
          && !layer.hiddenAnswerFieldKeys.includes(exercise.id + "#" + field.id));
        if (blanks.length === 0) {
          return null;
        }
        const anchor = exercise.bounds.right > exercise.bounds.left ? exercise.bounds : blanks[0].bounds;
        return (
          <button
            key={"bearbeiten-" + exercise.id}
            type="button"
            className="mx-exercise-edit"
            style={{ left: box(anchor).left, top: box(anchor).top }}
            title={"Aufgabe " + exercise.number + " bearbeiten"}
            onPointerDown={event => event.stopPropagation()}
            onClick={() => { onSelectExercise(exercise.id); onOpenEditor(exercise, blanks[0].id); }}
          >
            <Icon name="pen" size={14} />
          </button>
        );
      })}

      {layer.hiddenAnswerFieldKeys.length > 0 && (
        <button
          type="button"
          className="mx-unhide"
          title="Lücken, die du als „kein Antwortfeld“ ausgeblendet hast, wieder anzeigen"
          onClick={() => onLayerChange({ ...layer, hiddenAnswerFieldKeys: [] })}
        >
          {layer.hiddenAnswerFieldKeys.length === 1
            ? "1 ausgeblendete Lücke einblenden"
            : layer.hiddenAnswerFieldKeys.length + " ausgeblendete Lücken einblenden"}
        </button>
      )}

      {draft && (
        <textarea
          className="mx-text-draft"
          style={{ left: draft.x / width * 100 + "%", top: (height - draft.y) / height * 100 + "%",
            fontSize: TEXT_SIZE * scale }}
          autoFocus
          rows={2}
          placeholder={draft.tool === "COMMENT" ? "Kommentar … (Enter speichert)" : "Text … (Enter speichert)"}
          value={draft.text}
          onChange={event => setDraft({ ...draft, text: event.target.value })}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              commitDraft();
            } else if (event.key === "Escape") {
              setDraft(null);
            }
          }}
          onBlur={commitDraft}
        />
      )}
    </div>
  );
}
