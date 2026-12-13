import { useEffect, useState } from "react";
import type { AudioTrack } from "../domain/book";
import type { MaestroBookService } from "../infrastructure/MaestroBookService";

interface AudioTracksProps {
  service: MaestroBookService;
  courseId: string;
  lessonNumber: number;
  tracks: AudioTrack[];
}

/** Geladene Hörtexte bleiben für die Sitzung erhalten, damit erneutes Abspielen sofort startet. */
const loaded = new Map<string, string>();
const player = new Audio();
const listeners = new Set<() => void>();
let playingKey = "";

player.addEventListener("ended", () => { playingKey = ""; listeners.forEach(listener => listener()); });
player.addEventListener("pause", () => listeners.forEach(listener => listener()));
player.addEventListener("play", () => listeners.forEach(listener => listener()));

function base64Bytes(data: string): Uint8Array<ArrayBuffer> {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) {
    bytes[index] = text.charCodeAt(index);
  }
  return bytes;
}

/**
 * Die Hörtexte einer Buchseite: Ein Klick lädt den Hörtext abschnittsweise über Maestro und spielt ihn ab,
 * ein weiterer Klick hält ihn an.
 */
export function AudioTracks({ service, courseId, lessonNumber, tracks }: AudioTracksProps) {
  const [, refresh] = useState(0);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});

  useEffect(() => {
    const listener = () => refresh(value => value + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const load = async (track: AudioTrack, key: string): Promise<string> => {
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let offset = 0;
    let total = 1;
    let type = "audio/mpeg";
    while (offset < total) {
      const chunk = await service.audioChunk(courseId, lessonNumber, track.id, offset);
      if (chunk.length === 0) {
        break;
      }
      parts.push(base64Bytes(chunk.data));
      offset += chunk.length;
      total = chunk.totalBytes;
      type = chunk.contentType;
      setProgress(current => ({ ...current, [key]: Math.min(99, Math.round(offset / total * 100)) }));
    }
    const url = URL.createObjectURL(new Blob(parts, { type }));
    loaded.set(key, url);
    return url;
  };

  const toggle = async (track: AudioTrack) => {
    const key = courseId + "/" + lessonNumber + "/" + track.id;
    if (playingKey === key && !player.paused) {
      player.pause();
      return;
    }
    try {
      setFailed(current => ({ ...current, [key]: "" }));
      const url = loaded.get(key) ?? await load(track, key);
      setProgress(current => ({ ...current, [key]: 100 }));
      if (playingKey !== key) {
        player.src = url;
        playingKey = key;
      }
      await player.play();
    } catch (error: unknown) {
      setFailed(current => ({ ...current, [key]: error instanceof Error ? error.message : String(error) }));
    }
  };

  return (
    <div className="mx-audio" onPointerDown={event => event.stopPropagation()}>
      {[...tracks].sort((a, b) => a.title.localeCompare(b.title, "de", { numeric: true })).map(track => {
        const key = courseId + "/" + lessonNumber + "/" + track.id;
        const playing = playingKey === key && !player.paused;
        const percent = progress[key];
        const busy = percent !== undefined && percent < 100;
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
            <span aria-hidden="true">{busy ? percent + " %" : playing ? "❚❚" : "▶"}</span>
            {" " + track.title}
          </button>
        );
      })}
    </div>
  );
}
