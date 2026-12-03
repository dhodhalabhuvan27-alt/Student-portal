"""FastAPI core application for the NexusAI 3D Learning Portal & Platform Architecture."""

from __future__ import annotations

import json
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, selectinload

from .database import AVATAR_DIR, Base, SessionLocal, engine, ensure_schema_migrations, get_db
from .models import (
    AttendanceRecord,
    AuditEvent,
    Course,
    CurriculumModule,
    QuizAttempt,
    QuizQuestion,
    Student,
    StudentProgress,
    TutorMessage,
    utcnow,
)
from .schemas import (
    ArchitectureNodeInfo,
    ArchitectureTelemetryResponse,
    AttendanceBulkMarkRequest,
    AttendanceMarkRequest,
    AttendanceMarkResponse,
    AttendanceRecordOut,
    AuditEventOut,
    AuthResponse,
    CourseModuleSummary,
    CourseOut,
    DashboardSummaryResponse,
    HealthResponse,
    IdThemeUpdateRequest,
    ModuleProgressItem,
    ModuleStatItem,
    PhotoUploadResponse,
    PipelinePingResponse,
    ProgressUpdateRequest,
    QuizAttemptOut,
    QuizQuestionFeedback,
    QuizQuestionPublic,
    QuizSubmissionRequest,
    QuizSubmissionResponse,
    StudentAttendanceResponse,
    StudentDetail,
    StudentLoginRequest,
    StudentRegisterRequest,
    StudentStatusUpdateRequest,
    StudentSummary,
    StudentTeacherAttendanceSummary,
    TableCount,
    TeacherAttendanceOverviewResponse,
    TeacherCreateModuleRequest,
    TeacherCreateQuestionRequest,
    TeacherFeedbackRequest,
    TeacherStudentAttendanceRow,
    TeacherSummary,
    TrackBreakdownItem,
    TutorAskRequest,
    TutorAskResponse,
    TutorMessageOut,
)
from .security import create_access_token, hash_password, verify_password
from .seed import seed_database
from .tutor import generate_tutor_reply


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize relational tables, run schema migrations, and seed data on startup."""
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations(engine)
    db = SessionLocal()
    try:
        for existing in db.scalars(select(Student).where(Student.badge_code == "")).all():
            existing.badge_code = f"NX-{existing.cohort_year}-{existing.id:04d}"
        db.commit()
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="NexusAI 3D Student Learning Portal API",
    version="2.0.0",
    description=(
        "Full-stack API powering interactive 3D core architecture, student registration, "
        "courses & modules, quizzes & assessments, AI tutoring, progress tracking, and teacher tools."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    """Measure server request latency and expose it in X-Process-Time-Ms."""
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started) * 1000
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.2f}"
    return response


def _get_table_counts(db: Session) -> list[TableCount]:
    return [
        TableCount(table_name="students", row_count=db.scalar(select(func.count(Student.id))) or 0),
        TableCount(table_name="courses", row_count=db.scalar(select(func.count(Course.id))) or 0),
        TableCount(table_name="modules", row_count=db.scalar(select(func.count(CurriculumModule.id))) or 0),
        TableCount(table_name="student_progress", row_count=db.scalar(select(func.count(StudentProgress.id))) or 0),
        TableCount(table_name="quiz_questions", row_count=db.scalar(select(func.count(QuizQuestion.id))) or 0),
        TableCount(table_name="quiz_attempts", row_count=db.scalar(select(func.count(QuizAttempt.id))) or 0),
        TableCount(table_name="tutor_messages", row_count=db.scalar(select(func.count(TutorMessage.id))) or 0),
        TableCount(table_name="attendance_records", row_count=db.scalar(select(func.count(AttendanceRecord.id))) or 0),
        TableCount(table_name="audit_events", row_count=db.scalar(select(func.count(AuditEvent.id))) or 0),
    ]


def _get_student_or_404(db: Session, student_id: int) -> Student:
    stmt = (
        select(Student)
        .options(
            selectinload(Student.progress_items)
            .selectinload(StudentProgress.module)
            .selectinload(CurriculumModule.course),
            selectinload(Student.progress_items)
            .selectinload(StudentProgress.module)
            .selectinload(CurriculumModule.questions),
            selectinload(Student.quiz_attempts).selectinload(QuizAttempt.module),
        )
        .where(Student.id == student_id)
    )
    student = db.scalar(stmt)
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Student {student_id} not found.",
        )
    return student


def _compute_progress_counts(student: Student) -> tuple[int, int, int, float, float | None, int]:
    total = len(student.progress_items)
    completed = sum(1 for item in student.progress_items if item.status == "completed")
    in_progress = sum(1 for item in student.progress_items if item.status == "in_progress")
    pct = round(((completed + in_progress * 0.5) / total) * 100, 1) if total > 0 else 0.0
    attempts = student.quiz_attempts
    avg_quiz = (
        round(sum(a.score_pct for a in attempts) / len(attempts), 1)
        if attempts
        else None
    )
    return completed, in_progress, total, pct, avg_quiz, len(attempts)


def _student_badge_code(student: Student) -> str:
    return student.badge_code or f"NX-{student.cohort_year}-{student.id:04d}"


def _student_photo_url(student: Student) -> str | None:
    if not student.photo_filename:
        return None
    return f"/api/students/{student.id}/photo?v={student.photo_filename}"


def _remove_avatar_file(filename: str) -> None:
    if not filename:
        return
    target = AVATAR_DIR / Path(filename).name
    if target.is_file():
        target.unlink()


def _detect_image_type(raw_bytes: bytes) -> tuple[str, str] | None:
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


def _build_student_summary(student: Student) -> StudentSummary:
    completed, in_progress, total, pct, avg_quiz, attempts_count = _compute_progress_counts(student)
    return StudentSummary(
        id=student.id,
        full_name=student.full_name,
        email=student.email,
        university=student.university,
        track=student.track,
        cohort_year=student.cohort_year,
        role=student.role,
        status=student.status,
        bio=student.bio,
        teacher_feedback=student.teacher_feedback,
        photo_url=_student_photo_url(student),
        badge_code=_student_badge_code(student),
        id_theme=student.id_theme or "cyan",
        completed_modules=completed,
        in_progress_modules=in_progress,
        total_modules=total,
        completion_pct=pct,
        avg_quiz_score=avg_quiz,
        quiz_attempts_count=attempts_count,
        created_at=student.created_at,
    )


def _build_student_detail(student: Student) -> StudentDetail:
    completed, in_progress, total, pct, avg_quiz, attempts_count = _compute_progress_counts(student)
    sorted_items = sorted(student.progress_items, key=lambda p: p.module.code)
    modules = [
        ModuleProgressItem(
            module_id=item.module.id,
            course_id=item.module.course_id,
            course_code=item.module.course.code,
            code=item.module.code,
            title=item.module.title,
            category=item.module.category,
            difficulty=item.module.difficulty,
            estimated_hours=item.module.estimated_hours,
            description=item.module.description,
            lesson_content=item.module.lesson_content,
            question_count=len(item.module.questions),
            status=item.status,  # type: ignore[arg-type]
            score=item.score,
            updated_at=item.updated_at,
        )
        for item in sorted_items
    ]
    recent_attempts = [
        QuizAttemptOut(
            id=attempt.id,
            student_id=attempt.student_id,
            module_id=attempt.module_id,
            module_code=attempt.module.code if attempt.module else "",
            score_pct=attempt.score_pct,
            correct_count=attempt.correct_count,
            total_questions=attempt.total_questions,
            passed=attempt.passed,
            submitted_at=attempt.submitted_at,
        )
        for attempt in sorted(student.quiz_attempts, key=lambda a: a.id, reverse=True)[:10]
    ]
    return StudentDetail(
        id=student.id,
        full_name=student.full_name,
        email=student.email,
        university=student.university,
        track=student.track,
        cohort_year=student.cohort_year,
        role=student.role,
        status=student.status,
        bio=student.bio,
        teacher_feedback=student.teacher_feedback,
        photo_url=_student_photo_url(student),
        badge_code=_student_badge_code(student),
        id_theme=student.id_theme or "cyan",
        completed_modules=completed,
        in_progress_modules=in_progress,
        total_modules=total,
        completion_pct=pct,
        avg_quiz_score=avg_quiz,
        quiz_attempts_count=attempts_count,
        created_at=student.created_at,
        modules=modules,
        recent_attempts=recent_attempts,
    )


def _record_audit_event(
    db: Session,
    *,
    event_type: str,
    actor_email: str,
    target_table: str,
    pipeline_route: str,
    summary: str,
    started_at: float,
) -> AuditEvent:
    latency_ms = round((time.perf_counter() - started_at) * 1000, 2)
    event = AuditEvent(
        event_type=event_type,
        actor_email=actor_email,
        target_table=target_table,
        pipeline_route=pipeline_route,
        summary=summary[:255],
        latency_ms=max(latency_ms, 0.2),
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


def _db_dialect(db: Session) -> str:
    return db.get_bind().dialect.name


@app.get("/api/health", response_model=HealthResponse, tags=["Platform"])
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    """Verify relational database connectivity and return live table row counts."""
    db.execute(text("SELECT 1"))
    return HealthResponse(
        status="healthy",
        db_healthy=True,
        db_dialect=_db_dialect(db),
        table_counts=_get_table_counts(db),
    )


@app.post(
    "/api/auth/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Registration & Auth"],
)
def register_student(
    payload: StudentRegisterRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Register a new student or teacher, initialize module progress rows, and log telemetry."""
    started = time.perf_counter()
    existing = db.scalar(select(Student).where(Student.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email is already registered.",
        )

    student = Student(
        full_name=payload.full_name,
        email=payload.email,
        university=payload.university,
        track=payload.track,
        cohort_year=payload.cohort_year,
        role=payload.role,
        status="Active" if payload.role == "teacher" else "Onboarding",
        bio=payload.bio,
        password_hash=hash_password(payload.password),
    )
    db.add(student)
    db.flush()
    student.badge_code = f"NX-{student.cohort_year}-{student.id:04d}"

    modules = db.scalars(select(CurriculumModule).order_by(CurriculumModule.code)).all()
    for index, module in enumerate(modules):
        initial_status = (
            "completed"
            if payload.role == "teacher"
            else ("in_progress" if index == 0 else "not_started")
        )
        db.add(
            StudentProgress(
                student_id=student.id,
                module_id=module.id,
                status=initial_status,
                score=100 if payload.role == "teacher" else None,
            )
        )
    db.flush()

    event = _record_audit_event(
        db,
        event_type="STUDENT_REGISTERED",
        actor_email=student.email,
        target_table="students",
        pipeline_route="client -> auth -> api -> db -> dashboard",
        summary=f"Registered {student.role} {student.full_name} ({student.track}, {student.cohort_year})",
        started_at=started,
    )

    loaded_student = _get_student_or_404(db, student.id)
    token = create_access_token(loaded_student.id, loaded_student.email)
    return AuthResponse(
        access_token=token,
        student=_build_student_detail(loaded_student),
        event=AuditEventOut.model_validate(event),
    )


@app.post("/api/auth/login", response_model=AuthResponse, tags=["Registration & Auth"])
def login_student(
    payload: StudentLoginRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Authenticate an existing student or teacher and return session token + portal profile."""
    started = time.perf_counter()
    student = db.scalar(select(Student).where(Student.email == payload.email))
    if student is None or not verify_password(payload.password, student.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    event = _record_audit_event(
        db,
        event_type="AUTH_LOGIN",
        actor_email=student.email,
        target_table="students",
        pipeline_route="client -> auth -> api -> db",
        summary=f"Authenticated {student.role} session for {student.full_name}",
        started_at=started,
    )
    loaded_student = _get_student_or_404(db, student.id)
    token = create_access_token(loaded_student.id, loaded_student.email)
    return AuthResponse(
        access_token=token,
        student=_build_student_detail(loaded_student),
        event=AuditEventOut.model_validate(event),
    )


@app.get("/api/courses", response_model=list[CourseOut], tags=["Courses & Quizzes"])
def list_courses(db: Session = Depends(get_db)) -> list[CourseOut]:
    """Return educational courses with nested learning modules and question counts."""
    courses = db.scalars(
        select(Course)
        .options(selectinload(Course.modules).selectinload(CurriculumModule.questions))
        .order_by(Course.id)
    ).all()
    return [
        CourseOut(
            id=course.id,
            code=course.code,
            title=course.title,
            subtitle=course.subtitle,
            instructor_name=course.instructor_name,
            level=course.level,
            modules=[
                CourseModuleSummary(
                    id=mod.id,
                    course_id=mod.course_id,
                    code=mod.code,
                    title=mod.title,
                    category=mod.category,
                    difficulty=mod.difficulty,
                    estimated_hours=mod.estimated_hours,
                    description=mod.description,
                    lesson_content=mod.lesson_content,
                    question_count=len(mod.questions),
                )
                for mod in sorted(course.modules, key=lambda m: m.code)
            ],
        )
        for course in courses
    ]


@app.get(
    "/api/modules/{module_id}/quiz",
    response_model=list[QuizQuestionPublic],
    tags=["Courses & Quizzes"],
)
def get_module_quiz(module_id: int, db: Session = Depends(get_db)) -> list[QuizQuestionPublic]:
    """Return interactive quiz questions for a module without leaking correct answers."""
    module = db.get(CurriculumModule, module_id)
    if module is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found.")
    questions = db.scalars(
        select(QuizQuestion).where(QuizQuestion.module_id == module_id).order_by(QuizQuestion.id)
    ).all()
    return [
        QuizQuestionPublic(
            id=q.id,
            module_id=q.module_id,
            prompt=q.prompt,
            options=json.loads(q.options_json),
        )
        for q in questions
    ]


@app.post(
    "/api/students/{student_id}/modules/{module_id}/quiz",
    response_model=QuizSubmissionResponse,
    tags=["Courses & Quizzes"],
)
def submit_module_quiz(
    student_id: int,
    module_id: int,
    payload: QuizSubmissionRequest,
    db: Session = Depends(get_db),
) -> QuizSubmissionResponse:
    """Grade quiz answers server-side, record attempt, update progress, and log telemetry."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)
    module = db.get(CurriculumModule, module_id)
    if module is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found.")

    questions = db.scalars(
        select(QuizQuestion).where(QuizQuestion.module_id == module_id).order_by(QuizQuestion.id)
    ).all()
    if not questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This module does not have quiz questions yet.",
        )

    correct_count = 0
    feedback: list[QuizQuestionFeedback] = []
    for question in questions:
        selected = payload.answers.get(question.id)
        is_correct = selected is not None and selected == question.correct_index
        if is_correct:
            correct_count += 1
        feedback.append(
            QuizQuestionFeedback(
                question_id=question.id,
                prompt=question.prompt,
                selected_index=selected,
                correct_index=question.correct_index,
                is_correct=is_correct,
                explanation=question.explanation,
            )
        )

    total_questions = len(questions)
    score_pct = round((correct_count / total_questions) * 100)
    passed = score_pct >= 70

    attempt = QuizAttempt(
        student_id=student.id,
        module_id=module.id,
        score_pct=score_pct,
        correct_count=correct_count,
        total_questions=total_questions,
        passed=passed,
    )
    db.add(attempt)
    db.flush()

    progress_row = db.scalar(
        select(StudentProgress).where(
            StudentProgress.student_id == student.id,
            StudentProgress.module_id == module.id,
        )
    )
    if progress_row is not None:
        progress_row.score = max(progress_row.score or 0, score_pct)
        if passed:
            progress_row.status = "completed"
        elif progress_row.status == "not_started":
            progress_row.status = "in_progress"
        progress_row.updated_at = utcnow()

    if student.role == "student":
        completed_after = sum(
            1
            for item in student.progress_items
            if (item.module_id == module.id and passed)
            or (item.module_id != module.id and item.status == "completed")
        )
        if student.status == "Onboarding" and completed_after >= 1:
            student.status = "Active"
        elif completed_after == len(student.progress_items) and len(student.progress_items) > 0:
            student.status = "Graduated"

    event = _record_audit_event(
        db,
        event_type="QUIZ_SUBMITTED",
        actor_email=student.email,
        target_table="quiz_attempts",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"{student.full_name} scored {score_pct}% ({correct_count}/{total_questions}) on {module.code}",
        started_at=started,
    )

    refreshed_student = _get_student_or_404(db, student.id)
    return QuizSubmissionResponse(
        attempt=QuizAttemptOut(
            id=attempt.id,
            student_id=attempt.student_id,
            module_id=attempt.module_id,
            module_code=module.code,
            score_pct=attempt.score_pct,
            correct_count=attempt.correct_count,
            total_questions=attempt.total_questions,
            passed=attempt.passed,
            submitted_at=attempt.submitted_at,
        ),
        feedback=feedback,
        student=_build_student_detail(refreshed_student),
        event=AuditEventOut.model_validate(event),
    )


@app.get(
    "/api/tutor/{student_id}/messages",
    response_model=list[TutorMessageOut],
    tags=["AI Tutor"],
)
def get_tutor_history(student_id: int, db: Session = Depends(get_db)) -> list[TutorMessageOut]:
    """Retrieve persisted AI tutor conversation turns for a student."""
    _get_student_or_404(db, student_id)
    messages = db.scalars(
        select(TutorMessage)
        .where(TutorMessage.student_id == student_id)
        .order_by(TutorMessage.id.asc())
    ).all()
    return [TutorMessageOut.model_validate(m) for m in messages]


@app.post("/api/tutor/ask", response_model=TutorAskResponse, tags=["AI Tutor"])
def ask_ai_tutor(payload: TutorAskRequest, db: Session = Depends(get_db)) -> TutorAskResponse:
    """Answer a student question using curriculum-grounded AI tutoring and persist history."""
    started = time.perf_counter()
    student = _get_student_or_404(db, payload.student_id)
    module: CurriculumModule | None = None
    if payload.module_id is not None:
        module = db.scalar(
            select(CurriculumModule)
            .options(selectinload(CurriculumModule.questions))
            .where(CurriculumModule.id == payload.module_id)
        )
        if module is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found.")

    recent_attempts = sorted(student.quiz_attempts, key=lambda a: a.id, reverse=True)
    answer_text, suggestions, context_summary = generate_tutor_reply(
        student=student,
        module=module,
        question=payload.question.strip(),
        recent_attempts=recent_attempts,
    )

    user_msg = TutorMessage(
        student_id=student.id,
        module_id=module.id if module else None,
        role="user",
        content=payload.question.strip(),
        context_summary=context_summary,
    )
    assistant_msg = TutorMessage(
        student_id=student.id,
        module_id=module.id if module else None,
        role="assistant",
        content=answer_text,
        context_summary=context_summary,
    )
    db.add_all([user_msg, assistant_msg])
    db.flush()

    event = _record_audit_event(
        db,
        event_type="AI_TUTOR_QUERY",
        actor_email=student.email,
        target_table="tutor_messages",
        pipeline_route="client -> api -> ai-tutor -> db",
        summary=f"AI Tutor assisted {student.full_name} on {module.code if module else student.track}",
        started_at=started,
    )

    db.refresh(user_msg)
    db.refresh(assistant_msg)
    return TutorAskResponse(
        user_message=TutorMessageOut.model_validate(user_msg),
        assistant_message=TutorMessageOut.model_validate(assistant_msg),
        suggestions=suggestions,
        event=AuditEventOut.model_validate(event),
    )


@app.get("/api/students", response_model=list[StudentSummary], tags=["Students & Dashboards"])
def list_students(
    track: str | None = Query(default=None),
    student_status: str | None = Query(default=None, alias="status"),
    role: str | None = Query(default="student"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[StudentSummary]:
    """List enrolled students (or all accounts) with optional track, status, and text search."""
    stmt = (
        select(Student)
        .options(
            selectinload(Student.progress_items).selectinload(StudentProgress.module),
            selectinload(Student.quiz_attempts),
        )
        .order_by(Student.created_at.desc(), Student.id.desc())
    )
    if role and role != "all":
        stmt = stmt.where(Student.role == role)
    if track and track != "All":
        stmt = stmt.where(Student.track == track)
    if student_status and student_status != "All":
        stmt = stmt.where(Student.status == student_status)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            Student.full_name.ilike(pattern)
            | Student.email.ilike(pattern)
            | Student.university.ilike(pattern)
        )

    students = db.scalars(stmt).all()
    return [_build_student_summary(s) for s in students]


@app.get("/api/students/{student_id}", response_model=StudentDetail, tags=["Students & Dashboards"])
def get_student(student_id: int, db: Session = Depends(get_db)) -> StudentDetail:
    """Fetch full profile, module progress matrix, and quiz history for a single account."""
    student = _get_student_or_404(db, student_id)
    return _build_student_detail(student)


@app.patch(
    "/api/students/{student_id}/progress",
    response_model=StudentDetail,
    tags=["Students & Dashboards"],
)
def update_student_progress(
    student_id: int,
    payload: ProgressUpdateRequest,
    db: Session = Depends(get_db),
) -> StudentDetail:
    """Update module completion status and score for a student."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)

    progress_row = db.scalar(
        select(StudentProgress)
        .options(selectinload(StudentProgress.module))
        .where(
            StudentProgress.student_id == student_id,
            StudentProgress.module_id == payload.module_id,
        )
    )
    if progress_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Module {payload.module_id} is not assigned to student {student_id}.",
        )

    progress_row.status = payload.status
    if payload.score is not None:
        progress_row.score = payload.score
    elif payload.status == "completed" and progress_row.score is None:
        progress_row.score = 92
    elif payload.status == "not_started":
        progress_row.score = None
    progress_row.updated_at = utcnow()

    if student.role == "student":
        completed_after = sum(
            1
            for item in student.progress_items
            if (item.module_id == payload.module_id and payload.status == "completed")
            or (item.module_id != payload.module_id and item.status == "completed")
        )
        if student.status == "Onboarding" and completed_after >= 1:
            student.status = "Active"
        elif completed_after == len(student.progress_items) and len(student.progress_items) > 0:
            student.status = "Graduated"

    _record_audit_event(
        db,
        event_type="PROGRESS_UPDATED",
        actor_email=student.email,
        target_table="student_progress",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"{student.full_name} set {progress_row.module.code} to {payload.status}",
        started_at=started,
    )

    refreshed = _get_student_or_404(db, student_id)
    return _build_student_detail(refreshed)


@app.patch(
    "/api/students/{student_id}/status",
    response_model=StudentDetail,
    tags=["Students & Dashboards"],
)
def update_student_status(
    student_id: int,
    payload: StudentStatusUpdateRequest,
    db: Session = Depends(get_db),
) -> StudentDetail:
    """Update a student's cohort status (Onboarding, Active, Graduated)."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)
    previous = student.status
    student.status = payload.status

    _record_audit_event(
        db,
        event_type="STATUS_CHANGED",
        actor_email=student.email,
        target_table="students",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"{student.full_name} status changed {previous} -> {payload.status}",
        started_at=started,
    )
    refreshed = _get_student_or_404(db, student_id)
    return _build_student_detail(refreshed)


@app.patch(
    "/api/teacher/students/{student_id}/feedback",
    response_model=StudentDetail,
    tags=["Teacher Tools"],
)
def save_teacher_feedback(
    student_id: int,
    payload: TeacherFeedbackRequest,
    db: Session = Depends(get_db),
) -> StudentDetail:
    """Save instructor mentoring feedback for a student and log telemetry."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)
    student.teacher_feedback = payload.feedback

    _record_audit_event(
        db,
        event_type="TEACHER_FEEDBACK",
        actor_email="prof.chen@nexusai.dev",
        target_table="students",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Instructor updated mentoring note for {student.full_name}",
        started_at=started,
    )
    refreshed = _get_student_or_404(db, student_id)
    return _build_student_detail(refreshed)


@app.post(
    "/api/teacher/modules",
    response_model=CourseModuleSummary,
    status_code=status.HTTP_201_CREATED,
    tags=["Teacher Tools"],
)
def teacher_create_module(
    payload: TeacherCreateModuleRequest,
    db: Session = Depends(get_db),
) -> CourseModuleSummary:
    """Allow an instructor to publish a new learning module and enroll all students."""
    started = time.perf_counter()
    course = db.get(Course, payload.course_id)
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found.")

    dup = db.scalar(select(CurriculumModule).where(CurriculumModule.code == payload.code))
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Module code {payload.code} already exists.",
        )

    module = CurriculumModule(
        course_id=course.id,
        code=payload.code,
        title=payload.title.strip(),
        category=payload.category.strip(),
        difficulty=payload.difficulty,
        estimated_hours=payload.estimated_hours,
        description=payload.description.strip(),
        lesson_content=payload.lesson_content.strip(),
    )
    db.add(module)
    db.flush()

    all_accounts = db.scalars(select(Student)).all()
    for account in all_accounts:
        db.add(
            StudentProgress(
                student_id=account.id,
                module_id=module.id,
                status="completed" if account.role == "teacher" else "not_started",
                score=100 if account.role == "teacher" else None,
            )
        )

    _record_audit_event(
        db,
        event_type="MODULE_PUBLISHED",
        actor_email="prof.chen@nexusai.dev",
        target_table="modules",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Published new module {module.code}: {module.title}",
        started_at=started,
    )

    return CourseModuleSummary(
        id=module.id,
        course_id=module.course_id,
        code=module.code,
        title=module.title,
        category=module.category,
        difficulty=module.difficulty,
        estimated_hours=module.estimated_hours,
        description=module.description,
        lesson_content=module.lesson_content,
        question_count=0,
    )


@app.post(
    "/api/teacher/modules/{module_id}/questions",
    response_model=QuizQuestionPublic,
    status_code=status.HTTP_201_CREATED,
    tags=["Teacher Tools"],
)
def teacher_add_quiz_question(
    module_id: int,
    payload: TeacherCreateQuestionRequest,
    db: Session = Depends(get_db),
) -> QuizQuestionPublic:
    """Allow an instructor to append a new quiz assessment question to a module."""
    started = time.perf_counter()
    module = db.get(CurriculumModule, module_id)
    if module is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found.")
    if payload.correct_index >= len(payload.options):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="correct_index must refer to a valid option index.",
        )

    question = QuizQuestion(
        module_id=module.id,
        prompt=payload.prompt.strip(),
        options_json=json.dumps([opt.strip() for opt in payload.options]),
        correct_index=payload.correct_index,
        explanation=payload.explanation.strip(),
    )
    db.add(question)
    db.flush()

    _record_audit_event(
        db,
        event_type="QUIZ_AUTHORED",
        actor_email="prof.chen@nexusai.dev",
        target_table="quiz_questions",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Added quiz question to {module.code}",
        started_at=started,
    )

    return QuizQuestionPublic(
        id=question.id,
        module_id=question.module_id,
        prompt=question.prompt,
        options=json.loads(question.options_json),
    )


@app.post(
    "/api/students/{student_id}/photo",
    response_model=PhotoUploadResponse,
    tags=["Virtual ID & Photos"],
)
async def upload_student_photo(
    student_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> PhotoUploadResponse:
    """Upload and persist a student/faculty photo (PNG, JPEG, WebP up to 5 MB)."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)

    raw_bytes = await file.read()
    if len(raw_bytes) > 5 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Photo size must be 5 MB or smaller.",
        )

    detected = _detect_image_type(raw_bytes)
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload a PNG, JPEG, or WebP photo.",
        )

    ext, _media_type = detected
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    _remove_avatar_file(student.photo_filename)

    new_filename = f"student_{student.id}_{int(time.time() * 1000)}.{ext}"
    (AVATAR_DIR / new_filename).write_bytes(raw_bytes)
    student.photo_filename = new_filename

    event = _record_audit_event(
        db,
        event_type="PHOTO_UPLOADED",
        actor_email=student.email,
        target_table="students",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Uploaded Virtual ID photo for {student.full_name}",
        started_at=started,
    )
    refreshed = _get_student_or_404(db, student.id)
    return PhotoUploadResponse(
        student=_build_student_detail(refreshed),
        photo_url=_student_photo_url(refreshed),
        event=AuditEventOut.model_validate(event),
    )


