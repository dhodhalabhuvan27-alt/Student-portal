"""Idempotent database seed data for Courses, Modules, Quizzes, and Faculty account."""

from __future__ import annotations

import json

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import (
    AuditEvent,
    Course,
    CurriculumModule,
    QuizQuestion,
    Student,
    StudentProgress,
)
from .security import hash_password

DEFAULT_COURSES = [
    {
        "code": "CS-FS-101",
        "title": "Full-Stack Web & 3D Interface Engineering",
        "subtitle": "Interactive 3D WebGL frontends, typed FastAPI services, and student portal workflows.",
        "instructor_name": "Dr. Evelyn Chen",
        "level": "Core Foundation",
    },
    {
        "code": "DB-SYS-201",
        "title": "Database Integration & Platform Dashboards",
        "subtitle": "Normalized relational schemas, progress analytics, and cohort observability.",
        "instructor_name": "Dr. Evelyn Chen",
        "level": "Intermediate",
    },
    {
        "code": "AI-ARCH-301",
        "title": "AI Tutoring & Core Platform Architecture",
        "subtitle": "Context-grounded AI tutoring pipelines, assessment grading, and scalable architecture.",
        "instructor_name": "Dr. Evelyn Chen",
        "level": "Advanced",
    },
]

DEFAULT_MODULES = [
    {
        "course_code": "CS-FS-101",
        "code": "WEB-101",
        "title": "Interactive 3D Web Application",
        "category": "Web & Backend",
        "difficulty": "Core",
        "estimated_hours": 10,
        "description": "Build responsive React + TypeScript interfaces paired with real-time Three.js WebGL architecture views.",
        "lesson_content": (
            "Modern AI platforms pair intuitive web dashboards with spatial 3D observability.\n"
            "- Isolate the Three.js WebGLRenderer, PerspectiveCamera, and OrbitControls inside a dedicated canvas controller.\n"
            "- Use Raycasting on pointer move and click events to inspect system nodes and smoothly animate camera focus.\n"
            "- Keep React state as the single source of truth so database mutations trigger animated 3D data-packet flows."
        ),
        "questions": [
            {
                "prompt": "Why is it best practice to encapsulate Three.js render loops outside React component state updates?",
                "options": [
                    "To prevent 60 FPS animation ticks from forcing unnecessary React DOM re-renders",
                    "Because browsers block WebGL inside React components",
                    "Because Three.js cannot read TypeScript interfaces",
                    "To avoid creating a canvas element in the DOM",
                ],
                "correct_index": 0,
                "explanation": "Running requestAnimationFrame inside a ref-managed Three.js controller keeps frame timing at 60 FPS without triggering React reconciliation every frame.",
            },
            {
                "prompt": "Which Three.js utility identifies which 3D node mesh a user clicked on screen?",
                "options": [
                    "BufferGeometryLoader",
                    "Raycaster",
                    "TextureAtlas",
                    "AudioListener",
                ],
                "correct_index": 1,
                "explanation": "THREE.Raycaster projects a ray from normalized pointer coordinates through the camera to intersect 3D scene meshes.",
            },
            {
                "prompt": "How does Vite serve frontend API calls during local full-stack development?",
                "options": [
                    "By compiling Python code into WebAssembly",
                    "By proxying /api requests to the FastAPI backend server",
                    "By reading SQLite files directly from browser JavaScript",
                    "By disabling CORS on the operating system",
                ],
                "correct_index": 1,
                "explanation": "Vite's server.proxy forwards /api traffic cleanly to FastAPI (e.g. 127.0.0.1:8000) without mixed-origin hassle.",
            },
        ],
    },
    {
        "course_code": "CS-FS-101",
        "code": "API-201",
        "title": "FastAPI Backend & REST Architecture",
        "category": "Web & Backend",
        "difficulty": "Core",
        "estimated_hours": 12,
        "description": "Design typed Pydantic v2 contracts, dependency-injected routes, middleware latency headers, and OpenAPI docs.",
        "lesson_content": (
            "FastAPI enforces end-to-end type safety between client payloads and database operations.\n"
            "- Define strict Pydantic v2 request/response models to reject malformed inputs with HTTP 422 before hitting the DB.\n"
            "- Use Depends(get_db) to scope SQLAlchemy sessions per HTTP request with guaranteed cleanup.\n"
            "- Instrument HTTP middleware to measure and expose X-Process-Time-Ms latency metrics."
        ),
        "questions": [
            {
                "prompt": "What HTTP status code should a registration endpoint return when an email already exists?",
                "options": ["200 OK", "404 Not Found", "409 Conflict", "500 Internal Server Error"],
                "correct_index": 2,
                "explanation": "409 Conflict accurately communicates a uniqueness constraint collision on an existing email resource.",
            },
            {
                "prompt": "What is the primary role of Depends(get_db) in FastAPI route handlers?",
                "options": [
                    "Compiling SQL queries into static HTML",
                    "Provisioning a request-scoped database session and closing it after the response",
                    "Caching all responses in localStorage",
                    "Encrypting CSS stylesheets",
                ],
                "correct_index": 1,
                "explanation": "Generator dependencies yield a clean SQLAlchemy Session for the request and guarantee session.close() in finally.",
            },
        ],
    },
    {
        "course_code": "DB-SYS-201",
        "code": "REG-202",
        "title": "Student Registration & Auth Gateway",
        "category": "Dashboards & Auth",
        "difficulty": "Intermediate",
        "estimated_hours": 8,
        "description": "Implement validation, PBKDF2 password hashing, signed session tokens, and onboarding state transitions.",
        "lesson_content": (
            "Secure registration turns prospective learners into stateful, trackable cohort accounts.\n"
            "- Never store plaintext passwords; salt and stretch credentials with PBKDF2-HMAC-SHA256.\n"
            "- Normalize email casing on both registration and login to prevent duplicate or unreachable accounts.\n"
            "- Initialize per-student curriculum progress rows atomically in the same registration transaction."
        ),
        "questions": [
            {
                "prompt": "Why should each user's password hash include a unique random salt?",
                "options": [
                    "To make passwords shorter in the database",
                    "To ensure identical passwords produce distinct hashes and defeat rainbow tables",
                    "To allow passwords to be decrypted back to plaintext",
                    "To bypass HTTPS requirements",
                ],
                "correct_index": 1,
                "explanation": "Unique random salts defeat precomputed rainbow tables and prevent attackers from spotting duplicate passwords.",
            },
            {
                "prompt": "What happens in the database right after a new student registers?",
                "options": [
                    "All existing students are deleted",
                    "Progress tracking rows are provisioned across all curriculum modules",
                    "The database switches to read-only mode",
                    "Only an audit log is saved without a student row",
                ],
                "correct_index": 1,
                "explanation": "Provisioning StudentProgress rows at registration lets dashboards immediately track module completion.",
            },
        ],
    },
    {
        "course_code": "DB-SYS-201",
        "code": "DB-204",
        "title": "Relational Database Integration",
        "category": "Database",
        "difficulty": "Intermediate",
        "estimated_hours": 14,
        "description": "Model normalized foreign-key schemas in SQLAlchemy 2.x with SQLite/PostgreSQL portability and audit logging.",
        "lesson_content": (
            "Relational databases preserve data integrity across students, courses, quiz attempts, and telemetry.\n"
            "- Enforce foreign keys and unique constraints (e.g. UniqueConstraint(student_id, module_id)) at the schema level.\n"
            "- Use selectinload() eager loading when fetching student profiles with nested progress to prevent N+1 queries.\n"
            "- Abstract DATABASE_URL so local SQLite development seamlessly promotes to managed PostgreSQL."
        ),
        "questions": [
            {
                "prompt": "Which SQLAlchemy loading strategy prevents N+1 queries when reading a list of students and their progress?",
                "options": ["selectinload()", "sleep_load()", "raw_string_split()", "lazy_loop()"],
                "correct_index": 0,
                "explanation": "selectinload() executes a single batched IN query for related rows instead of querying once per student.",
            },
            {
                "prompt": "What does ON DELETE CASCADE on student_progress.student_id guarantee?",
                "options": [
                    "Students cannot update their bio",
                    "Removing a student automatically deletes orphaned progress records",
                    "Module definitions are deleted when a student logs out",
                    "Database tables cannot be indexed",
                ],
                "correct_index": 1,
                "explanation": "Cascading deletes preserve referential integrity by cleaning up dependent progress rows when a parent student is removed.",
            },
        ],
    },
    {
        "course_code": "AI-ARCH-301",
        "code": "DASH-301",
        "title": "Real-Time Cohort & Student Dashboards",
        "category": "Dashboards & Auth",
        "difficulty": "Intermediate",
        "estimated_hours": 10,
        "description": "Aggregate module completion rates, track distributions, and live telemetry streams for students and teachers.",
        "lesson_content": (
            "Role-specific dashboards transform raw relational tables into actionable insights.\n"
            "- Student dashboards highlight next modules, assessment scores, study hours, and instructor mentoring notes.\n"
            "- Teacher dashboards surface cohort completion averages, quiz pass rates, and struggling learners.\n"
            "- Live AuditEvent logs unify dashboard timelines with real-time 3D visual feedback."
        ),
        "questions": [
            {
                "prompt": "Which data combination powers an effective teacher intervention view?",
                "options": [
                    "Only user browser user-agent strings",
                    "Student completion percentage, quiz attempt pass rates, and instructor feedback notes",
                    "Randomly generated demo numbers disconnected from the DB",
                    "Raw binary password hashes",
                ],
                "correct_index": 1,
                "explanation": "Combining live completion metrics, quiz scores, and stored instructor notes lets teachers pinpoint and mentor learners.",
            },
            {
                "prompt": "How can a frontend dashboard stay aligned with the 3D Core Architecture scene?",
                "options": [
                    "By querying the same live summary and telemetry endpoints after each mutation",
                    "By hardcoding metrics in HTML comments",
                    "By requiring a manual server restart after every click",
                    "By storing telemetry only in session cookies",
                ],
                "correct_index": 0,
                "explanation": "Sharing live FastAPI summary and telemetry state updates both UI cards and 3D scene bars simultaneously.",
            },
        ],
    },
    {
        "course_code": "AI-ARCH-301",
        "code": "ARCH-305",
        "title": "AI Tutoring & Core Platform Architecture",
        "category": "Architecture",
        "difficulty": "Advanced",
        "estimated_hours": 16,
        "description": "Orchestrate context-grounded AI tutoring, automated quiz grading, and resilient multi-layer architecture.",
        "lesson_content": (
            "AI-native learning platforms ground tutor responses in each learner's real state.\n"
            "- Retrieve the student's completed modules, active lesson text, and recent quiz attempts before prompting the AI Tutor.\n"
            "- Persist tutor turns in tutor_messages so learners keep continuity across sessions.\n"
            "- Provide deterministic curriculum-grounded fallback reasoning so tutoring remains reliable even offline."
        ),
        "questions": [
            {
                "prompt": "What makes an AI Tutor 'context-grounded' inside a student learning portal?",
                "options": [
                    "Ignoring which course the student is enrolled in",
                    "Injecting the student's active module content, progress state, and quiz history into the tutor context",
                    "Returning identical static text for every question",
                    "Deleting quiz history before answering",
                ],
                "correct_index": 1,
                "explanation": "Grounding replies in live module content and the learner's own progress makes explanations targeted and accurate.",
            },
            {
                "prompt": "Why should quiz grading always execute on the backend server rather than only in browser JavaScript?",
                "options": [
                    "So the answer key stays protected and scores persist reliably in the database",
                    "Because JavaScript cannot add integers",
                    "To prevent CSS styles from loading",
                    "Because SQLite only runs inside React",
                ],
                "correct_index": 0,
                "explanation": "Server-side grading hides answer keys from the client, enforces integrity, and atomically records attempts & progress.",
            },
        ],
    },
]


