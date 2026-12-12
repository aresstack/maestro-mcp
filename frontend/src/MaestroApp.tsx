import { useCallback, useState } from "react";
import { useApp } from "@modelcontextprotocol/ext-apps/react";

type Section = "overview" | "coursebook" | "workbook" | "audio" | "exercises" | "grammar";

const sectionLabels: Record<Section, string> = {
  overview: "Übersicht",
  coursebook: "Kursbuch",
  workbook: "Arbeitsbuch",
  audio: "Audio",
  exercises: "Übungen",
  grammar: "Grammatik"
};

const sections: Section[] = [
  "overview",
  "coursebook",
  "workbook",
  "audio",
  "exercises",
  "grammar"
];

function MaestroApp() {
  const [selectedLesson, setSelectedLesson] = useState(1);
  const [selectedPage, setSelectedPage] = useState(1);
  const [activeSection, setActiveSection] = useState<Section>("overview");
  const [exerciseAnswer, setExerciseAnswer] = useState("");
  const [status, setStatus] = useState("");

  const { app, error } = useApp({
    appInfo: { name: "Maestro", version: "0.1.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.onerror = (appError) => {
        console.error("Maestro MCP App error", appError);
      };
    }
  });

  const buildTeacherMessage = useCallback(
    (instruction: string) =>
      [
        "Maestro-Lernkontext:",
        "Kurs: Spanisch A1 (Demokurs)",
        "Lektion: " + selectedLesson,
        "Bereich: " + sectionLabels[activeSection],
        "Seite: " + selectedPage,
        "",
        instruction,
        "",
        "Übernimm die Rolle meines Spanischlehrers. Erkläre auf Deutsch und verwende einfache spanische Beispiele auf A1-Niveau. Stelle Rückfragen und lasse mich möglichst selbst auf die Lösung kommen."
      ].join("\n"),
    [activeSection, selectedLesson, selectedPage]
  );

  const sendToTeacher = useCallback(
    async (instruction: string) => {
      if (!app) {
        setStatus("Die Verbindung zum Chat-Assistenten ist noch nicht verfügbar.");
        return;
      }

      try {
        const result = await app.sendMessage({
          role: "user",
          content: [{ type: "text", text: buildTeacherMessage(instruction) }]
        });

        setStatus(
          result.isError
            ? "Die Nachricht konnte nicht an ChatGPT übergeben werden."
            : "Dein Lernkontext wurde an ChatGPT übergeben."
        );
      } catch (sendError) {
        console.error("Could not send the learning context to the host", sendError);
        setStatus("Die Nachricht konnte nicht an ChatGPT übergeben werden.");
      }
    },
    [app, buildTeacherMessage]
  );

  const startLesson = useCallback(() => {
    void sendToTeacher("Beginne mit mir den Unterricht in dieser Lektion.");
  }, [sendToTeacher]);

  const askForCorrection = useCallback(() => {
    const answer = exerciseAnswer.trim();
    if (!answer) {
      setStatus("Gib zuerst deine Antwort ein.");
      return;
    }

    void sendToTeacher(
      "Bitte korrigiere meine Antwort zu Aufgabe 1 und erkläre meinen Fehler, falls einer vorliegt: " + answer
    );
  }, [exerciseAnswer, sendToTeacher]);

  const renderSection = () => {
    switch (activeSection) {
      case "coursebook":
        return <PlaceholderPanel title="Kursbuch" description="Hier wird später die ausgewählte Seite aus dem digitalen Kursbuch angezeigt." />;
      case "workbook":
        return <PlaceholderPanel title="Arbeitsbuch" description="Hier erscheinen später die Aufgaben und Seiten aus dem Arbeitsbuch." />;
      case "audio":
        return <AudioPanel onPlay={() => setStatus("Die echte Hueber-Audiowiedergabe wird in einer späteren Ausbaustufe angebunden.")} />;
      case "exercises":
        return (
          <ExercisePanel
            answer={exerciseAnswer}
            onAnswerChange={setExerciseAnswer}
            onSubmit={askForCorrection}
          />
        );
      case "grammar":
        return <GrammarPanel />;
      case "overview":
      default:
        return <OverviewPanel />;
    }
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">M</div>
          <div>
            <p className="eyebrow">PERSONAL AI LANGUAGE TUTOR</p>
            <h1>Maestro</h1>
          </div>
        </div>
        <div className="level-chip">
          <span className="level-dot" />
          ESPAÑOL · A1
        </div>
      </header>

      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">HOLA, ¡BIENVENIDO!</p>
          <h2>Dein Spanischunterricht.<br />Direkt im Chat.</h2>
          <p>
            Wähle eine Lektion und entscheide, womit du dich beschäftigen möchtest.
            ChatGPT begleitet dich als persönlicher Spanischlehrer.
          </p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <span className="welcome-sun" />
          <span className="welcome-exclamation">¡</span>
          <span className="welcome-hola">Hola</span>
        </div>
      </section>

      <section className="lesson-toolbar">
        <div className="selection-group">
          <label htmlFor="lesson-select">Aktuelle Lektion</label>
          <select
            id="lesson-select"
            value={selectedLesson}
            onChange={(event) => {
              setSelectedLesson(Number(event.target.value));
              setSelectedPage(1);
              setStatus("");
            }}
          >
            {Array.from({ length: 7 }, (_, index) => index + 1).map((lesson) => (
              <option key={lesson} value={lesson}>Lektion {lesson}</option>
            ))}
          </select>
          <span className="course-caption">Spanisch A1 · Demokurs</span>
        </div>

        <div className="selection-group page-selection">
          <label htmlFor="page-select">Seite</label>
          <select
            id="page-select"
            value={selectedPage}
            onChange={(event) => setSelectedPage(Number(event.target.value))}
          >
            {[1, 2, 3, 4].map((page) => (
              <option key={page} value={page}>{page}</option>
            ))}
          </select>
        </div>

        <button className="primary-button" onClick={startLesson}>
          Mit ChatGPT üben <span aria-hidden="true">↗</span>
        </button>
      </section>

      <nav className="section-navigation" aria-label="Lernbereiche">
        {sections.map((section) => (
          <button
            key={section}
            className={activeSection === section ? "section-tab active" : "section-tab"}
            onClick={() => {
              setActiveSection(section);
              setStatus("");
            }}
            aria-pressed={activeSection === section}
          >
            {sectionLabels[section]}
          </button>
        ))}
      </nav>

      <section className="workspace">
        <div className="workspace-heading">
          <div>
            <p className="eyebrow">LEKTION {selectedLesson} · SEITE {selectedPage}</p>
            <h3>{sectionLabels[activeSection]}</h3>
          </div>
          <span className="demo-label">DEMO-INHALT</span>
        </div>
        {renderSection()}
      </section>

      <footer className="app-footer">
        <span>Maestro stellt Lernmaterial und Werkzeuge bereit.</span>
        <strong>ChatGPT übernimmt den Unterricht.</strong>
      </footer>

      {status && <div className="status-message" role="status">{status}</div>}
      {error && (
        <div className="connection-message" role="alert">
          Die Verbindung zur Chat-Oberfläche konnte nicht hergestellt werden: {error.message}
        </div>
      )}
    </main>
  );
}

