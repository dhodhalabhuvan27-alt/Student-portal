import React, { useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  Camera,
  CreditCard,
  Download,
  Palette,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api } from "../services/api";
import type { IdCardTheme, PhotoUploadResponse, StudentDetail } from "../types/api";

interface VirtualIdCardViewProps {
  student: StudentDetail;
  onStudentUpdated: (updated: StudentDetail, pulseRoute?: string, pulseSummary?: string) => void;
}

interface ThemePalette {
  id: IdCardTheme;
  label: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  accentSoft: string;
  border: string;
}

const THEMES: Record<IdCardTheme, ThemePalette> = {
  cyan: {
    id: "cyan",
    label: "Cyber Cyan",
    bgStart: "#091833",
    bgEnd: "#070c1b",
    accent: "#22d3ee",
    accentSoft: "rgba(34, 211, 238, 0.16)",
    border: "rgba(34, 211, 238, 0.55)",
  },
  violet: {
    id: "violet",
    label: "AI Violet",
    bgStart: "#1e123b",
    bgEnd: "#090a19",
    accent: "#c084fc",
    accentSoft: "rgba(192, 132, 252, 0.16)",
    border: "rgba(192, 132, 252, 0.55)",
  },
  emerald: {
    id: "emerald",
    label: "Emerald Vault",
    bgStart: "#082924",
    bgEnd: "#060e16",
    accent: "#34d399",
    accentSoft: "rgba(52, 211, 153, 0.16)",
    border: "rgba(52, 211, 153, 0.55)",
  },
  gold: {
    id: "gold",
    label: "Obsidian Gold",
    bgStart: "#261c0b",
    bgEnd: "#090b12",
    accent: "#fbbf24",
    accentSoft: "rgba(251, 191, 36, 0.16)",
    border: "rgba(251, 191, 36, 0.55)",
  },
};

