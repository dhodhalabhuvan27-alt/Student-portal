import React from "react";
import { ArrowUpRight, Cpu, Database, Radio } from "lucide-react";
import type {
  ArchitectureNodeInfo,
  AuditEventOut,
  TableCount,
} from "../types/api";

export type PortalTab = "architecture" | "dashboard" | "courses" | "tutor" | "idcard" | "teacher";

interface ArchitectureInspectorPanelProps {
  nodes: ArchitectureNodeInfo[];
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  tableCounts: TableCount[];
  recentEvents: AuditEventOut[];
  dbDialect: string;
  onJumpToTab: (tab: PortalTab) => void;
  onOpenAuth: () => void;
}

export const ArchitectureInspectorPanel: React.FC<ArchitectureInspectorPanelProps> = ({
  nodes,
  selectedNodeId,
  onSelectNode,
  tableCounts,
  recentEvents,
  dbDialect,
  onJumpToTab,
  onOpenAuth,
}) => {
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0] ?? null;

  const handleActionForNode = (nodeId: string) => {
    if (nodeId === "auth-gateway") {
      onOpenAuth();
    } else if (nodeId === "ai-tutor") {
      onJumpToTab("tutor");
    } else if (nodeId === "dashboard-engine") {
      onJumpToTab("dashboard");
    } else if (nodeId === "web-client" || nodeId === "fastapi-core") {
      onJumpToTab("courses");
    } else {
      onJumpToTab("teacher");
    }
  };

  const actionLabelForNode = (nodeId: string) => {
    if (nodeId === "auth-gateway") return "Open Registration / Sign In";
    if (nodeId === "ai-tutor") return "Open AI Tutor Studio";
    if (nodeId === "dashboard-engine") return "Open Student Dashboard";
    if (nodeId === "sqlite-vault") return "Open Teacher & Cohort DB";
    return "Explore Courses & Quizzes";
  };

  return (
    <div className="stack-md">
      {/* Node Quick Selector + Selected Node Telemetry */}
      <div className="card card-pad stack-md">
        <div className="row-between">
          <h3 className="card-title">
            <Cpu size={17} color="#22d3ee" />
            Core Architecture Node
          </h3>
          <span className="badge badge-emerald">{dbDialect.toUpperCase()} Live</span>
        </div>

        <div className="row-gap">
          {nodes.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`btn btn-sm ${selectedNode?.id === n.id ? "btn-primary" : ""}`}
              onClick={() => onSelectNode(n.id)}
            >
              {n.label.split(" ")[0]}
            </button>
          ))}
        </div>

        {selectedNode && (
          <div
            style={{
              background: "rgba(9, 14, 28, 0.78)",
              border: "1px solid var(--border-strong)",
              borderRadius: 12,
              padding: 14,
            }}
            className="stack-sm"
          >
            <div className="row-between">
              <span className="badge badge-cyan">{selectedNode.layer}</span>
              <span className="badge badge-emerald">{selectedNode.status}</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: "1.02rem" }}>{selectedNode.label}</div>
            <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
              {selectedNode.role}
            </p>

            <div className="row-between" style={{ paddingTop: 4 }}>
              <span className="muted">{selectedNode.metric_label}</span>
              <strong className="mono" style={{ color: "#67e8f9" }}>
                {selectedNode.metric_value}
              </strong>
            </div>

            <div className="row-gap">
              {selectedNode.tech_stack.map((tech) => (
                <span key={tech} className="badge badge-slate">
                  {tech}
                </span>
              ))}
            </div>

            <div className="stack-sm" style={{ paddingTop: 4 }}>
              <span className="muted" style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                ACTIVE ROUTES / TABLES
              </span>
              <div className="row-gap">
                {selectedNode.endpoints.map((ep) => (
                  <code
                    key={ep}
                    className="mono"
                    style={{
                      fontSize: "0.73rem",
                      padding: "3px 7px",
                      borderRadius: 6,
                      background: "rgba(30, 41, 59, 0.8)",
                      color: "#a5f3fc",
                    }}
                  >
                    {ep}
                  </code>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ marginTop: 6 }}
              onClick={() => handleActionForNode(selectedNode.id)}
            >
              {actionLabelForNode(selectedNode.id)}
              <ArrowUpRight size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Relational Database Live Table Inspector */}
      <div className="card card-pad stack-sm">
        <div className="row-between">
          <h3 className="card-title">
            <Database size={17} color="#10b981" />
            Relational Database Tables
          </h3>
          <span className="muted mono" style={{ fontSize: "0.73rem" }}>
            SQLAlchemy 2.x
          </span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {tableCounts.map((t) => (
            <div
              key={t.table_name}
              className="row-between"
              style={{
                padding: "7px 10px",
                borderRadius: 9,
                background: "rgba(15, 23, 42, 0.58)",
                border: "1px solid var(--border-subtle)",
                fontSize: "0.78rem",
              }}
            >
              <span className="mono" style={{ color: "#cbd5e1" }}>
                {t.table_name}
              </span>
              <strong className="mono" style={{ color: "#6ee7b7" }}>
                {t.row_count}
              </strong>
            </div>
          ))}
        </div>
      </div>

      {/* Live Audit Telemetry Feed */}
      <div className="card card-pad stack-sm">
        <div className="row-between">
          <h3 className="card-title">
            <Radio size={17} color="#a855f7" />
            Live Pipeline Audit Stream
          </h3>
          <span className="muted" style={{ fontSize: "0.73rem" }}>
            Recent DB commits
          </span>
        </div>
        <div className="stack-sm" style={{ maxHeight: 225, overflowY: "auto" }}>
          {recentEvents.slice(0, 8).map((ev) => (
            <div
              key={ev.id}
              style={{
                padding: "8px 10px",
                borderRadius: 9,
                background: "rgba(9, 14, 28, 0.65)",
                border: "1px solid var(--border-subtle)",
                fontSize: "0.77rem",
              }}
            >
              <div className="row-between">
                <span className="mono badge badge-violet">{ev.event_type}</span>
                <span className="mono" style={{ color: "#6ee7b7", fontSize: "0.72rem" }}>
                  {ev.latency_ms.toFixed(1)} ms
                </span>
              </div>
              <div style={{ marginTop: 4, color: "#e2e8f0" }}>{ev.summary}</div>
              <div className="muted mono" style={{ fontSize: "0.7rem", marginTop: 2 }}>
                {ev.pipeline_route}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
