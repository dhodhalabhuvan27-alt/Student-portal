"""API and database integration tests for the full-stack 3D Student Learning Portal."""

from __future__ import annotations


def test_health_courses_and_initial_seed(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["db_healthy"] is True
    assert body["db_dialect"] == "sqlite"

    counts = {item["table_name"]: item["row_count"] for item in body["table_counts"]}
    assert counts["students"] == 1  # Teacher account only; zero seeded demo students
    assert counts["modules"] == 6
    assert counts["courses"] == 3
    assert counts["quiz_questions"] >= 13

    courses_res = client.get("/api/courses")
    assert courses_res.status_code == 200
    courses = courses_res.json()
    assert len(courses) == 3
    assert sum(len(c["modules"]) for c in courses) == 6


def test_register_quiz_tutor_teacher_and_delete_lifecycle(client):
    register_payload = {
        "full_name": "Jordan Lee",
        "email": "Jordan.Lee@example.edu",
        "university": "University of Washington",
        "track": "B.Eng (Hons) CSE Specialisation in AI and ML",
        "cohort_year": "2026",
        "role": "student",
        "bio": "Interested in distributed AI inference and 3D interfaces.",
        "password": "securepassword123",
    }
    reg_res = client.post("/api/auth/register", json=register_payload)
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["access_token"]
    student = reg_data["student"]
    assert student["email"] == "jordan.lee@example.edu"
    assert student["status"] == "Onboarding"
    assert len(student["modules"]) == 6
    assert reg_data["event"]["event_type"] == "STUDENT_REGISTERED"

    # Duplicate email fails cleanly with 409
    dup_res = client.post("/api/auth/register", json=register_payload)
    assert dup_res.status_code == 409

    # Login check
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "jordan.lee@example.edu", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    ok_login = client.post(
        "/api/auth/login",
        json={"email": "jordan.lee@example.edu", "password": "securepassword123"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["student"]["id"] == student["id"]

    # Fetch quiz and submit answers (passing WEB-101 quiz promotes Onboarding -> Active)
    first_module_id = student["modules"][0]["module_id"]
    quiz_res = client.get(f"/api/modules/{first_module_id}/quiz")
    assert quiz_res.status_code == 200
    questions = quiz_res.json()
    assert len(questions) >= 2

    # In API-201 (alphabetically first module code), correct answers are index 2 and 1
    answers = {questions[0]["id"]: 2, questions[1]["id"]: 1}
    submit_res = client.post(
        f"/api/students/{student['id']}/modules/{first_module_id}/quiz",
        json={"answers": answers},
    )
    assert submit_res.status_code == 200
    graded = submit_res.json()
    assert graded["attempt"]["passed"] is True
    assert graded["attempt"]["score_pct"] == 100
    assert graded["student"]["status"] == "Active"
    assert graded["student"]["completed_modules"] == 1

    # Ask AI Tutor with module context and confirm persistence
    tutor_res = client.post(
        "/api/tutor/ask",
        json={
            "student_id": student["id"],
            "module_id": first_module_id,
            "question": "How can I prepare for FastAPI dependency injection?",
        },
    )
    assert tutor_res.status_code == 200
    tutor_data = tutor_res.json()
    assert tutor_data["assistant_message"]["role"] == "assistant"
    assert len(tutor_data["suggestions"]) >= 2

    history_res = client.get(f"/api/tutor/{student['id']}/messages")
    assert history_res.status_code == 200
    assert len(history_res.json()) == 2

    # Teacher leaves mentoring feedback on Jordan Lee
    fb_res = client.patch(
        f"/api/teacher/students/{student['id']}/feedback",
        json={"feedback": "Excellent 100% score on API-201! Proceed to DB-204 next."},
    )
    assert fb_res.status_code == 200
    assert "API-201" in fb_res.json()["teacher_feedback"]

    # Teacher publishes a new module & quiz question
    courses = client.get("/api/courses").json()
    new_mod_res = client.post(
        "/api/teacher/modules",
        json={
            "course_id": courses[0]["id"],
            "code": "OBS-401",
            "title": "AI Telemetry & Observability",
            "category": "Architecture",
            "difficulty": "Advanced",
            "estimated_hours": 9,
            "description": "Monitor request latency and model inference traces across services.",
            "lesson_content": "Observability connects HTTP latency middleware with database audit logs.",
        },
    )
    assert new_mod_res.status_code == 201
    new_mod = new_mod_res.json()

    new_q_res = client.post(
        f"/api/teacher/modules/{new_mod['id']}/questions",
        json={
            "prompt": "Which HTTP header exposes server processing time per request?",
            "options": ["X-Process-Time-Ms", "Content-Length", "Accept-Encoding", "Cache-Control"],
            "correct_index": 0,
            "explanation": "Our FastAPI middleware computes request duration and sets X-Process-Time-Ms.",
        },
    )
    assert new_q_res.status_code == 201

    # Delete test student cleanly
    del_res = client.delete(f"/api/students/{student['id']}")
    assert del_res.status_code == 200
    assert client.get(f"/api/students/{student['id']}").status_code == 404


def test_architecture_telemetry_and_pipeline_ping(client):
    tel_res = client.get("/api/architecture/telemetry")
    assert tel_res.status_code == 200
    tel = tel_res.json()
    assert tel["db_healthy"] is True
    assert len(tel["nodes"]) == 6
    node_ids = {node["id"] for node in tel["nodes"]}
    assert node_ids == {
        "web-client",
        "auth-gateway",
        "fastapi-core",
        "ai-tutor",
        "dashboard-engine",
        "sqlite-vault",
    }

    ping_res = client.post("/api/architecture/ping")
    assert ping_res.status_code == 200
    ping = ping_res.json()
    assert ping["ok"] is True
    assert ping["event"]["event_type"] == "DB_HEALTH_PING"
    assert ping["latency_ms"] > 0


def test_clear_all_students(client):
    reg_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Temp Student",
            "email": "temp.student@example.edu",
            "university": "Test University",
            "track": "B.Eng (Hons) CSE",
            "cohort_year": "2026",
            "role": "student",
            "bio": "",
            "password": "password123",
        },
    )
    assert reg_res.status_code == 201
    assert len(client.get("/api/students").json()) >= 1

    clear_res = client.delete("/api/teacher/students")
    assert clear_res.status_code == 200
    assert clear_res.json()["deleted_count"] >= 1
    assert client.get("/api/students").json() == []
    dash = client.get("/api/dashboard/summary").json()
    assert dash["total_students"] == 0


def test_student_photo_upload_and_id_theme(client):
    reg_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Maya Patel",
            "email": "maya.patel@example.edu",
            "university": "NUS",
            "track": "B.Eng (Hons) CSE Specialisation in Data Science",
            "cohort_year": "2026",
            "role": "student",
            "bio": "",
            "password": "password123",
        },
    )
    assert reg_res.status_code == 201
    student = reg_res.json()["student"]
    assert student["badge_code"].startswith("NX-2026-")
    assert student["photo_url"] is None

    # Invalid file payload rejected cleanly with 400
    bad_upload = client.post(
        f"/api/students/{student['id']}/photo",
        files={"file": ("bad.txt", b"not-an-image", "text/plain")},
    )
    assert bad_upload.status_code == 400

    # Minimal valid 1x1 PNG header + body
    tiny_png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc`\x00\x00\x00"
        b"\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    up_res = client.post(
        f"/api/students/{student['id']}/photo",
        files={"file": ("avatar.png", tiny_png, "image/png")},
    )
    assert up_res.status_code == 200
    up_body = up_res.json()
    assert up_body["photo_url"].startswith(f"/api/students/{student['id']}/photo?v=")
    assert up_body["event"]["event_type"] == "PHOTO_UPLOADED"

    # Fetch uploaded image bytes
    img_res = client.get(up_body["photo_url"])
    assert img_res.status_code == 200
    assert img_res.headers["content-type"] == "image/png"
    assert img_res.content == tiny_png

    # Persist Virtual ID Card theme
    theme_res = client.patch(
        f"/api/students/{student['id']}/id-theme",
        json={"id_theme": "violet"},
    )
    assert theme_res.status_code == 200
    assert theme_res.json()["id_theme"] == "violet"

    # Remove photo
    del_photo_res = client.delete(f"/api/students/{student['id']}/photo")
    assert del_photo_res.status_code == 200
    assert del_photo_res.json()["photo_url"] is None

    # Clean up test student
    assert client.delete(f"/api/students/{student['id']}").status_code == 200


def test_per_student_per_teacher_attendance(client):
    # Ensure at least one student and a second teacher exist to verify per-teacher isolation
    student_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Arjun Mehta",
            "email": "arjun.mehta@example.edu",
            "university": "IIT Madras",
            "track": "B.Eng (Hons) CSE Specialisation in AI and ML",
            "cohort_year": "2026",
            "role": "student",
            "bio": "",
            "password": "password123",
        },
    )
    assert student_res.status_code == 201
    student_id = student_res.json()["student"]["id"]

    teacher2_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Prof. Alan Turing",
            "email": "alan.turing@example.edu",
            "university": "NexusAI Faculty",
            "track": "B.Eng (Hons) CSE",
            "cohort_year": "2026",
            "role": "teacher",
            "bio": "",
            "password": "password123",
        },
    )
    assert teacher2_res.status_code == 201
    teacher2_id = teacher2_res.json()["student"]["id"]

    teachers = client.get("/api/teachers").json()
    assert len(teachers) >= 2
    teacher1_id = teachers[0]["id"]

    courses = client.get("/api/courses").json()
    course_id = courses[0]["id"]

    # Teacher 1 marks Arjun present on 2026-12-01 and late on 2026-12-02
    r1 = client.put(
        "/api/attendance",
        json={
            "student_id": student_id,
            "teacher_id": teacher1_id,
            "course_id": course_id,
            "session_date": "2026-12-01",
            "status": "present",
            "remarks": "On time",
        },
    )
    assert r1.status_code == 200
    assert r1.json()["record"]["status"] == "present"

    r2 = client.put(
        "/api/attendance",
        json={
            "student_id": student_id,
            "teacher_id": teacher1_id,
            "course_id": course_id,
            "session_date": "2026-12-02",
            "status": "late",
            "remarks": "Joined 10m late",
        },
    )
    assert r2.status_code == 200

    # Teacher 2 bulk-marks Arjun absent on 2026-12-01 (independent from Teacher 1)
    bulk_res = client.post(
        "/api/attendance/bulk",
        json={
            "teacher_id": teacher2_id,
            "course_id": course_id,
            "session_date": "2026-12-01",
            "entries": [{"student_id": student_id, "status": "absent", "remarks": "Missed lab"}],
        },
    )
    assert bulk_res.status_code == 200
    t2_row = next(r for r in bulk_res.json()["rows"] if r["student_id"] == student_id)
    assert t2_row["session_status"] == "absent"
    assert t2_row["attendance_pct"] == 0.0

    # Student attendance summary shows separate breakdowns per teacher
    st_att = client.get(f"/api/students/{student_id}/attendance").json()
    assert st_att["total_sessions"] == 3
    by_t = {item["teacher_id"]: item for item in st_att["by_teacher"]}
    assert by_t[teacher1_id]["present_count"] == 1
    assert by_t[teacher1_id]["late_count"] == 1
    assert by_t[teacher1_id]["attendance_pct"] == 75.0
    assert by_t[teacher2_id]["absent_count"] == 1
    assert by_t[teacher2_id]["attendance_pct"] == 0.0

    # Clean up temporary student and second teacher
    assert client.delete(f"/api/students/{student_id}").status_code == 200
    assert client.delete(f"/api/students/{teacher2_id}").status_code == 200

