import { useEffect, useRef } from "react";
import type { RefObject } from "react";

interface TouchGestureOptions {
  /** Der scrollbare Buchbetrachter. */
  viewer: RefObject<HTMLElement | null>;
  /** Die Seitenleiste, falls offen; ein Wisch nach links darauf schließt sie. */
  panel: RefObject<HTMLElement | null>;
  /** Neue Seitenbreite in CSS-Pixeln; focusX/focusY ist der Punkt zwischen den Fingern im Betrachter. */
  onPinch: (startWidth: number, scale: number, focusX: number, focusY: number) => void;
  currentWidth: () => number;
  /** Wischen ist aus, solange ein Zeichenwerkzeug aktiv ist; dann zeichnet ein Finger. */
  swipeEnabled: () => boolean;
  onOpenPanel: () => void;
  onClosePanel: () => void;
  /** Doppeltippen auf das Buch; y ist die Höhe der angetippten Stelle im Betrachter. */
  onDoubleTap: (y: number) => void;
  /** Neu anbinden, sobald Betrachter oder Seitenleiste erscheinen. */
  attachKey: unknown;
}

/** So weit vom linken Rand muss ein Wisch beginnen, um die Seitenleiste zu öffnen. */
const EDGE = 36;
/** Mindestweg eines Wischs in Pixeln. */
const SWIPE = 70;
/** Zwei Tipps gelten als Doppeltippen, wenn sie so schnell und so nah beieinander kommen. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 30;

/**
 * Touch-Gesten für Handy und Tablet: zwei Finger zoomen das Buch um den Punkt zwischen den Fingern, Doppeltippen
 * passt die Seite in die Breite ein, ein Wisch vom linken Rand öffnet die Seitenleiste, ein Wisch nach links auf ihr
 * schließt sie. Ein Finger scrollt wie gewohnt.
 */
export function useTouchGestures(options: TouchGestureOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const viewer = options.viewer.current;
    const panel = options.panel.current;
    const fingers = new Map<number, { x: number; y: number }>();
    let pinch: { startDistance: number; startWidth: number } | null = null;

    const spread = () => {
      const [a, b] = [...fingers.values()];
      return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !viewer) {
        return;
      }
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size === 2) {
        // Der Betrachter übernimmt beide Finger: Beim Zoomen ersetzt React die Seiten darunter, und Ereignisse
        // eines entfernten Elements kämen sonst nirgends mehr an.
        for (const id of fingers.keys()) {
          try {
            viewer.setPointerCapture(id);
          } catch {
            // Der Finger ist schon wieder weg.
          }
        }
        pinch = { startDistance: spread().distance, startWidth: latest.current.currentWidth() };
      }
    };

    const onMove = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId) || !viewer) {
        return;
      }
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch && fingers.size === 2) {
        const now = spread();
        const rect = viewer.getBoundingClientRect();
        latest.current.onPinch(pinch.startWidth, now.distance / pinch.startDistance, now.x - rect.left,
          now.y - rect.top);
      }
    };

    const onUp = (event: PointerEvent) => {
      fingers.delete(event.pointerId);
      if (fingers.size < 2) {
        pinch = null;
      }
    };

    // Waagerechtes Wischen erkennt der Browser als Schwenken und bricht die Zeigerereignisse ab; deshalb laufen
    // die Wischgesten über Touch-Ereignisse, die bis zum Loslassen ankommen.
    let edgeStart: { x: number; y: number } | null = null;
    let tapStart: { x: number; y: number; time: number } | null = null;
    let lastTap: { x: number; y: number; time: number } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      // Der Stift schreibt und zeichnet; Doppeltippen und Wischen gehören den Fingern.
      if ([...event.touches].some(touch => (touch as Touch & { touchType?: string }).touchType === "stylus")) {
        tapStart = null;
        edgeStart = null;
        return;
      }
      // Lücken, Ankreuzfelder und Knöpfe behalten ihr eigenes Tippverhalten.
      const interactive = (event.target as Element | null)?.closest("input, textarea, button, select, a");
      tapStart = event.touches.length === 1 && !interactive
        ? { x: event.touches[0].clientX, y: event.touches[0].clientY, time: Date.now() } : null;
      if (event.touches.length === 2) {
        // Verhindert, dass ChatGPT die ganze Seite zoomt.
        event.preventDefault();
      }
      if (event.touches.length === 1 && viewer) {
        const touch = event.touches[0];
        edgeStart = touch.clientX - viewer.getBoundingClientRect().left < EDGE
          ? { x: touch.clientX, y: touch.clientY } : null;
      } else {
        edgeStart = null;
      }
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (tapStart && event.touches.length === 0 && event.changedTouches.length === 1 && viewer) {
        const touch = event.changedTouches[0];
        const now = Date.now();
        if (Math.hypot(touch.clientX - tapStart.x, touch.clientY - tapStart.y) < 10
          && now - tapStart.time < DOUBLE_TAP_MS) {
          if (lastTap && now - lastTap.time < DOUBLE_TAP_MS
            && Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < DOUBLE_TAP_DISTANCE
            && latest.current.swipeEnabled()) {
            const rect = viewer.getBoundingClientRect();
            latest.current.onDoubleTap(touch.clientY - rect.top);
            lastTap = null;
          } else {
            lastTap = { x: touch.clientX, y: touch.clientY, time: now };
          }
        } else {
          lastTap = null;
        }
        tapStart = null;
      }
      if (!edgeStart || event.touches.length > 0 || event.changedTouches.length !== 1) {
        return;
      }
      const dx = event.changedTouches[0].clientX - edgeStart.x;
      const dy = event.changedTouches[0].clientY - edgeStart.y;
      if (dx > SWIPE && Math.abs(dy) < dx / 2 && latest.current.swipeEnabled()) {
        latest.current.onOpenPanel();
      }
      edgeStart = null;
    };

    let panelStart: { x: number; y: number } | null = null;
    const onPanelStart = (event: TouchEvent) => {
      panelStart = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    };
    const onPanelEnd = (event: TouchEvent) => {
      if (!panelStart || event.changedTouches.length !== 1) {
        return;
      }
      const dx = event.changedTouches[0].clientX - panelStart.x;
      const dy = event.changedTouches[0].clientY - panelStart.y;
      if (dx < -SWIPE && Math.abs(dy) < -dx / 2) {
        latest.current.onClosePanel();
      }
      panelStart = null;
    };

    viewer?.addEventListener("pointerdown", onDown);
    viewer?.addEventListener("pointermove", onMove);
    viewer?.addEventListener("pointerup", onUp);
    viewer?.addEventListener("pointercancel", onUp);
    viewer?.addEventListener("touchstart", onTouchStart, { passive: false });
    viewer?.addEventListener("touchend", onTouchEnd);
    panel?.addEventListener("touchstart", onPanelStart, { passive: true });
    panel?.addEventListener("touchend", onPanelEnd);
    return () => {
      viewer?.removeEventListener("pointerdown", onDown);
      viewer?.removeEventListener("pointermove", onMove);
      viewer?.removeEventListener("pointerup", onUp);
      viewer?.removeEventListener("pointercancel", onUp);
      viewer?.removeEventListener("touchstart", onTouchStart);
      viewer?.removeEventListener("touchend", onTouchEnd);
      panel?.removeEventListener("touchstart", onPanelStart);
      panel?.removeEventListener("touchend", onPanelEnd);
    };
  }, [options.viewer, options.panel, options.attachKey]);
}
