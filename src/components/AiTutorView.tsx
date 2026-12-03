import React, { useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, User } from "lucide-react";
import { api } from "../services/api";
import type {
  CourseOut,
  StudentDetail,
  TutorAskResponse,
  TutorMessageOut,
} from "../types/api";

interface AiTutorViewProps {
  student: StudentDetail;
  courses: CourseOut[];
  initialModuleId: number | null;
  onTutorInteraction: (res: TutorAskResponse) => void;
}

const DEFAULT_SUGGESTIONS = [
  "What should I study next based on my progress?",
  "Help me prepare for the module quiz",
  "Show a concrete FastAPI + SQLAlchemy implementation pattern",
];

export const AiTutorView: React.FC<AiTutorViewProps> = ({
  student,
  courses,
  initialModuleId,
  onTutorInteraction,
}) => {
  const allModules = courses.flatMap((c) => c.modules);
  const [moduleId, setModuleId] = useState<number | null>(initialModuleId);
  const [messages, setMessages] = useState<TutorMessageOut[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [question, setQuestion] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialModuleId !== null) {
      setModuleId(initialModuleId);
    }
  }, [initialModuleId]);

  useEffect(() => {
    let cancelled = false;
    setLoadingHistory(true);
    api
      .getTutorHistory(student.id)
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load tutor history.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [student.id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setError(null);
    setSending(true);
    try {
      const res = await api.askTutor({
        student_id: student.id,
        module_id: moduleId,
        question: trimmed,
      });
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
      setSuggestions(res.suggestions);
      setQuestion("");
      onTutorInteraction(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI Tutor request failed.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(question);
  };

  return (
    <div className="card card-pad stack-md" style={{ minHeight: 560 }}>
      <div className="row-between">
        <div>
          <h2 className="card-title" style={{ fontSize: "1.18rem" }}>
            <Bot size={20} color="#c084fc" />
            AI-Powered Context-Grounded Tutor
          </h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            Reads {student.full_name}'s live SQLite progress ({student.completed_modules}/
            {student.total_modules} modules), quiz history, and active lesson content.
          </p>
        </div>

        <div className="row-gap">
          <label htmlFor="tutor-module-select" className="muted">
            Focus Module:
          </label>
          <select
            id="tutor-module-select"
            className="select"
            style={{ width: "auto", minWidth: 220 }}
            value={moduleId ?? ""}
            onChange={(e) => setModuleId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">General Platform Guidance</option>
            {allModules.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.code} — {mod.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {/* Conversation History */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          minHeight: 310,
          maxHeight: 430,
          overflowY: "auto",
          background: "rgba(7, 11, 24, 0.72)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 14,
          padding: 14,
        }}
        className="stack-md"
      >
        {loadingHistory ? (
          <div className="muted">Loading persisted tutor session from SQLite...</div>
        ) : messages.length === 0 ? (
          <div
            style={{
              padding: 18,
              borderRadius: 12,
              background: "rgba(168, 85, 247, 0.1)",
              border: "1px solid rgba(168, 85, 247, 0.25)",
            }}
            className="stack-sm"
          >
            <div className="row-gap" style={{ color: "#e9d5ff", fontWeight: 600 }}>
              <Sparkles size={16} />
              Welcome to NexusAI Tutor, {student.full_name}!
            </div>
            <div className="muted">
              Ask about any course concept, request code patterns for Three.js / FastAPI / SQLAlchemy,
              or ask for targeted quiz prep. Every conversation turn is stored in SQLite.
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                style={{
                  alignSelf: isUser ? "flex-end" : "flex-start",
                  maxWidth: "84%",
                  background: isUser
                    ? "linear-gradient(135deg, rgba(6, 182, 212, 0.22), rgba(99, 102, 241, 0.28))"
                    : "rgba(21, 30, 56, 0.88)",
                  border: isUser
                    ? "1px solid rgba(34, 211, 238, 0.4)"
                    : "1px solid rgba(168, 85, 247, 0.35)",
                  borderRadius: 14,
                  padding: "11px 14px",
                }}
                className="stack-sm"
              >
                <div className="row-between" style={{ fontSize: "0.72rem", color: "#94a3b8" }}>
                  <span className="row-gap" style={{ fontWeight: 600, color: isUser ? "#67e8f9" : "#d8b4fe" }}>
                    {isUser ? <User size={12} /> : <Bot size={12} />}
                    {isUser ? student.full_name : "NexusAI Tutor"}
                  </span>
                  <span className="mono">{msg.context_summary}</span>
                </div>
                <div style={{ whiteSpace: "pre-wrap", fontSize: "0.86rem", lineHeight: 1.55 }}>
                  {msg.content}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Smart Follow-up Prompt Chips */}
      <div className="row-gap">
        {suggestions.map((chip) => (
          <button
            key={chip}
            type="button"
            className="btn btn-sm"
            disabled={sending}
            onClick={() => void sendPrompt(chip)}
          >
            <Sparkles size={12} color="#c084fc" />
            {chip}
          </button>
        ))}
      </div>

      {/* Prompt Input */}
      <form onSubmit={handleSubmit} style={{ display: "flex", gap: 10 }}>
        <input
          className="input"
          placeholder="Ask your AI tutor about architecture, SQLAlchemy, quizzes, or study next steps..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={sending}
        />
        <button type="submit" className="btn btn-primary" disabled={sending || !question.trim()}>
          <Send size={14} />
          {sending ? "Thinking..." : "Ask Tutor"}
        </button>
      </form>
    </div>
  );
};
