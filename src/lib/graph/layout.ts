import { StoredRoot, GraphEdge, Lens } from "@/types/roots";
import { SEEDED_EDGES } from "@/lib/constants";

export interface PositionedNode {
  root: StoredRoot;
  x: number;
  y: number;
  radius: number;
  isConnected: boolean;
  degree: number;
}

export interface TruthfulGraphResult {
  nodes: PositionedNode[];
  visibleEdges: GraphEdge[];
  connectedCount: number;
  unconnectedCount: number;
  personalRootsCount: number;
  starterRootsCount: number;
  personalEdgesCount: number;
}

export function getEdgeStrokeStyle(type: GraphEdge["type"]): {
  color: string;
  dashArray?: string;
  label: string;
} {
  switch (type) {
    case "parent":
      return { color: "#FFC857", label: "Rabbit hole branch" };
    case "unexpected":
      return { color: "#FF86B8", dashArray: "5 4", label: "Unexpected connection" };
    case "cause":
      return { color: "#9BE564", label: "Causal link" };
    case "contrast":
      return { color: "#FF9B7A", dashArray: "3 3", label: "Contrast" };
    case "shared_concept":
    default:
      return { color: "#5FE0E8", dashArray: "4 3", label: "Shared concept" };
  }
}

/**
 * Computes deterministic, non-overlapping node positions in a 360x380 viewBox
 * strictly from persisted GraphEdges. Never invents edges between unlinked roots.
 */
