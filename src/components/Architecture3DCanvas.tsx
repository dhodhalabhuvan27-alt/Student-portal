import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Activity, Layers, Maximize2, RotateCcw, Sparkles } from "lucide-react";
import type { ArchitectureNodeInfo, TrackBreakdownItem } from "../types/api";

export interface PulseSignal {
  seq: number;
  route: string;
  summary: string;
}

interface Architecture3DCanvasProps {
  nodes: ArchitectureNodeInfo[];
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  trackBreakdown: TrackBreakdownItem[];
  pulseSignal: PulseSignal | null;
  onPingPipeline: () => void;
  isPinging: boolean;
  compact?: boolean;
}

interface NodeLayout {
  compact: THREE.Vector3;
  exploded: THREE.Vector3;
  color: number;
  accentHex: string;
  shortLabel: string;
}

const NODE_LAYOUTS: Record<string, NodeLayout> = {
  "web-client": {
    compact: new THREE.Vector3(-4.2, 1.3, 2.6),
    exploded: new THREE.Vector3(-2.6, 4.2, 1.2),
    color: 0x22d3ee,
    accentHex: "#22d3ee",
    shortLabel: "React + 3D Portal",
  },
  "auth-gateway": {
    compact: new THREE.Vector3(0.1, 1.9, 3.6),
    exploded: new THREE.Vector3(2.6, 2.7, 1.5),
    color: 0xf59e0b,
    accentHex: "#f59e0b",
    shortLabel: "Registration & Auth",
  },
  "fastapi-core": {
    compact: new THREE.Vector3(0, 0.3, 0),
    exploded: new THREE.Vector3(0, 1.1, 0),
    color: 0x6366f1,
    accentHex: "#6366f1",
    shortLabel: "FastAPI & Quiz Core",
  },
  "ai-tutor": {
    compact: new THREE.Vector3(-3.6, 0.9, -2.4),
    exploded: new THREE.Vector3(-2.8, -0.3, -1.2),
    color: 0xa855f7,
    accentHex: "#a855f7",
    shortLabel: "AI Tutor Engine",
  },
  "dashboard-engine": {
    compact: new THREE.Vector3(4.1, 0.7, -0.8),
    exploded: new THREE.Vector3(2.8, -1.5, -0.6),
    color: 0x38bdf8,
    accentHex: "#38bdf8",
    shortLabel: "Student & Teacher UI",
  },
  "sqlite-vault": {
    compact: new THREE.Vector3(0.2, -1.8, -2.6),
    exploded: new THREE.Vector3(0, -3.2, -0.5),
    color: 0x10b981,
    accentHex: "#10b981",
    shortLabel: "Relational DB Vault",
  },
};

const PIPELINE_EDGES: Array<[string, string, number]> = [
  ["web-client", "auth-gateway", 0x22d3ee],
  ["web-client", "fastapi-core", 0x38bdf8],
  ["auth-gateway", "fastapi-core", 0xf59e0b],
  ["fastapi-core", "ai-tutor", 0xa855f7],
  ["ai-tutor", "sqlite-vault", 0xc084fc],
  ["fastapi-core", "sqlite-vault", 0x10b981],
  ["sqlite-vault", "dashboard-engine", 0x34d399],
  ["fastapi-core", "dashboard-engine", 0x818cf8],
];

interface ActivePacket {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  progress: number;
  speed: number;
  ambient: boolean;
}

