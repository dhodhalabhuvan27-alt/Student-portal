import React, { useEffect, useState } from "react";
import {
  Award,
  BookOpen,
  Bot,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  CreditCard,
  GraduationCap,
  MessageSquareQuote,
  PlayCircle,
} from "lucide-react";
import { api } from "../services/api";
import type {
  AttendanceStatus,
  ModuleProgressItem,
  ProgressStatus,
  StudentAttendanceResponse,
  StudentDetail,
} from "../types/api";

interface StudentDashboardViewProps {
  student: StudentDetail;
  onUpdateProgress: (moduleId: number, status: ProgressStatus) => Promise<void>;
  onOpenModuleQuiz: (moduleId: number) => void;
  onAskTutorForModule: (moduleId: number) => void;
  onOpenIdCard: () => void;
}

const STATUS_BADGE: Record<ProgressStatus, { label: string; cls: string }> = {
  completed: { label: "Completed", cls: "badge-emerald" },
  in_progress: { label: "In Progress", cls: "badge-amber" },
  not_started: { label: "Not Started", cls: "badge-slate" },
};

const ATTENDANCE_BADGE: Record<AttendanceStatus, { label: string; cls: string }> = {
  present: { label: "Present", cls: "badge-emerald" },
  late: { label: "Late", cls: "badge-amber" },
  absent: { label: "Absent", cls: "badge-rose" },
  excused: { label: "Excused", cls: "badge-cyan" },
};

