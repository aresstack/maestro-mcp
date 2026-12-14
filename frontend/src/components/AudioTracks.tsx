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
 * Die Hörtexte einer Buchseite, an der Stelle der Übung wie im Hueber-Reader: Ein Klick spielt den Hörtext von
 * einer signierten Adresse des Maestro-Servers ab, ein weiterer Klick hält ihn an. ChatGPT erlaubt Audio nur von
 * freigegebenen https-Adressen, nicht aus dem Speicher.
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

  const button = (track: AudioTrack, pinned: boolean) => {
    const key = courseId + "/" + lessonNumber + "/" + track.id;
    const playing = playingKey === key && !player.paused;
    const busy = loading === key;
    return (
      <button
        key={track.id}
        type="button"
        className={"mx-audio-track" + (pinned ? " mx-audio-track--pinned" : "")
          + (playing ? " mx-audio-track--playing" : "") + (failed[key] ? " mx-audio-track--failed" : "")}
        style={pinned ? { left: track.pageX! * 100 + "%", top: track.pageY! * 100 + "%" } : undefined}
        title={failed[key] ? "Hörtext nicht abspielbar: " + failed[key]
          : (playing ? "Anhalten: " : "Abspielen: ") + track.title}
        disabled={busy}
        onPointerDown={event => event.stopPropagation()}
        onClick={() => { void toggle(track); }}
      >
        <span aria-hidden="true">{busy ? "…" : playing ? "❚❚" : "▶"}</span>
        {/* Am Knopf die Nummer wie im Buch („▶ 5“), sonst der ganze Titel. */}
        {" " + (pinned ? track.title.replace(/^Track\s*/i, "") : track.title)}
      </button>
    );
  };

  const sorted = [...tracks].sort((a, b) => a.title.localeCompare(b.title, "de", { numeric: true }));
  const pinned = sorted.filter(track => track.pageX !== undefined && track.pageY !== undefined);
  const loose = sorted.filter(track => track.pageX === undefined || track.pageY === undefined);
  return (
    <>
      {/* Wie im Hueber-Reader: der Knopf sitzt an der Übung, zu der der Hörtext gehört. */}
      {pinned.map(track => button(track, true))}
      {loose.length > 0 && <div className="mx-audio">{loose.map(track => button(track, false))}</div>}
    </>
  );
}