export const Architecture3DCanvas: React.FC<Architecture3DCanvasProps> = ({
  nodes,
  selectedNodeId,
  onSelectNode,
  trackBreakdown,
  pulseSignal,
  onPingPipeline,
  isPinging,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [exploded, setExploded] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const selectedRef = useRef(selectedNodeId);
  const explodedRef = useRef(exploded);
  const trackRef = useRef(trackBreakdown);
  const onSelectRef = useRef(onSelectNode);

  selectedRef.current = selectedNodeId;
  explodedRef.current = exploded;
  trackRef.current = trackBreakdown;
  onSelectRef.current = onSelectNode;

  const sceneActionsRef = useRef<{
    focusNode: (id: string) => void;
    resetCamera: () => void;
    emitBurst: (route: string) => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglError("WebGL context unavailable in this browser; showing interactive topology fallback.");
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060913, 0.032);

    const camera = new THREE.PerspectiveCamera(
      48,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      100
    );
    const defaultCamPos = new THREE.Vector3(0, 4.8, 12.2);
    const defaultTarget = new THREE.Vector3(0, 0.2, 0);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 5;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.target.copy(defaultTarget);

    let desiredCamPos: THREE.Vector3 | null = null;
    let desiredTarget: THREE.Vector3 | null = null;
    const cancelCameraTween = () => {
      desiredCamPos = null;
      desiredTarget = null;
    };
    controls.addEventListener("start", cancelCameraTween);

    // Lighting
    scene.add(new THREE.AmbientLight(0x94a3b8, 0.85));
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.8);
    keyLight.position.set(8, 14, 10);
    scene.add(keyLight);

    const rimLightCyan = new THREE.PointLight(0x22d3ee, 2.6, 26);
    rimLightCyan.position.set(-7, 5, 6);
    scene.add(rimLightCyan);

    const rimLightViolet = new THREE.PointLight(0xa855f7, 2.4, 26);
    rimLightViolet.position.set(7, 4, -6);
    scene.add(rimLightViolet);

    // Cyber floor grid & subtle starfield
    const grid = new THREE.GridHelper(28, 28, 0x1e3a5f, 0x0f1f3a);
    grid.position.y = -4.2;
    scene.add(grid);

    const starCount = 240;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 34;
      starPositions[i * 3 + 1] = (Math.random() - 0.4) * 20;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x67e8f9,
      size: 0.06,
      transparent: true,
      opacity: 0.55,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Build interactive 3D architecture node groups
    const nodeGroups: Record<string, THREE.Group> = {};
    const nodeCoreMeshes: THREE.Mesh[] = [];
    const nodeRings: Array<{ mesh: THREE.Object3D; speed: number; axis: "x" | "y" | "z" }> = [];
    const nodeFlash: Record<string, number> = {};
    const hologramBars: THREE.Mesh[] = [];

    const makeMaterial = (color: number, emissiveIntensity = 0.35, opacity = 0.92) =>
      new THREE.MeshPhysicalMaterial({
        color,
        emissive: color,
        emissiveIntensity,
        roughness: 0.22,
        metalness: 0.38,
        clearcoat: 0.65,
        transparent: opacity < 1,
        opacity,
      });

    Object.entries(NODE_LAYOUTS).forEach(([nodeId, layout]) => {
      const group = new THREE.Group();
      group.position.copy(layout.compact);
      group.userData = { nodeId };

      // Invisible hit sphere for effortless clicking & hovering
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(1.18, 16, 16),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData = { nodeId };
      group.add(hitMesh);
      nodeCoreMeshes.push(hitMesh);

      // Base glowing ring halo
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.03, 12, 48),
        new THREE.MeshBasicMaterial({
          color: layout.color,
          transparent: true,
          opacity: 0.52,
        })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = -0.58;
      group.add(halo);
      nodeRings.push({ mesh: halo, speed: 0.6, axis: "z" });

      if (nodeId === "web-client") {
        const screen = new THREE.Mesh(
          new THREE.BoxGeometry(1.38, 0.9, 0.12),
          makeMaterial(layout.color, 0.4, 0.88)
        );
        const frame = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(1.44, 0.96, 0.16)),
          new THREE.LineBasicMaterial({ color: 0xa5f3fc })
        );
        group.add(screen, frame);
      } else if (nodeId === "auth-gateway") {
        const prism = new THREE.Mesh(
          new THREE.CylinderGeometry(0.65, 0.65, 0.95, 6),
          makeMaterial(layout.color, 0.38)
        );
        const shieldRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.86, 0.04, 10, 32),
          makeMaterial(0xfcd34d, 0.55)
        );
        shieldRing.rotation.x = Math.PI / 3;
        nodeRings.push({ mesh: shieldRing, speed: 0.9, axis: "y" });
        group.add(prism, shieldRing);
      } else if (nodeId === "fastapi-core") {
        const core = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.76, 1),
          makeMaterial(layout.color, 0.5)
        );
        const orbitA = new THREE.Mesh(
          new THREE.TorusGeometry(1.08, 0.035, 10, 40),
          makeMaterial(0x818cf8, 0.6)
        );
        orbitA.rotation.x = Math.PI / 2.4;
        const orbitB = new THREE.Mesh(
          new THREE.TorusGeometry(1.22, 0.025, 10, 40),
          makeMaterial(0x22d3ee, 0.5)
        );
        orbitB.rotation.y = Math.PI / 3;
        nodeRings.push({ mesh: core, speed: 0.45, axis: "y" });
        nodeRings.push({ mesh: orbitA, speed: 0.9, axis: "z" });
        nodeRings.push({ mesh: orbitB, speed: -0.7, axis: "x" });
        group.add(core, orbitA, orbitB);
      } else if (nodeId === "ai-tutor") {
        const brainSphere = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.68, 1),
          makeMaterial(layout.color, 0.52)
        );
        const synRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.0, 0.03, 10, 36),
          makeMaterial(0xe879f9, 0.65)
        );
        synRing.rotation.x = -Math.PI / 3;
        nodeRings.push({ mesh: brainSphere, speed: 0.55, axis: "y" });
        nodeRings.push({ mesh: synRing, speed: 1.1, axis: "z" });
        group.add(brainSphere, synRing);
      } else if (nodeId === "dashboard-engine") {
        const basePad = new THREE.Mesh(
          new THREE.BoxGeometry(1.65, 0.14, 1.05),
          makeMaterial(0x1e293b, 0.25)
        );
        basePad.position.y = -0.35;
        group.add(basePad);

        const barColors = [0x22d3ee, 0x6366f1, 0xa855f7, 0x10b981];
        for (let i = 0; i < 4; i++) {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 1.0, 0.24),
            makeMaterial(barColors[i], 0.48)
          );
          bar.position.set(-0.54 + i * 0.36, 0.15, 0);
          bar.userData.targetScaleY = 0.6 + i * 0.15;
          hologramBars.push(bar);
          group.add(bar);
        }
      } else if (nodeId === "sqlite-vault") {
        for (let i = 0; i < 4; i++) {
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.84, 0.84, 0.18, 28),
            makeMaterial(layout.color, 0.38 - i * 0.04)
          );
          disc.position.y = -0.36 + i * 0.26;
          group.add(disc);
        }
      }

      scene.add(group);
      nodeGroups[nodeId] = group;
    });

    // Dynamic curved tube links between nodes
    const edgeObjects: Array<{
      from: string;
      to: string;
      curve: THREE.CatmullRomCurve3;
      line: THREE.Line;
      color: number;
    }> = [];

    const makeCurve = (a: THREE.Vector3, b: THREE.Vector3) => {
      const mid = a.clone().lerp(b, 0.5);
      mid.y += 0.35;
      return new THREE.CatmullRomCurve3([a.clone(), mid, b.clone()]);
    };

    PIPELINE_EDGES.forEach(([from, to, color]) => {
      const curve = makeCurve(nodeGroups[from].position, nodeGroups[to].position);
      const pts = curve.getPoints(28);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.42,
      });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      edgeObjects.push({ from, to, curve, line, color });
    });

    // Animated Data Packets
    const packets: ActivePacket[] = [];
    const packetGeo = new THREE.SphereGeometry(0.1, 12, 12);

    const spawnPacket = (fromId: string, toId: string, color: number, ambient: boolean) => {
      const edge = edgeObjects.find(
        (e) => (e.from === fromId && e.to === toId) || (e.from === toId && e.to === fromId)
      );
      if (!edge) return;
      const reversed = edge.from !== fromId;
      const start = nodeGroups[reversed ? edge.to : edge.from].position;
      const end = nodeGroups[reversed ? edge.from : edge.to].position;
      const curve = makeCurve(start, end);
      const mat = new THREE.MeshBasicMaterial({
        color: ambient ? color : 0xffffff,
      });
      const mesh = new THREE.Mesh(packetGeo, mat);
      mesh.scale.setScalar(ambient ? 0.75 : 1.45);
      scene.add(mesh);
      packets.push({
        mesh,
        curve,
        progress: 0,
        speed: ambient ? 0.28 + Math.random() * 0.16 : 0.72,
        ambient,
      });
    };

    const routePairsFor = (route: string): Array<[string, string, number]> => {
      if (route.includes("ai-tutor")) {
        return [
          ["web-client", "fastapi-core", 0x22d3ee],
          ["fastapi-core", "ai-tutor", 0xa855f7],
          ["ai-tutor", "sqlite-vault", 0x10b981],
        ];
      }
      if (route.includes("auth")) {
        return [
          ["web-client", "auth-gateway", 0xf59e0b],
          ["auth-gateway", "fastapi-core", 0x6366f1],
          ["fastapi-core", "sqlite-vault", 0x10b981],
          ["sqlite-vault", "dashboard-engine", 0x38bdf8],
        ];
      }
      return [
        ["web-client", "fastapi-core", 0x22d3ee],
        ["fastapi-core", "sqlite-vault", 0x10b981],
        ["sqlite-vault", "dashboard-engine", 0x38bdf8],
      ];
    };

    sceneActionsRef.current = {
      focusNode: (id: string) => {
        const group = nodeGroups[id];
        if (!group) return;
        const pos = group.position;
        desiredTarget = pos.clone();
        desiredCamPos = pos.clone().add(new THREE.Vector3(0.4, 2.2, 5.2));
      },
      resetCamera: () => {
        desiredTarget = defaultTarget.clone();
        desiredCamPos = defaultCamPos.clone();
      },
      emitBurst: (route: string) => {
        const steps = routePairsFor(route);
        steps.forEach(([from, to, color], idx) => {
          window.setTimeout(() => {
            spawnPacket(from, to, color, false);
            nodeFlash[from] = 1.0;
            nodeFlash[to] = 1.0;
          }, idx * 160);
        });
      },
    };

    // Raycasting for hover & click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(nodeCoreMeshes, false);
      const hitId = hits.length > 0 ? (hits[0].object.userData.nodeId as string) : null;
      renderer.domElement.style.cursor = hitId ? "pointer" : "grab";
      setHoveredNodeId((prev) => (prev === hitId ? prev : hitId));
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(nodeCoreMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.nodeId as string;
        onSelectRef.current(hitId);
        sceneActionsRef.current?.focusNode(hitId);
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);

    // ResizeObserver for crisp responsiveness
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    let animId = 0;
    let lastTime = performance.now();
    let ambientTimer = 0;
    const projVec = new THREE.Vector3();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const elapsed = now * 0.001;

      stars.rotation.y += dt * 0.02;

      // Smoothly move nodes between compact & exploded positions + gentle float
      Object.entries(nodeGroups).forEach(([id, group], idx) => {
        const layout = NODE_LAYOUTS[id];
        const targetPos = (explodedRef.current ? layout.exploded : layout.compact).clone();
        targetPos.y += Math.sin(elapsed * 1.3 + idx * 0.9) * 0.09;
        group.position.lerp(targetPos, 0.08);

        const flash = nodeFlash[id] ?? 0;
        if (flash > 0) {
          nodeFlash[id] = Math.max(0, flash - dt * 1.8);
        }
        const isSelected = selectedRef.current === id;
        const targetScale = 1 + (isSelected ? 0.14 : 0) + flash * 0.18;
        group.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.14);
      });

      // Rotate rings
      nodeRings.forEach(({ mesh, speed, axis }) => {
        mesh.rotation[axis] += dt * speed;
      });

      // Sync 3D hologram dashboard bars with real DB track breakdown
      const breakdown = trackRef.current;
      hologramBars.forEach((bar, idx) => {
        const item = breakdown[idx];
        const normalizedHeight = item
          ? Math.max(0.28, Math.min(1.45, 0.28 + (item.avg_completion_pct / 100) * 1.15))
          : 0.35 + idx * 0.12;
        bar.scale.y += (normalizedHeight - bar.scale.y) * 0.1;
        bar.position.y = -0.28 + bar.scale.y * 0.5;
      });

      // Update curved pipeline geometry to track moving nodes
      edgeObjects.forEach((edge) => {
        const updatedCurve = makeCurve(
          nodeGroups[edge.from].position,
          nodeGroups[edge.to].position
        );
        edge.curve = updatedCurve;
        edge.line.geometry.setFromPoints(updatedCurve.getPoints(24));
      });

      // Ambient telemetry packets
      ambientTimer += dt;
      if (ambientTimer > 0.72) {
        ambientTimer = 0;
        const pick = PIPELINE_EDGES[Math.floor(Math.random() * PIPELINE_EDGES.length)];
        spawnPacket(pick[0], pick[1], pick[2], true);
      }

      // Advance & clean up packets
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        p.progress += dt * p.speed;
        if (p.progress >= 1) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          packets.splice(i, 1);
          continue;
        }
        p.curve.getPointAt(p.progress, p.mesh.position);
      }

      // Camera smooth focus tween
      if (desiredCamPos && desiredTarget) {
        camera.position.lerp(desiredCamPos, 0.08);
        controls.target.lerp(desiredTarget, 0.1);
        if (camera.position.distanceTo(desiredCamPos) < 0.06) {
          desiredCamPos = null;
          desiredTarget = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Project 3D node positions to 2D floating DOM labels without React re-renders
      const width = container.clientWidth;
      const height = container.clientHeight;
      Object.entries(nodeGroups).forEach(([id, group]) => {
        const el = labelRefs.current[id];
        if (!el) return;
        projVec.copy(group.position);
        projVec.y += 1.05;
        projVec.project(camera);
        if (projVec.z > 1) {
          el.style.opacity = "0";
          return;
        }
        const x = (projVec.x * 0.5 + 0.5) * width;
        const y = (-projVec.y * 0.5 + 0.5) * height;
        el.style.opacity = "1";
        el.style.left = `${x.toFixed(1)}px`;
        el.style.top = `${y.toFixed(1)}px`;
      });
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", cancelCameraTween);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Trigger 3D burst animation whenever a live backend event happens
  useEffect(() => {
    if (pulseSignal) {
      sceneActionsRef.current?.emitBurst(pulseSignal.route);
    }
  }, [pulseSignal]);

  return (
    <div
      className={`canvas-shell ${compact ? "dock-height" : "full-height"}`}
      ref={containerRef}
    >
      {/* Top 3D Viewport HUD */}
      <div className="canvas-hud-top">
        <div className="canvas-pill-group">
          <button
            type="button"
            className={`btn btn-sm ${!exploded ? "btn-primary" : ""}`}
            onClick={() => setExploded(false)}
          >
            <Sparkles size={13} />
            Connected Core
          </button>
          <button
            type="button"
            className={`btn btn-sm ${exploded ? "btn-primary" : ""}`}
            onClick={() => setExploded(true)}
          >
            <Layers size={13} />
            Exploded Layers
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => sceneActionsRef.current?.resetCamera()}
            title="Reset 3D camera"
          >
            <RotateCcw size={13} />
            Reset View
          </button>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-emerald"
          onClick={onPingPipeline}
          disabled={isPinging}
        >
          <Activity size={13} />
          {isPinging ? "Pinging DB..." : "Test Live Pipeline"}
        </button>
      </div>

      {/* Projected 3D Node Floating Labels */}
      {!webglError &&
        Object.entries(NODE_LAYOUTS).map(([id, layout]) => {
          const isSelected = selectedNodeId === id;
          const isHovered = hoveredNodeId === id;
          return (
            <div
              key={id}
              ref={(el) => {
                labelRefs.current[id] = el;
              }}
              className={`node-tag ${isSelected ? "selected" : ""}`}
              style={{
                borderColor: isSelected || isHovered ? layout.accentHex : undefined,
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: layout.accentHex,
                  marginRight: 6,
                }}
              />
              {layout.shortLabel}
            </div>
          );
        })}

      {/* Fallback Interactive Topology if WebGL unavailable */}
      {webglError && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            padding: 24,
            textAlign: "center",
          }}
        >
          <div className="stack-md" style={{ maxWidth: 520 }}>
            <div className="badge badge-amber" style={{ margin: "0 auto" }}>
              {webglError}
            </div>
            <div className="row-gap" style={{ justifyContent: "center" }}>
              {nodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className={`btn btn-sm ${selectedNodeId === node.id ? "btn-primary" : ""}`}
                  onClick={() => onSelectNode(node.id)}
                >
                  {node.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom 3D Viewport HUD */}
      <div className="canvas-hud-bottom">
        <div className="canvas-legend">
          <Maximize2 size={12} style={{ marginRight: 6, verticalAlign: "-1px" }} />
          Drag to orbit · Scroll to zoom · Click any 3D node to inspect
        </div>
        {pulseSignal && (
          <div className="badge badge-cyan" style={{ backdropFilter: "blur(10px)" }}>
            Live Pulse: {pulseSignal.summary}
          </div>
        )}
      </div>
    </div>
  );
};
