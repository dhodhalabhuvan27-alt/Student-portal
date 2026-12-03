import React, { useEffect, useState } from "react";
import {
  BookPlus,
  CalendarCheck2,
  CheckCheck,
  FilePlus2,
  MessageSquarePlus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "../services/api";
import {
  ENGINEERING_TRACKS,
  type AttendanceStatus,
  type CourseOut,
  type DashboardSummaryResponse,
  type StudentDetail,
  type StudentStatus,
  type StudentSummary,
  type TeacherAttendanceOverviewResponse,
  type TeacherSummary,
} from "../types/api";

interface TeacherPortalViewProps {
  summary: DashboardSummaryResponse | null;
  courses: CourseOut[];
  activeTeacherId?: number | null;
  onDataMutated: (route: string, summaryText: string) => Promise<void>;
}

const ATTENDANCE_STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  activeClass: string;
}> = [
  { value: "present", label: "Present", activeClass: "btn-emerald" },
  { value: "late", label: "Late", activeClass: "btn-primary" },
  { value: "absent", label: "Absent", activeClass: "btn-danger" },
  { value: "excused", label: "Excused", activeClass: "btn-primary" },
];

export const TeacherPortalView: React.FC<TeacherPortalViewProps> = ({
  summary,
  courses,
  activeTeacherId,
  onDataMutated,
}) => {
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState("All");
  const [selectedStudent, setSelectedStudent] = useState<StudentDetail | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  // Per-teacher attendance state
  const [teachers, setTeachers] = useState<TeacherSummary[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState<number | null>(activeTeacherId ?? null);
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attendanceCourseId, setAttendanceCourseId] = useState<number | null>(
    courses[0]?.id ?? null
  );
  const [attendanceData, setAttendanceData] = useState<TeacherAttendanceOverviewResponse | null>(
    null
  );
  const [remarksMap, setRemarksMap] = useState<Record<number, string>>({});
  const [attendanceBusyId, setAttendanceBusyId] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [authorTab, setAuthorTab] = useState<"module" | "question">("module");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Module creation form
  const [courseId, setCourseId] = useState<number>(courses[0]?.id ?? 1);
  const [modCode, setModCode] = useState("");
  const [modTitle, setModTitle] = useState("");
  const [modCategory, setModCategory] = useState("AI Systems");
  const [modDifficulty, setModDifficulty] = useState<"Core" | "Intermediate" | "Advanced">(
    "Intermediate"
  );
  const [modHours, setModHours] = useState(8);
  const [modDesc, setModDesc] = useState("");
  const [modLesson, setModLesson] = useState("");

  // Question creation form
  const allModules = courses.flatMap((c) => c.modules);
  const [qModuleId, setQModuleId] = useState<number>(allModules[0]?.id ?? 1);
  const [qPrompt, setQPrompt] = useState("");
  const [qOpt0, setQOpt0] = useState("");
  const [qOpt1, setQOpt1] = useState("");
  const [qOpt2, setQOpt2] = useState("");
  const [qOpt3, setQOpt3] = useState("");
  const [qCorrectIdx, setQCorrectIdx] = useState(0);
  const [qExplanation, setQExplanation] = useState("");

  useEffect(() => {
    if (courses.length > 0 && !courses.some((c) => c.id === courseId)) {
      setCourseId(courses[0].id);
    }
    if (allModules.length > 0 && !allModules.some((m) => m.id === qModuleId)) {
      setQModuleId(allModules[0].id);
    }
  }, [courses]);

  const loadRoster = async () => {
    const list = await api.listStudents({
      role: "student",
      track: trackFilter,
      search,
    });
    setStudents(list);
    if (list.length === 0) {
      setSelectedStudent(null);
      setFeedbackDraft("");
    } else if (!selectedStudent || !list.some((s) => s.id === selectedStudent.id)) {
      const detail = await api.getStudent(list[0].id);
      setSelectedStudent(detail);
      setFeedbackDraft(detail.teacher_feedback);
    }
  };

  useEffect(() => {
    void loadRoster();
  }, [trackFilter, search]);

  useEffect(() => {
    api
      .listTeachers()
      .then((list) => {
        setTeachers(list);
        if (activeTeacherId && list.some((t) => t.id === activeTeacherId)) {
          setSelectedTeacherId(activeTeacherId);
        } else if (list.length > 0 && (!selectedTeacherId || !list.some((t) => t.id === selectedTeacherId))) {
          setSelectedTeacherId(list[0].id);
        }
      })
      .catch(() => {
        // Ignore transient teacher fetch error
      });
  }, [activeTeacherId, summary?.total_audit_events]);

  const loadAttendanceSheet = async (teacherId: number, dateStr: string) => {
    const data = await api.getTeacherAttendance(teacherId, dateStr);
    setAttendanceData(data);
    const nextRemarks: Record<number, string> = {};
    data.rows.forEach((row) => {
      nextRemarks[row.student_id] = row.session_remarks;
    });
    setRemarksMap(nextRemarks);
  };

  useEffect(() => {
    if (!selectedTeacherId) return;
    void loadAttendanceSheet(selectedTeacherId, sessionDate);
  }, [selectedTeacherId, sessionDate, students.length]);

  const handleMarkAttendance = async (studentId: number, nextStatus: AttendanceStatus) => {
    if (!selectedTeacherId) return;
    setError(null);
    setNotice(null);
    setAttendanceBusyId(studentId);
    try {
      const res = await api.markAttendance({
        student_id: studentId,
        teacher_id: selectedTeacherId,
        course_id: attendanceCourseId,
        session_date: sessionDate,
        status: nextStatus,
        remarks: remarksMap[studentId] ?? "",
      });
      await loadAttendanceSheet(selectedTeacherId, sessionDate);
      setNotice(
        `Marked ${res.record.student_name} as ${res.record.status} under ${res.record.teacher_name} (${sessionDate}).`
      );
      await onDataMutated(res.event.pipeline_route, res.event.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save attendance.");
    } finally {
      setAttendanceBusyId(null);
    }
  };

  const handleBulkMarkPresent = async () => {
    if (!selectedTeacherId || !attendanceData || attendanceData.rows.length === 0) return;
    setError(null);
    setNotice(null);
    setBulkBusy(true);
    try {
      const updated = await api.bulkMarkAttendance({
        teacher_id: selectedTeacherId,
        course_id: attendanceCourseId,
        session_date: sessionDate,
        entries: attendanceData.rows.map((r) => ({
          student_id: r.student_id,
          status: "present",
          remarks: remarksMap[r.student_id] ?? r.session_remarks,
        })),
      });
      setAttendanceData(updated);
      setNotice(
        `Marked all ${updated.rows.length} student(s) Present for ${updated.teacher.full_name} on ${sessionDate}.`
      );
      await onDataMutated(
        "client -> api -> db -> dashboard",
        `${updated.teacher.full_name} marked all present (${sessionDate})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk attendance failed.");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSelectStudent = async (id: number) => {
    const detail = await api.getStudent(id);
    setSelectedStudent(detail);
    setFeedbackDraft(detail.teacher_feedback);
  };

  const handleStatusChange = async (id: number, nextStatus: StudentStatus) => {
    setError(null);
    const updated = await api.updateStudentStatus(id, nextStatus);
    setSelectedStudent(updated);
    await loadRoster();
    await onDataMutated("client -> api -> db -> dashboard", `Set ${updated.full_name} to ${nextStatus}`);
  };

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || !feedbackDraft.trim()) return;
    setSavingFeedback(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.saveTeacherFeedback(selectedStudent.id, feedbackDraft);
      setSelectedStudent(updated);
      setNotice(`Saved mentoring feedback for ${updated.full_name}.`);
      await onDataMutated(
        "client -> api -> db -> dashboard",
        `Instructor note saved for ${updated.full_name}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save feedback.");
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleDeleteStudent = async (id: number, name: string) => {
    setError(null);
    await api.deleteStudent(id);
    setSelectedStudent(null);
    await loadRoster();
    await onDataMutated("client -> api -> db -> dashboard", `Deleted student ${name}`);
  };

  const handleClearAllStudents = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setClearingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.clearAllStudents();
      setSelectedStudent(null);
      setFeedbackDraft("");
      setConfirmClear(false);
      await loadRoster();
      setNotice(res.message);
      await onDataMutated("client -> api -> db -> dashboard", res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear students.");
    } finally {
      setClearingAll(false);
    }
  };

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const created = await api.createModule({
        course_id: courseId,
        code: modCode,
        title: modTitle,
        category: modCategory,
        difficulty: modDifficulty,
        estimated_hours: Number(modHours),
        description: modDesc,
        lesson_content: modLesson,
      });
      setNotice(`Published module ${created.code}: ${created.title} to SQLite!`);
      setModCode("");
      setModTitle("");
      setModDesc("");
      setModLesson("");
      await onDataMutated("client -> api -> db -> dashboard", `Published module ${created.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish module.");
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const options = [qOpt0, qOpt1, qOpt2, qOpt3].map((s) => s.trim()).filter(Boolean);
    if (options.length < 2) {
      setError("Provide at least 2 answer choices.");
      return;
    }
    try {
      await api.addQuizQuestion(qModuleId, {
        prompt: qPrompt,
        options,
        correct_index: qCorrectIdx,
        explanation: qExplanation,
      });
      setNotice("Added new assessment question to module quiz!");
      setQPrompt("");
      setQOpt0("");
      setQOpt1("");
      setQOpt2("");
      setQOpt3("");
      setQExplanation("");
      await onDataMutated("client -> api -> db -> dashboard", "Authored new quiz question");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add quiz question.");
    }
  };

  return (
    <div className="stack-lg">
      {/* Cohort Analytics Summary */}
      {summary && (
        <div className="stats-row">
          <div className="stat-tile">
            <div className="stat-label">Enrolled Students</div>
            <div className="stat-value" style={{ color: "#67e8f9" }}>
              {summary.total_students}
            </div>
            <div className="stat-sub">
              {summary.active_students} active · {summary.onboarding_students} onboarding ·{" "}
              {summary.graduated_students} graduated
            </div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Cohort Mastery Avg</div>
            <div className="stat-value" style={{ color: "#6ee7b7" }}>
              {summary.avg_completion_pct}%
            </div>
            <div className="stat-sub">Across {summary.total_modules} modules</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Cohort Quiz Avg</div>
            <div className="stat-value" style={{ color: "#d8b4fe" }}>
              {summary.avg_quiz_score}%
            </div>
            <div className="stat-sub">{summary.total_quiz_attempts} graded attempts</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Relational DB Dialect</div>
            <div className="stat-value mono" style={{ color: "#fcd34d" }}>
              {summary.db_dialect.toUpperCase()}
            </div>
            <div className="stat-sub">{summary.total_audit_events} audit logs</div>
          </div>
        </div>
      )}

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      {/* Roster + Mentoring Feedback Split */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.15fr) minmax(300px, 0.95fr)",
          gap: 16,
          alignItems: "start",
        }}
      >
        <div className="card card-pad stack-md">
          <div className="row-between">
            <h3 className="card-title">
              <Users size={18} color="#22d3ee" />
              Cohort Roster & Intervention Tracking
            </h3>
            <div className="row-gap">
              <div style={{ position: "relative" }}>
                <Search
                  size={14}
                  style={{
                    position: "absolute",
                    left: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 30, width: 175 }}
                  placeholder="Search student..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="select"
                style={{ width: "auto" }}
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value)}
              >
                <option value="All">All Tracks</option>
                {ENGINEERING_TRACKS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {students.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={clearingAll}
                  onClick={() => void handleClearAllStudents()}
                >
                  <Trash2 size={13} />
                  {clearingAll
                    ? "Clearing..."
                    : confirmClear
                    ? "Confirm Clear All?"
                    : "Clear All Students"}
                </button>
              )}
            </div>
          </div>

          <div className="stack-sm">
            {students.length === 0 ? (
              <div
                style={{
                  padding: "18px 14px",
                  borderRadius: 11,
                  border: "1px dashed var(--border-subtle)",
                  background: "rgba(15, 23, 42, 0.4)",
                }}
                className="muted"
              >
                No students registered yet. Students can enroll via <strong>Register / Switch Account</strong>.
              </div>
            ) : (
              students.map((st) => {
              const isSelected = selectedStudent?.id === st.id;
              return (
                <div
                  key={st.id}
                  onClick={() => void handleSelectStudent(st.id)}
                  style={{
                    cursor: "pointer",
                    padding: "11px 13px",
                    borderRadius: 11,
                    border: isSelected
                      ? "1px solid var(--accent-cyan)"
                      : "1px solid var(--border-subtle)",
                    background: isSelected
                      ? "rgba(34, 211, 238, 0.1)"
                      : "rgba(15, 23, 42, 0.55)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div className="row-gap">
                      <strong>{st.full_name}</strong>
                      <span className="badge badge-violet">{st.track}</span>
                      <span
                        className={`badge ${
                          st.status === "Graduated"
                            ? "badge-emerald"
                            : st.status === "Active"
                            ? "badge-cyan"
                            : "badge-amber"
                        }`}
                      >
                        {st.status}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: "0.78rem", marginTop: 2 }}>
                      {st.university} · {st.completed_modules}/{st.total_modules} modules · Quiz Avg:{" "}
                      {st.avg_quiz_score !== null ? `${st.avg_quiz_score}%` : "N/A"}
                    </div>
                  </div>
                  <div style={{ minWidth: 96, textAlign: "right" }}>
                    <strong style={{ color: "#67e8f9" }}>{st.completion_pct}%</strong>
                    <div className="progress-bar-track" style={{ marginTop: 4 }}>
                      <div
                        className="progress-bar-fill"
                        style={{ width: `${st.completion_pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </div>

        {/* Selected Student Instructor Inspector */}
        {selectedStudent && (
          <div className="card card-pad stack-md">
            <div className="row-between">
              <div>
                <h3 className="card-title">{selectedStudent.full_name}</h3>
                <div className="muted" style={{ fontSize: "0.79rem" }}>
                  {selectedStudent.email}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() =>
                  void handleDeleteStudent(selectedStudent.id, selectedStudent.full_name)
                }
              >
                <Trash2 size={13} />
                Remove
              </button>
            </div>

            <div className="row-between">
              <span className="muted">Cohort Status:</span>
              <div className="row-gap">
                {(["Onboarding", "Active", "Graduated"] as StudentStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${
                      selectedStudent.status === st ? "btn-primary" : ""
                    }`}
                    onClick={() => void handleStatusChange(selectedStudent.id, st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveFeedback} className="stack-sm">
              <label
                htmlFor="teacher-fb-input"
                style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)" }}
              >
                Instructor Mentoring Feedback (visible on student's dashboard & AI Tutor context)
              </label>
              <textarea
                id="teacher-fb-input"
                className="textarea"
                value={feedbackDraft}
                onChange={(e) => setFeedbackDraft(e.target.value)}
                placeholder="Write constructive feedback or next milestone guidance..."
              />
              <button
                type="submit"
                className="btn btn-emerald"
                disabled={savingFeedback || !feedbackDraft.trim()}
              >
                <MessageSquarePlus size={14} />
                {savingFeedback ? "Saving..." : "Save Instructor Note"}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Per-Teacher Student Attendance Register */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <div>
            <h3 className="card-title">
              <CalendarCheck2 size={18} color="#10b981" />
              Per-Teacher Attendance Register
            </h3>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.8rem" }}>
              Track daily and cumulative attendance for each student independently per instructor.
            </p>
          </div>

          <div className="row-gap">
            <select
              aria-label="Select teacher for attendance"
              className="select"
              style={{ width: "auto", minWidth: 185 }}
              value={selectedTeacherId ?? ""}
              onChange={(e) => setSelectedTeacherId(Number(e.target.value))}
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  Instructor: {t.full_name}
                </option>
              ))}
            </select>

            <select
              aria-label="Select course session"
              className="select"
              style={{ width: "auto" }}
              value={attendanceCourseId ?? ""}
              onChange={(e) =>
                setAttendanceCourseId(e.target.value ? Number(e.target.value) : null)
              }
            >
              <option value="">General Session</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>

            <input
              aria-label="Session date"
              type="date"
              className="input"
              style={{ width: "auto" }}
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
            />

            {attendanceData && attendanceData.rows.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-emerald"
                disabled={bulkBusy}
                onClick={() => void handleBulkMarkPresent()}
              >
                <CheckCheck size={14} />
                {bulkBusy ? "Saving..." : "Mark All Present"}
              </button>
            )}
          </div>
        </div>

        {!attendanceData || attendanceData.rows.length === 0 ? (
          <div
            style={{
              padding: "16px 14px",
              borderRadius: 11,
              border: "1px dashed var(--border-subtle)",
              background: "rgba(15, 23, 42, 0.4)",
            }}
            className="muted"
          >
            No registered students yet. Register students to begin marking per-teacher attendance.
          </div>
        ) : (
          <div className="stack-sm">
            {attendanceData.rows.map((row) => {
              const isBusy = attendanceBusyId === row.student_id;
              return (
                <div
                  key={row.student_id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 12,
                    border: "1px solid var(--border-subtle)",
                    background: "rgba(15, 23, 42, 0.56)",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ flex: "1 1 250px" }}>
                    <div className="row-gap">
                      <strong>{row.student_name}</strong>
                      <span className="mono badge badge-slate">{row.badge_code}</span>
                      <span className="badge badge-violet">{row.student_track}</span>
                    </div>
                    <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
                      With <strong>{attendanceData.teacher.full_name}</strong>:{" "}
                      {row.total_sessions === 0 ? (
                        "No sessions recorded yet"
                      ) : (
                        <>
                          <strong style={{ color: "#6ee7b7" }}>{row.attendance_pct}%</strong> (
                          {row.present_count}P · {row.late_count}L · {row.absent_count}A ·{" "}
                          {row.excused_count}E across {row.total_sessions} sessions)
                        </>
                      )}
                    </div>
                  </div>

                  <div className="row-gap" style={{ flex: "1 1 360px", justifyContent: "flex-end" }}>
                    <input
                      className="input"
                      style={{ width: 165, padding: "6px 9px", fontSize: "0.78rem" }}
                      placeholder="Session remark..."
                      value={remarksMap[row.student_id] ?? ""}
                      onChange={(e) =>
                        setRemarksMap((prev) => ({
                          ...prev,
                          [row.student_id]: e.target.value,
                        }))
                      }
                    />
                    {ATTENDANCE_STATUS_OPTIONS.map((opt) => {
                      const active = row.session_status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isBusy}
                          className={`btn btn-sm ${active ? opt.activeClass : ""}`}
                          onClick={() => void handleMarkAttendance(row.student_id, opt.value)}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Curriculum & Assessment Authoring Tools */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <h3 className="card-title">
            <BookPlus size={18} color="#a855f7" />
            Instructor Curriculum & Quiz Authoring
          </h3>
          <div className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${authorTab === "module" ? "active" : ""}`}
              onClick={() => setAuthorTab("module")}
            >
              <BookPlus size={13} />
              Publish Module
            </button>
            <button
              type="button"
              className={`nav-tab ${authorTab === "question" ? "active" : ""}`}
              onClick={() => setAuthorTab("question")}
            >
              <FilePlus2 size={13} />
              Add Quiz Question
            </button>
          </div>
        </div>

        {authorTab === "module" ? (
          <form onSubmit={handleCreateModule} className="stack-md">
            <div className="field-grid">
              <div className="field">
                <label>Course</label>
                <select
                  className="select"
                  value={courseId}
                  onChange={(e) => setCourseId(Number(e.target.value))}
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Module Code</label>
                <input
                  className="input"
                  placeholder="RAG-310"
                  value={modCode}
                  onChange={(e) => setModCode(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Module Title</label>
                <input
                  className="input"
                  placeholder="Vector Search & RAG Pipelines"
                  value={modTitle}
                  onChange={(e) => setModTitle(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Category &amp; Difficulty</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    className="select"
                    value={modCategory}
                    onChange={(e) => setModCategory(e.target.value)}
                  >
                    <option value="AI Systems">AI Systems</option>
                    <option value="Web & Backend">Web &amp; Backend</option>
                    <option value="Database">Database</option>
                    <option value="Dashboards & Auth">Dashboards &amp; Auth</option>
                    <option value="Architecture">Architecture</option>
                  </select>
                  <select
                    className="select"
                    value={modDifficulty}
                    onChange={(e) =>
                      setModDifficulty(e.target.value as "Core" | "Intermediate" | "Advanced")
                    }
                  >
                    <option value="Core">Core</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>Estimated Hours</label>
                <input
                  type="number"
                  className="input"
                  min={1}
                  max={80}
                  value={modHours}
                  onChange={(e) => setModHours(Number(e.target.value))}
                />
              </div>
              <div className="field full">
                <label>Description</label>
                <input
                  className="input"
                  placeholder="Design retrieval pipelines grounding AI responses in verified course materials."
                  value={modDesc}
                  onChange={(e) => setModDesc(e.target.value)}
                  required
                  minLength={10}
                />
              </div>
              <div className="field full">
                <label>Lesson Content</label>
                <textarea
                  className="textarea"
                  placeholder="Key takeaways and technical implementation steps..."
                  value={modLesson}
                  onChange={(e) => setModLesson(e.target.value)}
                  required
                  minLength={20}
                />
              </div>
            </div>
            <div className="row-between">
              <span className="muted">
                Automatically enrolls all existing students in `student_progress`.
              </span>
              <button type="submit" className="btn btn-primary">
                <BookPlus size={14} />
                Publish Learning Module
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAddQuestion} className="stack-md">
            <div className="field-grid">
              <div className="field full">
                <label>Target Learning Module</label>
                <select
                  className="select"
                  value={qModuleId}
                  onChange={(e) => setQModuleId(Number(e.target.value))}
                >
                  {allModules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Question Prompt</label>
                <input
                  className="input"
                  placeholder="Which SQL constraint guarantees unique email registration?"
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
              <div className="field">
                <label>Option A (Index 0)</label>
                <input
                  className="input"
                  value={qOpt0}
                  onChange={(e) => setQOpt0(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Option B (Index 1)</label>
                <input
                  className="input"
                  value={qOpt1}
                  onChange={(e) => setQOpt1(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Option C (Index 2)</label>
                <input
                  className="input"
                  value={qOpt2}
                  onChange={(e) => setQOpt2(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Option D (Index 3)</label>
                <input
                  className="input"
                  value={qOpt3}
                  onChange={(e) => setQOpt3(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Correct Option</label>
                <select
                  className="select"
                  value={qCorrectIdx}
                  onChange={(e) => setQCorrectIdx(Number(e.target.value))}
                >
                  <option value={0}>Option A</option>
                  <option value={1}>Option B</option>
                  <option value={2}>Option C</option>
                  <option value={3}>Option D</option>
                </select>
              </div>
              <div className="field">
                <label>Explanation Shown After Grading</label>
                <input
                  className="input"
                  placeholder="UNIQUE indexes prevent duplicate emails atomically."
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  required
                  minLength={5}
                />
              </div>
            </div>
            <div className="row-between">
              <span className="muted">Immediately available in the Student Quiz Runner.</span>
              <button type="submit" className="btn btn-primary">
                <FilePlus2 size={14} />
                Add Quiz Question
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
