"""Pydantic v2 request and response schemas for portal, quizzes, AI tutor, and teacher tools."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

TrackType = Literal[
    "B.Eng (Hons) CSE Specialisation in AI and ML",
    "B.Eng (Hons) CSE Specialisation in Data Science",
    "B.Eng (Hons) CSE",
]
UserRole = Literal["student", "teacher"]
StudentStatus = Literal["Active", "Onboarding", "Graduated"]
ProgressStatus = Literal["not_started", "in_progress", "completed"]
IdCardTheme = Literal["cyan", "violet", "emerald", "gold"]
AttendanceStatus = Literal["present", "late", "absent", "excused"]
DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class StudentRegisterRequest(BaseModel):
    """Payload to register a new student or teacher and provision module tracking rows."""

    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=180)
    university: str = Field(min_length=2, max_length=140)
    track: TrackType
    cohort_year: str = Field(default="2026", min_length=4, max_length=20)
    role: UserRole = Field(default="student")
    bio: str = Field(default="", max_length=400)
    password: str = Field(min_length=6, max_length=128)

    @field_validator("full_name", "university", "cohort_year", "bio", mode="before")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not EMAIL_PATTERN.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized


class StudentLoginRequest(BaseModel):
    """Payload to authenticate an existing account."""

    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not EMAIL_PATTERN.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized


class ProgressUpdateRequest(BaseModel):
    """Payload to update a student's module progress and optional assessment score."""

    module_id: int = Field(gt=0)
    status: ProgressStatus
    score: int | None = Field(default=None, ge=0, le=100)


class StudentStatusUpdateRequest(BaseModel):
    """Payload to update a student's cohort status."""

    status: StudentStatus


class IdThemeUpdateRequest(BaseModel):
    """Payload to save a student's selected Virtual ID Card theme."""

    id_theme: IdCardTheme