def seed_database(db: Session) -> None:
    """Populate initial courses, modules, quizzes, and default faculty account if empty."""
    existing_courses = db.scalar(select(func.count(Course.id))) or 0
    if existing_courses == 0:
        for course_data in DEFAULT_COURSES:
            db.add(Course(**course_data))
        db.commit()

    courses_by_code = {c.code: c for c in db.scalars(select(Course)).all()}

    existing_modules = db.scalar(select(func.count(CurriculumModule.id))) or 0
    if existing_modules == 0:
        for mod_data in DEFAULT_MODULES:
            course = courses_by_code[mod_data["course_code"]]
            module = CurriculumModule(
                course_id=course.id,
                code=mod_data["code"],
                title=mod_data["title"],
                category=mod_data["category"],
                difficulty=mod_data["difficulty"],
                estimated_hours=mod_data["estimated_hours"],
                description=mod_data["description"],
                lesson_content=mod_data["lesson_content"],
            )
            db.add(module)
            db.flush()
            for q in mod_data["questions"]:
                db.add(
                    QuizQuestion(
                        module_id=module.id,
                        prompt=q["prompt"],
                        options_json=json.dumps(q["options"]),
                        correct_index=q["correct_index"],
                        explanation=q["explanation"],
                    )
                )
        db.commit()

    modules_by_code = {m.code: m for m in db.scalars(select(CurriculumModule)).all()}

    existing_teacher = db.scalar(
        select(func.count(Student.id)).where(Student.role == "teacher")
    ) or 0
    if existing_teacher == 0:
        teacher = Student(
            full_name="Dr. Evelyn Chen",
            email="prof.chen@nexusai.dev",
            university="NexusAI Faculty",
            track="B.Eng (Hons) CSE Specialisation in AI and ML",
            cohort_year="2026",
            role="teacher",
            status="Active",
            bio="Lead AI & Full-Stack Instructor overseeing curriculum modules, quizzes, and cohort mentorship.",
            teacher_feedback="",
            password_hash=hash_password("demo1234"),
        )
        db.add(teacher)
        db.flush()
        teacher.badge_code = f"NX-{teacher.cohort_year}-{teacher.id:04d}"

        for mod in modules_by_code.values():
            db.add(
                StudentProgress(
                    student_id=teacher.id,
                    module_id=mod.id,
                    status="completed",
                    score=100,
                )
            )

    existing_events = db.scalar(select(func.count(AuditEvent.id))) or 0
    if existing_events == 0:
        db.add(
            AuditEvent(
                event_type="PLATFORM_BOOT",
                actor_email="system@nexusai.dev",
                target_table="courses",
                pipeline_route="api -> db",
                summary="Initialized 3 courses, 6 modules, and 13 quiz assessments in SQLite",
                latency_ms=3.8,
            )
        )

    db.commit()