function OverviewPanel() {
  return (
    <div className="overview-grid">
      <article className="feature-card feature-card-wide">
        <div className="feature-icon">📖</div>
        <div>
          <p className="card-kicker">DEIN LERNSTAND</p>
          <h4>Bereit für die nächste Lektion?</h4>
          <p>Nutze die Lernbereiche, um Inhalte anzusehen, Hörübungen zu starten oder dich von ChatGPT abfragen zu lassen.</p>
        </div>
      </article>
      <article className="feature-card">
        <div className="feature-icon">🎧</div>
        <h4>Hören</h4>
        <p>Audios und Hörverständnisübungen werden hier gesammelt.</p>
      </article>
      <article className="feature-card">
        <div className="feature-icon">✍️</div>
        <h4>Üben</h4>
        <p>Bearbeite Aufgaben und lass deine Antworten korrigieren.</p>
      </article>
      <article className="feature-card">
        <div className="feature-icon">💬</div>
        <h4>Fragen stellen</h4>
        <p>ChatGPT erklärt Grammatik und hilft dir bei Unsicherheiten.</p>
      </article>
    </div>
  );
}

function PlaceholderPanel({ title, description }: { title: string; description: string }) {
  return (
    <div className="placeholder-panel">
      <div className="placeholder-icon">📚</div>
      <div>
        <h4>{title} wird vorbereitet</h4>
        <p>{description}</p>
        <span className="coming-soon">KURSANBINDUNG FOLGT</span>
      </div>
    </div>
  );
}

function AudioPanel({ onPlay }: { onPlay: () => void }) {
  return (
    <div className="audio-list">
      {["Audio 1.1 · Diálogo", "Audio 1.2 · Vocabulario", "Audio 1.3 · Comprensión"].map((track) => (
        <div className="audio-track" key={track}>
          <div className="audio-track-icon">♫</div>
          <div className="audio-track-title">
            <strong>{track}</strong>
            <span>Demonstrations-Track · noch nicht angebunden</span>
          </div>
          <button className="secondary-button" onClick={onPlay}>Vorschau</button>
        </div>
      ))}
    </div>
  );
}

function ExercisePanel({
  answer,
  onAnswerChange,
  onSubmit
}: {
  answer: string;
  onAnswerChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="exercise-card">
      <p className="card-kicker">KURZE A1-ÜBUNG</p>
      <h4>Ergänze den Satz:</h4>
      <p className="exercise-sentence">Yo <span className="blank-space">_____</span> de Alemania.</p>
      <label htmlFor="exercise-answer">Deine Antwort</label>
      <input
        id="exercise-answer"
        value={answer}
        onChange={(event) => onAnswerChange(event.target.value)}
        placeholder="Schreibe das passende Wort ..."
      />
      <button className="primary-button" onClick={onSubmit}>
        Von ChatGPT korrigieren lassen <span aria-hidden="true">↗</span>
      </button>
      <p className="helper-text">Deine Antwort und der aktuelle Lernkontext werden an ChatGPT übergeben.</p>
    </div>
  );
}

function GrammarPanel() {
  const topics = [
    { title: "ser und estar", description: "Unterschied zwischen Eigenschaften und Zuständen." },
    { title: "hay", description: "Etwas existiert oder ist vorhanden." },
    { title: "ir + a + Infinitiv", description: "Über Pläne und die nahe Zukunft sprechen." },
    { title: "muy und mucho", description: "Adjektive verstärken oder Mengen ausdrücken." }
  ];

  return (
    <div className="grammar-grid">
      {topics.map((topic) => (
        <article className="grammar-card" key={topic.title}>
          <span className="grammar-symbol">A1</span>
          <h4>{topic.title}</h4>
          <p>{topic.description}</p>
        </article>
      ))}
    </div>
  );
}

export default MaestroApp;