@app.get("/api/students/{student_id}/photo", tags=["Virtual ID & Photos"])
def get_student_photo(student_id: int, db: Session = Depends(get_db)) -> FileResponse:
    """Serve the persisted photo for a registered student or faculty member."""
    student = _get_student_or_404(db, student_id)
    if not student.photo_filename:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No photo uploaded.")

    file_path = AVATAR_DIR / Path(student.photo_filename).name
    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo file missing.")

    ext = file_path.suffix.lower()
    media_type = (
        "image/png" if ext == ".png" else "image/webp" if ext == ".webp" else "image/jpeg"
    )
    return FileResponse(
        path=file_path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.delete(
    "/api/students/{student_id}/photo",
    response_model=StudentDetail,
    tags=["Virtual ID & Photos"],
)
def delete_student_photo(student_id: int, db: Session = Depends(get_db)) -> StudentDetail:
    """Remove a student's uploaded photo from disk and SQLite."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)
    _remove_avatar_file(student.photo_filename)
    student.photo_filename = ""

    _record_audit_event(
        db,
        event_type="PHOTO_REMOVED",
        actor_email=student.email,
        target_table="students",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Removed Virtual ID photo for {student.full_name}",
        started_at=started,
    )
    refreshed = _get_student_or_404(db, student.id)
    return _build_student_detail(refreshed)


@app.patch(
    "/api/students/{student_id}/id-theme",
    response_model=StudentDetail,
    tags=["Virtual ID & Photos"],
)
def update_id_theme(
    student_id: int,
    payload: IdThemeUpdateRequest,
    db: Session = Depends(get_db),
) -> StudentDetail:
    """Persist the student's preferred Virtual ID Card color theme."""
    student = _get_student_or_404(db, student_id)
    student.id_theme = payload.id_theme
    db.commit()
    refreshed = _get_student_or_404(db, student.id)
    return _build_student_detail(refreshed)


def _get_teacher_or_404(db: Session, teacher_id: int) -> Student:
    teacher = db.scalar(
        select(Student).where(Student.id == teacher_id, Student.role == "teacher")
    )
    if teacher is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Teacher {teacher_id} not found.",
        )
    return teacher


