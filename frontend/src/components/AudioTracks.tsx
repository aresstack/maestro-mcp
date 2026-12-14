import { useEffect, useState } from "react";
import type { AudioTrack } from "../domain/book";
import type { MaestroBookService } from "../infrastructure/MaestroBookService";

interface AudioTracksProps {
  service: MaestroBookService;
  courseId: string;
  lessonNumber: number;
  tracks: AudioTrack[];
}

/** Signierte Adressen gelten einige Stunden; innerhalb der Sitzung startet erneutes Abspielen damit sofort. */
const urls = new Map<string, string>();
const player = new Audio();
const listeners = new Set<() => void>();
let playingKey = "";

player.preload = "auto";
player.addEventListener("ended", () => { playingKey = ""; listeners.forEach(listener => listener()); });
player.addEventListener("pause", () => listeners.forEach(listener => listener()));
player.addEventListener("play", () => listeners.forEach(listener => listener()));
player.addEventListener("waiting", () => listeners.forEach(listener => listener()));
player.addEventListener("playing", () => listeners.forEach(listener => listener()));

/**
 * Die Hörtexte einer Buchseite: Ein Klick spielt den Hörtext von einer signierten Adresse des Maestro-Servers ab,
 * ein weiterer Klick hält ihn an. ChatGPT erlaubt Audio nur von freigegebenen https-Adressen, nicht aus dem Speicher.
 */
export function AudioTracks({ service, courseId, lessonNumber, tracks }: AudioTracksProps) {
  const [, refresh] = useState(0);
  const [loading, setLoading] = useState("");
  const [failed, setFailed] = useState<Record<string, string>>({});

  useEffect(() => {
    const listener = () => refresh(value => value + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const toggle = async (track: AudioTrack) => {
    const key = courseId + "/" + lessonNumber + "/" + track.id;
    if (playingKey === key && !player.paused) {
      player.pause();
      return;
    }
    try {
      setFailed(current => ({ ...current, [key]: "" }));
      setLoading(key);
      if (playingKey !== key) {
        let url = urls.get(key);
        if (!url) {
          url = (await service.audioUrl(courseId, lessonNumber, track.id)).url;
          urls.set(key, url);
        }
        player.src = url;
        playingKey = key;
      }
      await player.play();
    } catch (error: unknown) {
      // Eine abgelaufene Adresse beim nächsten Versuch neu holen.
      urls.delete(key);
      playingKey = "";
      setFailed(current => ({ ...current, [key]: error instanceof Error ? error.message : String(error) }));
    } finally {
      setLoading("");
    }
  };

  return (
    <div className="mx-audio" onPointerDown={event => event.stopPropagation()}>
      {[...tracks].sort((a, b) => a.title.localeCompare(b.title, "de", { numeric: true })).map(track => {
        const key = courseId + "/" + lessonNumber + "/" + track.id;
        const playing = playingKey === key && !player.paused;
        const busy = loading === key;
        return (
          <button
            key={track.id}
            type="button"
            className={"mx-audio-track" + (playing ? " mx-audio-track--playing" : "")
              + (failed[key] ? " mx-audio-track--failed" : "")}
            title={failed[key] ? "Hörtext nicht abspielbar: " + failed[key] : playing ? "Anhalten" : "Hörtext abspielen"}
            disabled={busy}
            onClick={() => { void toggle(track); }}
          >
            <span aria-hidden="true">{busy ? "…" : playing ? "❚❚" : "▶"}</span>
            {" " + track.title}
          </button>
        );
      })}
    </div>
  );
}
