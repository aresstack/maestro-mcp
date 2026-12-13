import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { PageExercise, TeacherMessage, TeachingAction } from "../domain/book";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

export interface TeachingButton {
  action: TeachingAction;
  icon: IconName;
  label: string;
  description: string;
}

interface TeacherPanelProps {
  exercise: PageExercise | null;
  pageLabel: string;
  exerciseActions: TeachingButton[];
  pageActions: TeachingButton[];
  messages: TeacherMessage[];
  waiting: boolean;
  status: string;
  onAction: (action: TeachingAction, withExercise: boolean) => void;
  onQuestion: (question: string) => void;
}

/**
 * Der Lehrer in Maestro: Unterrichtswünsche, Verlauf und eigene Fragen. ChatGPT arbeitet im Hintergrund und
 * schreibt seine Antworten hierher.
 */
export function TeacherPanel(props: TeacherPanelProps) {
  const [question, setQuestion] = useState("");
  const end = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [props.messages.length, props.waiting]);

  const send = () => {
    if (question.trim()) {
      props.onQuestion(question.trim());
      setQuestion("");
    }
  };

  return (
    <aside className="mx-teacher-panel" aria-label="Lehrer">
      <div className="mx-teacher-head">
        <span className="mx-teacher-label">
          {props.exercise ? "Aufgabe " + props.exercise.number + " · Buchseite " + props.pageLabel : "Buchseite " + props.pageLabel}
        </span>
        {props.exercise && <span className="mx-teacher-title">{props.exercise.heading}</span>}
        <div className="mx-teacher-actions">
          {props.exercise
            ? props.exerciseActions.map(item => (
                <button key={item.action} type="button" className="mx-chip-button" title={item.description}
                  disabled={props.waiting} onClick={() => props.onAction(item.action, true)}>
                  <Icon name={item.icon} size={15} /> {item.label}
                </button>
              ))
            : <span className="mx-muted">Klick in eine Lücke oder wähle eine Aufgabe, dann hilft dir der Lehrer dabei.</span>}
        </div>
        <div className="mx-teacher-actions">
          {props.pageActions.map(item => (
            <button key={item.action} type="button" className="mx-chip-button mx-chip-button--quiet"
              title={item.description} disabled={props.waiting} onClick={() => props.onAction(item.action, false)}>
              <Icon name={item.icon} size={15} /> {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-conversation" aria-live="polite">
        {props.messages.length === 0 && !props.waiting && (
          <p className="mx-muted">Hier erscheinen die Erklärungen, Hinweise und Prüfungen deines Lehrers.</p>
        )}
        {props.messages.map((message, index) => (
          <div key={index} className={"mx-message-bubble mx-message-bubble--" + message.role.toLowerCase()}>
            {message.role === "TEACHER" ? <Markdown text={message.text} /> : message.text}
          </div>
        ))}
        {props.waiting && (
          <div className="mx-message-bubble mx-message-bubble--teacher mx-thinking">
            <span /><span /><span /> Der Lehrer denkt nach …
          </div>
        )}
        <div ref={end} />
      </div>

      <div className="mx-ask">
        <textarea
          rows={2}
          value={question}
          placeholder={"Frag deinen Lehrer … (Enter sendet)"}
          onChange={event => setQuestion(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <button type="button" className="mx-tool" title="Frage senden" disabled={!question.trim()} onClick={send}>
          <Icon name="send" />
        </button>
      </div>
      {props.status && <p className="mx-status mx-status--panel" role="status">{props.status}</p>}
    </aside>
  );
}

/**
 * Einfaches Markdown für die Antworten des Lehrers: Absätze, Listen, Überschriften, **fett**, *kursiv*, `Code`.
 * Es wird nichts als HTML eingefügt, sondern alles als React-Elemente aufgebaut.
 */
function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push(<p key={blocks.length}>{inline(paragraph.join(" "))}</p>);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((item, index) => <li key={index}>{inline(item)}</li>);
      blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
      list = null;
    }
  };

  lines.forEach(line => {
    const trimmed = line.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    const heading = /^#{1,4}\s+(.*)$/.exec(trimmed);
    if (!trimmed) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      blocks.push(<h5 key={blocks.length}>{inline(heading[1])}</h5>);
    } else if (bullet || numbered) {
      flushParagraph();
      const ordered = !bullet;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
    } else {
      flushList();
      paragraph.push(trimmed);
    }
  });
  flushParagraph();
  flushList();
  return <>{blocks}</>;
}

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith("**")) {
      parts.push(<strong key={parts.length}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      parts.push(<code key={parts.length}>{token.slice(1, -1)}</code>);
    } else {
      parts.push(<em key={parts.length}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}
