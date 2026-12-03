"""Relational ORM models for courses, modules, quizzes, AI tutor, students, and audit logs."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    """Return a timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class Student(Base):
    """Registered student (or teacher) account persisted in the database."""

    __tablename__ = "students"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(180), unique=True, index=True, nullable=False)
    university: Mapped[str] = mapped_column(String(140), nullable=False)
    track: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    cohort_year: Mapped[str] = mapped_column(String(20), nullable=False, default="2026")
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="student")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="Active")
    bio: Mapped[str] = mapped_column(Text, nullable=False, default="")
    teacher_feedback: Mapped[str] = mapped_column(Text, nullable=False, default="")
    photo_filename: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    badge_code: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    id_theme: Mapped[str] = mapped_column(String(32), nullable=False, default="cyan")
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    progress_items: Mapped[list[StudentProgress]] = relationship(
        "StudentProgress",
        back_populates="student",
        cascade="all, delete-orphan",
    )
    quiz_attempts: Mapped[list[QuizAttempt]] = relationship(
        "QuizAttempt",
        back_populates="student",
        cascade="all, delete-orphan",
    )
    tutor_messages: Mapped[list[TutorMessage]] = relationship(
        "TutorMessage",
        back_populates="student",
        cascade="all, delete-orphan",
    )
    attendance_records: Mapped[list[AttendanceRecord]] = relationship(
        "AttendanceRecord",
        foreign_keys="AttendanceRecord.student_id",
        back_populates="student",
        cascade="all, delete-orphan",
    )
    marked_attendance: Mapped[list[AttendanceRecord]] = relationship(
        "AttendanceRecord",
        foreign_keys="AttendanceRecord.teacher_id",
        back_populates="teacher",
        cascade="all, delete-orphan",
    )


class Course(Base):
    """Educational course grouping structured learning modules."""

    __tablename__ = "courses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(220), nullable=False)
    instructor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    level: Mapped[str] = mapped_column(String(40), nullable=False)

    modules: Mapped[list[CurriculumModule]] = relationship(
        "CurriculumModule",
        back_populates="course",
        cascade="all, delete-orphan",
    )


class CurriculumModule(Base):
    """Core platform and AI engineering learning module inside a course."""

    __tablename__ = "modules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    course_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("courses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    difficulty: Mapped[str] = mapped_column(String(30), nullable=False)
    estimated_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    lesson_content: Mapped[str] = mapped_column(Text, nullable=False, default="")

    course: Mapped[Course] = relationship("Course", back_populates="modules")
    progress_items: Mapped[list[StudentProgress]] = relationship(
        "StudentProgress",
        back_populates="module",
        cascade="all, delete-orphan",
    )
    questions: Mapped[list[QuizQuestion]] = relationship(
        "QuizQuestion",
        back_populates="module",
        cascade="all, delete-orphan",
    )
    quiz_attempts: Mapped[list[QuizAttempt]] = relationship(
        "QuizAttempt",
        back_populates="module",
        cascade="all, delete-orphan",
    )


class StudentProgress(Base):
    """Join table tracking each student's progress across curriculum modules."""

    __tablename__ = "student_progress"
    __table_args__ = (UniqueConstraint("student_id", "module_id", name="uq_student_module"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    module_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("modules.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="not_started")
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    student: Mapped[Student] = relationship("Student", back_populates="progress_items")
    module: Mapped[CurriculumModule] = relationship("CurriculumModule", back_populates="progress_items")


class QuizQuestion(Base):
    """Multiple-choice assessment question attached to a learning module."""

    __tablename__ = "quiz_questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    module_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("modules.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    options_json: Mapped[str] = mapped_column(Text, nullable=False)
    correct_index: Mapped[int] = mapped_column(Integer, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)

    module: Mapped[CurriculumModule] = relationship("CurriculumModule", back_populates="questions")


class QuizAttempt(Base):
    """Persisted quiz assessment attempt and score for student progress tracking."""

    __tablename__ = "quiz_attempts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    module_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("modules.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    score_pct: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_count: Mapped[int] = mapped_column(Integer, nullable=False)
    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)
    passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    student: Mapped[Student] = relationship("Student", back_populates="quiz_attempts")
    module: Mapped[CurriculumModule] = relationship("CurriculumModule", back_populates="quiz_attempts")


class TutorMessage(Base):
    """Persisted AI tutor conversation turn linked to a student and optional module."""

    __tablename__ = "tutor_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    module_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("modules.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    context_summary: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    student: Mapped[Student] = relationship("Student", back_populates="tutor_messages")


class AttendanceRecord(Base):
    """Per-student, per-teacher, per-session-date attendance record."""

    __tablename__ = "attendance_records"
    __table_args__ = (
        UniqueConstraint("student_id", "teacher_id", "session_date", name="uq_student_teacher_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    teacher_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("courses.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    session_date: Mapped[str] = mapped_column(String(10), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="present")
    remarks: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    student: Mapped[Student] = relationship(
        "Student",
        foreign_keys=[student_id],
        back_populates="attendance_records",
    )
    teacher: Mapped[Student] = relationship(
        "Student",
        foreign_keys=[teacher_id],
        back_populates="marked_attendance",
    )
    course: Mapped[Course | None] = relationship("Course")


class AuditEvent(Base):
    """Real-time database and API telemetry log feeding dashboards and 3D packet flows."""

    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    event_type: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    actor_email: Mapped[str] = mapped_column(String(180), nullable=False)
    target_table: Mapped[str] = mapped_column(String(60), nullable=False)
    pipeline_route: Mapped[str] = mapped_column(String(120), nullable=False)
    summary: Mapped[str] = mapped_column(String(255), nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
