import { useEffect, useRef, useState } from "react";
import type { MaestroTeacher } from "../application/MaestroTeacher";
import type { AudioTranscript } from "../domain/book";
import type { MaestroBookService } from "../infrastructure/MaestroBookService";
import { closeAudioPlayback, seekAudio, toggleAudioPlayback, useAudioPlayback } from "./AudioTracks";

interface AudioTranscriptBarProps {
  service: MaestroBookService;
  teacher: MaestroTeacher | null;
}

/** Abschriften ändern sich nicht; einmal geladen reicht für die Sitzung. */
const transcripts = new Map<string, AudioTranscript>();

/**
 * Leiste für den geladenen Hörtext: Wiedergabe, Zeit und auf Wunsch die Abschrift, in der der gerade gesprochene
 * Abschnitt hervorgehoben ist. Die Abschrift ist zunächst verborgen, damit das Hörverstehen geübt wird. Der
 * KI-Lehrer erfährt Hörtext, Position und den laufenden Abschnitt über den Modellkontext.
 */
export function AudioTranscriptBar({ service, teacher }: AudioTranscriptBarProps) {
  const { nowPlaying, playing, currentMillis, durationMillis } = useAudioPlayback(true);
  const [transcript, setTranscript] = useState<AudioTranscript | null>(null);
  const [showText, setShowText] = useState(false);
  const activeRef = useRef<HTMLSpanElement | null>(null);
  const key = nowPlaying?.key ?? "";

  useEffect(() => {
    if (!nowPlaying) {
      setTranscript(null);
      return;
    }
    const cached = transcripts.get(nowPlaying.key);
    if (cached) {
      setTranscript(cached);
      return;
    }
    setTranscript(null);
    let current = true;
    service.audioTranscript(nowPlaying.courseId, nowPlaying.lessonNumber, nowPlaying.track.id)
      .then(loaded => {
        transcripts.set(nowPlaying.key, loaded);
        if (current) {
          setTranscript(loaded);
        }
      })
      .catch(error => console.error("Abschrift nicht geladen", error));
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, service]);

  const segments = transcript?.segments ?? [];
  const active = segments.findIndex(segment => currentMillis >= segment.startMillis && currentMillis < segment.endMillis);

  // Den Lehrer nur bei Abschnittswechsel, Start und Pause informieren, nicht bei jedem Zeitschritt.
  useEffect(() => {
    if (!teacher) {
      return;
    }
    if (!nowPlaying) {
      teacher.setAudioContext(null).catch(error => console.error("Hörstand nicht übertragen", error));
      return;
    }
    const segment = active >= 0 ? segments[active] : null;
    const lines = [
      "Hörtext „" + nowPlaying.track.title + "“ (PDF-Seite " + nowPlaying.pdfPageNumber + ") ist "
        + (playing ? "in Wiedergabe" : "angehalten") + " bei " + clock(currentMillis)
        + (durationMillis > 0 ? " von " + clock(durationMillis) : "") + "."
    ];
    if (segment) {
      lines.push("Gerade gesprochen (" + clock(segment.startMillis) + "–" + clock(segment.endMillis)
        + ", maschinelle Abschrift): „" + segment.text + "“");
    }
    lines.push(transcript?.available
      ? "Die ganze Abschrift mit Zeitmarken liefert maestro_audio_transcript (courseId=" + nowPlaying.courseId
        + ", pdfPageNumber=" + nowPlaying.pdfPageNumber + ", track=" + nowPlaying.track.title + ")."
      : "Für diesen Hörtext gibt es noch keine Abschrift.");
    teacher.setAudioContext(lines).catch(error => console.error("Hörstand nicht übertragen", error));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacher, key, playing, active, transcript]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, showText]);

  if (!nowPlaying) {
    return null;
  }
  return (
    <div className="mx-listen" onPointerDown={event => event.stopPropagation()}>
      <div className="mx-listen__bar">
        <button type="button" className="mx-listen__play" title={playing ? "Anhalten" : "Abspielen"}
          onClick={toggleAudioPlayback}>{playing ? "❚❚" : "▶"}</button>
        <span className="mx-listen__title">{nowPlaying.track.title}</span>
        <span className="mx-listen__time">
          {clock(currentMillis)}{durationMillis > 0 ? " / " + clock(durationMillis) : ""}
        </span>
        <button type="button" className="mx-listen__toggle" aria-pressed={showText}
          disabled={!transcript?.available}
          title={transcript === null ? "Abschrift wird geladen …"
            : transcript.available ? "Maschinelle Abschrift (kann Fehler enthalten)" : "Noch keine Abschrift"}
          onClick={() => setShowText(value => !value)}>
          {showText ? "Text ausblenden" : "Text anzeigen"}
        </button>
        <button type="button" className="mx-listen__close" title="Schließen" onClick={closeAudioPlayback}>✕</button>
      </div>
      {showText && transcript?.available && (
        <div className="mx-listen__text">
          {segments.map((segment, index) => (
            <span key={index} ref={index === active ? activeRef : undefined}
              className={"mx-listen__segment" + (index === active ? " mx-listen__segment--active" : "")}
              title={clock(segment.startMillis)}
              onClick={() => seekAudio(segment.startMillis)}>
              {segment.text + " "}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function clock(millis: number): string {
  const seconds = Math.floor(millis / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
