import React, { useEffect, useState } from "react";
import {
  BookOpenCheck,
  Bot,
  CheckCircle2,
  FileQuestion,
  Layers,
  Send,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import type {
  CourseModuleSummary,
  CourseOut,
  QuizQuestionPublic,
  QuizSubmissionResponse,
  StudentDetail,
} from "../types/api";

interface CoursesQuizViewProps {
  courses: CourseOut[];
  student: StudentDetail | null;
  selectedModuleId: number | null;
  onSelectModuleId: (moduleId: number) => void;
  onQuizSubmitted: (result: QuizSubmissionResponse) => void;
  onAskTutorForModule: (moduleId: number) => void;
  onOpenAuth: () => void;
}

export const CoursesQuizView: React.FC<CoursesQuizViewProps> = ({
  courses,
  student,
  selectedModuleId,
  onSelectModuleId,
  onQuizSubmitted,
  onAskTutorForModule,
  onOpenAuth,
}) => {
  const allModules: CourseModuleSummary[] = courses.flatMap((c) => c.modules);
  const activeModule =
    allModules.find((m) => m.id === selectedModuleId) ?? allModules[0] ?? null;

  const [questions, setQuestions] = useState<QuizQuestionPublic[]>([]);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<QuizSubmissionResponse | null>(null);
  const [quizError, setQuizError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeModule) return;
    let cancelled = false;
    setLoadingQuiz(true);
    setQuizError(null);
    setSubmissionResult(null);
    setAnswers({});

    api
      .getModuleQuiz(activeModule.id)
      .then((qs) => {
        if (!cancelled) setQuestions(qs);
      })
      .catch((err) => {
        if (!cancelled) {
          setQuizError(err instanceof Error ? err.message : "Failed to load quiz.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingQuiz(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeModule?.id]);

  const activeProgress =
    activeModule && student
      ? student.modules.find((m) => m.module_id === activeModule.id)
      : undefined;

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModule) return;
    if (!student) {
      onOpenAuth();
      return;
    }
    setQuizError(null);
    setSubmitting(true);
    try {
      const result = await api.submitModuleQuiz(student.id, activeModule.id, answers);
      setSubmissionResult(result);
      onQuizSubmitted(result);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : "Quiz submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(270px, 0.85fr) minmax(0, 1.45fr)",
        gap: 16,
        alignItems: "start",
      }}
    >
      {/* Left Column: Courses & Modules Catalog */}
      <div className="stack-md">
        {courses.map((course) => (
          <div key={course.id} className="card card-pad stack-sm">
            <div>
              <div className="row-between">
                <span className="mono badge badge-violet">{course.code}</span>
                <span className="muted" style={{ fontSize: "0.74rem" }}>
                  {course.level}
                </span>
              </div>
              <h3 className="card-title" style={{ marginTop: 8 }}>
                <Layers size={16} color="#22d3ee" />
                {course.title}
              </h3>
              <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.79rem" }}>
                {course.subtitle} · {course.instructor_name}
              </p>
            </div>

            <div className="stack-sm" style={{ marginTop: 6 }}>
              {course.modules.map((mod) => {
                const modProg = student?.modules.find((p) => p.module_id === mod.id);
                const isSelected = activeModule?.id === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => onSelectModuleId(mod.id)}
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: 10,
                      cursor: "pointer",
                      border: isSelected
                        ? "1px solid var(--accent-cyan)"
                        : "1px solid var(--border-subtle)",
                      background: isSelected
                        ? "rgba(34, 211, 238, 0.12)"
                        : "rgba(15, 23, 42, 0.55)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <div className="row-between">
                      <span className="mono" style={{ fontSize: "0.75rem", color: "#67e8f9" }}>
                        {mod.code}
                      </span>
                      <span
                        className={`badge ${
                          modProg?.status === "completed"
                            ? "badge-emerald"
                            : modProg?.status === "in_progress"
                            ? "badge-amber"
                            : "badge-slate"
                        }`}
                      >
                        {modProg?.status === "completed"
                          ? "Completed"
                          : modProg?.status === "in_progress"
                          ? "In Progress"
                          : "New"}
                      </span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: "0.86rem", marginTop: 4 }}>
                      {mod.title}
                    </div>
                    <div className="muted" style={{ fontSize: "0.74rem", marginTop: 2 }}>
                      {mod.estimated_hours}h · {mod.question_count} quiz questions
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Right Column: Active Module Lesson + Interactive Quiz Runner */}
      {activeModule && (
        <div className="stack-md">
          <div className="card card-pad stack-md">
            <div className="row-between">
              <div className="row-gap">
                <span className="mono badge badge-cyan">{activeModule.code}</span>
                <span className="badge badge-slate">{activeModule.difficulty}</span>
                <span className="badge badge-violet">{activeModule.estimated_hours}h</span>
                {activeProgress?.score !== null && activeProgress?.score !== undefined && (
                  <span className="badge badge-emerald">Best Quiz Score: {activeProgress.score}%</span>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAskTutorForModule(activeModule.id)}
              >
                <Bot size={14} color="#c084fc" />
                Ask AI Tutor About {activeModule.code}
              </button>
            </div>

            <div>
              <h2 className="card-title" style={{ fontSize: "1.22rem" }}>
                <BookOpenCheck size={20} color="#22d3ee" />
                {activeModule.title}
              </h2>
              <p className="muted" style={{ marginTop: 6 }}>
                {activeModule.description}
              </p>
            </div>

            <div
              style={{
                background: "rgba(9, 14, 28, 0.78)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 12,
                padding: "14px 16px",
              }}
              className="stack-sm"
            >
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#67e8f9" }}>
                CORE MODULE LESSON BRIEF
              </div>
              {activeModule.lesson_content.split("\n").map((line, idx) => (
                <div key={idx} style={{ fontSize: "0.87rem", lineHeight: 1.55, color: "#e2e8f0" }}>
                  {line}
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Assessment / Quiz Card */}
          <div className="card card-pad stack-md">
            <div className="row-between">
              <h3 className="card-title">
                <FileQuestion size={18} color="#f59e0b" />
                Interactive Assessment ({questions.length} Questions)
              </h3>
              <span className="muted">Pass with ≥ 70% to auto-complete module</span>
            </div>

            {quizError && <div className="alert-error">{quizError}</div>}

            {loadingQuiz ? (
              <div className="muted">Loading module assessment from FastAPI...</div>
            ) : questions.length === 0 ? (
              <div className="muted">
                No questions authored for this module yet. Switch to the{" "}
                <strong>Teacher Portal</strong> to add quiz questions!
              </div>
            ) : (
              <form onSubmit={handleSubmitQuiz} className="stack-md">
                {questions.map((q, qIdx) => {
                  const graded = submissionResult?.feedback.find(
                    (f) => f.question_id === q.id
                  );
                  return (
                    <div
                      key={q.id}
                      style={{
                        background: "rgba(15, 23, 42, 0.58)",
                        border: graded
                          ? graded.is_correct
                            ? "1px solid rgba(16, 185, 129, 0.5)"
                            : "1px solid rgba(244, 63, 94, 0.5)"
                          : "1px solid var(--border-subtle)",
                        borderRadius: 12,
                        padding: 14,
                      }}
                      className="stack-sm"
                    >
                      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                        Q{qIdx + 1}. {q.prompt}
                      </div>

                      <div className="stack-sm">
                        {q.options.map((opt, optIdx) => {
                          const isChecked = answers[q.id] === optIdx;
                          return (
                            <label
                              key={optIdx}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 10,
                                padding: "8px 10px",
                                borderRadius: 9,
                                cursor: "pointer",
                                background: isChecked
                                  ? "rgba(34, 211, 238, 0.14)"
                                  : "rgba(9, 14, 28, 0.5)",
                                border: isChecked
                                  ? "1px solid rgba(34, 211, 238, 0.45)"
                                  : "1px solid transparent",
                                fontSize: "0.84rem",
                              }}
                            >
                              <input
                                type="radio"
                                name={`question-${q.id}`}
                                checked={isChecked}
                                onChange={() =>
                                  setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>

                      {graded && (
                        <div
                          style={{
                            marginTop: 4,
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: graded.is_correct
                              ? "rgba(16, 185, 129, 0.12)"
                              : "rgba(244, 63, 94, 0.12)",
                            fontSize: "0.8rem",
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 8,
                          }}
                        >
                          {graded.is_correct ? (
                            <CheckCircle2 size={16} color="#34d399" style={{ flexShrink: 0 }} />
                          ) : (
                            <XCircle size={16} color="#fb7185" style={{ flexShrink: 0 }} />
                          )}
                          <div>
                            <strong>{graded.is_correct ? "Correct!" : "Incorrect."}</strong>{" "}
                            {graded.explanation}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {submissionResult && (
                  <div
                    className={
                      submissionResult.attempt.passed ? "alert-success" : "alert-error"
                    }
                  >
                    <strong>
                      Score: {submissionResult.attempt.score_pct}% (
                      {submissionResult.attempt.correct_count}/
                      {submissionResult.attempt.total_questions})
                    </strong>{" "}
                    —{" "}
                    {submissionResult.attempt.passed
                      ? "Passed! Module marked completed and progress synced to SQLite & 3D Dashboard."
                      : "Below 70% threshold. Review the explanations above or ask the AI Tutor, then try again!"}
                  </div>
                )}

                <div className="row-between">
                  <span className="muted">
                    {student
                      ? `Answered ${Object.keys(answers).length} of ${questions.length} questions`
                      : "Register or sign in to submit answers and save your score."}
                  </span>
                  {student ? (
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={submitting || Object.keys(answers).length < questions.length}
                    >
                      <Send size={14} />
                      {submitting ? "Grading on FastAPI..." : "Submit Assessment"}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
                      Register / Sign In to Submit
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
