import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  Box,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  PanelLeft,
  Shield,
  UserPlus,
} from "lucide-react";
import { AiTutorView } from "./components/AiTutorView";
import { Architecture3DCanvas, type PulseSignal } from "./components/Architecture3DCanvas";
import {
  ArchitectureInspectorPanel,
  type PortalTab,
} from "./components/ArchitectureInspectorPanel";
import { AuthModal } from "./components/AuthModal";
import { CoursesQuizView } from "./components/CoursesQuizView";
import { StudentDashboardView } from "./components/StudentDashboardView";
import { TeacherPortalView } from "./components/TeacherPortalView";
import { VirtualIdCardView } from "./components/VirtualIdCardView";
import { api } from "./services/api";
import type {
  ArchitectureTelemetryResponse,
  AuthResponse,
  CourseOut,
  DashboardSummaryResponse,
  ProgressStatus,
  QuizSubmissionResponse,
  StudentDetail,
  TutorAskResponse,
} from "./types/api";

export function App() {
  const [activeTab, setActiveTab] = useState<PortalTab>("architecture");
  const [showSplit3D, setShowSplit3D] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [courses, setCourses] = useState<CourseOut[]>([]);
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [telemetry, setTelemetry] = useState<ArchitectureTelemetryResponse | null>(null);
  const [activeStudent, setActiveStudent] = useState<StudentDetail | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState("fastapi-core");
  const [selectedModuleId, setSelectedModuleId] = useState<number | null>(null);
  const [tutorModuleId, setTutorModuleId] = useState<number | null>(null);

  const [pulseSignal, setPulseSignal] = useState<PulseSignal | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const emitPulse = useCallback((route: string, summaryText: string) => {
    setPulseSignal((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      route,
      summary: summaryText,
    }));
  }, []);

  const refreshPlatformData = useCallback(
    async (studentIdToRefresh?: number) => {
      const [courseData, summaryData, telemetryData] = await Promise.all([
        api.getCourses(),
        api.getDashboardSummary(),
        api.getArchitectureTelemetry(),
      ]);
      setCourses(courseData);
      setSummary(summaryData);
      setTelemetry(telemetryData);

      const targetId = studentIdToRefresh ?? activeStudent?.id;
      if (targetId) {
        try {
          const detail = await api.getStudent(targetId);
          setActiveStudent(detail);
          return;
        } catch {
          // If the currently selected student was deleted, fall back cleanly below
        }
      }

      const students = await api.listStudents({ role: "student" });
      if (students.length > 0) {
        const detail = await api.getStudent(students[0].id);
        setActiveStudent(detail);
      } else {
        setActiveStudent(null);
      }
    },
    [activeStudent?.id]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [courseData, summaryData, telemetryData, students] = await Promise.all([
          api.getCourses(),
          api.getDashboardSummary(),
          api.getArchitectureTelemetry(),
          api.listStudents({ role: "student" }),
        ]);
        if (cancelled) return;
        setCourses(courseData);
        setSummary(summaryData);
        setTelemetry(telemetryData);

        if (students.length > 0) {
          const detail = await api.getStudent(students[0].id);
          if (!cancelled) {
            setActiveStudent(detail);
            if (detail.modules.length > 0) {
              setSelectedModuleId(detail.modules[0].module_id);
            }
          }
        } else if (courseData[0]?.modules?.[0]) {
          setSelectedModuleId(courseData[0].modules[0].id);
        }
      } catch (err) {
        if (!cancelled) {
          setGlobalError(
            err instanceof Error
              ? err.message
              : "Could not connect to FastAPI backend on /api."
          );
        }
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthSuccess = async (auth: AuthResponse, isNewRegistration: boolean) => {
    setActiveStudent(auth.student);
    await refreshPlatformData(auth.student.id);
    emitPulse(auth.event.pipeline_route, auth.event.summary);
    if (isNewRegistration) {
      setActiveTab("idcard");
    } else if (auth.student.role === "teacher") {
      setActiveTab("teacher");
    } else if (activeTab === "teacher") {
      setActiveTab("dashboard");
    }
  };

  const handleVirtualIdUpdated = async (
    updated: StudentDetail,
    pulseRoute?: string,
    pulseSummary?: string
  ) => {
    setActiveStudent(updated);
    await refreshPlatformData(updated.id);
    if (pulseRoute && pulseSummary) {
      emitPulse(pulseRoute, pulseSummary);
    }
  };

  const handleUpdateProgress = async (moduleId: number, status: ProgressStatus) => {
    if (!activeStudent) return;
    const updated = await api.updateProgress(activeStudent.id, { module_id: moduleId, status });
    setActiveStudent(updated);
    await refreshPlatformData(updated.id);
    emitPulse("client -> api -> db -> dashboard", `Updated module progress to ${status}`);
  };

  const handleQuizSubmitted = async (result: QuizSubmissionResponse) => {
    setActiveStudent(result.student);
    await refreshPlatformData(result.student.id);
    emitPulse(result.event.pipeline_route, result.event.summary);
  };

  const handleTutorInteraction = async (res: TutorAskResponse) => {
    await refreshPlatformData(activeStudent?.id);
    emitPulse(res.event.pipeline_route, res.event.summary);
  };

  const handleTeacherMutation = async (route: string, summaryText: string) => {
    await refreshPlatformData(activeStudent?.id);
    emitPulse(route, summaryText);
  };

  const handlePingPipeline = async () => {
    setIsPinging(true);
    try {
      const ping = await api.pingArchitecture();
      await refreshPlatformData(activeStudent?.id);
      emitPulse(
        ping.event.pipeline_route,
        `DB Round-Trip ${ping.latency_ms.toFixed(1)} ms (${ping.db_dialect})`
      );
    } finally {
      setIsPinging(false);
    }
  };

  const openModuleQuiz = (moduleId: number) => {
    setSelectedModuleId(moduleId);
    setActiveTab("courses");
  };

  const openTutorForModule = (moduleId: number) => {
    setTutorModuleId(moduleId);
    setActiveTab("tutor");
  };

  const gridClass =
    activeTab === "architecture"
      ? "arch-mode"
      : showSplit3D
      ? "split-mode"
      : "single-mode";

  return (
    <div className="app-shell">
      {/* Top Navigation & Account Bar */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-logo">
            <Box size={20} />
          </div>
          <div>
            <h1 className="brand-title">NexusAI 3D Learning Portal</h1>
            <p className="brand-subtitle">
              Full-Stack Architecture · Student Registration · Courses, Quizzes, AI Tutor &amp; Teacher Console
            </p>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Portal sections">
          <button
            type="button"
            className={`nav-tab ${activeTab === "architecture" ? "active" : ""}`}
            onClick={() => setActiveTab("architecture")}
          >
            <Box size={15} />
            3D Architecture
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            <LayoutDashboard size={15} />
            Student Dashboard
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "courses" ? "active" : ""}`}
            onClick={() => setActiveTab("courses")}
          >
            <BookOpen size={15} />
            Courses &amp; Quizzes
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "tutor" ? "active" : ""}`}
            onClick={() => setActiveTab("tutor")}
          >
            <Bot size={15} />
            AI Tutor
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "idcard" ? "active" : ""}`}
            onClick={() => setActiveTab("idcard")}
          >
            <CreditCard size={15} />
            Virtual ID Card
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "teacher" ? "active" : ""}`}
            onClick={() => setActiveTab("teacher")}
          >
            <Shield size={15} />
            Teacher Portal
          </button>
        </nav>

        <div className="topbar-actions">
          {activeTab !== "architecture" && (
            <button
              type="button"
              className={`btn btn-sm ${showSplit3D ? "btn-emerald" : ""}`}
              onClick={() => setShowSplit3D((v) => !v)}
            >
              <PanelLeft size={14} />
              {showSplit3D ? "3D Dock On" : "Show 3D Dock"}
            </button>
          )}

          {activeStudent && (
            <button
              type="button"
              onClick={() => setActiveTab("idcard")}
              className="badge badge-cyan"
              style={{ padding: "5px 11px", fontSize: "0.78rem", cursor: "pointer" }}
              title="Open Virtual ID Card"
            >
              {activeStudent.photo_url ? (
                <img
                  src={activeStudent.photo_url}
                  alt={activeStudent.full_name}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    objectFit: "cover",
                  }}
                />
              ) : (
                <GraduationCap size={14} />
              )}
              <span>{activeStudent.full_name}</span>
              <span style={{ opacity: 0.75 }}>({activeStudent.role})</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setAuthModalOpen(true)}
          >
            <UserPlus size={14} />
            Register / Switch Account
          </button>
        </div>
      </header>

      {globalError && (
        <div style={{ padding: "12px 20px 0" }}>
          <div className="alert-error">{globalError}</div>
        </div>
      )}

      {/* Main Workspace */}
      <main className={`workspace-grid ${gridClass}`}>
        {/* 3D Interactive Architecture Canvas (Full on Architecture tab, or Docked Split on Portal tabs) */}
        {(activeTab === "architecture" || showSplit3D) && (
          <div className="stack-md">
            <Architecture3DCanvas
              nodes={telemetry?.nodes ?? []}
              selectedNodeId={selectedNodeId}
              onSelectNode={(id) => setSelectedNodeId(id)}
              trackBreakdown={summary?.track_breakdown ?? []}
              pulseSignal={pulseSignal}
              onPingPipeline={() => void handlePingPipeline()}
              isPinging={isPinging}
              compact={activeTab !== "architecture"}
            />

            {activeTab !== "architecture" && (
              <div className="card card-pad stack-sm">
                <div className="row-between">
                  <span style={{ fontWeight: 600, fontSize: "0.86rem" }}>
                    Live SQLite Telemetry
                  </span>
                  <span className="badge badge-emerald">
                    {summary?.total_students ?? 0} students · {summary?.total_quiz_attempts ?? 0} quizzes
                  </span>
                </div>
                <div className="muted" style={{ fontSize: "0.78rem" }}>
                  Actions you take in this portal (registering, submitting quizzes, asking the AI Tutor, or authoring modules) fire real 3D data packets into the relational DB above.
                </div>
              </div>
            )}
          </div>
        )}

        {/* Right / Main Panel */}
        {loadingInitial ? (
          <div className="card card-pad muted">Connecting to FastAPI &amp; SQLite database...</div>
        ) : activeTab === "architecture" ? (
          <ArchitectureInspectorPanel
            nodes={telemetry?.nodes ?? []}
            selectedNodeId={selectedNodeId}
            onSelectNode={(id) => setSelectedNodeId(id)}
            tableCounts={summary?.table_counts ?? []}
            recentEvents={summary?.recent_events ?? telemetry?.recent_events ?? []}
            dbDialect={telemetry?.db_dialect ?? "sqlite"}
            onJumpToTab={(tab) => setActiveTab(tab)}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        ) : activeTab === "dashboard" && activeStudent ? (
          <StudentDashboardView
            student={activeStudent}
            onUpdateProgress={handleUpdateProgress}
            onOpenModuleQuiz={openModuleQuiz}
            onAskTutorForModule={openTutorForModule}
            onOpenIdCard={() => setActiveTab("idcard")}
          />
        ) : activeTab === "courses" ? (
          <CoursesQuizView
            courses={courses}
            student={activeStudent}
            selectedModuleId={selectedModuleId}
            onSelectModuleId={(id) => setSelectedModuleId(id)}
            onQuizSubmitted={(res) => void handleQuizSubmitted(res)}
            onAskTutorForModule={openTutorForModule}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        ) : activeTab === "tutor" && activeStudent ? (
          <AiTutorView
            student={activeStudent}
            courses={courses}
            initialModuleId={tutorModuleId}
            onTutorInteraction={(res) => void handleTutorInteraction(res)}
          />
        ) : activeTab === "idcard" && activeStudent ? (
          <VirtualIdCardView
            student={activeStudent}
            onStudentUpdated={(updated, route, sum) =>
              void handleVirtualIdUpdated(updated, route, sum)
            }
          />
        ) : activeTab === "teacher" ? (
          <TeacherPortalView
            summary={summary}
            courses={courses}
            activeTeacherId={activeStudent?.role === "teacher" ? activeStudent.id : null}
            onDataMutated={handleTeacherMutation}
          />
        ) : (
          <div className="card card-pad stack-md">
            <h3 className="card-title">No Active Student Selected</h3>
            <p className="muted">
              Register a new student account (or sign in) to unlock the personalized dashboard, quiz grading, and AI tutor.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "fit-content" }}
              onClick={() => setAuthModalOpen(true)}
            >
              <UserPlus size={15} />
              Register / Sign In
            </button>
          </div>
        )}
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(auth, isNewRegistration) => void handleAuthSuccess(auth, isNewRegistration)}
      />
    </div>
  );
}

export default App;