def _compute_attendance_stats(records: list[AttendanceRecord]) -> tuple[int, int, int, int, int, float]:
    total = len(records)
    present = sum(1 for r in records if r.status == "present")
    late = sum(1 for r in records if r.status == "late")
    absent = sum(1 for r in records if r.status == "absent")
    excused = sum(1 for r in records if r.status == "excused")
    pct = round(((present + excused + late * 0.5) / total) * 100, 1) if total > 0 else 0.0
    return total, present, late, absent, excused, pct


def _serialize_attendance_record(rec: AttendanceRecord) -> AttendanceRecordOut:
    return AttendanceRecordOut(
        id=rec.id,
        student_id=rec.student_id,
        student_name=rec.student.full_name,
        student_email=rec.student.email,
        student_track=rec.student.track,
        teacher_id=rec.teacher_id,
        teacher_name=rec.teacher.full_name,
        course_id=rec.course_id,
        course_code=rec.course.code if rec.course else None,
        session_date=rec.session_date,
        status=rec.status,  # type: ignore[arg-type]
        remarks=rec.remarks,
        recorded_at=rec.recorded_at,
    )


def _upsert_attendance_row(
    db: Session,
    *,
    student_id: int,
    teacher_id: int,
    course_id: int | None,
    session_date: str,
    status_val: str,
    remarks: str,
) -> AttendanceRecord:
    existing = db.scalar(
        select(AttendanceRecord).where(
            AttendanceRecord.student_id == student_id,
            AttendanceRecord.teacher_id == teacher_id,
            AttendanceRecord.session_date == session_date,
        )
    )
    if existing is not None:
        existing.status = status_val
        existing.remarks = remarks
        existing.course_id = course_id
        existing.recorded_at = utcnow()
        return existing

    row = AttendanceRecord(
        student_id=student_id,
        teacher_id=teacher_id,
        course_id=course_id,
        session_date=session_date,
        status=status_val,
        remarks=remarks,
    )
    db.add(row)
    return row


