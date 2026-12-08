"use client";

import { useEffect, useMemo, useState } from "react";
import { VisualSpec } from "@/types/visual";
import { RootsCard, CardComponent } from "@/types/roots";
import { resolveVisualToken } from "@/lib/visual/integrity";
import { LENSES } from "@/lib/constants";
import { ArrowDown, ArrowRight, Pause, Play } from "lucide-react";

interface VisualStageProps {
  spec: VisualSpec;
  card: RootsCard;
  onDigDeeper?: (componentName: string) => void;
  selectedComponentIndex?: number | null;
  onSelectComponent?: (index: number | null) => void;
  onJumpToBreakdown?: (componentIndex: number) => void;
  onSwitchArchetype?: (archetype: "constellation" | "flow") => void;
  activeArchetype?: "constellation" | "flow";
  reducedMotion?: boolean;
}

export function VisualStage({
  spec,
  card,
  onDigDeeper,
  selectedComponentIndex,
  onSelectComponent,
  onJumpToBreakdown,
  onSwitchArchetype,
  activeArchetype,
  reducedMotion = false,
}: VisualStageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCalm, setIsCalm] = useState(reducedMotion);

  const parts = useMemo(() => spec.parts || [], [spec.parts]);

  // Keep SVG selection in sync when component breakdown cards are expanded
  useEffect(() => {
    if (selectedComponentIndex === undefined) return;
    if (selectedComponentIndex === null) {
      setSelectedId((prev) => (prev === "root" ? "root" : null));
      return;
    }
    const matchingPart = parts.find((p) => p.componentIndex === selectedComponentIndex);
    if (matchingPart) {
      setSelectedId(matchingPart.id);
    }
  }, [selectedComponentIndex, parts]);

  const selectedPart = parts.find((p) => p.id === selectedId);
  const selectedComponent: CardComponent | null =
    selectedPart !== undefined && card.components
      ? card.components[selectedPart.componentIndex] || null
      : null;

  const handleSelectNode = (id: string, componentIndex?: number) => {
    setSelectedId(id);
    if (onSelectComponent) {
      onSelectComponent(typeof componentIndex === "number" ? componentIndex : null);
    }
  };

  // Calculate constellation coordinates dynamically
  const n = parts.length;
  const constellationParts = parts.map((p, i) => {
    const angle = ((-90 + (i * 360) / Math.max(1, n)) * Math.PI) / 180;
    return {
      ...p,
      x: 50 + 31 * Math.cos(angle),
      y: 50 + 31 * Math.sin(angle),
    };
  });

  const currentMode: "constellation" | "flow" =
    activeArchetype || (spec.archetype === "flow" ? "flow" : "constellation");

  const truncateLabel = (label: string, max = 18) =>
    label.length > max ? `${label.slice(0, max - 1)}…` : label;

  return (
    <div className="w-full flex flex-col gap-3">
      {/* SVG Stage */}
      <div className="relative w-full aspect-square bg-[#0E1411] field-grid-bg border border-[#2A372F] rounded-[24px] overflow-hidden p-2 shadow-inner">
        <svg
          viewBox="0 0 100 100"
          className={`w-full h-full select-none ${isCalm ? "calm" : ""}`}
          role="img"
          aria-label={spec.alt}
        >
          {/* Constellation Archetype */}
          {spec.archetype === "constellation" && (
            <g>
              {/* Subtle orbital depth rings */}
              <circle
                cx="50"
                cy="50"
                r="20"
                fill="none"
                stroke="#2A372F"
                strokeOpacity="0.4"
                strokeWidth="0.35"
                strokeDasharray="1 1.5"
              />
              <circle
                cx="50"
                cy="50"
                r="31"
                fill="none"
                stroke="#2A372F"
                strokeOpacity="0.45"
                strokeWidth="0.35"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="#2A372F"
                strokeOpacity="0.25"
                strokeWidth="0.3"
                strokeDasharray="1 2"
              />

              {/* Spoke Lines */}
              {constellationParts.map((p, idx) => {
                const isSelected = selectedId === p.id;
                const tokenColor = resolveVisualToken(p.lens);
                const linePath = `M 50 50 L ${p.x} ${p.y}`;
                return (
                  <g key={`line-${p.id}`}>
                    <path
                      d={linePath}
                      fill="none"
                      stroke={tokenColor}
                      strokeOpacity={selectedId && !isSelected && selectedId !== "root" ? 0.16 : isSelected ? 0.85 : 0.42}
                      strokeWidth={isSelected ? "1.1" : "0.75"}
                      strokeDasharray="1.5 1"
                    />
                    {!isCalm && (
                      <path
                        d={linePath}
                        fill="none"
                        stroke={tokenColor}
                        strokeWidth="0.9"
                        strokeDasharray="2 14"
                        strokeLinecap="round"
                        strokeOpacity={isSelected ? 0.95 : 0.55}
                        className="sap"
                        style={{ animationDelay: `${-idx * 0.45}s` }}
                      />
                    )}
                  </g>
                );
              })}

              {/* Center Root Node */}
              <g
                tabIndex={0}
                role="button"
                aria-label="Inspect The Root discovery"
                onClick={() => handleSelectNode("root")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectNode("root");
                  }
                }}
                className="cursor-pointer outline-none group"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="12.5"
                  fill="#FFC857"
                  opacity={selectedId === "root" ? 0.22 : 0.1}
                />
                <circle
                  cx="50"
                  cy="50"
                  r="9"
                  fill="#231A00"
                  stroke="#FFC857"
                  strokeWidth={selectedId === "root" ? "1.8" : "1.2"}
                />
                <text
                  x="50"
                  y="51.2"
                  textAnchor="middle"
                  fill="#FFC857"
                  className="font-black text-[3.2px] tracking-wider uppercase pointer-events-none"
                >
                  ROOT
                </text>
              </g>

              {/* Component Nodes */}
              {constellationParts.map((p) => {
                const isSelected = selectedId === p.id;
                const tokenColor = resolveVisualToken(p.lens);
                const labelY = p.y > 72 ? p.y - 8.5 : p.y + 9.5;

                return (
                  <g
                    key={p.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect component ${p.label}`}
                    onClick={() => handleSelectNode(p.id, p.componentIndex)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectNode(p.id, p.componentIndex);
                      }
                    }}
                    className="cursor-pointer outline-none transition-all duration-300"
                    opacity={selectedId && !isSelected && selectedId !== "root" ? 0.35 : 1}
                  >
                    {/* Hit target */}
                    <circle cx={p.x} cy={p.y} r="10.5" fill="transparent" />

                    {/* Outer selection halo */}
                    {isSelected && (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r="9"
                        fill="none"
                        stroke={tokenColor}
                        strokeOpacity="0.45"
                        strokeWidth="0.8"
                      />
                    )}

                    {/* Node circle */}
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSelected ? "6.8" : "5.6"}
                      fill="#151D18"
                      stroke={tokenColor}
                      strokeWidth={isSelected ? "1.7" : "1.15"}
                    />
                    <circle cx={p.x} cy={p.y} r="2" fill={tokenColor} />

                    {/* Node label */}
                    <text
                      x={p.x}
                      y={labelY}
                      textAnchor="middle"
                      fill={isSelected ? "#FFC857" : "#EAF1EC"}
                      className="font-bold text-[2.9px] pointer-events-none"
                      style={{
                        paintOrder: "stroke",
                        stroke: "#0E1411",
                        strokeWidth: "0.9px",
                      }}
                    >
                      {truncateLabel(p.label)}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Flow Archetype */}
          {spec.archetype === "flow" && (
            <g>
              {spec.links.map((link, idx) => {
                const fromPart = parts.find((p) => p.id === link.from);
                const toPart = parts.find((p) => p.id === link.to);
                const fromPos = fromPart?.pos || [20, 50];
                const toPos = toPart?.pos || spec.rootNode?.pos || [80, 50];
                const midX = (fromPos[0] + toPos[0]) / 2;

                const pathData = `M ${fromPos[0]} ${fromPos[1]} C ${midX} ${fromPos[1]}, ${midX} ${toPos[1]}, ${toPos[0]} ${toPos[1]}`;
                const strokeColor = fromPart ? resolveVisualToken(fromPart.lens) : "#FFC857";

                return (
                  <g key={idx}>
                    <path
                      d={pathData}
                      fill="none"
                      stroke={strokeColor}
                      strokeOpacity="0.4"
                      strokeWidth="0.9"
                    />
                    {!isCalm && (
                      <path
                        d={pathData}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth="1.05"
                        strokeDasharray="2 12"
                        strokeLinecap="round"
                        strokeOpacity="0.7"
                        className="sap"
                        style={{ animationDelay: `${-idx * 0.5}s` }}
                      />
                    )}
                  </g>
                );
              })}

              {parts.map((p) => {
                const pos = p.pos || [30, 50];
                const isSelected = selectedId === p.id;
                const tokenColor = resolveVisualToken(p.lens);

                return (
                  <g
                    key={p.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect stage ${p.label}`}
                    onClick={() => handleSelectNode(p.id, p.componentIndex)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectNode(p.id, p.componentIndex);
                      }
                    }}
                    className="cursor-pointer outline-none"
                    opacity={selectedId && !isSelected && selectedId !== "root" ? 0.35 : 1}
                  >
                    <circle cx={pos[0]} cy={pos[1]} r="9.5" fill="transparent" />
                    {isSelected && (
                      <circle
                        cx={pos[0]}
                        cy={pos[1]}
                        r="8.5"
                        fill="none"
                        stroke={tokenColor}
                        strokeOpacity="0.45"
                        strokeWidth="0.8"
                      />
                    )}
                    <circle
                      cx={pos[0]}
                      cy={pos[1]}
                      r={isSelected ? "6.4" : "5"}
                      fill="#151D18"
                      stroke={tokenColor}
                      strokeWidth={isSelected ? "1.7" : "1.2"}
                    />
                    <circle cx={pos[0]} cy={pos[1]} r="1.8" fill={tokenColor} />
                    <text
                      x={pos[0]}
                      y={pos[1] + 9}
                      textAnchor="middle"
                      fill={isSelected ? "#FFC857" : "#EAF1EC"}
                      className="font-bold text-[2.9px] pointer-events-none"
                      style={{
                        paintOrder: "stroke",
                        stroke: "#0E1411",
                        strokeWidth: "0.9px",
                      }}
                    >
                      {truncateLabel(p.label, 15)}
                    </text>
                  </g>
                );
              })}

              {spec.rootNode && (
                <g
                  tabIndex={0}
                  role="button"
                  aria-label="Inspect Root outcome"
                  onClick={() => handleSelectNode("root")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectNode("root");
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  <circle
                    cx={spec.rootNode.pos[0]}
                    cy={spec.rootNode.pos[1]}
                    r="6.8"
                    fill="#231A00"
                    stroke="#FFC857"
                    strokeWidth={selectedId === "root" ? "1.8" : "1.2"}
                  />
                  <text
                    x={spec.rootNode.pos[0]}
                    y={spec.rootNode.pos[1] + 10}
                    textAnchor="middle"
                    fill="#FFC857"
                    className="font-bold text-[2.9px] pointer-events-none"
                    style={{
                      paintOrder: "stroke",
                      stroke: "#0E1411",
                      strokeWidth: "0.9px",
                    }}
                  >
                    {truncateLabel(spec.rootNode.label, 14)}
                  </text>
                </g>
              )}
            </g>
          )}
        </svg>

        {/* Top-left Mode / Archetype Switcher */}
        {onSwitchArchetype ? (
          <div className="absolute top-3 left-3 flex items-center p-0.5 rounded-full bg-[#151D18]/95 border border-[#2A372F] backdrop-blur-sm">
            <button
              type="button"
              onClick={() => onSwitchArchetype("constellation")}
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all ${
                currentMode === "constellation"
                  ? "bg-[#FFC857] text-[#0E1411]"
                  : "text-[#9AAAA0] hover:text-[#EAF1EC]"
              }`}
            >
              Orbit
            </button>
            <button
              type="button"
              onClick={() => onSwitchArchetype("flow")}
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all ${
                currentMode === "flow"
                  ? "bg-[#FFC857] text-[#0E1411]"
                  : "text-[#9AAAA0] hover:text-[#EAF1EC]"
              }`}
            >
              Flow
            </button>
          </div>
        ) : (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#151D18]/90 border border-[#2A372F] text-[10px] font-bold text-[#FFC857] uppercase tracking-wider">
            Visual: {spec.archetype}
          </div>
        )}

        {/* Top-right Motion Toggle */}
        <button
          type="button"
          onClick={() => setIsCalm((prev) => !prev)}
          aria-label={isCalm ? "Resume diagram pulse" : "Pause diagram pulse"}
          title={isCalm ? "Resume diagram pulse" : "Pause diagram pulse"}
          className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#151D18]/95 border border-[#2A372F] hover:border-[#FFC857]/50 text-[10px] font-semibold text-[#9AAAA0] hover:text-[#EAF1EC] flex items-center gap-1 transition-colors"
        >
          {isCalm ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />}
          <span>{isCalm ? "Still" : "Live"}</span>
        </button>
      </div>

      {/* Selected Part Detail & Rabbit Hole trigger */}
      {selectedId === "root" ? (
        <div className="bg-[#151D18] border border-[#FFC857]/50 rounded-[18px] p-4 animate-fade-in">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFC857]" />
            <h4 className="text-[14px] font-bold text-[#FFC857]">The Root Discovery</h4>
          </div>
          <p className="text-[13px] text-[#EAF1EC] leading-snug">
            {card.root?.headline}
          </p>
        </div>
      ) : selectedComponent ? (
        <div className="bg-[#151D18] border border-[#2A372F] rounded-[18px] p-4 flex flex-col gap-2.5 animate-fade-in shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{
                  backgroundColor: selectedComponent.lens
                    ? LENSES[selectedComponent.lens]?.color
                    : "#FFC857",
                }}
              />
              <h4 className="text-[14px] font-bold text-[#EAF1EC]">
                {selectedComponent.name}
              </h4>
              {selectedComponent.lens && (
                <span className="text-[11px] font-semibold text-[#9AAAA0] capitalize">
                  · {selectedComponent.lens}
                </span>
              )}
            </div>

            {selectedComponent.layer && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#1D2822] border border-[#2A372F] text-[#9AAAA0] flex-shrink-0">
                {selectedComponent.layer}
              </span>
            )}
          </div>

          <p className="text-[12px] text-[#9AAAA0] font-medium leading-snug">
            {selectedComponent.role}
          </p>

          <p className="text-[13px] text-[#EAF1EC] leading-snug">
            {selectedComponent.hiddenFact}
          </p>

          <div className="flex flex-wrap items-center gap-2 mt-1">
            {onDigDeeper && (
              <button
                type="button"
                onClick={() => onDigDeeper(selectedComponent.name)}
                className="h-9 px-3.5 bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] font-bold text-[12px] rounded-btn flex items-center justify-center gap-1.5 transition-all"
              >
                <span>Dig deeper from this part</span>
                <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            )}

            {onJumpToBreakdown && selectedPart && (
              <button
                type="button"
                onClick={() => onJumpToBreakdown(selectedPart.componentIndex)}
                className="h-9 px-3 bg-[#1D2822] hover:bg-[#2A372F] border border-[#2A372F] text-[#EAF1EC] font-semibold text-[12px] rounded-btn flex items-center justify-center gap-1 transition-all"
              >
                <span>Jump to details</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-[#9AAAA0] px-1">
          Tap any node in the diagram above to inspect its mechanism and branch deeper.
        </p>
      )}
    </div>
  );
}