export const StudentDashboardView: React.FC<StudentDashboardViewProps> = ({
  student,
  onUpdateProgress,
  onOpenModuleQuiz,
  onAskTutorForModule,
  onOpenIdCard,
}) => {
  const [busyModuleId, setBusyModuleId] = useState<number | null>(null);
  const [attendance, setAttendance] = useState<StudentAttendanceResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getStudentAttendance(student.id)
      .then((res) => {
        if (!cancelled) setAttendance(res);
      })
      .catch(() => {
        if (!cancelled) setAttendance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [student.id]);

  const completedHours = student.modules
    .filter((m) => m.status === "completed")
    .reduce((sum, m) => sum + m.estimated_hours, 0);

  const totalHours = student.modules.reduce((sum, m) => sum + m.estimated_hours, 0);

  const handleStatusChange = async (mod: ModuleProgressItem, nextStatus: ProgressStatus) => {
    setBusyModuleId(mod.module_id);
    try {
      await onUpdateProgress(mod.module_id, nextStatus);
    } finally {
      setBusyModuleId(null);
    }
  };

  return (
    <div className="stack-lg">
      {/* Student Profile Header Card */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <div style={{ display: "flex", alignItems: "center", gap: 14, flex: "1 1 360px" }}>
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 14,
                overflow: "hidden",
                flexShrink: 0,
                border: "1.5px solid rgba(34, 211, 238, 0.45)",
                background: "rgba(9, 14, 28, 0.85)",
                display: "grid",
                placeItems: "center",
              }}
            >
              {student.photo_url ? (
                <img
                  src={student.photo_url}
                  alt={student.full_name}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <GraduationCap size={28} color="#22d3ee" />
              )}
            </div>
            <div className="stack-sm">
              <div className="row-gap">
                <h2 className="card-title" style={{ fontSize: "1.28rem" }}>
                  {student.full_name}
                </h2>
                <span className="mono badge badge-slate">{student.badge_code}</span>
                <span
                  className={`badge ${
                    student.status === "Graduated"
                      ? "badge-emerald"
                      : student.status === "Active"
                      ? "badge-cyan"
                      : "badge-amber"
                  }`}
                >
                  {student.status}
                </span>
                <span className="badge badge-violet">{student.track}</span>
                {student.role === "teacher" && <span className="badge badge-rose">Instructor Account</span>}
              </div>
              <div className="muted">
                {student.university} · Cohort {student.cohort_year} ·{" "}
                <span className="mono">{student.email}</span>
              </div>
              {student.bio && (
                <p style={{ margin: "2px 0 0", fontSize: "0.86rem", color: "#cbd5e1" }}>
                  {student.bio}
                </p>
              )}
            </div>
          </div>
          <div className="stack-sm" style={{ minWidth: 210 }}>
            <div className="row-between" style={{ marginBottom: 2 }}>
              <span className="muted">Overall Mastery</span>
              <strong style={{ color: "#67e8f9" }}>{student.completion_pct}%</strong>
            </div>
            <div className="progress-bar-track">
              <div
                className="progress-bar-fill"
                style={{ width: `${Math.min(100, student.completion_pct)}%` }}
              />
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenIdCard}>
              <CreditCard size={14} />
              Open Virtual ID Card
            </button>
          </div>
        </div>

        {student.teacher_feedback && (
          <div
            style={{
              background: "rgba(99, 102, 241, 0.12)",
              border: "1px solid rgba(99, 102, 241, 0.35)",
              borderRadius: 12,
              padding: "10px 13px",
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
            }}
          >
            <MessageSquareQuote size={18} color="#a5b4fc" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#c7d2fe" }}>
                INSTRUCTOR MENTORING FEEDBACK
              </div>
              <div style={{ fontSize: "0.85rem", color: "#e2e8f0", marginTop: 2 }}>
                {student.teacher_feedback}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Progress KPIs */}
      <div className="stats-row">
        <div className="stat-tile">
          <div className="stat-label">Completed Modules</div>
          <div className="stat-value" style={{ color: "#6ee7b7" }}>
            {student.completed_modules} / {student.total_modules}
          </div>
          <div className="stat-sub">{student.in_progress_modules} currently in progress</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Average Quiz Score</div>
          <div className="stat-value" style={{ color: "#67e8f9" }}>
            {student.avg_quiz_score !== null ? `${student.avg_quiz_score}%` : "—"}
          </div>
          <div className="stat-sub">{student.quiz_attempts_count} graded attempts</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Completed Study Hours</div>
          <div className="stat-value" style={{ color: "#d8b4fe" }}>
            {completedHours}h
          </div>
          <div className="stat-sub">of {totalHours}h curriculum total</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Attendance Rate</div>
          <div className="stat-value" style={{ color: "#fcd34d" }}>
            {attendance && attendance.total_sessions > 0
              ? `${attendance.overall_attendance_pct}%`
              : "—"}
          </div>
          <div className="stat-sub">
            {attendance ? `${attendance.total_sessions} recorded sessions` : "Per-teacher roll-up"}
          </div>
        </div>
      </div>

      {/* Per-Teacher Attendance Breakdown */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <h3 className="card-title">
            <CalendarCheck2 size={18} color="#10b981" />
            Attendance Record (By Teacher)
          </h3>
          <span className="muted">
            {attendance?.by_teacher.length ?? 0} instructor(s) recorded attendance
          </span>
        </div>

        {!attendance || attendance.total_sessions === 0 ? (
          <div className="muted">
            No attendance sessions recorded yet for {student.full_name}. Teachers can mark daily attendance in the <strong>Teacher Portal</strong>.
          </div>
        ) : (
          <div className="stack-md">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: 12,
              }}
            >
              {attendance.by_teacher.map((t) => (
                <div
                  key={t.teacher_id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 12,
                    background: "rgba(15, 23, 42, 0.58)",
                    border: "1px solid var(--border-subtle)",
                  }}
                  className="stack-sm"
                >
                  <div className="row-between">
                    <strong>{t.teacher_name}</strong>
                    <strong style={{ color: "#6ee7b7" }}>{t.attendance_pct}%</strong>
                  </div>
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${Math.min(100, t.attendance_pct)}%` }}
                    />
                  </div>
                  <div className="muted" style={{ fontSize: "0.76rem" }}>
                    {t.present_count} Present · {t.late_count} Late · {t.absent_count} Absent ·{" "}
                    {t.excused_count} Excused ({t.total_sessions} total)
                  </div>
                </div>
              ))}
            </div>

            <div className="stack-sm">
              {attendance.records.slice(0, 8).map((rec) => {
                const badge = ATTENDANCE_BADGE[rec.status];
                return (
                  <div
                    key={rec.id}
                    className="row-between"
                    style={{
                      padding: "8px 12px",
                      borderRadius: 9,
                      background: "rgba(9, 14, 28, 0.65)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: "0.8rem",
                    }}
                  >
                    <div className="row-gap">
                      <span className="mono">{rec.session_date}</span>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                      <strong>{rec.teacher_name}</strong>
                      {rec.course_code && <span className="mono badge badge-slate">{rec.course_code}</span>}
                    </div>
                    <span className="muted">{rec.remarks || "—"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Learning Module Progress Matrix */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <h3 className="card-title">
            <BookOpen size={18} color="#22d3ee" />
            Student Progress Tracking & Module Matrix
          </h3>
          <span className="muted">Changes persist to SQLite and trigger live 3D data packets</span>
        </div>

        <div className="stack-sm">
          {student.modules.map((mod) => {
            const badge = STATUS_BADGE[mod.status];
            const isBusy = busyModuleId === mod.module_id;
            return (
              <div
                key={mod.module_id}
                style={{
                  background: "rgba(15, 23, 42, 0.58)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 12,
                  padding: "13px 15px",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ flex: "1 1 310px" }}>
                  <div className="row-gap" style={{ marginBottom: 4 }}>
                    <span className="mono badge badge-cyan">{mod.code}</span>
                    <span style={{ fontWeight: 600, fontSize: "0.94rem" }}>{mod.title}</span>
                    <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    {mod.score !== null && (
                      <span className="badge badge-violet">Best Score: {mod.score}%</span>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>
                    {mod.course_code} · {mod.difficulty} · {mod.estimated_hours}h ·{" "}
                    {mod.question_count} quiz questions
                  </div>
                </div>

                <div className="row-gap">
                  <button
                    type="button"
                    className={`btn btn-sm ${mod.status === "in_progress" ? "btn-primary" : ""}`}
                    disabled={isBusy}
                    onClick={() => handleStatusChange(mod, "in_progress")}
                  >
                    <Clock size={13} />
                    In Progress
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${mod.status === "completed" ? "btn-emerald" : ""}`}
                    disabled={isBusy}
                    onClick={() => handleStatusChange(mod, "completed")}
                  >
                    <CheckCircle2 size={13} />
                    Complete
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenModuleQuiz(mod.module_id)}
                  >
                    <PlayCircle size={13} />
                    Lesson & Quiz
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onAskTutorForModule(mod.module_id)}
                  >
                    <Bot size={13} />
                    AI Tutor
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Quiz Attempts */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <h3 className="card-title">
            <Award size={18} color="#10b981" />
            Recent Assessment & Quiz History
          </h3>
          <span className="muted">Passing threshold: 70%</span>
        </div>

        {student.recent_attempts.length === 0 ? (
          <div className="muted">
            No quiz attempts recorded yet. Open <strong>Courses &amp; Quizzes</strong> to take your first module assessment.
          </div>
        ) : (
          <div className="stack-sm">
            {student.recent_attempts.map((attempt) => (
              <div
                key={attempt.id}
                className="row-between"
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "rgba(15, 23, 42, 0.55)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="row-gap">
                  <span className="mono badge badge-cyan">{attempt.module_code}</span>
                  <span style={{ fontWeight: 600 }}>
                    {attempt.score_pct}% ({attempt.correct_count}/{attempt.total_questions} correct)
                  </span>
                  <span className={`badge ${attempt.passed ? "badge-emerald" : "badge-amber"}`}>
                    {attempt.passed ? "Passed" : "Needs Review"}
                  </span>
                </div>
                <span className="muted mono" style={{ fontSize: "0.75rem" }}>
                  {new Date(attempt.submitted_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
