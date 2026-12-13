import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { DrawingTool } from "./BookPageView";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

export type Dock = "top" | "left" | "right";

export interface ToolDefinition {
  tool: Exclude<DrawingTool, null>;
  icon: IconName;
  label: string;
  description: string;
  key: string;
}

export interface MenuChoice {
  value: string;
  label: string;
  indent?: boolean;
}

interface ToolbarProps {
  dock: Dock;
  onDockDrag: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
  teacherOpen: boolean;
  onToggleTeacher: () => void;
  chapters: MenuChoice[];
  chapter: string;
  onChapter: (value: string) => void;
  tools: ToolDefinition[];
  tool: DrawingTool;
  onTool: (tool: DrawingTool) => void;
  colors: Array<{ argb: number; name: string }>;
  color: number;
  onColor: (argb: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  bookmarked: boolean;
  onBookmark: () => void;
  syncing: boolean;
  onSync: () => void;
  onZoomStep: (direction: number) => void;
  zooms: MenuChoice[];
  zoom: string;
  onZoom: (value: string) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  pageLabel: string;
  pdfPage: number;
  pageCount: number;
  onPageInput: (value: string) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

/**
 * Die Werkzeugleiste wie im Swing-Programm: oben waagerecht oder links bzw. rechts senkrecht angedockt. Senkrecht
 * werden die Auswahllisten zu Symbolen mit Aufklappmenü, damit die Leiste schmal bleibt.
 */
export function Toolbar(props: ToolbarProps) {
  const vertical = props.dock !== "top";
  const [pageText, setPageText] = useState(props.pageLabel);
  useEffect(() => setPageText(props.pageLabel), [props.pageLabel]);

  const submitPage = () => {
    if (pageText.trim() && pageText.trim() !== props.pageLabel) {
      props.onPageInput(pageText.trim());
    }
  };

  return (
    <header className={"mx-toolbar mx-toolbar--" + props.dock} role="toolbar" aria-label="Werkzeugleiste">
      <button
        type="button"
        className="mx-grip"
        title="Werkzeugleiste an den oberen, linken oder rechten Rand ziehen"
        onPointerDown={props.onDockDrag}
      >
        <span />
      </button>

      <Group vertical={vertical}>
        {/* Ganz vorn, weil ChatGPT die Leiste in der eingebetteten Ansicht auf dem Handy unten abschneidet. */}
        <ToolButton icon="fullscreen" active={props.fullscreen} onClick={props.onFullscreen}
          title={props.fullscreen ? "Vollbild verlassen" : "Vollbild: das Buch füllt das ganze Fenster"} />
        <ToolButton icon="sidebar" active={props.panelOpen} onClick={props.onTogglePanel}
          title="Seitenleiste: Aufgaben, Inhalt, Lesezeichen, Vokabeln, Fortschritt" />
        {vertical ? (
          <MenuButton icon="contents" title="Kapitel auswählen" choices={props.chapters} value={props.chapter}
            onChoose={props.onChapter} dock={props.dock} />
        ) : (
          <select
            className="mx-chapter"
            aria-label="Kapitel auswählen"
            title="Zu einem Kapitel oder einer Lektion springen"
            value={props.chapter}
            onChange={event => props.onChapter(event.target.value)}
          >
            {props.chapter === "" && <option value="">Kapitel wählen …</option>}
            {props.chapters.map((choice, index) => (
              <option key={index} value={choice.value}>{(choice.indent ? "  " : "") + choice.label}</option>
            ))}
          </select>
        )}
      </Group>

      <Group vertical={vertical}>
        {props.tools.map(item => (
          <ToolButton
            key={item.tool}
            icon={item.icon}
            active={props.tool === item.tool}
            onClick={() => props.onTool(props.tool === item.tool ? null : item.tool)}
            title={item.label + " (Taste " + item.key + "): " + item.description
              + (props.tool === item.tool ? ". Nochmal klicken oder Esc legt das Werkzeug ab." : "")}
          />
        ))}
      </Group>

      <Group vertical={vertical}>
        <span className="mx-colors" role="radiogroup" aria-label="Stiftfarbe">
          {props.colors.map(color => (
            <button
              key={color.argb}
              type="button"
              role="radio"
              aria-checked={props.color === color.argb}
              className={"mx-color" + (props.color === color.argb ? " mx-color--active" : "")}
              style={{ background: "#" + ((color.argb >>> 0) & 0xffffff).toString(16).padStart(6, "0") }}
              title={"Farbe für Stift und Text: " + color.name}
              onClick={() => props.onColor(color.argb)}
            />
          ))}
        </span>
      </Group>

      <Group vertical={vertical}>
        <ToolButton icon="undo" onClick={props.onUndo} title="Rückgängig (Strg+Z)" />
        <ToolButton icon="redo" onClick={props.onRedo} title="Wiederholen (Strg+Y)" />
        <ToolButton icon={props.bookmarked ? "bookmarkFilled" : "bookmark"} active={props.bookmarked}
          onClick={props.onBookmark}
          title={props.bookmarked ? "Lesezeichen dieser Seite entfernen" : "Lesezeichen für diese Seite setzen"} />
        <ToolButton icon="sync" active={props.syncing} onClick={props.onSync}
          title={props.syncing ? "Abgleich mit Hueber läuft …" : "Mit Hueber abgleichen (Antworten und Markierungen)"} />
      </Group>

      <Group vertical={vertical}>
        <ToolButton icon="zoomOut" onClick={() => props.onZoomStep(-1)} title="Verkleinern" />
        <ToolButton icon="zoomIn" onClick={() => props.onZoomStep(1)} title="Vergrößern" />
        {vertical ? (
          <MenuButton icon="pageSize" title="Seitengröße" choices={props.zooms} value={props.zoom}
            onChoose={props.onZoom} dock={props.dock} />
        ) : (
          <select
            className="mx-zoom"
            aria-label="Seitengröße"
            title="Seitengröße; bei „Ganze Seite“ stehen auf breiten Bildschirmen mehrere Seiten nebeneinander"
            value={props.zoom}
            onChange={event => props.onZoom(event.target.value)}
          >
            {props.zooms.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        )}
      </Group>

      <span className="mx-toolbar-spacer" />

      <div className={"mx-pager" + (vertical ? " mx-pager--vertical" : "")} aria-label="Seiten">
        <ToolButton icon={vertical ? "up" : "previous"} onClick={props.onPreviousPage} title="Vorherige Seite (Bild ↑)" />
        <input
          className="mx-page-input"
          aria-label="Buchseite"
          title={"Buchseite " + props.pageLabel + " · PDF-Seite " + props.pdfPage + " von " + props.pageCount
            + " – Buchseite eingeben und Enter drücken"}
          value={pageText}
          onChange={event => setPageText(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter") { submitPage(); } }}
          onBlur={submitPage}
        />
        {!vertical && <span className="mx-muted mx-page-total">von {props.pageCount}</span>}
        <ToolButton icon={vertical ? "down" : "next"} onClick={props.onNextPage} title="Nächste Seite (Bild ↓)" />
      </div>

      <Group vertical={vertical}>
        <ToolButton icon="dialog" active={props.teacherOpen} onClick={props.onToggleTeacher}
          title="Lehrer: Erklärungen, Hinweise und Prüfungen von ChatGPT direkt in Maestro" />
      </Group>
    </header>
  );
}

function Group({ vertical, children }: { vertical: boolean; children: ReactNode }) {
  return <div className={"mx-toolbar-group" + (vertical ? " mx-toolbar-group--vertical" : "")}>{children}</div>;
}

function ToolButton({ icon, title, onClick, active = false }: {
  icon: IconName; title: string; onClick: () => void; active?: boolean;
}) {
  return (
    <button
      type="button"
      className={"mx-tool" + (active ? " mx-tool--active" : "")}
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

/**
 * Symbol mit Aufklappmenü statt einer Auswahlliste, für die senkrechte Werkzeugleiste.
 */
function MenuButton({ icon, title, choices, value, onChoose, dock }: {
  icon: IconName; title: string; choices: MenuChoice[]; value: string; onChoose: (value: string) => void; dock: Dock;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  const container = useRef<HTMLDivElement | null>(null);

  // Das Menü liegt fest über dem Fenster, damit es nicht vom Scrollbereich der Leiste abgeschnitten wird.
  const toggle = () => {
    const rect = container.current?.getBoundingClientRect();
    if (!open && rect) {
      const top = Math.max(8, Math.min(rect.top, window.innerHeight - 320));
      setPosition(dock === "right"
        ? { top, right: window.innerWidth - rect.left + 6 }
        : dock === "left" ? { top, left: rect.right + 6 } : { top: rect.bottom + 6, left: rect.left });
    }
    setOpen(!open);
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: PointerEvent) => {
      if (container.current && !container.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div className="mx-menu-anchor" ref={container}>
      <ToolButton icon={icon} title={title} active={open} onClick={toggle} />
      {open && (
        <div className="mx-menu" role="menu" style={position}>
          {choices.map((choice, index) => (
            <button
              key={index}
              type="button"
              role="menuitemradio"
              aria-checked={choice.value === value}
              className={"mx-menu-item" + (choice.value === value ? " mx-menu-item--active" : "")
                + (choice.indent ? " mx-menu-item--indent" : "")}
              onClick={() => { onChoose(choice.value); setOpen(false); }}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
