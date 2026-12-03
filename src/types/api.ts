export const ENGINEERING_TRACKS = [
  "B.Eng (Hons) CSE Specialisation in AI and ML",
  "B.Eng (Hons) CSE Specialisation in Data Science",
  "B.Eng (Hons) CSE",
] as const;

export type TrackType = (typeof ENGINEERING_TRACKS)[number];

export type UserRole = "student" | "teacher";
export type StudentStatus = "Active" | "Onboarding" | "Graduated";
export type ProgressStatus = "not_started" | "in_progress" | "completed";
export type IdCardTheme = "cyan" | "violet" | "emerald" | "gold";

export interface AuditEventOut {
  id: number;
  event_type: string;
  actor_email: string;
  target_table: string;
  pipeline_route: string;
  summary: string;
  latency_ms: number;
  created_at: string;
}

export interface TableCount {
  table_name: string;
  row_count: number;
}

export interface ModuleProgressItem {
  module_id: number;
  course_id: number;
  course_code: string;
  code: string;
  title: string;
  category: string;
  difficulty: string;
  estimated_hours: number;
  description: string;
  lesson_content: string;
  question_count: number;
  status: ProgressStatus;
  score: number | null;
  updated_at: string;
}

export interface QuizAttemptOut {
  id: number;
  student_id: number;
  module_id: number;
  module_code: string;
  score_pct: number;
  correct_count: number;
  total_questions: number;
  passed: boolean;
  submitted_at: string;
}

export interface StudentSummary {
  id: number;
  full_name: string;
  email: string;
  university: string;
  track: string;
  cohort_year: string;
  role: string;
  status: string;
  bio: string;
  teacher_feedback: string;
  photo_url: string | null;
  badge_code: string;
  id_theme: string;
  completed_modules: number;
  in_progress_modules: number;
  total_modules: number;
  completion_pct: number;
  avg_quiz_score: number | null;
  quiz_attempts_count: number;
  created_at: string;
}

export interface StudentDetail extends StudentSummary {
  modules: ModuleProgressItem[];
  recent_attempts: QuizAttemptOut[];
}

export interface PhotoUploadResponse {
  student: StudentDetail;
  photo_url: string | null;
  event: AuditEventOut;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  student: StudentDetail;
  event: AuditEventOut;
}

export interface CourseModuleSummary {
  id: number;
  course_id: number;
  code: string;
  title: string;
  category: string;
  difficulty: string;
  estimated_hours: number;
  description: string;
  lesson_content: string;
  question_count: number;
}

export interface CourseOut {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  instructor_name: string;
  level: string;
  modules: CourseModuleSummary[];
}

export interface QuizQuestionPublic {
  id: number;
  module_id: number;
  prompt: string;
  options: string[];
}

export interface QuizQuestionFeedback {
  question_id: number;
  prompt: string;
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
}

export interface QuizSubmissionResponse {
  attempt: QuizAttemptOut;
  feedback: QuizQuestionFeedback[];
  student: StudentDetail;
  event: AuditEventOut;
}

export interface TutorMessageOut {
  id: number;
  student_id: number;
  module_id: number | null;
  role: "user" | "assistant";
  content: string;
  context_summary: string;
  created_at: string;
}

export interface TutorAskResponse {
  user_message: TutorMessageOut;
  assistant_message: TutorMessageOut;
  suggestions: string[];
  event: AuditEventOut;
}

export interface TrackBreakdownItem {
  track: string;
  student_count: number;
  avg_completion_pct: number;
}

export interface ModuleStatItem {
  module_id: number;
  code: string;
  title: string;
  category: string;
  completed_count: number;
  in_progress_count: number;
  completion_pct: number;
  avg_quiz_score: number | null;
  attempts_count: number;
}

export interface DashboardSummaryResponse {
  total_students: number;
  active_students: number;
  onboarding_students: number;
  graduated_students: number;
  total_courses: number;
  total_modules: number;
  total_quiz_attempts: number;
  avg_completion_pct: number;
  avg_quiz_score: number;
  total_audit_events: number;
  db_dialect: string;
  track_breakdown: TrackBreakdownItem[];
  module_stats: ModuleStatItem[];
  table_counts: TableCount[];
  recent_events: AuditEventOut[];
}

export interface ArchitectureNodeInfo {
  id: string;
  label: string;
  layer: string;
  role: string;
  tech_stack: string[];
  status: string;
  metric_label: string;
  metric_value: string;
  endpoints: string[];
}

export interface ArchitectureTelemetryResponse {
  db_dialect: string;
  db_healthy: boolean;
  nodes: ArchitectureNodeInfo[];
  recent_events: AuditEventOut[];
}

export interface PipelinePingResponse {
  ok: boolean;
  latency_ms: number;
  db_dialect: string;
  table_counts: TableCount[];
  event: AuditEventOut;
}

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

export interface TeacherSummary {
  id: number;
  full_name: string;
  email: string;
  university: string;
  track: string;
}

export interface AttendanceRecordOut {
  id: number;
  student_id: number;
  student_name: string;
  student_email: string;
  student_track: string;
  teacher_id: number;
  teacher_name: string;
  course_id: number | null;
  course_code: string | null;
  session_date: string;
  status: AttendanceStatus;
  remarks: string;
  recorded_at: string;
}

export interface TeacherStudentAttendanceRow {
  student_id: number;
  student_name: string;
  student_email: string;
  student_track: string;
  badge_code: string;
  teacher_id: number;
  teacher_name: string;
  session_date: string;
  session_status: AttendanceStatus | null;
  session_remarks: string;
  session_course_id: number | null;
  total_sessions: number;
  present_count: number;
  late_count: number;
  absent_count: number;
  excused_count: number;
  attendance_pct: number;
}

export interface TeacherAttendanceOverviewResponse {
  teacher: TeacherSummary;
  session_date: string;
  rows: TeacherStudentAttendanceRow[];
}

export interface StudentTeacherAttendanceSummary {
  teacher_id: number;
  teacher_name: string;
  teacher_email: string;
  total_sessions: number;
  present_count: number;
  late_count: number;
  absent_count: number;
  excused_count: number;
  attendance_pct: number;
}

export interface StudentAttendanceResponse {
  student_id: number;
  overall_attendance_pct: number;
  total_sessions: number;
  by_teacher: StudentTeacherAttendanceSummary[];
  records: AttendanceRecordOut[];
}

export interface AttendanceMarkResponse {
  record: AttendanceRecordOut;
  event: AuditEventOut;
}
