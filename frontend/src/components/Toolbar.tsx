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
  /** Wenig Platz (Handy, Tablet hochkant): alles in einer Zeile, Werkzeuge und Selteneres in Aufklappmenüs. */
  compact: boolean;
  onDockDrag: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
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

  const pager = (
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
      {!vertical && !props.compact && <span className="mx-muted mx-page-total">von {props.pageCount}</span>}
      <ToolButton icon={vertical ? "down" : "next"} onClick={props.onNextPage} title="Nächste Seite (Bild ↓)" />
    </div>
  );

  if (props.compact) {
    const current = props.tools.find(item => item.tool === props.tool);
    return (
      <header className="mx-toolbar mx-toolbar--top mx-toolbar--compact" role="toolbar" aria-label="Werkzeugleiste">
        <ToolButton icon="sidebar" active={props.panelOpen} onClick={props.onTogglePanel}
          title="Seitenleiste: Aufgaben, Lehrer, Inhalt, Lesezeichen, Vokabeln, Fortschritt" />
        <ToolButton icon="fullscreen" active={props.fullscreen} onClick={props.onFullscreen}
          title={props.fullscreen ? "Vollbild verlassen" : "Vollbild: das Buch füllt das ganze Fenster"} />
        <MenuButton icon="contents" title="Kapitel auswählen" choices={props.chapters} value={props.chapter}
          onChoose={props.onChapter} dock="top" />
        <Popover icon={current ? current.icon : "pen"} title="Werkzeug und Farbe" active={current !== undefined}>
          {close => (
            <>
              {props.tools.map(item => (
                <button key={item.tool} type="button"
                  className={"mx-menu-item" + (props.tool === item.tool ? " mx-menu-item--active" : "")}
                  onClick={() => { props.onTool(props.tool === item.tool ? null : item.tool); close(); }}>
                  <Icon name={item.icon} size={16} /> {item.label}
                </button>
              ))}
              {props.tool !== null && (
                <button type="button" className="mx-menu-item" onClick={() => { props.onTool(null); close(); }}>
                  <Icon name="hand" size={16} /> Werkzeug ablegen
                </button>
              )}
              <div className="mx-menu-colors">{colorButtons(props)}</div>
            </>
          )}
        </Popover>
        <ToolButton icon="undo" onClick={props.onUndo} title="Rückgängig (Strg+Z)" />
        <ToolButton icon="redo" onClick={props.onRedo} title="Wiederholen (Strg+Y)" />
        <Popover icon="more" title="Weitere Funktionen">
          {close => (
            <>
              <button type="button" className="mx-menu-item" onClick={() => { props.onBookmark(); close(); }}>
                <Icon name={props.bookmarked ? "bookmarkFilled" : "bookmark"} size={16} />
                {props.bookmarked ? " Lesezeichen entfernen" : " Lesezeichen setzen"}
              </button>
              <button type="button" className="mx-menu-item" onClick={() => { props.onSync(); close(); }}>
                <Icon name="sync" size={16} /> {props.syncing ? "Abgleich mit Hueber läuft …" : "Mit Hueber abgleichen"}
              </button>
              <button type="button" className="mx-menu-item" onClick={() => props.onZoomStep(1)}>
                <Icon name="zoomIn" size={16} /> Vergrößern
              </button>
              <button type="button" className="mx-menu-item" onClick={() => props.onZoomStep(-1)}>
                <Icon name="zoomOut" size={16} /> Verkleinern
              </button>
              {props.zooms.map(choice => (
                <button key={choice.value} type="button"
                  className={"mx-menu-item mx-menu-item--indent"
                    + (choice.value === props.zoom ? " mx-menu-item--active" : "")}
                  onClick={() => { props.onZoom(choice.value); close(); }}>
                  {choice.label}
                </button>
              ))}
            </>
          )}
        </Popover>
        <span className="mx-toolbar-spacer" />
        {pager}
      </header>
    );
  }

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
        <ToolButton icon="sidebar" active={props.panelOpen} onClick={props.onTogglePanel}
          title="Seitenleiste: Aufgaben, Lehrer, Inhalt, Lesezeichen, Vokabeln, Fortschritt" />
        <ToolButton icon="fullscreen" active={props.fullscreen} onClick={props.onFullscreen}
          title={props.fullscreen ? "Vollbild verlassen" : "Vollbild: das Buch füllt das ganze Fenster"} />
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
        {colorButtons(props)}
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

      {pager}

    </header>
  );
}

function colorButtons(props: ToolbarProps) {
  return (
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
  );
}

/**
 * Symbol, das ein kleines Menü unter sich aufklappt; für die kompakte Werkzeugleiste.
 */
function Popover({ icon, title, active = false, children }: {
  icon: IconName; title: string; active?: boolean; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  const container = useRef<HTMLDivElement | null>(null);

  const toggle = () => {
    const rect = container.current?.getBoundingClientRect();
    if (!open && rect) {
      // In der rechten Hälfte rechtsbündig aufklappen, damit das Menü im Fenster bleibt.
      setPosition(rect.left > window.innerWidth / 2
        ? { top: rect.bottom + 6, right: Math.max(6, window.innerWidth - rect.right) }
        : { top: rect.bottom + 6, left: rect.left });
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
      <ToolButton icon={icon} title={title} active={open || active} onClick={toggle} />
      {open && (
        <div className="mx-menu" role="menu" style={position}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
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