export function computeTruthfulTreeLayout(
  allRoots: StoredRoot[],
  allEdges: GraphEdge[],
  options: {
    selectedLens?: Lens | "all";
    includeStarter?: boolean;
    focusNodeId?: string | null;
  } = {}
): TruthfulGraphResult {
  const { selectedLens = "all", includeStarter = true, focusNodeId = null } = options;

  const personalRootsCount = allRoots.filter((r) => !r.isSeeded).length;
  const starterRootsCount = allRoots.filter((r) => r.isSeeded).length;
  const seededEdgeIds = new Set(SEEDED_EDGES.map((e) => e.id));
  const personalEdgesCount = allEdges.filter((e) => !seededEdgeIds.has(e.id)).length;

  // 1. Filter visible roots strictly by origin toggle & selected lens
  const visibleRoots = allRoots.filter((r) => {
    if (!includeStarter && r.isSeeded) return false;
    if (selectedLens !== "all") {
      return Array.isArray(r.lenses) && r.lenses.includes(selectedLens);
    }
    return true;
  });

  const visibleIdSet = new Set(visibleRoots.map((r) => r.id));

  // 2. Keep ONLY real persisted edges whose both endpoints exist in the filtered set
  const visibleEdges = allEdges.filter(
    (e) =>
      e.fromRoot !== e.toRoot &&
      visibleIdSet.has(e.fromRoot) &&
      visibleIdSet.has(e.toRoot)
  );

  // 3. Compute adjacency & degree per node
  const degreeMap = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();
  visibleRoots.forEach((r) => {
    degreeMap.set(r.id, 0);
    adjacency.set(r.id, new Set());
  });

  visibleEdges.forEach((e) => {
    degreeMap.set(e.fromRoot, (degreeMap.get(e.fromRoot) || 0) + 1);
    degreeMap.set(e.toRoot, (degreeMap.get(e.toRoot) || 0) + 1);
    adjacency.get(e.fromRoot)?.add(e.toRoot);
    adjacency.get(e.toRoot)?.add(e.fromRoot);
  });

  const connectedRoots = visibleRoots.filter((r) => (degreeMap.get(r.id) || 0) > 0);
  const unconnectedRoots = visibleRoots.filter((r) => (degreeMap.get(r.id) || 0) === 0);

  // 4. Deterministic placement for connected nodes (center canvas: 360x300 top area when islands exist, or full 360x360)
  const hasIslands = unconnectedRoots.length > 0;
  const centerX = 180;
  const centerY = hasIslands ? 148 : 185;
  const maxConnectedY = hasIslands ? 268 : 335;

  const posMap = new Map<string, { x: number; y: number }>();

  // Sort connected roots deterministically: focus node or highest degree first
  const sortedConnected = [...connectedRoots].sort((a, b) => {
    if (a.id === focusNodeId) return -1;
    if (b.id === focusNodeId) return 1;
    const degDiff = (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0);
    if (degDiff !== 0) return degDiff;
    return a.id.localeCompare(b.id);
  });

  const connRadius = Math.min(92, 65 + sortedConnected.length * 4);
  sortedConnected.forEach((r, idx) => {
    if (idx === 0) {
      posMap.set(r.id, { x: centerX, y: centerY });
    } else {
      const angle = ((idx - 1) / Math.max(1, sortedConnected.length - 1)) * 2 * Math.PI - Math.PI / 2;
      const dist = Math.min(connRadius, 72 + (r.depth || 0) * 18);
      posMap.set(r.id, {
        x: centerX + dist * Math.cos(angle),
        y: centerY + dist * 0.85 * Math.sin(angle),
      });
    }
  });

  // 5. Deterministic spring relaxation for connected graph edges so parents & children cluster naturally
  if (sortedConnected.length > 2) {
    for (let iter = 0; iter < 35; iter++) {
      const forces = new Map<string, { dx: number; dy: number }>();
      sortedConnected.forEach((r) => forces.set(r.id, { dx: 0, dy: 0 }));

      // Node-node repulsion
      for (let i = 0; i < sortedConnected.length; i++) {
        for (let j = i + 1; j < sortedConnected.length; j++) {
          const a = sortedConnected[i];
          const b = sortedConnected[j];
          const pa = posMap.get(a.id)!;
          const pb = posMap.get(b.id)!;
          const dx = pb.x - pa.x;
          const dy = pb.y - pa.y;
          const distSq = Math.max(16, dx * dx + dy * dy);
          const dist = Math.sqrt(distSq);
          const rep = 1400 / distSq;
          const fx = (dx / dist) * rep;
          const fy = (dy / dist) * rep;
          forces.get(a.id)!.dx -= fx;
          forces.get(a.id)!.dy -= fy;
          forces.get(b.id)!.dx += fx;
          forces.get(b.id)!.dy += fy;
        }
      }

      // Edge attraction along actual persisted edges
      visibleEdges.forEach((e) => {
        const pa = posMap.get(e.fromRoot);
        const pb = posMap.get(e.toRoot);
        if (!pa || !pb) return;
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const targetDist = e.type === "parent" ? 76 : 95;
        const pull = (dist - targetDist) * 0.06;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;

        const fa = forces.get(e.fromRoot);
        const fb = forces.get(e.toRoot);
        if (fa && fb) {
          fa.dx += fx;
          fa.dy += fy;
          fb.dx -= fx;
          fb.dy -= fy;
        }
      });

      // Keep top anchor pulled softly toward focal center
      if (sortedConnected[0]) {
        const p0 = posMap.get(sortedConnected[0].id)!;
        const f0 = forces.get(sortedConnected[0].id)!;
        f0.dx += (centerX - p0.x) * 0.12;
        f0.dy += (centerY - p0.y) * 0.12;
      }

      sortedConnected.forEach((r) => {
        const p = posMap.get(r.id)!;
        const f = forces.get(r.id)!;
        p.x = Math.max(46, Math.min(314, p.x + Math.max(-12, Math.min(12, f.dx))));
        p.y = Math.max(44, Math.min(maxConnectedY, p.y + Math.max(-12, Math.min(12, f.dy))));
      });
    }
  }

  // 6. Place genuinely unconnected roots in a separate "Unlinked Islands" row/orbit with zero fake lines
  if (unconnectedRoots.length > 0) {
    const startY = connectedRoots.length > 0 ? 326 : 165;
    unconnectedRoots.forEach((r, idx) => {
      const row = Math.floor(idx / 4);
      const col = idx % 4;
      const countInRow = Math.min(4, unconnectedRoots.length - row * 4);
      const span = 240;
      const step = countInRow > 1 ? span / (countInRow - 1) : 0;
      const x = countInRow > 1 ? 60 + col * step : 180;
      const y = connectedRoots.length > 0 ? Math.min(346, startY + row * 46) : startY + row * 72;
      posMap.set(r.id, { x, y });
    });
  }

  const nodes: PositionedNode[] = visibleRoots.map((r) => {
    const pos = posMap.get(r.id) || { x: centerX, y: centerY };
    const degree = degreeMap.get(r.id) || 0;
    const isConnected = degree > 0;
    const isFocused = focusNodeId === r.id;
    const baseRadius = isConnected ? Math.min(22, 13 + degree * 2) : 12;

    return {
      root: r,
      x: pos.x,
      y: pos.y,
      radius: isFocused ? baseRadius + 3 : baseRadius,
      isConnected,
      degree,
    };
  });

  return {
    nodes,
    visibleEdges,
    connectedCount: connectedRoots.length,
    unconnectedCount: unconnectedRoots.length,
    personalRootsCount,
    starterRootsCount,
    personalEdgesCount,
  };
}