class TeacherFeedbackRequest(BaseModel):
    """Payload for an instructor to save targeted mentoring feedback for a student."""

    feedback: str = Field(min_length=1, max_length=600)

    @field_validator("feedback", mode="before")
    @classmethod
    def strip_feedback(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value


class TeacherCreateModuleRequest(BaseModel):
    """Payload for a teacher to publish a new learning module into a course."""

    course_id: int = Field(gt=0)
    code: str = Field(min_length=3, max_length=24)
    title: str = Field(min_length=3, max_length=140)
    category: str = Field(min_length=2, max_length=60)
    difficulty: Literal["Core", "Intermediate", "Advanced"] = "Intermediate"
    estimated_hours: int = Field(ge=1, le=80, default=8)
    description: str = Field(min_length=10, max_length=500)
    lesson_content: str = Field(min_length=20, max_length=4000)

    @field_validator("code", mode="before")
    @classmethod
    def upper_code(cls, value: str) -> str:
        return value.strip().upper() if isinstance(value, str) else value


class TeacherCreateQuestionRequest(BaseModel):
    """Payload for a teacher to add an assessment question to a learning module."""

    prompt: str = Field(min_length=8, max_length=500)
    options: list[str] = Field(min_length=2, max_length=5)
    correct_index: int = Field(ge=0, le=4)
    explanation: str = Field(min_length=5, max_length=500)


class QuizQuestionPublic(BaseModel):
    """Quiz question sent to a student without revealing the answer key."""

    id: int
    module_id: int
    prompt: str
    options: list[str]


class QuizSubmissionRequest(BaseModel):
    """Answers map keyed by question_id (string or int) to selected option index."""

    answers: dict[int, int]


class QuizQuestionFeedback(BaseModel):
    """Per-question grading feedback returned immediately after quiz submission."""

    question_id: int
    prompt: str
    selected_index: int | None
    correct_index: int
    is_correct: bool
    explanation: str


class QuizAttemptOut(BaseModel):
    """Persisted quiz attempt summary."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    module_id: int
    module_code: str = ""
    score_pct: int
    correct_count: int
    total_questions: int
    passed: bool
    submitted_at: datetime


class QuizSubmissionResponse(BaseModel):
    """Complete graded quiz response, updated progress, and emitted audit event."""

    attempt: QuizAttemptOut
    feedback: list[QuizQuestionFeedback]
    student: StudentDetail
    event: AuditEventOut


class TutorAskRequest(BaseModel):
    """Student prompt sent to the context-aware AI Tutor."""

    student_id: int = Field(gt=0)
    module_id: int | None = Field(default=None)
    question: str = Field(min_length=2, max_length=1000)


class TutorMessageOut(BaseModel):
    """Persisted AI tutor chat message."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    module_id: int | None
    role: str
    content: str
    context_summary: str
    created_at: datetime


class TutorAskResponse(BaseModel):
    """AI tutor reply paired with conversation turn and telemetry event."""

    user_message: TutorMessageOut
    assistant_message: TutorMessageOut
    suggestions: list[str]
    event: AuditEventOut


class CourseModuleSummary(BaseModel):
    """Module overview nested under a course."""

    id: int
    course_id: int
    code: str
    title: str
    category: str
    difficulty: str
    estimated_hours: int
    description: str
    lesson_content: str
    question_count: int


class CourseOut(BaseModel):
    """Educational course with its learning modules."""

    id: int
    code: str
    title: str
    subtitle: str
    instructor_name: str
    level: str
    modules: list[CourseModuleSummary]


class ModuleProgressItem(BaseModel):
    """Module metadata joined with a specific student's progress and quiz count."""

    module_id: int
    course_id: int
    course_code: str
    code: str
    title: str
    category: str
    difficulty: str
    estimated_hours: int
    description: str
    lesson_content: str
    question_count: int
    status: ProgressStatus
    score: int | None
    updated_at: datetime


class StudentSummary(BaseModel):
    """High-level student record with aggregated module completion metrics."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    university: str
    track: str
    cohort_year: str
    role: str
    status: str
    bio: str
    teacher_feedback: str
    photo_url: str | None = None
    badge_code: str = ""
    id_theme: str = "cyan"
    completed_modules: int
    in_progress_modules: int
    total_modules: int
    completion_pct: float
    avg_quiz_score: float | None
    quiz_attempts_count: int
    created_at: datetime


class StudentDetail(StudentSummary):
    """Complete student record including modules and quiz history."""

    modules: list[ModuleProgressItem]
    recent_attempts: list[QuizAttemptOut]


class PhotoUploadResponse(BaseModel):
    """Response after uploading or replacing a student's ID photo."""

    student: StudentDetail
    photo_url: str | None
    event: AuditEventOut


class TeacherSummary(BaseModel):
    """Faculty / instructor account listed in attendance and portal selectors."""

    id: int
    full_name: str
    email: str
    university: str
    track: str


class AttendanceMarkRequest(BaseModel):
    """Single student attendance upsert for a teacher and session date."""

    student_id: int = Field(gt=0)
    teacher_id: int = Field(gt=0)
    course_id: int | None = Field(default=None, gt=0)
    session_date: str = Field(min_length=10, max_length=10)
    status: AttendanceStatus
    remarks: str = Field(default="", max_length=255)

    @field_validator("session_date")
    @classmethod
    def validate_session_date(cls, value: str) -> str:
        if not DATE_PATTERN.match(value):
            raise ValueError("session_date must be formatted as YYYY-MM-DD.")
        return value

    @field_validator("remarks", mode="before")
    @classmethod
    def strip_remarks(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else ""


class AttendanceBulkEntry(BaseModel):
    """One student's status inside a bulk teacher attendance submission."""

    student_id: int = Field(gt=0)
    status: AttendanceStatus
    remarks: str = Field(default="", max_length=255)


class AttendanceBulkMarkRequest(BaseModel):
    """Bulk attendance submission for a teacher across multiple students on one date."""

    teacher_id: int = Field(gt=0)
    course_id: int | None = Field(default=None, gt=0)
    session_date: str = Field(min_length=10, max_length=10)
    entries: list[AttendanceBulkEntry] = Field(min_length=1)

    @field_validator("session_date")
    @classmethod
    def validate_session_date(cls, value: str) -> str:
        if not DATE_PATTERN.match(value):
            raise ValueError("session_date must be formatted as YYYY-MM-DD.")
        return value


class AttendanceRecordOut(BaseModel):
    """Serialized attendance record with student, teacher, and course metadata."""

    id: int
    student_id: int
    student_name: str
    student_email: str
    student_track: str
    teacher_id: int
    teacher_name: str
    course_id: int | None
    course_code: str | None
    session_date: str
    status: AttendanceStatus
    remarks: str
    recorded_at: datetime


class TeacherStudentAttendanceRow(BaseModel):
    """Per-student attendance summary scoped to a specific teacher and date."""

    student_id: int
    student_name: str
    student_email: str
    student_track: str
    badge_code: str
    teacher_id: int
    teacher_name: str
    session_date: str
    session_status: AttendanceStatus | None
    session_remarks: str
    session_course_id: int | None
    total_sessions: int
    present_count: int
    late_count: int
    absent_count: int
    excused_count: int
    attendance_pct: float


class TeacherAttendanceOverviewResponse(BaseModel):
    """Full attendance roster for one teacher on a given date."""

    teacher: TeacherSummary
    session_date: str
    rows: list[TeacherStudentAttendanceRow]


class StudentTeacherAttendanceSummary(BaseModel):
    """One teacher's attendance roll-up for a specific student."""

    teacher_id: int
    teacher_name: str
    teacher_email: str
    total_sessions: int
    present_count: int
    late_count: int
    absent_count: int
    excused_count: int
    attendance_pct: float


class StudentAttendanceResponse(BaseModel):
    """Complete per-teacher attendance breakdown and history for a single student."""

    student_id: int
    overall_attendance_pct: float
    total_sessions: int
    by_teacher: list[StudentTeacherAttendanceSummary]
    records: list[AttendanceRecordOut]


class AttendanceMarkResponse(BaseModel):
    """Response after marking or updating a single attendance record."""

    record: AttendanceRecordOut
    event: AuditEventOut


class AuditEventOut(BaseModel):
    """Serialized audit event emitted by database writes and architecture pings."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_type: str
    actor_email: str
    target_table: str
    pipeline_route: str
    summary: str
    latency_ms: float
    created_at: datetime


class AuthResponse(BaseModel):
    """Authentication/registration response with session token and live audit event."""

    access_token: str
    token_type: str = "bearer"
    student: StudentDetail
    event: AuditEventOut


class TrackBreakdownItem(BaseModel):
    """Aggregated count and average completion rate for a single engineering track."""

    track: str
    student_count: int
    avg_completion_pct: float


class ModuleStatItem(BaseModel):
    """Completion and quiz stats across the cohort for a single curriculum module."""

    module_id: int
    code: str
    title: str
    category: str
    completed_count: int
    in_progress_count: int
    completion_pct: float
    avg_quiz_score: float | None
    attempts_count: int


class TableCount(BaseModel):
    """Live row count for a relational table."""

    table_name: str
    row_count: int


class DashboardSummaryResponse(BaseModel):
    """Cohort-wide dashboard metrics queried live from the database."""

    total_students: int
    active_students: int
    onboarding_students: int
    graduated_students: int
    total_courses: int
    total_modules: int
    total_quiz_attempts: int
    avg_completion_pct: float
    avg_quiz_score: float
    total_audit_events: int
    db_dialect: str
    track_breakdown: list[TrackBreakdownItem]
    module_stats: list[ModuleStatItem]
    table_counts: list[TableCount]
    recent_events: list[AuditEventOut]


class ArchitectureNodeInfo(BaseModel):
    """Live telemetry snapshot for one node in the 3D Core Platform Architecture."""

    id: str
    label: str
    layer: str
    role: str
    tech_stack: list[str]
    status: str
    metric_label: str
    metric_value: str
    endpoints: list[str]


class ArchitectureTelemetryResponse(BaseModel):
    """System-wide architecture telemetry bound to the 3D scene."""

    db_dialect: str
    db_healthy: bool
    nodes: list[ArchitectureNodeInfo]
    recent_events: list[AuditEventOut]


class PipelinePingResponse(BaseModel):
    """Response from executing a live end-to-end DB round-trip test."""

    ok: bool
    latency_ms: float
    db_dialect: str
    table_counts: list[TableCount]
    event: AuditEventOut


class HealthResponse(BaseModel):
    """Health check payload."""

    status: str
    db_healthy: bool
    db_dialect: str
    table_counts: list[TableCount]