function buildQrMatrix(seedText: string, size = 17): boolean[][] {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const border = r === 0 || r === 4 || c === 0 || c === 4;
        const center = r === 2 && c === 2;
        grid[r0 + r][c0 + c] = border || center;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 5);
  placeFinder(size - 5, 0);

  let state = h >>> 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 6 && c < 6) || (r < 6 && c >= size - 6) || (r >= size - 6 && c < 6);
      if (inFinder) continue;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      grid[r][c] = (state & 1) === 1;
    }
  }
  return grid;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NX";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
): number {
  const words = text.split(/\s+/);
  let line = "";
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      lineCount += 1;
      currentY += lineHeight;
      line = words[i];
      if (lineCount >= maxLines - 1) {
        const remaining = [line, ...words.slice(i + 1)].join(" ");
        let trimmed = remaining;
        while (ctx.measureText(`${trimmed}...`).width > maxWidth && trimmed.length > 4) {
          trimmed = trimmed.slice(0, -1);
        }
        ctx.fillText(remaining === trimmed ? trimmed : `${trimmed}...`, x, currentY);
        return currentY + lineHeight;
      }
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export const VirtualIdCardView: React.FC<VirtualIdCardViewProps> = ({
  student,
  onStudentUpdated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const [uploading, setUploading] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const [downloading, setDownloading] = useState<"front" | "back" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeThemeId = (
    student.id_theme in THEMES ? student.id_theme : "cyan"
  ) as IdCardTheme;
  const palette = THEMES[activeThemeId];
  const qrMatrix = useMemo(
    () => buildQrMatrix(`${student.badge_code}|${student.email}|${student.track}`),
    [student.badge_code, student.email, student.track]
  );

  const issuedDate = useMemo(
    () =>
      new Date(student.created_at).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      }),
    [student.created_at]
  );

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 12,
      ry: (px - 0.5) * 14,
      gx: px * 100,
      gy: py * 100,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const res: PhotoUploadResponse = await api.uploadStudentPhoto(student.id, file);
      onStudentUpdated(res.student, res.event.pipeline_route, res.event.summary);
      setNotice("Photo uploaded and embedded onto your Virtual ID Card!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = async () => {
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const updated = await api.deleteStudentPhoto(student.id);
      onStudentUpdated(
        updated,
        "client -> api -> db -> dashboard",
        `Removed photo for ${updated.full_name}`
      );
      setNotice("Uploaded photo removed from Virtual ID Card.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove photo.");
    } finally {
      setUploading(false);
    }
  };

  const handleThemeChange = async (nextTheme: IdCardTheme) => {
    setError(null);
    setSavingTheme(true);
    try {
      const updated = await api.updateIdTheme(student.id, nextTheme);
      onStudentUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save card theme.");
    } finally {
      setSavingTheme(false);
    }
  };

  const handleDownloadPng = async (side: "front" | "back") => {
    setError(null);
    setDownloading(side);
    try {
      const width = 1050;
      const height = 660;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D context unavailable.");

      // Card background
      roundedRectPath(ctx, 0, 0, width, height, 38);
      ctx.clip();
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, palette.bgStart);
      grad.addColorStop(1, palette.bgEnd);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle glow orb
      const orb = ctx.createRadialGradient(width * 0.85, height * 0.15, 20, width * 0.85, height * 0.15, 360);
      orb.addColorStop(0, palette.accentSoft);
      orb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, width, height);

      // Outer border
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 4;
      roundedRectPath(ctx, 4, 4, width - 8, height - 8, 36);
      ctx.stroke();

      if (side === "front") {
        // Role & Status pill
        const roleLabel = `${student.role.toUpperCase()} · ${student.status.toUpperCase()}`;
        ctx.font = "700 17px 'JetBrains Mono', monospace";
        const pillW = ctx.measureText(roleLabel).width + 36;
        ctx.fillStyle = palette.accentSoft;
        roundedRectPath(ctx, width - 48 - pillW, 44, pillW, 42, 21);
        ctx.fill();
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = palette.accent;
        ctx.fillText(roleLabel, width - 48 - pillW + 18, 71);

        // Portrait frame
        const px = 48;
        const py = 136;
        const pw = 256;
        const ph = 316;
        roundedRectPath(ctx, px, py, pw, ph, 24);
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fill();
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 3;
        ctx.stroke();

        if (student.photo_url) {
          try {
            const img = await loadImage(student.photo_url);
            ctx.save();
            roundedRectPath(ctx, px + 4, py + 4, pw - 8, ph - 8, 20);
            ctx.clip();
            const scale = Math.max((pw - 8) / img.width, (ph - 8) / img.height);
            const dw = img.width * scale;
            const dh = img.height * scale;
            ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
            ctx.restore();
          } catch {
            ctx.fillStyle = palette.accent;
            ctx.font = "700 84px 'Space Grotesk', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(getInitials(student.full_name), px + pw / 2, py + ph / 2 + 28);
            ctx.textAlign = "left";
          }
        } else {
          ctx.fillStyle = palette.accent;
          ctx.font = "700 84px 'Space Grotesk', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(getInitials(student.full_name), px + pw / 2, py + ph / 2 + 28);
          ctx.textAlign = "left";
        }

        // Student Identity Details
        const dx = 342;
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 40px 'Space Grotesk', Inter, sans-serif";
        let nextY = drawWrappedLines(ctx, student.full_name, dx, 184, width - dx - 48, 46, 2);

        ctx.fillStyle = palette.accent;
        ctx.font = "600 22px 'JetBrains Mono', monospace";
        ctx.fillText(student.badge_code, dx, nextY + 8);

        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 15px Inter, sans-serif";
        ctx.fillText("PROGRAM / TRACK", dx, nextY + 58);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "600 22px Inter, sans-serif";
        const afterTrackY = drawWrappedLines(
          ctx,
          student.track,
          dx,
          nextY + 88,
          width - dx - 48,
          30,
          2
        );

        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 15px Inter, sans-serif";
        ctx.fillText("UNIVERSITY / INSTITUTION", dx, afterTrackY + 26);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "500 21px Inter, sans-serif";
        drawWrappedLines(ctx, student.university, dx, afterTrackY + 56, width - dx - 48, 28, 1);

        // Footer metadata bar
        ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(48, 520);
        ctx.lineTo(width - 48, 520);
        ctx.stroke();

        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 14px Inter, sans-serif";
        ctx.fillText("COHORT", 48, 558);
        ctx.fillText("EMAIL", 210, 558);
        ctx.fillText("ISSUED", width - 210, 558);

        ctx.fillStyle = "#f1f5f9";
        ctx.font = "600 20px 'JetBrains Mono', monospace";
        ctx.fillText(student.cohort_year, 48, 592);
        ctx.fillText(student.email.slice(0, 34), 210, 592);
        ctx.fillText(issuedDate, width - 210, 592);
      } else {
        // Back face
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillRect(0, 44, width, 74);

        ctx.fillStyle = palette.accent;
        ctx.font = "700 24px 'Space Grotesk', Inter, sans-serif";
        ctx.fillText("VERIFICATION & PROGRESS CREDENTIAL", 48, 174);

        // QR Code block
        const qrSize = qrMatrix.length;
        const cell = 13;
        const qrBox = qrSize * cell + 28;
        roundedRectPath(ctx, 48, 214, qrBox, qrBox, 18);
        ctx.fillStyle = "#f8fafc";
        ctx.fill();
        ctx.fillStyle = "#090f1f";
        qrMatrix.forEach((row, r) => {
          row.forEach((on, c) => {
            if (on) {
              ctx.fillRect(62 + c * cell, 228 + r * cell, cell - 1, cell - 1);
            }
          });
        });

        // Metrics column
        const mx = 340;
        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 16px Inter, sans-serif";
        ctx.fillText("CURRICULUM MASTERY", mx, 240);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 34px 'Space Grotesk', sans-serif";
        ctx.fillText(
          `${student.completion_pct}% (${student.completed_modules}/${student.total_modules} Modules)`,
          mx,
          284
        );

        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 16px Inter, sans-serif";
        ctx.fillText("AVERAGE ASSESSMENT SCORE", mx, 348);
        ctx.fillStyle = palette.accent;
        ctx.font = "700 32px 'JetBrains Mono', monospace";
        ctx.fillText(
          student.avg_quiz_score !== null ? `${student.avg_quiz_score}%` : "Pending Assessment",
          mx,
          392
        );

        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 15px Inter, sans-serif";
        ctx.fillText("AUTHORIZED BY", mx, 470);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "600 21px Inter, sans-serif";
        ctx.fillText("Dr. Evelyn Chen · NexusAI Program Director", mx, 504);

        ctx.fillStyle = "#64748b";
        ctx.font = "500 15px 'JetBrains Mono', monospace";
        ctx.fillText(
          `CREDENTIAL ID: ${student.badge_code} · VERIFIED IN RELATIONAL DB`,
          48,
          604
        );
      }

      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      const slug = student.full_name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      link.download = `nexusai-id-${slug}-${side}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate ID PNG.");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="stack-lg">
      <div className="card card-pad stack-md">
        <div className="row-between">
          <div>
            <h2 className="card-title" style={{ fontSize: "1.22rem" }}>
              <CreditCard size={20} color={palette.accent} />
              Virtual Student ID Card Generator
            </h2>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Upload your portrait photo, customize your holographic credential theme, flip between front &amp; back, and export high-resolution PNG cards.
            </p>
          </div>
          <span className="mono badge badge-cyan">{student.badge_code}</span>
        </div>

        {error && <div className="alert-error">{error}</div>}
        {notice && <div className="alert-success">{notice}</div>}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.25fr) minmax(270px, 0.9fr)",
            gap: 22,
            alignItems: "center",
          }}
        >
          {/* Interactive 3D Tilting & Flipping Virtual ID Card */}
          <div className="stack-md">
            <div
              className="id-card-stage"
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
            >
              <div
                className={`id-card-rotator ${flipped ? "flipped" : ""}`}
                style={{
                  transform: `${flipped ? "rotateY(180deg) " : ""}rotateX(${tilt.rx.toFixed(
                    2
                  )}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
                }}
              >
                {/* FRONT FACE */}
                <div
                  className="id-card-face"
                  style={{
                    background: `linear-gradient(135deg, ${palette.bgStart} 0%, ${palette.bgEnd} 100%)`,
                    border: `1.5px solid ${palette.border}`,
                  }}
                >
                  <div
                    className="id-card-sheen"
                    style={{
                      background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, ${palette.accentSoft}, transparent 55%)`,
                    }}
                  />

                  {/* Card Header */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      position: "relative",
                      zIndex: 1,
                    }}
                  >
                    <div
                      className="mono"
                      style={{
                        fontSize: "0.66rem",
                        fontWeight: 700,
                        padding: "4px 10px",
                        borderRadius: 999,
                        background: palette.accentSoft,
                        border: `1px solid ${palette.border}`,
                        color: palette.accent,
                      }}
                    >
                      {student.role.toUpperCase()} · {student.status.toUpperCase()}
                    </div>
                  </div>

                  {/* Photo + Identity */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 16,
                      position: "relative",
                      zIndex: 1,
                    }}
                  >
                    <div
                      style={{
                        width: 108,
                        height: 132,
                        borderRadius: 14,
                        overflow: "hidden",
                        flexShrink: 0,
                        border: `2px solid ${palette.border}`,
                        background: "rgba(9, 14, 28, 0.85)",
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      {student.photo_url ? (
                        <img
                          src={student.photo_url}
                          alt={student.full_name}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <div style={{ textAlign: "center" }}>
                          <div
                            style={{
                              fontFamily: "var(--font-display)",
                              fontSize: "1.9rem",
                              fontWeight: 700,
                              color: palette.accent,
                            }}
                          >
                            {getInitials(student.full_name)}
                          </div>
                          <div style={{ fontSize: "0.62rem", color: "#94a3b8" }}>No Photo</div>
                        </div>
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontFamily: "var(--font-display)",
                          fontWeight: 700,
                          fontSize: "1.18rem",
                          lineHeight: 1.2,
                          color: "#f8fafc",
                        }}
                      >
                        {student.full_name}
                      </div>
                      <div
                        className="mono"
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          color: palette.accent,
                          marginTop: 4,
                        }}
                      >
                        {student.badge_code}
                      </div>
                      <div style={{ marginTop: 10 }}>
                        <div style={{ fontSize: "0.62rem", color: "#94a3b8", fontWeight: 600 }}>
                          PROGRAM / TRACK
                        </div>
                        <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "#e2e8f0" }}>
                          {student.track}
                        </div>
                      </div>
                      <div style={{ marginTop: 6 }}>
                        <div style={{ fontSize: "0.62rem", color: "#94a3b8", fontWeight: 600 }}>
                          UNIVERSITY
                        </div>
                        <div
                          style={{
                            fontSize: "0.78rem",
                            color: "#cbd5e1",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {student.university}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div
                    className="row-between"
                    style={{
                      position: "relative",
                      zIndex: 1,
                      borderTop: "1px solid rgba(148, 163, 184, 0.2)",
                      paddingTop: 10,
                      fontSize: "0.69rem",
                    }}
                  >
                    <div>
                      <span style={{ color: "#94a3b8" }}>COHORT </span>
                      <strong className="mono">{student.cohort_year}</strong>
                    </div>
                    <div
                      className="mono"
                      style={{
                        color: "#cbd5e1",
                        maxWidth: 190,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {student.email}
                    </div>
                    <div>
                      <span style={{ color: "#94a3b8" }}>ISSUED </span>
                      <strong className="mono">{issuedDate}</strong>
                    </div>
                  </div>
                </div>

                {/* BACK FACE */}
                <div
                  className="id-card-face back"
                  style={{
                    background: `linear-gradient(135deg, ${palette.bgEnd} 0%, ${palette.bgStart} 100%)`,
                    border: `1.5px solid ${palette.border}`,
                  }}
                >
                  <div
                    style={{
                      height: 30,
                      margin: "-20px -22px 0",
                      background: "rgba(2, 6, 23, 0.9)",
                      borderBottom: `1px solid ${palette.border}`,
                    }}
                  />

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 16,
                      position: "relative",
                      zIndex: 1,
                    }}
                  >
                    <div
                      style={{
                        background: "#f8fafc",
                        padding: 8,
                        borderRadius: 10,
                        flexShrink: 0,
                      }}
                    >
                      <svg
                        width="102"
                        height="102"
                        viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                        aria-label="Verification QR matrix"
                      >
                        {qrMatrix.map((row, r) =>
                          row.map((on, c) =>
                            on ? (
                              <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#090f1f" />
                            ) : null
                          )
                        )}
                      </svg>
                    </div>

                    <div className="stack-sm" style={{ flex: 1 }}>
                      <div>
                        <div style={{ fontSize: "0.64rem", color: "#94a3b8", fontWeight: 600 }}>
                          CURRICULUM MASTERY
                        </div>
                        <div style={{ fontWeight: 700, fontSize: "1.02rem" }}>
                          {student.completion_pct}% ({student.completed_modules}/{student.total_modules} Modules)
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.64rem", color: "#94a3b8", fontWeight: 600 }}>
                          AVG QUIZ SCORE
                        </div>
                        <div className="mono" style={{ fontWeight: 700, color: palette.accent }}>
                          {student.avg_quiz_score !== null ? `${student.avg_quiz_score}%` : "Pending"}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.64rem", color: "#94a3b8", fontWeight: 600 }}>
                          AUTHORIZED BY
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "#e2e8f0" }}>
                          Dr. Evelyn Chen · Program Director
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="row-between" style={{ fontSize: "0.67rem", color: "#94a3b8" }}>
                    <span className="row-gap" style={{ color: palette.accent }}>
                      <BadgeCheck size={14} />
                      VERIFIED SQLITE CREDENTIAL
                    </span>
                    <span className="mono">{student.badge_code}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="row-gap" style={{ justifyContent: "center" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setFlipped((f) => !f)}
              >
                <RefreshCw size={14} />
                {flipped ? "Show Front Face" : "Flip to Back (QR & Progress)"}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={downloading !== null}
                onClick={() => void handleDownloadPng("front")}
              >
                <Download size={14} />
                {downloading === "front" ? "Rendering PNG..." : "Download Front PNG"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={downloading !== null}
                onClick={() => void handleDownloadPng("back")}
              >
                <Download size={14} />
                {downloading === "back" ? "Rendering PNG..." : "Download Back PNG"}
              </button>
            </div>
          </div>

          {/* Right Controls: Photo Upload + Theme Customization */}
          <div className="stack-md">
            <div
              style={{
                background: "rgba(9, 14, 28, 0.72)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 14,
                padding: 16,
              }}
              className="stack-md"
            >
              <div className="card-title">
                <Camera size={17} color={palette.accent} />
                ID Portrait Photo
              </div>
              <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
                Upload a PNG, JPEG, or WebP photo (up to 5 MB). Saved directly in FastAPI storage and linked in SQLite.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: "none" }}
                onChange={(e) => void handlePhotoSelect(e)}
              />

              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera size={14} />
                  {uploading
                    ? "Uploading..."
                    : student.photo_url
                    ? "Replace Photo"
                    : "Upload Photo"}
                </button>
                {student.photo_url && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={uploading}
                    onClick={() => void handleRemovePhoto()}
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div
              style={{
                background: "rgba(9, 14, 28, 0.72)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 14,
                padding: 16,
              }}
              className="stack-md"
            >
              <div className="card-title">
                <Palette size={17} color={palette.accent} />
                Card Theme Style
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 8,
                }}
              >
                {Object.values(THEMES).map((theme) => {
                  const selected = theme.id === activeThemeId;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      disabled={savingTheme}
                      onClick={() => void handleThemeChange(theme.id)}
                      className="btn btn-sm"
                      style={{
                        justifyContent: "flex-start",
                        borderColor: selected ? theme.accent : undefined,
                        background: selected ? theme.accentSoft : undefined,
                        color: selected ? theme.accent : undefined,
                      }}
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: "50%",
                          background: theme.accent,
                        }}
                      />
                      {theme.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
