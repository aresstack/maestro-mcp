/**
 * Liniensymbole im Stil der Swing-Werkzeugleiste (24er-Raster, runde Linienenden).
 */
export type IconName =
  | "sidebar" | "hand" | "pen" | "marker" | "text" | "comment" | "cover" | "eraser"
  | "undo" | "redo" | "bookmark" | "bookmarkFilled" | "zoomIn" | "zoomOut" | "fullscreen"
  | "previous" | "next" | "check" | "hint" | "explain" | "solution" | "example" | "quiz"
  | "dialog" | "grammar" | "compass" | "list" | "contents" | "cards" | "chart" | "close"
  | "pageSize" | "up" | "down" | "send" | "sync" | "more" | "table" | "settings" | "repeat" | "plus";

const PATHS: Record<IconName, string> = {
  sidebar: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M9 4v16",
  hand: "M8 13V6.5a1.5 1.5 0 0 1 3 0V12 M11 11V5a1.5 1.5 0 0 1 3 0v6 M14 11V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.5a5 5 0 0 1-4-2l-2.8-3.8a1.5 1.5 0 0 1 2.3-1.9L8 14",
  pen: "M4 20l1-5L16 4l4 4L9 19l-5 1z M14 6l4 4",
  marker: "M5 19l1-4 9-9 3 3-9 9-4 1z M13 8l3 3 M3 21h8",
  text: "M3 8h8 M7 8v11 M12 5h9 M16.5 5v14",
  comment: "M4 4h16v12H9l-4 4v-4H4z M8 8h8 M8 12h6",
  cover: "M2 13c2.5-4 6-6 10-6s7.5 2 10 6c-2.5 4-6 6-10 6s-7.5-2-10-6z M9 13a3 3 0 1 0 6 0a3 3 0 0 0-6 0 M4 3l16 18",
  eraser: "M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7",
  undo: "M8 5L4 9l4 4 M4 9h9a6 6 0 0 1 0 12h-2",
  redo: "M16 5l4 4-4 4 M20 9h-9a6 6 0 0 0 0 12h2",
  bookmark: "M6 3h12v18l-6-5-6 5z",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  sync: "M20 12a8 8 0 0 1-13.7 5.7 M4 12a8 8 0 0 1 13.7-5.7 M18 2.5V7h-4.5 M6 21.5V17h4.5",
  bookmarkFilled: "M6 3h12v18l-6-5-6 5z",
  zoomIn: "M9.5 3a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13z M14.5 14.5L21 21 M6.5 9.5h6 M9.5 6.5v6",
  zoomOut: "M9.5 3a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13z M14.5 14.5L21 21 M6.5 9.5h6",
  fullscreen: "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6",
  previous: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  check: "M4 12l5 5L20 6",
  hint: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  explain: "M4 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4z M20 5h-7 M20 5v13h-7",
  solution: "M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8z",
  example: "M4 7h10 M4 12h16 M4 17h7 M17 4l3 3-3 3",
  quiz: "M9 9a3 3 0 1 1 4.5 2.6c-.9.5-1.5 1.2-1.5 2.2V15 M12 19h.01 M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20z",
  dialog: "M3 5h12v8H8l-4 3v-3H3z M15 9h6v8h-1v3l-4-3h-5v-4",
  grammar: "M5 4h11l3 3v13H5z M9 9h6 M9 13h6 M9 17h4",
  compass: "M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20z M15.5 8.5l-2 5-5 2 2-5z",
  list: "M9 6h11 M9 12h11 M9 18h11 M4 6h1 M4 12h1 M4 18h1",
  contents: "M4 6h1 M8 6h12 M4 10h1 M11 10h9 M4 14h1 M8 14h12 M4 18h1 M11 18h9",
  cards: "M7 4h12v14H7z M4 7v13h12",
  table: "M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14",
  settings: "M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  repeat: "M17 2l3 3-3 3 M4 11V9a4 4 0 0 1 4-4h12 M7 22l-3-3 3-3 M20 13v2a4 4 0 0 1-4 4H4",
  plus: "M12 5v14 M5 12h14",
  chart: "M4 20V10 M10 20V4 M16 20v-7 M21 20H3",
  close: "M6 6l12 12 M18 6L6 18",
  pageSize: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M3 9l-1.5 3L3 15 M21 9l1.5 3L21 15",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  send: "M4 12l16-8-6 16-3-7z M11 13l9-9"
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="mx-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "bookmarkFilled" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
