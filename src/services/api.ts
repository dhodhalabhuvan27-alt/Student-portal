import type {
  ArchitectureTelemetryResponse,
  AttendanceMarkResponse,
  AttendanceStatus,
  AuthResponse,
  CourseModuleSummary,
  CourseOut,
  DashboardSummaryResponse,
  IdCardTheme,
  PhotoUploadResponse,
  PipelinePingResponse,
  ProgressStatus,
  QuizQuestionPublic,
  QuizSubmissionResponse,
  StudentAttendanceResponse,
  StudentDetail,
  StudentStatus,
  StudentSummary,
  TeacherAttendanceOverviewResponse,
  TeacherSummary,
  TrackType,
  TutorAskResponse,
  TutorMessageOut,
  UserRole,
} from "../types/api";

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { detail: text };
    }
  }

  if (!response.ok) {
    if (parsed && typeof parsed === "object" && "detail" in parsed) {
      const detail = (parsed as { detail: unknown }).detail;
      if (typeof detail === "string") {
        throw new Error(detail);
      }
      if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0] as { msg?: string; loc?: unknown[] };
        const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : "input";
        throw new Error(`${String(field)}: ${first.msg ?? "Invalid value"}`);
      }
    }
    throw new Error(`Request failed (${response.status})`);
  }

  return parsed as T;
}

export const api = {
  getCourses: () => requestJson<CourseOut[]>("/api/courses"),

  getDashboardSummary: () => requestJson<DashboardSummaryResponse>("/api/dashboard/summary"),

  getArchitectureTelemetry: () =>
    requestJson<ArchitectureTelemetryResponse>("/api/architecture/telemetry"),

  pingArchitecture: () =>
    requestJson<PipelinePingResponse>("/api/architecture/ping", { method: "POST" }),

  listStudents: (params?: { track?: string; status?: string; role?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.track && params.track !== "All") query.set("track", params.track);
    if (params?.status && params.status !== "All") query.set("status", params.status);
    if (params?.role) query.set("role", params.role);
    if (params?.search) query.set("search", params.search);
    const qs = query.toString();
    return requestJson<StudentSummary[]>(`/api/students${qs ? `?${qs}` : ""}`);
  },

  getStudent: (studentId: number) => requestJson<StudentDetail>(`/api/students/${studentId}`),

  register: (payload: {
    full_name: string;
    email: string;
    university: string;
    track: TrackType;
    cohort_year: string;
    role: UserRole;
    bio: string;
    password: string;
  }) =>
    requestJson<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateProgress: (
    studentId: number,
    payload: { module_id: number; status: ProgressStatus; score?: number | null }
  ) =>
    requestJson<StudentDetail>(`/api/students/${studentId}/progress`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  updateStudentStatus: (studentId: number, status: StudentStatus) =>
    requestJson<StudentDetail>(`/api/students/${studentId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  deleteStudent: (studentId: number) =>
    requestJson<{ message: string }>(`/api/students/${studentId}`, { method: "DELETE" }),

  clearAllStudents: () =>
    requestJson<{ deleted_count: number; message: string }>("/api/teacher/students", {
      method: "DELETE",
    }),

  uploadStudentPhoto: async (studentId: number, file: File): Promise<PhotoUploadResponse> => {
    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch(`/api/students/${studentId}/photo`, {
      method: "POST",
      body: formData,
    });
    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { detail: text };
      }
    }
    if (!response.ok) {
      const detail =
        parsed && typeof parsed === "object" && "detail" in parsed
          ? String((parsed as { detail: unknown }).detail)
          : `Upload failed (${response.status})`;
      throw new Error(detail);
    }
    return parsed as PhotoUploadResponse;
  },

  deleteStudentPhoto: (studentId: number) =>
    requestJson<StudentDetail>(`/api/students/${studentId}/photo`, { method: "DELETE" }),

  updateIdTheme: (studentId: number, idTheme: IdCardTheme) =>
    requestJson<StudentDetail>(`/api/students/${studentId}/id-theme`, {
      method: "PATCH",
      body: JSON.stringify({ id_theme: idTheme }),
    }),

  getModuleQuiz: (moduleId: number) =>
    requestJson<QuizQuestionPublic[]>(`/api/modules/${moduleId}/quiz`),

  submitModuleQuiz: (
    studentId: number,
    moduleId: number,
    answers: Record<number, number>
  ) =>
    requestJson<QuizSubmissionResponse>(`/api/students/${studentId}/modules/${moduleId}/quiz`, {
      method: "POST",
      body: JSON.stringify({ answers }),
    }),

  getTutorHistory: (studentId: number) =>
    requestJson<TutorMessageOut[]>(`/api/tutor/${studentId}/messages`),

  askTutor: (payload: { student_id: number; module_id: number | null; question: string }) =>
    requestJson<TutorAskResponse>("/api/tutor/ask", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  saveTeacherFeedback: (studentId: number, feedback: string) =>
    requestJson<StudentDetail>(`/api/teacher/students/${studentId}/feedback`, {
      method: "PATCH",
      body: JSON.stringify({ feedback }),
    }),

  createModule: (payload: {
    course_id: number;
    code: string;
    title: string;
    category: string;
    difficulty: "Core" | "Intermediate" | "Advanced";
    estimated_hours: number;
    description: string;
    lesson_content: string;
  }) =>
    requestJson<CourseModuleSummary>("/api/teacher/modules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  addQuizQuestion: (
    moduleId: number,
    payload: {
      prompt: string;
      options: string[];
      correct_index: number;
      explanation: string;
    }
  ) =>
    requestJson<QuizQuestionPublic>(`/api/teacher/modules/${moduleId}/questions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listTeachers: () => requestJson<TeacherSummary[]>("/api/teachers"),

  getTeacherAttendance: (teacherId: number, sessionDate?: string) => {
    const qs = sessionDate ? `?session_date=${encodeURIComponent(sessionDate)}` : "";
    return requestJson<TeacherAttendanceOverviewResponse>(
      `/api/attendance/teacher/${teacherId}${qs}`
    );
  },

  getStudentAttendance: (studentId: number) =>
    requestJson<StudentAttendanceResponse>(`/api/students/${studentId}/attendance`),

  markAttendance: (payload: {
    student_id: number;
    teacher_id: number;
    course_id?: number | null;
    session_date: string;
    status: AttendanceStatus;
    remarks?: string;
  }) =>
    requestJson<AttendanceMarkResponse>("/api/attendance", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  bulkMarkAttendance: (payload: {
    teacher_id: number;
    course_id?: number | null;
    session_date: string;
    entries: Array<{ student_id: number; status: AttendanceStatus; remarks?: string }>;
  }) =>
    requestJson<TeacherAttendanceOverviewResponse>("/api/attendance/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
