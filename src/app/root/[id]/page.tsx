"use client";

import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Share2,
  Bookmark,
  Check,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  X,
  Info,
  Loader2,
  RefreshCw,
  HardDrive,
  AlertTriangle,
  Layers,
  GitFork,
} from "lucide-react";
import { StoredRoot, RootsCard, Claim, Lens, GraphEdge } from "@/types/roots";
import {
  getStoredRoots,
  getStoredEdges,
  saveRoot,
  saveEdge,
  deleteRoot,
  getUserStats,
  recordRootVisit,
  retryRootSync,
} from "@/lib/storage/store";
import { LENSES } from "@/lib/constants";
import { PaywallModal } from "@/components/paywall/PaywallModal";
import { VisualStage } from "@/components/visual/VisualStage";
import { buildConstellationSpec, getCardVisualSpec } from "@/lib/visual/generator";
import { VisualSpec } from "@/types/visual";
import confetti from "canvas-confetti";
import { UnearthReveal } from "@/components/motion/UnearthReveal";
import { SeedArc } from "@/components/motion/SeedArc";

interface RabbitHoleLevel {
  rootId: string;
  title: string;
  card: RootsCard;
  depth: number;
}

export default function RootCardPage() {
  const params = useParams();
  const router = useRouter();
  const rootId = params.id as string;

  const [root, setRoot] = useState<StoredRoot | null>(null);
  const [allRoots, setAllRoots] = useState<StoredRoot[]>([]);
  const [connectedEdges, setConnectedEdges] = useState<GraphEdge[]>([]);
  const [isSaved, setIsSaved] = useState(true);
  const [saveButtonRect, setSaveButtonRect] = useState<DOMRect | null>(null);
  const [isVerifyingSources, setIsVerifyingSources] = useState(false);
  const verifyingRef = useRef(false);

  const [selectedClaimSources, setSelectedClaimSources] = useState<Claim | null>(null);
  const [expandedClaims, setExpandedClaims] = useState<Record<string, boolean>>({});
  const [expandedComponentIdx, setExpandedComponentIdx] = useState<number | null>(0);
  const [activeLensFilter, setActiveLensFilter] = useState<Lens | "all">("all");

  const [rabbitHoleStack, setRabbitHoleStack] = useState<RabbitHoleLevel[]>([]);
  const [isDeepening, setIsDeepening] = useState(false);
  const [deepenError, setDeepenError] = useState<string | null>(null);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reportedClaims, setReportedClaims] = useState<Record<string, boolean>>({});
  const [showPaywallModal, setShowPaywallModal] = useState(false);
  const [visualSpec, setVisualSpec] = useState<VisualSpec | null>(null);

  const activeLevel =
    rabbitHoleStack.length > 0 ? rabbitHoleStack[rabbitHoleStack.length - 1] : null;
  const currentCard = activeLevel ? activeLevel.card : root?.card;
  const currentActiveRootId = activeLevel ? activeLevel.rootId : root?.id || rootId;

  useEffect(() => {
    const load = () => {
      const all = getStoredRoots();
      setAllRoots(all);
      const found = all.find((r) => r.id === rootId);
      if (found) {
        setRoot(found);
        setIsSaved(true);
        const edges = getStoredEdges().filter(
          (e) => e.fromRoot === found.id || e.toRoot === found.id
        );
        setConnectedEdges(edges);
      } else {
        setRoot(null);
      }
    };

    load();
    recordRootVisit(rootId);
    window.addEventListener("deeproots_storage_updated", load);
    return () => window.removeEventListener("deeproots_storage_updated", load);
  }, [rootId]);

  useEffect(() => {
    if (!root || root.isSeeded) return;
    const needsVerification = (root.card.claims || []).some(
      (c) => (!c.sources || c.sources.length === 0) && c.status === "established"
    );

    if (needsVerification && !verifyingRef.current) {
      verifyingRef.current = true;
      setIsVerifyingSources(true);
      fetch("/api/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claims: root.card.claims || [] }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.claims) {
            const updatedCard = { ...root.card, claims: data.claims };
            const updatedRoot = { ...root, card: updatedCard };
            setRoot(updatedRoot);
            saveRoot(updatedRoot);
          }
        })
        .catch(() => {})
        .finally(() => {
          verifyingRef.current = false;
          setIsVerifyingSources(false);
        });
    }
  }, [root]);

  useEffect(() => {
    if (currentCard) {
      setVisualSpec(buildConstellationSpec(currentCard));
      getCardVisualSpec(currentCard)
        .then((s) => setVisualSpec(s))
        .catch(() => {});
    }
  }, [currentCard]);

  if (!root || !currentCard) {
    return (
      <div className="flex flex-col min-h-screen items-center justify-center p-6 text-center bg-[#0E1411]">
        <p className="text-[#9AAAA0] mb-4">Root discovery not found in this workspace.</p>
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="px-5 py-2.5 bg-[#FFC857] text-[#0E1411] font-bold rounded-btn text-[14px]"
          >
            Return Home
          </Link>
          <Link
            href="/tree"
            className="px-5 py-2.5 bg-[#151D18] border border-[#2A372F] text-[#EAF1EC] font-bold rounded-btn text-[14px]"
          >
            View Tree
          </Link>
        </div>
      </div>
    );
  }

  const card = currentCard;
  const currentVisualSpec = visualSpec || buildConstellationSpec(card);
  const claims = card.claims || [];

  const verifiedSourcesCount = claims.filter(
    (c) => c.sources && c.sources.length > 0 && c.evidenceStatus === "supported"
  ).length;
  const establishedCount = claims.filter((c) => c.status === "established").length;
  const interpretationCount = claims.filter((c) => c.status === "interpretation").length;

  const stats = getUserStats();
  const plan = stats.profile?.plan || "free";
  const maxAllowedDepth = plan === "pro" ? 5 : 3;

  const handleToggleBookmark = (e?: React.MouseEvent<HTMLButtonElement>) => {
    if (isSaved) {
      deleteRoot(root.id);
      setIsSaved(false);
    } else {
      if (e?.currentTarget) {
        setSaveButtonRect(e.currentTarget.getBoundingClientRect());
      }
      saveRoot(root);
      setIsSaved(true);
    }
  };

  const handleRetrySync = async () => {
    if (isRetryingSync || root.isSeeded) return;
    setIsRetryingSync(true);
    await retryRootSync(root.id);
    setIsRetryingSync(false);
  };

  const handleDeepen = async (target: {
    kind: "component" | "question";
    componentName?: string;
    questionText?: string;
    questionKind?: "deepen" | "cause" | "compare" | "contradiction";
  }) => {
    try {
      setDeepenError(null);
      const currentDepth = activeLevel ? activeLevel.depth : root.depth;

      if (currentDepth >= maxAllowedDepth) {
        setShowPaywallModal(true);
        return;
      }

      setIsDeepening(true);

      const res = await fetch("/api/deepen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentRootId: currentActiveRootId,
          parentCard: card,
          kind: target.kind,
          questionKind: target.questionKind,
          targetComponent: target.componentName,
          questionText: target.questionText,
          currentDepth,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data?.error?.message ||
          (typeof data?.error === "string" ? data.error : "Failed to deepen rabbit hole.");
        throw new Error(msg);
      }

      const childCard: RootsCard = data.card;
      const childId: string = data.rootId || `root-${Date.now()}`;
      const newDepth: number = data.depth || currentDepth + 1;

      const childRoot: StoredRoot = {
        id: childId,
        parentId: currentActiveRootId,
        parentTitle: card.title,
        depth: newDepth,
        inputKind: "question",
        inputText: target.questionText || target.componentName,
        title: childCard.title,
        card: childCard,
        lenses: childCard.lenses,
        createdAt: new Date().toISOString(),
        isSeeded: false,
        syncState: data.persistedInCloud ? "synced" : "local",
        ...(data.persistedInCloud ? { lastSyncedAt: new Date().toISOString() } : {}),
      };

      saveRoot(childRoot, undefined, { skipCloud: Boolean(data.persistedInCloud) });

      const newEdge: GraphEdge = data.edge || {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fromRoot: currentActiveRootId,
        toRoot: childId,
        type:
          target.questionKind === "cause"
            ? "cause"
            : target.questionKind === "compare" || target.questionKind === "contradiction"
            ? "contrast"
            : "parent",
        why: target.questionText || `Deepened into ${target.componentName || childCard.title}`,
        createdBy: "ai",
        createdAt: new Date().toISOString(),
      };
      saveEdge(newEdge);

      setRabbitHoleStack((prev) => [
        ...prev,
        {
          rootId: childId,
          title: childCard.title,
          card: childCard,
          depth: newDepth,
        },
      ]);
      setExpandedComponentIdx(0);
      setActiveLensFilter("all");

      try {
        confetti({ particleCount: 30, spread: 50, origin: { y: 0.8 } });
      } catch {}
    } catch (err: any) {
      setDeepenError(err.message || "Could not deepen rabbit hole right now.");
    } finally {
      setIsDeepening(false);
    }
  };

  const handleReportMistake = async (claimId: string, claimText: string) => {
    setReportedClaims((prev) => ({ ...prev, [claimId]: true }));
    try {
      await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rootId: currentActiveRootId,
          claimId,
          claimText,
          reason: "User flagged for verification review",
        }),
      });
    } catch {}
  };

  // Compute where each claim is cited across Root, Layers, and Components
  const getClaimReferences = (claimId: string): string[] => {
    const refs: string[] = [];
    if (card.root?.claimIds?.includes(claimId)) refs.push("The Root");
    (card.layers || []).forEach((l) => {
      if (l.claimIds?.includes(claimId)) refs.push(l.name);
    });
    (card.components || []).forEach((c) => {
      if (c.claimIds?.includes(claimId)) refs.push(c.name);
    });
    return refs;
  };

  const renderSyncBadge = () => {
    if (activeLevel) {
      return (
        <div className="px-3 py-1 rounded-full bg-[#1D2822] border border-[#FFC857]/40 text-[#FFC857] text-[12px] font-bold">
          Depth {activeLevel.depth} of {maxAllowedDepth}
        </div>
      );
    }
    if (root.isSeeded) {
      return (
        <div className="px-3 py-1 rounded-full bg-[#1D2822] border border-[#2A372F] text-[#9AAAA0] text-[11px] font-semibold">
          Starter Example
        </div>
      );
    }
    const state = root.syncState || "local";
    if (state === "synced") {
      return (
        <div className="px-3 py-1 rounded-full bg-[#1B291B] border border-[#9BE564]/30 text-[#9BE564] text-[11px] font-bold flex items-center gap-1.5">
          <Check className="w-3 h-3 stroke-[3]" />
          <span>Backed up</span>
        </div>
      );
    }
    if (state === "syncing" || isRetryingSync) {
      return (
        <div className="px-3 py-1 rounded-full bg-[#231A00] border border-[#FFC857]/40 text-[#FFC857] text-[11px] font-bold flex items-center gap-1.5">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Syncing...</span>
        </div>
      );
    }
    if (state === "failed") {
      return (
        <button
          onClick={handleRetrySync}
          className="px-3 py-1 rounded-full bg-[#291B1B] border border-[#FF6B6B]/40 text-[#FF9B7A] hover:text-[#FFC857] text-[11px] font-bold flex items-center gap-1.5 transition-colors"
          title="Cloud save incomplete — tap to retry"
        >
          <AlertTriangle className="w-3 h-3" />
          <span>Sync failed · Retry</span>
          <RefreshCw className="w-3 h-3" />
        </button>
      );
    }
    return (
      <div className="px-3 py-1 rounded-full bg-[#1D2822] border border-[#2A372F] text-[#9AAAA0] text-[11px] font-semibold flex items-center gap-1.5">
        <HardDrive className="w-3 h-3" />
        <span>Saved locally</span>
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-screen px-6 pt-6 pb-32 bg-[#0E1411]">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => {
            if (rabbitHoleStack.length > 0) {
              setRabbitHoleStack((prev) => prev.slice(0, -1));
            } else {
              router.push("/");
            }
          }}
          aria-label="Back"
          className="w-10 h-10 rounded-full bg-[#151D18] border border-[#2A372F] flex items-center justify-center text-[#EAF1EC] hover:bg-[#1D2822] transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        {renderSyncBadge()}

        <div className="flex items-center gap-2">
          <button
            onClick={handleToggleBookmark}
            aria-label={isSaved ? "Remove from Tree" : "Save to Tree"}
            title={isSaved ? "Remove from Tree" : "Save to Tree"}
            className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors ${
              isSaved
                ? "bg-[#1D2822] border-[#FFC857] text-[#FFC857]"
                : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0]"
            }`}
          >
            <Bookmark className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={() => setShowShareModal(true)}
            aria-label="Share snapshot"
            className="w-10 h-10 rounded-full bg-[#151D18] border border-[#2A372F] flex items-center justify-center text-[#EAF1EC] hover:bg-[#1D2822] transition-colors"
          >
            <Share2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Rabbit Hole Interactive Breadcrumbs */}
      {rabbitHoleStack.length > 0 && (
        <div className="flex items-center gap-1.5 text-[13px] text-[#9AAAA0] mb-3 overflow-x-auto whitespace-nowrap py-1">
          <button
            onClick={() => setRabbitHoleStack([])}
            className="hover:text-[#FFC857] transition-colors"
          >
            {root.title}
          </button>
          {rabbitHoleStack.map((lvl, idx) => (
            <span key={lvl.rootId} className="flex items-center gap-1.5">
              <span className="text-[#FFC857] font-bold">›</span>
              <button
                onClick={() => setRabbitHoleStack((prev) => prev.slice(0, idx + 1))}
                className={
                  idx === rabbitHoleStack.length - 1
                    ? "text-[#EAF1EC] font-bold"
                    : "hover:text-[#FFC857]"
                }
              >
                {lvl.title}
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Visual Discovery Engine */}
      <div className="mb-5">
        <VisualStage
          spec={currentVisualSpec}
          card={card}
          onDigDeeper={(componentName) =>
            handleDeepen({ kind: "component", componentName })
          }
        />
      </div>

      {/* Title, One-Liner & Interactive Perspective Lenses */}
      <div className="mb-6">
        <h1 className="text-[30px] font-extrabold text-[#EAF1EC] tracking-tight leading-[1.12]">
          {card.title}
        </h1>
        <p className="text-[15px] text-[#9AAAA0] leading-snug mt-2">
          {card.oneLiner}
        </p>

        {/* Honest Evidence Sourcing Counter */}
        <div className="mt-3 text-[12px] font-medium flex items-center gap-2">
          {verifiedSourcesCount > 0 ? (
            <span className="text-[#9BE564] flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              {verifiedSourcesCount} of {claims.length} claims backed by external sources
            </span>
          ) : isVerifyingSources ? (
            <span className="text-[#FFC857] animate-pulse">
              Checking external references ({establishedCount} factual claims)...
            </span>
          ) : (
            <span className="text-[#9AAAA0] flex items-center gap-1">
              <Info className="w-3.5 h-3.5" />
              {establishedCount} established claims, {interpretationCount} interpretations
            </span>
          )}
        </div>

        {/* Six-Lens Perspective Filter Bar */}
        {(card.lenses || []).length > 0 && (
          <div className="mt-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none whitespace-nowrap">
              <button
                type="button"
                onClick={() => setActiveLensFilter("all")}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold border transition-all ${
                  activeLensFilter === "all"
                    ? "bg-[#1D2822] border-[#FFC857] text-[#EAF1EC]"
                    : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0] hover:text-[#EAF1EC]"
                }`}
              >
                All perspectives
              </button>
              {card.lenses.map((lensKey) => {
                const lens = LENSES[lensKey];
                if (!lens) return null;
                const active = activeLensFilter === lensKey;
                return (
                  <button
                    key={lensKey}
                    type="button"
                    onClick={() =>
                      setActiveLensFilter((prev) => (prev === lensKey ? "all" : lensKey))
                    }
                    className={`px-3 py-1 rounded-full text-[12px] font-semibold border flex items-center gap-1.5 transition-all ${
                      active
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
            {activeLensFilter !== "all" && LENSES[activeLensFilter] && (
              <p className="mt-2 text-[12px] text-[#9AAAA0] bg-[#151D18] border border-[#2A372F] rounded-[12px] px-3 py-2 animate-fade-in">
                <span
                  className="font-bold mr-1.5"
                  style={{ color: LENSES[activeLensFilter].color }}
                >
                  {LENSES[activeLensFilter].label} lens:
                </span>
                {LENSES[activeLensFilter].description}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Deepen Error Alert (Honest failure handling) */}
      {deepenError && (
        <div className="mb-6 p-4 rounded-card bg-red-950/40 border border-red-500/40 text-red-200 text-[13px] flex items-start justify-between gap-3">
          <div>
            <p className="font-bold text-[#EAF1EC] mb-0.5">Could not open rabbit hole</p>
            <p className="opacity-90">{deepenError}</p>
          </div>
          <button
            onClick={() => setDeepenError(null)}
            className="text-[#9AAAA0] hover:text-[#EAF1EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* THE ROOT Panel with Signature Unearth Reveal */}
      <UnearthReveal
        headline={card.root.headline}
        body={card.root.body}
        tag={card.root.lens ? `THE ROOT · ${LENSES[card.root.lens]?.label || ""}` : "THE ROOT"}
        className="mb-8"
      />

      {/* Hidden Systemic Layers */}
      {(card.layers || []).length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <Layers className="w-4 h-4 text-[#FFC857]" />
            <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight">
              Hidden layers & systems
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {card.layers.map((layer, idx) => {
              const lensInfo = layer.lens ? LENSES[layer.lens] : undefined;
              const isDimmed =
                activeLensFilter !== "all" && layer.lens && layer.lens !== activeLensFilter;

              return (
                <div
                  key={idx}
                  className={`p-4 bg-[#151D18] border border-[#2A372F] rounded-[18px] transition-opacity ${
                    isDimmed ? "opacity-45" : "opacity-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <h3 className="text-[15px] font-bold text-[#EAF1EC]">{layer.name}</h3>
                    {lensInfo && (
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                        style={{
                          color: lensInfo.color,
                          backgroundColor: `${lensInfo.color}18`,
                        }}
                      >
                        {lensInfo.label}
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-[#9AAAA0] leading-relaxed">
                    {layer.summary}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Unfolding Components Breakdown */}
      <div className="mb-8">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight">
            What it is made of
          </h2>
          <span className="text-[12px] text-[#9AAAA0]">Tap a part to inspect</span>
        </div>

        <div className="flex flex-col gap-3">
          {(card.components || []).map((comp, idx) => {
            const lensInfo = comp.lens ? LENSES[comp.lens] : undefined;
            const isExpanded = expandedComponentIdx === idx;
            const isDimmed =
              activeLensFilter !== "all" && comp.lens && comp.lens !== activeLensFilter;
            const compClaims = claims.filter((c) => comp.claimIds?.includes(c.id));

            return (
              <div
                key={idx}
                className={`p-4 bg-[#151D18] border rounded-card transition-all ${
                  isExpanded ? "border-[#FFC857]/60" : "border-[#2A372F] hover:border-[#3B4C42]"
                } ${isDimmed ? "opacity-45" : "opacity-100"}`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedComponentIdx(isExpanded ? null : idx)}
                  aria-expanded={isExpanded}
                  className="w-full text-left"
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: lensInfo?.color || "#5FE0E8" }}
                      />
                      <h3 className="font-bold text-[16px] text-[#EAF1EC] tracking-tight">
                        {comp.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {lensInfo && (
                        <span
                          className="text-[11px] font-bold tracking-tight px-2 py-0.5 rounded-md"
                          style={{
                            color: lensInfo.color,
                            backgroundColor: `${lensInfo.color}18`,
                          }}
                        >
                          {lensInfo.label}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-4 h-4 text-[#9AAAA0] transition-transform ${
                          isExpanded ? "rotate-180 text-[#FFC857]" : ""
                        }`}
                      />
                    </div>
                  </div>

                  <p className="text-[13px] text-[#9AAAA0] font-medium leading-snug">
                    {comp.role}
                  </p>
                </button>

                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-[#2A372F]/80 animate-fade-in space-y-3">
                    {comp.layer && (
                      <span className="inline-block text-[11px] font-semibold text-[#9AAAA0] uppercase tracking-wider">
                        System Layer: {comp.layer}
                      </span>
                    )}

                    <p className="text-[14px] text-[#EAF1EC] leading-relaxed">
                      {comp.hiddenFact}
                    </p>

                    {compClaims.length > 0 && (
                      <div className="bg-[#0E1411] border border-[#2A372F] rounded-[12px] p-3 space-y-1.5">
                        <span className="text-[10px] font-bold text-[#9AAAA0] uppercase tracking-wider block">
                          Backed claim
                        </span>
                        {compClaims.map((cc) => (
                          <p key={cc.id} className="text-[12px] text-[#C4D1C9] leading-snug">
                            &ldquo;{cc.text}&rdquo;
                          </p>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isDeepening}
                      onClick={() =>
                        handleDeepen({
                          kind: "component",
                          componentName: comp.name,
                          questionKind: "deepen",
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-btn bg-[#FFC857] hover:bg-[#E5B040] disabled:opacity-50 text-[#0E1411] text-[12px] font-bold transition-all"
                    >
                      {isDeepening ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Opening rabbit hole...</span>
                        </>
                      ) : (
                        <>
                          <span>Dig deeper into {comp.name}</span>
                          <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Rabbit Hole Next Questions */}
      {(card.nextQuestions || []).length > 0 && (
        <div className="mb-8">
          <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight mb-3">
            Choose your next rabbit hole
          </h2>

          <div className="flex flex-col gap-2.5">
            {card.nextQuestions.map((q, idx) => (
              <button
                key={idx}
                onClick={() =>
                  handleDeepen({
                    kind: "question",
                    questionText: q.text,
                    questionKind: q.kind,
                    componentName: q.targetComponent,
                  })
                }
                disabled={isDeepening}
                className="p-4 bg-[#151D18] hover:bg-[#1D2822] disabled:opacity-50 border border-[#2A372F] hover:border-[#FFC857]/60 rounded-card flex items-center justify-between text-left transition-all group"
              >
                <div className="pr-3">
                  <span className="text-[11px] font-bold tracking-wider text-[#FFC857] uppercase block mb-1">
                    {q.kind}
                  </span>
                  <p className="text-[15px] font-medium text-[#EAF1EC] leading-snug">
                    {q.text}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#1D2822] group-hover:bg-[#FFC857] group-hover:text-[#0E1411] flex items-center justify-center flex-shrink-0 transition-colors text-[#9AAAA0]">
                  {isDeepening ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Evidence Ledger Section */}
      <div className="mb-8">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight">
            Evidence
          </h2>
          <span className="text-[12px] text-[#9AAAA0]">
            Claims & Verifications
          </span>
        </div>

        <div className="flex flex-col gap-3">
          {claims.map((claim) => {
            const isClaimOpen = Boolean(expandedClaims[claim.id]);
            const refs = getClaimReferences(claim.id);

            return (
              <div
                key={claim.id}
                className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card"
              >
                <p className="text-[14px] text-[#EAF1EC] leading-snug mb-2 font-medium">
                  &ldquo;{claim.text}&rdquo;
                </p>

                {refs.length > 0 && (
                  <p className="text-[11px] text-[#9AAAA0] mb-3">
                    Referenced by: {refs.join(" · ")}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {claim.evidenceStatus === "supported" ? (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#9BE564]/15 text-[#9BE564] border border-[#9BE564]/30">
                      Established · Supported by source
                    </span>
                  ) : claim.evidenceStatus === "contradicted" ? (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-950/40 text-red-400 border border-red-500/30">
                      Contradicted by source
                    </span>
                  ) : claim.evidenceStatus === "insufficient" ? (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FF9B7A]/15 text-[#FF9B7A] border border-[#FF9B7A]/30">
                      Related source · Insufficient proof
                    </span>
                  ) : claim.status === "established" ? (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#5FE0E8]/15 text-[#5FE0E8] border border-[#5FE0E8]/30">
                      Established · Unverified
                    </span>
                  ) : claim.status === "interpretation" ? (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FF9B7A]/15 text-[#FF9B7A] border border-[#FF9B7A]/30">
                      Interpretation: widely told
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#D4A5FF]/15 text-[#D4A5FF] border border-[#D4A5FF]/30">
                      Open question
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedClaims((prev) => ({
                          ...prev,
                          [claim.id]: !isClaimOpen,
                        }))
                      }
                      className="px-3 py-1 rounded-full bg-[#1D2822] hover:bg-[#2A372F] text-[12px] font-bold text-[#EAF1EC] border border-[#2A372F] transition-colors"
                    >
                      {isClaimOpen
                        ? "Hide details"
                        : claim.sources && claim.sources.length > 0
                        ? `Sources (${claim.sources.length})`
                        : "Inspect evidence"}
                    </button>
                  </div>
                </div>

                {/* Expandable Claim Source & Limitation Drawer */}
                {isClaimOpen && (
                  <div className="mt-3 pt-3 border-t border-[#2A372F] space-y-2.5 animate-fade-in">
                    {claim.sources && claim.sources.length > 0 ? (
                      claim.sources.map((src, sIdx) => (
                        <div
                          key={sIdx}
                          className="p-3 bg-[#0E1411] border border-[#2A372F] rounded-[12px] space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[13px] font-semibold text-[#EAF1EC]">
                              {src.title}
                            </span>
                            {src.url && (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#FFC857] hover:underline text-[11px] font-bold flex items-center gap-1 flex-shrink-0"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          {src.excerpt && (
                            <p className="text-[12px] text-[#C4D1C9] italic border-l-2 border-[#9BE564] pl-2.5">
                              &ldquo;{src.excerpt}&rdquo;
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedClaimSources(claim)}
                            className="text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857]"
                          >
                            View full citation record →
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="text-[12px] text-[#9AAAA0] leading-relaxed">
                        {claim.status === "open_question"
                          ? "This point remains an open historical or scientific question."
                          : "No external reference snippet has been attached to this claim yet."}
                      </p>
                    )}

                    <div className="flex justify-end">
                      {reportedClaims[claim.id] ? (
                        <span className="text-[11px] text-[#9BE564] font-semibold">
                          Flagged for verification review ✓
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReportMistake(claim.id, claim.text)}
                          className="text-[11px] text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
                        >
                          Report an inaccuracy
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Real Connected Discoveries in Your Tree */}
      {connectedEdges.length > 0 && !activeLevel && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <GitFork className="w-4 h-4 text-[#FFC857] rotate-180" />
            <h2 className="text-[16px] font-bold text-[#EAF1EC] tracking-tight">
              Connected in your Tree
            </h2>
          </div>

          <div className="flex flex-col gap-2">
            {connectedEdges.map((edge) => {
              const otherId = edge.fromRoot === root.id ? edge.toRoot : edge.fromRoot;
              const otherRoot = allRoots.find((r) => r.id === otherId);
              if (!otherRoot) return null;

              const directionLabel =
                edge.type === "parent"
                  ? edge.fromRoot === root.id
                    ? "Child rabbit hole"
                    : "Explored from"
                  : edge.type.replace("_", " ");

              return (
                <Link
                  key={edge.id}
                  href={`/root/${otherRoot.id}`}
                  className="p-3.5 bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] rounded-[16px] flex items-center justify-between gap-3 transition-all"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFC857] block">
                      {directionLabel}
                    </span>
                    <div className="text-[14px] font-bold text-[#EAF1EC] truncate">
                      {otherRoot.title}
                    </div>
                    <p className="text-[12px] text-[#9AAAA0] truncate">{edge.why}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9AAAA0] flex-shrink-0" />
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Connected Concepts */}
      <div className="mb-6">
        <h2 className="text-[16px] font-bold text-[#EAF1EC] tracking-tight mb-2.5">
          Concept anchors
        </h2>
        <div className="flex flex-wrap gap-2">
          {(card.concepts || []).map((con, idx) => (
            <Link
              key={idx}
              href={`/tree?node=${encodeURIComponent(currentActiveRootId)}`}
              className="px-3 py-1.5 rounded-full bg-[#151D18] border border-[#2A372F] text-[13px] font-medium text-[#EAF1EC] hover:border-[#FFC857]/50 flex items-center gap-2 transition-colors"
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: con.lens ? LENSES[con.lens]?.color : "#FFC857",
                }}
              />
              <span>{con.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Sticky Bottom Actions */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] p-4 bg-[#0E1411]/90 backdrop-blur-md border-t border-[#2A372F] flex items-center gap-3 z-30">
        <button
          onClick={() => setShowShareModal(true)}
          className="flex-1 h-14 bg-[#151D18] hover:bg-[#1D2822] text-[#EAF1EC] font-bold text-[15px] rounded-btn border border-[#2A372F] flex items-center justify-center gap-2 transition-all"
        >
          <Share2 className="w-5 h-5 text-[#9AAAA0]" />
          <span>Share</span>
        </button>

        <button
          onClick={() => {
            if (!isSaved) {
              saveRoot(root);
              setIsSaved(true);
            }
            try {
              confetti({ particleCount: 30, spread: 50 });
            } catch {}
            router.push(`/tree?node=${encodeURIComponent(currentActiveRootId)}`);
          }}
          className="flex-[1.4] h-14 bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] font-bold text-[15px] rounded-btn flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(255,200,87,0.25)] transition-all"
        >
          <span>{isSaved ? "Open in Tree" : "Add to my Tree"}</span>
        </button>
      </div>

      {/* Verified Sources Modal */}
      {selectedClaimSources && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D18] border border-[#2A372F] rounded-sheet p-6 animate-slideUp max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[17px] font-bold text-[#EAF1EC]">
                Retrieved Evidence
              </h3>
              <button
                onClick={() => setSelectedClaimSources(null)}
                className="w-8 h-8 rounded-full bg-[#1D2822] flex items-center justify-center text-[#9AAAA0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-4">
              <p className="text-[13px] text-[#9AAAA0] mb-2 leading-relaxed">
                Claim statement: <span className="text-[#EAF1EC] italic">&ldquo;{selectedClaimSources.text}&rdquo;</span>
              </p>
              {selectedClaimSources.evidenceStatus && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#1D2822] border border-[#2A372F]">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      selectedClaimSources.evidenceStatus === "supported"
                        ? "bg-[#9BE564]"
                        : selectedClaimSources.evidenceStatus === "contradicted"
                        ? "bg-red-400"
                        : "bg-[#FFC857]"
                    }`}
                  />
                  <span className="text-[#EAF1EC] capitalize">
                    {selectedClaimSources.evidenceStatus} by external text
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 mb-6 overflow-y-auto pr-1">
              {selectedClaimSources.sources?.map((src, i) => (
                <div
                  key={i}
                  className="p-3.5 bg-[#1D2822] border border-[#2A372F] rounded-[14px] flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="pr-2 min-w-0">
                      <h4 className="text-[14px] font-semibold text-[#EAF1EC] line-clamp-1">
                        {src.title}
                      </h4>
                      <p className="text-[11px] text-[#9AAAA0] mt-0.5 truncate">
                        {src.url}
                      </p>
                    </div>
                    {src.url && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 hover:bg-[#2A372F] rounded text-[#9AAAA0] hover:text-[#FFC857] transition-colors flex-shrink-0"
                        title="Open external source"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                  {src.excerpt && (
                    <div className="bg-[#0E1411] border-l-2 border-[#9BE564] p-2.5 rounded-r text-[12px] text-[#C4D1C9] italic leading-relaxed">
                      &ldquo;{src.excerpt}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={() => setSelectedClaimSources(null)}
              className="w-full h-12 bg-[#1D2822] hover:bg-[#2A372F] text-[#EAF1EC] font-bold text-[14px] rounded-btn transition-colors mt-auto"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Share Snapshot Modal */}
      {showShareModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0E1411] border border-[#2A372F] rounded-[24px] p-6 shadow-2xl relative flex flex-col justify-between">
            <button
              onClick={() => setShowShareModal(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#151D18] border border-[#2A372F] flex items-center justify-center text-[#9AAAA0]"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="bg-[#151D18] border border-[#2A372F] rounded-[20px] p-5 my-3 shadow-inner">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[14px] font-bold text-[#EAF1EC] flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FFC857]" />
                  Deep Roots
                </span>
                <span className="text-[11px] text-[#9AAAA0] font-semibold uppercase">
                  Discovery Card
                </span>
              </div>

              <h2 className="text-[22px] font-extrabold text-[#EAF1EC] tracking-tight mb-3">
                {card.title}
              </h2>

              <div className="bg-[#231A00] border border-[#FFC857]/60 rounded-[14px] p-3.5 mb-4">
                <span className="text-[10px] font-bold text-[#FFC857] uppercase block mb-1">
                  The Root
                </span>
                <p className="text-[13px] font-semibold text-[#EAF1EC] leading-snug">
                  {card.root.headline}
                </p>
              </div>

              <div className="space-y-2 mb-4">
                {(card.components || []).slice(0, 3).map((comp, idx) => (
                  <div key={idx} className="text-[12px] text-[#9AAAA0] flex items-baseline gap-2">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{
                        backgroundColor: comp.lens ? LENSES[comp.lens]?.color : "#5FE0E8",
                      }}
                    />
                    <span className="text-[#EAF1EC] font-bold">{comp.name}:</span>
                    <span className="truncate">{comp.hiddenFact}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-1.5 pt-3 border-t border-[#2A372F]">
                {(card.lenses || []).map((l) => (
                  <div
                    key={l}
                    className="h-1.5 flex-1 rounded-full"
                    style={{ backgroundColor: LENSES[l]?.color || "#FFC857" }}
                  />
                ))}
              </div>
            </div>

            <p className="text-[11px] text-[#9AAAA0] text-center mb-3">
              Public snapshot only. Private photos, scan metadata, and notes are never shared.
            </p>

            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  if (typeof window !== "undefined") {
                    const sharePath = root.isSeeded
                      ? `${window.location.origin}/r/${root.id}`
                      : `${window.location.origin}/root/${currentActiveRootId}`;
                    navigator.clipboard.writeText(sharePath);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }
                }}
                className="w-full h-12 bg-[#FFC857] text-[#0E1411] font-bold rounded-btn text-[14px] flex items-center justify-center gap-2 transition-all"
              >
                {copiedLink ? <Check className="w-4 h-4 stroke-[3]" /> : <Share2 className="w-4 h-4" />}
                <span>{copiedLink ? "Snapshot Link Copied!" : "Copy Link"}</span>
              </button>

              <button
                onClick={() => setShowShareModal(false)}
                className="w-full h-11 bg-[#151D18] text-[#9AAAA0] hover:text-[#EAF1EC] font-medium rounded-btn text-[13px]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <PaywallModal
        isOpen={showPaywallModal}
        onClose={() => setShowPaywallModal(false)}
        featureNotice="Pro unlocks rabbit hole depth 5"
      />

      <SeedArc
        startRect={saveButtonRect}
        onFinish={() => setSaveButtonRect(null)}
      />
    </div>
  );
}