@app.get("/api/teachers", response_model=list[TeacherSummary], tags=["Attendance & Teachers"])
def list_teachers(db: Session = Depends(get_db)) -> list[TeacherSummary]:
    """List all registered faculty/teacher accounts for attendance and portal operations."""
    teachers = db.scalars(
        select(Student).where(Student.role == "teacher").order_by(Student.id.asc())
    ).all()
    return [
        TeacherSummary(
            id=t.id,
            full_name=t.full_name,
            email=t.email,
            university=t.university,
            track=t.track,
        )
        for t in teachers
    ]


@app.get(
    "/api/attendance/teacher/{teacher_id}",
    response_model=TeacherAttendanceOverviewResponse,
    tags=["Attendance & Teachers"],
)
def get_teacher_attendance(
    teacher_id: int,
    session_date: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> TeacherAttendanceOverviewResponse:
    """Return every student's attendance status on session_date and cumulative totals for one teacher."""
    teacher = _get_teacher_or_404(db, teacher_id)
    target_date = session_date or datetime.now(timezone.utc).date().isoformat()

    students = db.scalars(
        select(Student).where(Student.role == "student").order_by(Student.full_name.asc())
    ).all()
    teacher_records = db.scalars(
        select(AttendanceRecord).where(AttendanceRecord.teacher_id == teacher.id)
    ).all()

    by_student: dict[int, list[AttendanceRecord]] = {}
    for rec in teacher_records:
        by_student.setdefault(rec.student_id, []).append(rec)

    rows: list[TeacherStudentAttendanceRow] = []
    for st in students:
        recs = by_student.get(st.id, [])
        total, present, late, absent, excused, pct = _compute_attendance_stats(recs)
        day_row = next((r for r in recs if r.session_date == target_date), None)
        rows.append(
            TeacherStudentAttendanceRow(
                student_id=st.id,
                student_name=st.full_name,
                student_email=st.email,
                student_track=st.track,
                badge_code=_student_badge_code(st),
                teacher_id=teacher.id,
                teacher_name=teacher.full_name,
                session_date=target_date,
                session_status=day_row.status if day_row else None,  # type: ignore[arg-type]
                session_remarks=day_row.remarks if day_row else "",
                session_course_id=day_row.course_id if day_row else None,
                total_sessions=total,
                present_count=present,
                late_count=late,
                absent_count=absent,
                excused_count=excused,
                attendance_pct=pct,
            )
        )

    return TeacherAttendanceOverviewResponse(
        teacher=TeacherSummary(
            id=teacher.id,
            full_name=teacher.full_name,
            email=teacher.email,
            university=teacher.university,
            track=teacher.track,
        ),
        session_date=target_date,
        rows=rows,
    )


@app.get(
    "/api/students/{student_id}/attendance",
    response_model=StudentAttendanceResponse,
    tags=["Attendance & Teachers"],
)
def get_student_attendance(
    student_id: int,
    db: Session = Depends(get_db),
) -> StudentAttendanceResponse:
    """Return a student's attendance breakdown grouped by each teacher and chronological history."""
    student = _get_student_or_404(db, student_id)
    records = db.scalars(
        select(AttendanceRecord)
        .options(
            selectinload(AttendanceRecord.student),
            selectinload(AttendanceRecord.teacher),
            selectinload(AttendanceRecord.course),
        )
        .where(AttendanceRecord.student_id == student.id)
        .order_by(AttendanceRecord.session_date.desc(), AttendanceRecord.id.desc())
    ).all()

    total_all, _, _, _, _, overall_pct = _compute_attendance_stats(records)

    grouped: dict[int, list[AttendanceRecord]] = {}
    for rec in records:
        grouped.setdefault(rec.teacher_id, []).append(rec)

    by_teacher: list[StudentTeacherAttendanceSummary] = []
    for t_id, t_recs in grouped.items():
        teacher_obj = t_recs[0].teacher
        t_total, present, late, absent, excused, pct = _compute_attendance_stats(t_recs)
        by_teacher.append(
            StudentTeacherAttendanceSummary(
                teacher_id=t_id,
                teacher_name=teacher_obj.full_name,
                teacher_email=teacher_obj.email,
                total_sessions=t_total,
                present_count=present,
                late_count=late,
                absent_count=absent,
                excused_count=excused,
                attendance_pct=pct,
            )
        )
    by_teacher.sort(key=lambda item: item.teacher_name)

    return StudentAttendanceResponse(
        student_id=student.id,
        overall_attendance_pct=overall_pct,
        total_sessions=total_all,
        by_teacher=by_teacher,
        records=[_serialize_attendance_record(r) for r in records],
    )


@app.put(
    "/api/attendance",
    response_model=AttendanceMarkResponse,
    tags=["Attendance & Teachers"],
)
def mark_student_attendance(
    payload: AttendanceMarkRequest,
    db: Session = Depends(get_db),
) -> AttendanceMarkResponse:
    """Record or update attendance for one student under a specific teacher and date."""
    started = time.perf_counter()
    student = _get_student_or_404(db, payload.student_id)
    teacher = _get_teacher_or_404(db, payload.teacher_id)
    if payload.course_id is not None and db.get(Course, payload.course_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found.")

    row = _upsert_attendance_row(
        db,
        student_id=student.id,
        teacher_id=teacher.id,
        course_id=payload.course_id,
        session_date=payload.session_date,
        status_val=payload.status,
        remarks=payload.remarks,
    )
    db.flush()

    event = _record_audit_event(
        db,
        event_type="ATTENDANCE_MARKED",
        actor_email=teacher.email,
        target_table="attendance_records",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"{teacher.full_name} marked {student.full_name} {payload.status} ({payload.session_date})",
        started_at=started,
    )

    loaded = db.scalar(
        select(AttendanceRecord)
        .options(
            selectinload(AttendanceRecord.student),
            selectinload(AttendanceRecord.teacher),
            selectinload(AttendanceRecord.course),
        )
        .where(AttendanceRecord.id == row.id)
    )
    assert loaded is not None
    return AttendanceMarkResponse(
        record=_serialize_attendance_record(loaded),
        event=AuditEventOut.model_validate(event),
    )


@app.post(
    "/api/attendance/bulk",
    response_model=TeacherAttendanceOverviewResponse,
    tags=["Attendance & Teachers"],
)
def bulk_mark_attendance(
    payload: AttendanceBulkMarkRequest,
    db: Session = Depends(get_db),
) -> TeacherAttendanceOverviewResponse:
    """Bulk mark or update attendance for multiple students under one teacher and date."""
    started = time.perf_counter()
    teacher = _get_teacher_or_404(db, payload.teacher_id)
    if payload.course_id is not None and db.get(Course, payload.course_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found.")

    for entry in payload.entries:
        _get_student_or_404(db, entry.student_id)
        _upsert_attendance_row(
            db,
            student_id=entry.student_id,
            teacher_id=teacher.id,
            course_id=payload.course_id,
            session_date=payload.session_date,
            status_val=entry.status,
            remarks=entry.remarks.strip(),
        )
    db.flush()

    _record_audit_event(
        db,
        event_type="ATTENDANCE_BULK_MARKED",
        actor_email=teacher.email,
        target_table="attendance_records",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"{teacher.full_name} updated {len(payload.entries)} attendance record(s) for {payload.session_date}",
        started_at=started,
    )
    return get_teacher_attendance(teacher.id, session_date=payload.session_date, db=db)


@app.delete("/api/teacher/students", status_code=status.HTTP_200_OK, tags=["Teacher Tools"])
def clear_all_students(db: Session = Depends(get_db)) -> dict[str, str | int]:
    """Delete all student accounts and cascade-clear their progress, quizzes, and tutor history."""
    started = time.perf_counter()
    students = db.scalars(select(Student).where(Student.role == "student")).all()
    deleted_count = len(students)
    for student in students:
        _remove_avatar_file(student.photo_filename)
        db.delete(student)
    db.flush()

    _record_audit_event(
        db,
        event_type="STUDENTS_CLEARED",
        actor_email="prof.chen@nexusai.dev",
        target_table="students",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Cleared all {deleted_count} student records from the database",
        started_at=started,
    )
    return {
        "deleted_count": deleted_count,
        "message": f"Cleared {deleted_count} student record(s).",
    }


@app.delete("/api/students/{student_id}", status_code=status.HTTP_200_OK, tags=["Students & Dashboards"])
def delete_student(student_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    """Remove a student record and cascade-delete their progress, quiz attempts, and tutor logs."""
    started = time.perf_counter()
    student = _get_student_or_404(db, student_id)
    email = student.email
    name = student.full_name
    _remove_avatar_file(student.photo_filename)
    db.delete(student)
    db.flush()

    _record_audit_event(
        db,
        event_type="STUDENT_REMOVED",
        actor_email=email,
        target_table="students",
        pipeline_route="client -> api -> db -> dashboard",
        summary=f"Removed student record for {name}",
        started_at=started,
    )
    return {"message": f"Deleted student {name}."}


@app.get("/api/dashboard/summary", response_model=DashboardSummaryResponse, tags=["Students & Dashboards"])
def get_dashboard_summary(db: Session = Depends(get_db)) -> DashboardSummaryResponse:
    """Aggregate live cohort metrics, quiz scores, track breakdown, and audit events."""
    students = db.scalars(
        select(Student)
        .options(selectinload(Student.progress_items), selectinload(Student.quiz_attempts))
        .where(Student.role == "student")
    ).all()
    modules = db.scalars(select(CurriculumModule).order_by(CurriculumModule.code)).all()
    total_courses = db.scalar(select(func.count(Course.id))) or 0

    total_students = len(students)
    active_students = sum(1 for s in students if s.status == "Active")
    onboarding_students = sum(1 for s in students if s.status == "Onboarding")
    graduated_students = sum(1 for s in students if s.status == "Graduated")

    summaries = [_build_student_summary(s) for s in students]
    avg_completion = (
        round(sum(s.completion_pct for s in summaries) / total_students, 1)
        if total_students > 0
        else 0.0
    )

    student_ids = {s.id for s in students}
    all_attempts = [
        a for a in db.scalars(select(QuizAttempt)).all() if a.student_id in student_ids
    ]
    avg_quiz_score = (
        round(sum(a.score_pct for a in all_attempts) / len(all_attempts), 1)
        if all_attempts
        else 0.0
    )

    track_groups: dict[str, list[float]] = {}
    for summary in summaries:
        track_groups.setdefault(summary.track, []).append(summary.completion_pct)

    track_breakdown = [
        TrackBreakdownItem(
            track=track,
            student_count=len(pcts),
            avg_completion_pct=round(sum(pcts) / len(pcts), 1),
        )
        for track, pcts in sorted(track_groups.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    ]

    all_progress = [
        p for p in db.scalars(select(StudentProgress)).all() if p.student_id in student_ids
    ]
    progress_by_module: dict[int, list[StudentProgress]] = {}
    for row in all_progress:
        progress_by_module.setdefault(row.module_id, []).append(row)

    attempts_by_module: dict[int, list[QuizAttempt]] = {}
    for att in all_attempts:
        attempts_by_module.setdefault(att.module_id, []).append(att)

    module_stats: list[ModuleStatItem] = []
    for mod in modules:
        rows = progress_by_module.get(mod.id, [])
        mod_attempts = attempts_by_module.get(mod.id, [])
        completed_count = sum(1 for r in rows if r.status == "completed")
        in_progress_count = sum(1 for r in rows if r.status == "in_progress")
        pct = round((completed_count / total_students) * 100, 1) if total_students > 0 else 0.0
        avg_mod_quiz = (
            round(sum(a.score_pct for a in mod_attempts) / len(mod_attempts), 1)
            if mod_attempts
            else None
        )
        module_stats.append(
            ModuleStatItem(
                module_id=mod.id,
                code=mod.code,
                title=mod.title,
                category=mod.category,
                completed_count=completed_count,
                in_progress_count=in_progress_count,
                completion_pct=pct,
                avg_quiz_score=avg_mod_quiz,
                attempts_count=len(mod_attempts),
            )
        )

    recent_events = db.scalars(
        select(AuditEvent).order_by(AuditEvent.id.desc()).limit(15)
    ).all()
    total_events = db.scalar(select(func.count(AuditEvent.id))) or 0

    return DashboardSummaryResponse(
        total_students=total_students,
        active_students=active_students,
        onboarding_students=onboarding_students,
        graduated_students=graduated_students,
        total_courses=total_courses,
        total_modules=len(modules),
        total_quiz_attempts=len(all_attempts),
        avg_completion_pct=avg_completion,
        avg_quiz_score=avg_quiz_score,
        total_audit_events=total_events,
        db_dialect=_db_dialect(db),
        track_breakdown=track_breakdown,
        module_stats=module_stats,
        table_counts=_get_table_counts(db),
        recent_events=[AuditEventOut.model_validate(e) for e in recent_events],
    )


@app.get(
    "/api/architecture/telemetry",
    response_model=ArchitectureTelemetryResponse,
    tags=["Core Architecture"],
)
def get_architecture_telemetry(db: Session = Depends(get_db)) -> ArchitectureTelemetryResponse:
    """Return live architecture node states bound directly to database telemetry."""
    db.execute(text("SELECT 1"))
    summary = get_dashboard_summary(db)
    avg_latency = db.scalar(select(func.avg(AuditEvent.latency_ms))) or 1.0
    tutor_turns = db.scalar(select(func.count(TutorMessage.id))) or 0

    nodes = [
        ArchitectureNodeInfo(
            id="web-client",
            label="React + 3D Learning Portal",
            layer="Presentation Layer",
            role="Interactive 3D canvas, courses & quiz runner, AI tutor chat, and role dashboards.",
            tech_stack=["React 19", "TypeScript", "Vite", "Three.js WebGL"],
            status="Online",
            metric_label="3D Telemetry Sync",
            metric_value="60 FPS / Live",
            endpoints=["GET /", "GET /api/courses"],
        ),
        ArchitectureNodeInfo(
            id="auth-gateway",
            label="Registration & Role Auth",
            layer="Identity & Onboarding",
            role="Student & teacher registration, PBKDF2-SHA256 hashing, and signed session tokens.",
            tech_stack=["Pydantic v2", "PBKDF2-HMAC", "Role Provisioning"],
            status="Verified",
            metric_label="Active Learners",
            metric_value=f"{summary.total_students} students",
            endpoints=["POST /api/auth/register", "POST /api/auth/login"],
        ),
        ArchitectureNodeInfo(
            id="fastapi-core",
            label="FastAPI Core & Quiz Engine",
            layer="Application & API Layer",
            role="Typed REST endpoints, server-side quiz grading, CORS middleware, and latency tracking.",
            tech_stack=["FastAPI", "Uvicorn ASGI", "Quiz Grader"],
            status="Healthy",
            metric_label="Mean DB Write Latency",
            metric_value=f"{avg_latency:.1f} ms",
            endpoints=["POST /api/students/{id}/modules/{mid}/quiz", "POST /api/architecture/ping"],
        ),
        ArchitectureNodeInfo(
            id="ai-tutor",
            label="AI Tutoring Engine",
            layer="Intelligence & RAG Layer",
            role="Context-grounded AI tutor reading module lessons, progress gaps, and quiz scores.",
            tech_stack=["Context RAG", "Gemini-Ready", "Persisted History"],
            status="Active",
            metric_label="Tutor Messages",
            metric_value=f"{tutor_turns} persisted",
            endpoints=["POST /api/tutor/ask", "GET /api/tutor/{id}/messages"],
        ),
        ArchitectureNodeInfo(
            id="dashboard-engine",
            label="Student & Teacher Dashboards",
            layer="Analytics & Mentorship",
            role="Student mastery tracking, instructor feedback tools, and module/quiz authoring.",
            tech_stack=["Progress Matrix", "Teacher Console", "3D Hologram Bars"],
            status="Synced",
            metric_label="Cohort Mastery / Quiz Avg",
            metric_value=f"{summary.avg_completion_pct}% / {summary.avg_quiz_score}%",
            endpoints=["GET /api/dashboard/summary", "POST /api/teacher/modules"],
        ),
        ArchitectureNodeInfo(
            id="sqlite-vault",
            label="Relational Database Vault",
            layer="Persistence Layer",
            role="9 normalized relational tables enforcing FK cascades, attendance, quizzes, and audit logs.",
            tech_stack=["SQLAlchemy 2.x", summary.db_dialect.upper(), "9 Tables"],
            status="Connected",
            metric_label="Total Records",
            metric_value=f"{sum(t.row_count for t in summary.table_counts)} rows",
            endpoints=["students", "courses", "modules", "attendance_records", "quiz_attempts"],
        ),
    ]

    return ArchitectureTelemetryResponse(
        db_dialect=summary.db_dialect,
        db_healthy=True,
        nodes=nodes,
        recent_events=summary.recent_events,
    )


@app.post("/api/architecture/ping", response_model=PipelinePingResponse, tags=["Core Architecture"])
def ping_architecture_pipeline(db: Session = Depends(get_db)) -> PipelinePingResponse:
    """Execute a real full-stack DB round-trip and emit a live audit event."""
    started = time.perf_counter()
    db.execute(text("SELECT 1"))
    event = _record_audit_event(
        db,
        event_type="DB_HEALTH_PING",
        actor_email="architect@nexusai.dev",
        target_table="audit_events",
        pipeline_route="client -> auth -> api -> ai-tutor -> db -> dashboard",
        summary="Executed live full-stack architecture round-trip verification",
        started_at=started,
    )
    return PipelinePingResponse(
        ok=True,
        latency_ms=event.latency_ms,
        db_dialect=_db_dialect(db),
        table_counts=_get_table_counts(db),
        event=AuditEventOut.model_validate(event),
    )
