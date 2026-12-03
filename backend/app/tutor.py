"""Context-aware AI Tutor engine grounded in student progress, quiz scores, and module lessons."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from .models import CurriculumModule, QuizAttempt, Student


def _try_gemini_api(prompt_text: str) -> str | None:
    """Optionally call Gemini API if GEMINI_API_KEY is configured in the environment."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    payload = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt_text}]}],
            "generationConfig": {"temperature": 0.4, "maxOutputTokens": 450},
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts and parts[0].get("text"):
                    return str(parts[0]["text"]).strip()
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
        return None
    return None


def generate_tutor_reply(
    *,
    student: Student,
    module: CurriculumModule | None,
    question: str,
    recent_attempts: list[QuizAttempt],
) -> tuple[str, list[str], str]:
    """Generate a personalized, curriculum-grounded AI tutor response and follow-up prompts."""
    completed_codes = [
        p.module.code for p in student.progress_items if p.status == "completed"
    ]
    in_progress_codes = [
        p.module.code for p in student.progress_items if p.status == "in_progress"
    ]
    weak_attempts = [a for a in recent_attempts if not a.passed]

    module_label = f"{module.code} — {module.title}" if module else "General Platform Track"
    context_summary = (
        f"{module.code if module else student.track} | "
        f"{len(completed_codes)}/{len(student.progress_items)} completed"
    )

    system_context = (
        f"You are NexusAI Tutor helping {student.full_name} ({student.track} track, "
        f"{student.university}). Completed modules: {completed_codes}. "
        f"In progress: {in_progress_codes}. Current focus: {module_label}. "
        f"Lesson summary: {module.lesson_content[:700] if module else 'Core full-stack & AI engineering.'}\n\n"
        f"Student question: {question}\n"
        "Respond concisely with clear technical intuition, a concrete example, and next study steps."
    )

    llm_answer = _try_gemini_api(system_context)
    if llm_answer:
        suggestions = _build_followups(module)
        return llm_answer, suggestions, f"{context_summary} (Gemini Live)"

    # Deterministic curriculum-grounded RAG tutor response when no external API key is present
    q_lower = question.lower()
    sections: list[str] = []

    if module is not None:
        sections.append(
            f"**Focused Module: `{module.code}` ({module.title})**\n"
            f"{module.description}"
        )
    else:
        sections.append(
            f"**Personalized Guidance for {student.full_name} ({student.track})**\n"
            f"You have completed **{len(completed_codes)} of {len(student.progress_items)}** modules"
            + (f" and are currently working on `{', '.join(in_progress_codes)}`." if in_progress_codes else ".")
        )

    if any(word in q_lower for word in ("quiz", "test", "exam", "prepare", "score", "pass")):
        if module is not None and module.questions:
            sample_topics = "; ".join(q.prompt.rstrip("?") for q in module.questions[:2])
            sections.append(
                "**Quiz Readiness Breakdown:**\n"
                f"- This module assessment has **{len(module.questions)} questions** (70% passing threshold).\n"
                f"- Core concepts tested: {sample_topics}.\n"
                "- Tip: Walk through the lesson architecture notes below and verify *why* each layer enforces strict contracts."
            )
        elif weak_attempts:
            sections.append(
                "**Quiz Recovery Plan:**\n"
                f"Your last recorded attempt scored **{weak_attempts[0].score_pct}%**. "
                "Review the explanations from the questions you missed and retake the module quiz once ready."
            )
        else:
            sections.append(
                "**Assessment Strategy:**\n"
                "Open any module in the **Courses & Quizzes** tab and complete its interactive assessment. Passing automatically promotes your module status to `completed` and updates the 3D dashboard."
            )
    elif any(word in q_lower for word in ("code", "example", "fastapi", "sql", "database", "three", "3d", "react")):
        sections.append(_technical_deep_dive(module, q_lower))
    elif any(word in q_lower for word in ("plan", "next", "study", "recommend", "stuck", "help")):
        next_mods = [
            p.module.code for p in sorted(student.progress_items, key=lambda x: x.module.code)
            if p.status != "completed"
        ]
        target = next_mods[0] if next_mods else "ARCH-305"
        sections.append(
            "**Recommended Next Study Steps:**\n"
            f"1. Focus next on **`{target}`** to maintain momentum across your `{student.track}` track.\n"
            "2. Read the module's Core Lesson brief, then run the interactive quiz to lock in mastery.\n"
            "3. Inspect the 3D Architecture node corresponding to that module and trigger a live DB ping to watch the request flow."
        )
    else:
        lesson_excerpt = (
            module.lesson_content.strip().split("\n")[0]
            if module and module.lesson_content
            else "The NexusAI platform connects a React + Three.js frontend, FastAPI backend, and relational SQLite/PostgreSQL database."
        )
        sections.append(f"**Concept Breakdown:**\n{lesson_excerpt}")
        if module is not None and module.lesson_content:
            lines = [line.strip() for line in module.lesson_content.split("\n") if line.strip().startswith("-")]
            if lines:
                sections.append("**Key Architectural Pillars:**\n" + "\n".join(lines[:3]))

    if student.teacher_feedback:
        sections.append(f"**Instructor Note on File:** _{student.teacher_feedback}_")

    reply = "\n\n".join(sections)
    return reply, _build_followups(module), f"{context_summary} (Context RAG)"


def _technical_deep_dive(module: CurriculumModule | None, q_lower: str) -> str:
    if "three" in q_lower or "3d" in q_lower or (module and module.code == "WEB-101"):
        return (
            "**3D Architecture & React Pattern:**\n"
            "Keep WebGL rendering decoupled inside a `useEffect` controller with `OrbitControls`, `Raycaster`, and spline-based `TubeGeometry` links. "
            "Whenever React state receives a new `AuditEvent` from FastAPI, trigger `spawnPacket(route)` so the 3D scene visualizes live DB writes at 60 FPS."
        )
    if "sql" in q_lower or "database" in q_lower or "orm" in q_lower or (module and module.code == "DB-204"):
        return (
            "**Relational Integration Pattern (SQLAlchemy 2.x):**\n"
            "Use normalized foreign keys (`student_progress.student_id -> students.id` with `ON DELETE CASCADE`) and eager `selectinload(...)` queries to eliminate N+1 reads when building dashboards."
        )
    if "fastapi" in q_lower or "api" in q_lower or "backend" in q_lower or (module and module.code == "API-201"):
        return (
            "**FastAPI Contract & Dependency Pattern:**\n"
            "Validate inbound JSON with Pydantic v2 schemas, inject scoped DB sessions via `Depends(get_db)`, and emit timing headers (`X-Process-Time-Ms`) via HTTP middleware for observability."
        )
    return (
        "**Full-Stack Integration Pattern:**\n"
        "Every student mutation follows `React Client -> Validation/Auth -> FastAPI Route -> SQLite/PostgreSQL Commit -> Audit Event -> Dashboard Re-sync`. "
        "Ask me about any specific layer (`Three.js`, `FastAPI`, `SQLAlchemy`, or `Quiz Grading`) for a concrete walkthrough."
    )


def _build_followups(module: CurriculumModule | None) -> list[str]:
    if module is not None:
        return [
            f"Help me prepare for the {module.code} quiz",
            f"Show a concrete implementation pattern for {module.code}",
            "What should I study next based on my progress?",
        ]
    return [
        "What should I study next based on my progress?",
        "Explain how FastAPI connects to the SQLite database",
        "How does the 3D architecture reflect live quiz submissions?",
    ]
