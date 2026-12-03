import React, { useEffect, useRef, useState } from "react";
import { Camera, LogIn, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { api } from "../services/api";
import { ENGINEERING_TRACKS, type AuthResponse, type TrackType, type UserRole } from "../types/api";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (auth: AuthResponse, isNewRegistration: boolean) => void;
}

const DEMO_ACCOUNTS = [
  { label: "Dr. Evelyn Chen (Teacher / Faculty)", email: "prof.chen@nexusai.dev" },
];

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Registration state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [university, setUniversity] = useState("");
  const [track, setTrack] = useState<TrackType>(ENGINEERING_TRACKS[0]);
  const [cohortYear, setCohortYear] = useState("2026");
  const [role, setRole] = useState<UserRole>("student");
  const [bio, setBio] = useState("");
  const [password, setPassword] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  if (!isOpen) return null;

  const handlePhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Please select a PNG, JPEG, or WebP photo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Photo must be 5 MB or smaller.");
      return;
    }
    setError(null);
    setPhotoFile(file);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let auth = await api.register({
        full_name: fullName,
        email,
        university,
        track,
        cohort_year: cohortYear,
        role,
        bio,
        password,
      });
      if (photoFile) {
        try {
          const uploaded = await api.uploadStudentPhoto(auth.student.id, photoFile);
          auth = { ...auth, student: uploaded.student, event: uploaded.event };
        } catch {
          // Account created; user can re-try upload inside Virtual ID Card studio
        }
      }
      setFullName("");
      setEmail("");
      setUniversity("");
      setBio("");
      setPassword("");
      setPhotoFile(null);
      onSuccess(auth, true);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const auth = await api.login({ email: loginEmail, password: loginPassword });
      onSuccess(auth, false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickSignIn = async (demoEmail: string) => {
    setError(null);
    setLoading(true);
    try {
      const auth = await api.login({ email: demoEmail, password: "demo1234" });
      onSuccess(auth, false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo sign in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <div>
            <h2 className="card-title" style={{ fontSize: "1.18rem" }}>
              <ShieldCheck size={19} color="#22d3ee" />
              Portal Registration & Sign In
            </h2>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Persisted in SQLite via FastAPI with PBKDF2 hashing and instant progress provisioning.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={15} />
          </button>
        </div>

        <div className="nav-tabs" style={{ width: "fit-content" }}>
          <button
            type="button"
            className={`nav-tab ${mode === "register" ? "active" : ""}`}
            onClick={() => {
              setMode("register");
              setError(null);
            }}
          >
            <UserPlus size={14} />
            Register New Account
          </button>
          <button
            type="button"
            className={`nav-tab ${mode === "login" ? "active" : ""}`}
            onClick={() => {
              setMode("login");
              setError(null);
            }}
          >
            <LogIn size={14} />
            Sign In / Demo Accounts
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        {mode === "register" ? (
          <form onSubmit={handleRegister} className="stack-md">
            <div className="field-grid">
              <div className="field">
                <label htmlFor="reg-name">Full Name</label>
                <input
                  id="reg-name"
                  className="input"
                  placeholder="Alex Rivera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  minLength={2}
                />
              </div>
              <div className="field">
                <label htmlFor="reg-email">Email Address</label>
                <input
                  id="reg-email"
                  type="email"
                  className="input"
                  placeholder="alex.rivera@university.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-uni">University / Organization</label>
                <input
                  id="reg-uni"
                  className="input"
                  placeholder="UC San Diego"
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-track">Engineering Track</label>
                <select
                  id="reg-track"
                  className="select"
                  value={track}
                  onChange={(e) => setTrack(e.target.value as TrackType)}
                >
                  {ENGINEERING_TRACKS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reg-role">Portal Role</label>
                <select
                  id="reg-role"
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                >
                  <option value="student">Student Learner</option>
                  <option value="teacher">Teacher / Instructor</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="reg-cohort">Cohort Year</label>
                <input
                  id="reg-cohort"
                  className="input"
                  value={cohortYear}
                  onChange={(e) => setCohortYear(e.target.value)}
                  required
                />
              </div>
              <div className="field full">
                <label htmlFor="reg-pass">Password (min 6 characters)</label>
                <input
                  id="reg-pass"
                  type="password"
                  className="input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </div>
              <div className="field full">
                <label>ID Card Photo (optional — PNG, JPEG, or WebP)</label>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "var(--bg-input)",
                    border: "1px dashed var(--border-subtle)",
                  }}
                >
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 10,
                      overflow: "hidden",
                      background: "rgba(30, 41, 59, 0.7)",
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    {photoPreview ? (
                      <img
                        src={photoPreview}
                        alt="ID preview"
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <Camera size={18} color="#64748b" />
                    )}
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: "none" }}
                    onChange={handlePhotoPick}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                      {photoFile ? photoFile.name : "Attach portrait for your Virtual ID Card"}
                    </div>
                    <div className="muted" style={{ fontSize: "0.73rem" }}>
                      You can also upload or replace your photo anytime in the Virtual ID Card tab.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <Camera size={13} />
                    {photoFile ? "Change" : "Choose Photo"}
                  </button>
                  {photoFile && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => setPhotoFile(null)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div className="field full">
                <label htmlFor="reg-bio">Learning Goals / Bio (optional)</label>
                <textarea
                  id="reg-bio"
                  className="textarea"
                  placeholder="Building AI-powered full-stack web apps and 3D dashboards..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>
            </div>

            <div className="row-between">
              <span className="muted">Auto-provisions progress tracking across all courses.</span>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <UserPlus size={15} />
                {loading ? "Registering..." : "Create Account & Enter Portal"}
              </button>
            </div>
          </form>
        ) : (
          <div className="stack-md">
            <form onSubmit={handleLogin} className="stack-md">
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="login-email">Email</label>
                  <input
                    id="login-email"
                    type="email"
                    className="input"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="login-pass">Password</label>
                  <input
                    id="login-pass"
                    type="password"
                    className="input"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="row-between">
                <span className="muted">Demo password for seeded accounts: <code className="mono">demo1234</code></span>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  <LogIn size={15} />
                  {loading ? "Signing In..." : "Sign In"}
                </button>
              </div>
            </form>

            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12 }} className="stack-sm">
              <span className="muted" style={{ fontWeight: 600 }}>
                1-Click Demo Account Switcher
              </span>
              <div className="field-grid">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: "flex-start" }}
                    disabled={loading}
                    onClick={() => handleDemoQuickSignIn(acc.email)}
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
