"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  ChevronRight,
  GitFork,
  Check,
  HardDrive,
  AlertTriangle,
  Sparkles,
  ScanLine,
} from "lucide-react";
import { StoredRoot, GraphEdge, Lens } from "@/types/roots";
import { getStoredRoots, getStoredEdges } from "@/lib/storage/store";
import { LENSES } from "@/lib/constants";
import {
  computeTruthfulTreeLayout,
  getEdgeStrokeStyle,
} from "@/lib/graph/layout";

export default function RootTreePage() {
  const [roots, setRoots] = useState<StoredRoot[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [viewMode, setViewMode] = useState<"graph" | "list">("graph");
  const [selectedLens, setSelectedLens] = useState<Lens | "all">("all");
  const [showStarter, setShowStarter] = useState<boolean>(true);
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => {
      const loadedRoots = getStoredRoots();
      const loadedEdges = getStoredEdges();
      setRoots(loadedRoots);
      setEdges(loadedEdges);

      const urlNode =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("node")
          : null;

      setActiveNodeId((prev) => {
        if (urlNode && loadedRoots.some((r) => r.id === urlNode)) return urlNode;
        if (prev && loadedRoots.some((r) => r.id === prev)) return prev;
        // Prefer first personal discovery if available
        const firstPersonal = loadedRoots.find((r) => !r.isSeeded);
        return firstPersonal?.id || loadedRoots[0]?.id || null;
      });
    };

    refresh();
    window.addEventListener("deeproots_storage_updated", refresh);
    return () => window.removeEventListener("deeproots_storage_updated", refresh);
  }, []);

  const graph = useMemo(
    () =>
      computeTruthfulTreeLayout(roots, edges, {
        selectedLens,
        includeStarter: showStarter,
        focusNodeId: activeNodeId,
      }),
    [roots, edges, selectedLens, showStarter, activeNodeId]
  );

  const nodePosMap = useMemo(() => {
    const map = new Map<string, (typeof graph.nodes)[0]>();
    graph.nodes.forEach((n) => map.set(n.root.id, n));
    return map;
  }, [graph]);

  const activeNode =
    graph.nodes.find((n) => n.root.id === activeNodeId)?.root ||
    graph.nodes[0]?.root ||
    null;

  const activeNodeEdges = useMemo(() => {
    if (!activeNode) return [];
    return graph.visibleEdges.filter(
      (e) => e.fromRoot === activeNode.id || e.toRoot === activeNode.id
    );
  }, [graph.visibleEdges, activeNode]);

  const neighborIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeNode) return ids;
    ids.add(activeNode.id);
    activeNodeEdges.forEach((e) => {
      ids.add(e.fromRoot);
      ids.add(e.toRoot);
    });
    return ids;
  }, [activeNode, activeNodeEdges]);

  const renderOriginOrSyncPill = (r: StoredRoot) => {
    if (r.isSeeded) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#1D2822] border border-[#2A372F] text-[10px] font-semibold text-[#9AAAA0]">
          Starter Example
        </span>
      );
    }
    if (r.syncState === "synced") {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#1B291B] border border-[#9BE564]/30 text-[10px] font-bold text-[#9BE564] flex items-center gap-1">
          <Check className="w-2.5 h-2.5 stroke-[3]" />
          Backed up
        </span>
      );
    }
    if (r.syncState === "failed") {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#291B1B] border border-[#FF6B6B]/40 text-[10px] font-bold text-[#FF9B7A] flex items-center gap-1">
          <AlertTriangle className="w-2.5 h-2.5" />
          Sync failed
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-[#1D2822] border border-[#2A372F] text-[10px] font-semibold text-[#9AAAA0] flex items-center gap-1">
        <HardDrive className="w-2.5 h-2.5" />
        Local
      </span>
    );
  };

  return (
    <div className="flex flex-col min-h-screen px-6 pt-10 pb-28 bg-[#0E1411]">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h1 className="text-[28px] font-extrabold text-[#EAF1EC] tracking-tight leading-tight">
            Your Root Tree
          </h1>
          <p className="text-[13px] text-[#9AAAA0] font-medium mt-0.5">
            {graph.personalRootsCount} {graph.personalRootsCount === 1 ? "discovery" : "discoveries"} ·{" "}
            {graph.personalEdgesCount} {graph.personalEdgesCount === 1 ? "link" : "links"}
            {showStarter && graph.starterRootsCount > 0
              ? ` · +${graph.starterRootsCount} starter examples`
              : ""}
          </p>
        </div>

        {/* Graph / List Switch */}
        <div className="flex items-center p-1 bg-[#151D18] border border-[#2A372F] rounded-[14px]">
          <button
            onClick={() => setViewMode("graph")}
            className={`px-3 py-1.5 rounded-[10px] text-[12px] font-bold transition-all ${
              viewMode === "graph"
                ? "bg-[#FFC857] text-[#0E1411]"
                : "text-[#9AAAA0] hover:text-[#EAF1EC]"
            }`}
          >
            Graph
          </button>
          <button
            onClick={() => setViewMode("list")}
            className={`px-3 py-1.5 rounded-[10px] text-[12px] font-bold transition-all ${
              viewMode === "list"
                ? "bg-[#FFC857] text-[#0E1411]"
                : "text-[#9AAAA0] hover:text-[#EAF1EC]"
            }`}
          >
            List
          </button>
        </div>
      </div>

      {/* Origin Filter + Lens Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-3 scrollbar-none whitespace-nowrap">
        <button
          onClick={() => setShowStarter((prev) => !prev)}
          className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold border transition-all ${
            !showStarter
              ? "bg-[#231A00] border-[#FFC857] text-[#FFC857]"
              : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0] hover:text-[#EAF1EC]"
          }`}
        >
          {showStarter ? "All (incl. examples)" : "My roots only"}
        </button>

        <button
          onClick={() => setSelectedLens("all")}
          className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold border transition-all ${
            selectedLens === "all"
              ? "bg-[#1D2822] border-[#FFC857] text-[#EAF1EC]"
              : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0] hover:text-[#EAF1EC]"
          }`}
        >
          All lenses
        </button>

        {(Object.keys(LENSES) as Lens[]).map((key) => {
          const lens = LENSES[key];
          const isSelected = selectedLens === key;
          return (
            <button
              key={key}
              onClick={() => setSelectedLens(key)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border flex items-center gap-2 transition-all ${
                isSelected
                  ? "bg-[#1D2822] border-[#FFC857] text-[#EAF1EC]"
                  : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0] hover:text-[#EAF1EC]"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: lens.color }}
              />
              <span>{lens.label}</span>
            </button>
          );
        })}
      </div>

      {/* Empty State when filtered strictly to My Roots with 0 personal scans */}
      {graph.nodes.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center rounded-[24px] bg-[#151D18] border border-[#2A372F] my-4">
          <div className="w-14 h-14 rounded-2xl bg-[#231A00] border border-[#FFC857]/40 flex items-center justify-center text-[#FFC857] mb-4">
            <GitFork className="w-6 h-6 rotate-180" />
          </div>
          <h2 className="text-[18px] font-bold text-[#EAF1EC] mb-1.5">
            No personal discoveries in this filter yet
          </h2>
          <p className="text-[13px] text-[#9AAAA0] max-w-[260px] mb-5 leading-relaxed">
            Your Tree grows exclusively from real objects, texts, and questions you scan or deepen.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/scan"
              className="px-5 py-2.5 rounded-btn bg-[#FFC857] text-[#0E1411] font-bold text-[13px] flex items-center gap-1.5"
            >
              <ScanLine className="w-4 h-4" />
              Scan something
            </Link>
            {!showStarter && (
              <button
                onClick={() => setShowStarter(true)}
                className="px-4 py-2.5 rounded-btn bg-[#1D2822] border border-[#2A372F] text-[#EAF1EC] font-semibold text-[13px]"
              >
                Show starter examples
              </button>
            )}
          </div>
        </div>
      ) : viewMode === "graph" ? (
        /* GRAPH VIEW */
        <div className="flex-1 flex flex-col justify-between gap-4">
          {/* Truthful Edge Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9AAAA0] px-1">
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-[#FFC857] inline-block" />
              Rabbit hole
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 border-t border-dashed border-[#FF86B8] inline-block" />
              Unexpected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 border-t border-dashed border-[#5FE0E8] inline-block" />
              Concept / Cause
            </span>
          </div>

          <div
            data-tree-container
            className="relative w-full aspect-square rounded-[24px] bg-[#151D18] border border-[#2A372F] p-2 overflow-hidden flex items-center justify-center"
          >
            <svg
              className="w-full h-full select-none"
              viewBox="0 0 360 380"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Knowledge graph of connected discoveries"
            >
              <defs>
                <marker
                  id="arrow-parent"
                  viewBox="0 0 10 10"
                  refX="18"
                  refY="5"
                  markerWidth="4.5"
                  markerHeight="4.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#FFC857" opacity="0.85" />
                </marker>
              </defs>

              {/* Soft horizon separation when unconnected islands exist below connected cluster */}
              {graph.connectedCount > 0 && graph.unconnectedCount > 0 && (
                <g>
                  <line
                    x1="24"
                    y1="292"
                    x2="336"
                    y2="292"
                    stroke="#2A372F"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                  <text
                    x="180"
                    y="305"
                    textAnchor="middle"
                    fill="#6D7D74"
                    fontSize="9"
                    fontWeight="600"
                  >
                    UNLINKED DISCOVERIES
                  </text>
                </g>
              )}

              {/* ONLY REAL PERSISTED EDGES — ZERO FABRICATED LINES */}
              {graph.visibleEdges.map((edge, idx) => {
                const fromPos = nodePosMap.get(edge.fromRoot);
                const toPos = nodePosMap.get(edge.toRoot);
                if (!fromPos || !toPos) return null;

                const style = getEdgeStrokeStyle(edge.type);
                const isIncident =
                  activeNode &&
                  (edge.fromRoot === activeNode.id || edge.toRoot === activeNode.id);
                const isDimmed = Boolean(activeNode && !isIncident);

                // Curve non-parent edges gently so overlapping edges read clearly
                const dx = toPos.x - fromPos.x;
                const dy = toPos.y - fromPos.y;
                const mx = (fromPos.x + toPos.x) / 2;
                const my = (fromPos.y + toPos.y) / 2;
                const curveOffset = edge.type === "parent" ? 0 : 18;
                const len = Math.max(1, Math.hypot(dx, dy));
                const cx = mx - (dy / len) * curveOffset;
                const cy = my + (dx / len) * curveOffset;
                const pathD =
                  edge.type === "parent"
                    ? `M ${fromPos.x} ${fromPos.y} L ${toPos.x} ${toPos.y}`
                    : `M ${fromPos.x} ${fromPos.y} Q ${cx} ${cy} ${toPos.x} ${toPos.y}`;

                return (
                  <g
                    key={`edge-${edge.id}`}
                    data-edge-id={edge.id}
                    data-edge-type={edge.type}
                    className={isDimmed ? "node-dimmed" : "transition-opacity duration-300"}
                  >
                    <path
                      d={pathD}
                      fill="none"
                      stroke={style.color}
                      strokeOpacity={isIncident ? 0.95 : 0.45}
                      strokeWidth={isIncident ? "2.4" : "1.5"}
                      strokeDasharray={style.dashArray}
                      markerEnd={edge.type === "parent" ? "url(#arrow-parent)" : undefined}
                    />
                    {edge.type === "parent" && !isDimmed && (
                      <path
                        className="sap"
                        d={pathD}
                        style={{ animationDelay: `${-idx * 0.4}s` }}
                      />
                    )}
                    {edge.type === "unexpected" && isIncident && (
                      <circle cx={cx} cy={cy} r="3.5" fill="#FF86B8" />
                    )}
                  </g>
                );
              })}

              {/* Nodes positioned strictly by topology */}
              {graph.nodes.map((node, i) => {
                const r = node.root;
                const isSelected = activeNode?.id === r.id;
                const isNeighbor = neighborIds.has(r.id);
                const isDimmed = Boolean(activeNode && !isNeighbor);
                const primaryLens = r.lenses?.[0] || "tech";
                const nodeColor = LENSES[primaryLens]?.color || "#FFC857";

                return (
                  <g
                    key={`node-${r.id}`}
                    data-node-id={r.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`${r.title} (${r.isSeeded ? "Starter example" : "Discovery"})`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setActiveNodeId(r.id);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        setActiveNodeId(r.id);
                      }
                    }}
                    className={`cursor-pointer outline-none transition-opacity duration-300 ${
                      isDimmed ? "node-dimmed" : ""
                    }`}
                  >
                    {/* Invisible generous touch hit area */}
                    <circle cx={node.x} cy={node.y} r="22" fill="transparent" />

                    {/* Outer halo if focused */}
                    {isSelected && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius + 5}
                        fill="none"
                        stroke="#FFC857"
                        strokeOpacity="0.45"
                        strokeWidth="1.5"
                      />
                    )}

                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius}
                      fill={isSelected ? "#231A00" : "#151D18"}
                      stroke={isSelected ? "#FFC857" : nodeColor}
                      strokeWidth={isSelected ? 3 : 2}
                      strokeDasharray={r.isSeeded ? "3 2" : undefined}
                      className={node.isConnected ? "node-breathe" : undefined}
                      style={{ animationDelay: `${(i % 5) * -0.6}s` }}
                    />

                    <text
                      x={node.x}
                      y={node.y + node.radius + 12}
                      textAnchor="middle"
                      fill={isSelected ? "#FFC857" : "#EAF1EC"}
                      fontSize={isSelected ? "10.5" : "9.5"}
                      fontWeight={isSelected ? "bold" : "600"}
                      style={{
                        paintOrder: "stroke",
                        stroke: "#0E1411",
                        strokeWidth: "3px",
                      }}
                    >
                      {r.title.length > 14 ? `${r.title.slice(0, 13)}…` : r.title}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Focused Node & Real Relationships Panel */}
          {activeNode && (
            <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card space-y-3 animate-fade-in">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    {renderOriginOrSyncPill(activeNode)}
                    {activeNode.depth > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#231A00] border border-[#FFC857]/40 text-[10px] font-bold text-[#FFC857]">
                        Depth {activeNode.depth}
                      </span>
                    )}
                  </div>
                  <h2 className="font-extrabold text-[17px] text-[#EAF1EC] tracking-tight truncate">
                    {activeNode.title}
                  </h2>
                  <p className="text-[12px] text-[#9AAAA0] line-clamp-2 mt-0.5">
                    {activeNode.card?.oneLiner || activeNode.card?.root?.headline}
                  </p>
                </div>

                <Link
                  href={`/root/${activeNode.id}`}
                  className="px-3.5 py-2 rounded-btn bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] font-bold text-[12px] flex items-center gap-1 flex-shrink-0 transition-colors"
                >
                  <span>Open</span>
                  <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </Link>
              </div>

              {/* Real Connected Relationships Drawer */}
              <div className="pt-2.5 border-t border-[#2A372F]">
                {activeNodeEdges.length > 0 ? (
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9AAAA0] block">
                      Real connections ({activeNodeEdges.length})
                    </span>
                    {activeNodeEdges.map((edge) => {
                      const neighborId =
                        edge.fromRoot === activeNode.id ? edge.toRoot : edge.fromRoot;
                      const neighbor = graph.nodes.find((n) => n.root.id === neighborId)?.root;
                      if (!neighbor) return null;
                      const style = getEdgeStrokeStyle(edge.type);
                      const roleLabel =
                        edge.type === "parent"
                          ? edge.fromRoot === activeNode.id
                            ? "Child branch"
                            : "Parent root"
                          : style.label;

                      return (
                        <div
                          key={edge.id}
                          className="p-2.5 rounded-[12px] bg-[#0E1411] border border-[#2A372F] flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveNodeId(neighbor.id)}
                            className="text-left min-w-0 flex-1"
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full flex-shrink-0"
                                style={{ backgroundColor: style.color }}
                              />
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#9AAAA0]">
                                {roleLabel}
                              </span>
                            </div>
                            <div className="text-[13px] font-bold text-[#EAF1EC] truncate">
                              {neighbor.title}
                            </div>
                            <p className="text-[11px] text-[#9AAAA0] line-clamp-1">
                              {edge.why}
                            </p>
                          </button>

                          <Link
                            href={`/root/${neighbor.id}`}
                            className="p-1.5 rounded-full bg-[#151D18] hover:bg-[#1D2822] text-[#9AAAA0] hover:text-[#FFC857]"
                            aria-label={`Open ${neighbor.title}`}
                          >
                            <ChevronRight className="w-4 h-4" />
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[12px] text-[#9AAAA0]">
                    <Sparkles className="w-3.5 h-3.5 text-[#FFC857] flex-shrink-0" />
                    <span>
                      Unlinked discovery — open its card and dig into a part to branch out.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="flex flex-col gap-2.5">
          {graph.nodes.map(({ root: r, degree }) => {
            const primaryLens = r.lenses?.[0] || "tech";
            return (
              <Link
                key={r.id}
                href={`/root/${r.id}`}
                className="p-4 bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] rounded-card flex items-center justify-between transition-all group"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{
                      backgroundColor: LENSES[primaryLens]?.color || "#FFC857",
                    }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <h3 className="font-bold text-[15px] text-[#EAF1EC] tracking-tight truncate group-hover:text-[#FFC857] transition-colors">
                        {r.title}
                      </h3>
                      {renderOriginOrSyncPill(r)}
                    </div>
                    <p className="text-[12px] text-[#9AAAA0] truncate">
                      {r.card?.root?.headline || r.card?.oneLiner}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {degree > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[#1D2822] border border-[#2A372F] text-[10px] font-bold text-[#9AAAA0]">
                      {degree} {degree === 1 ? "link" : "links"}
                    </span>
                  )}
                  {r.depth > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[#231A00] border border-[#FFC857]/40 text-[10px] font-bold text-[#FFC857]">
                      D{r.depth}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#9AAAA0]" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
