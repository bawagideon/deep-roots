"use client";

import { useCallback, useEffect, useState, useRef } from "react";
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
  Sparkles,
  Search,
  Send,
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
import {
  buildConstellationSpec,
  buildFlowSpec,
  getCardVisualSpec,
} from "@/lib/visual/generator";
import { VisualSpec } from "@/types/visual";
import confetti from "canvas-confetti";
import { UnearthReveal } from "@/components/motion/UnearthReveal";
import { SeedArc } from "@/components/motion/SeedArc";
import { FoilTiltCard } from "@/components/motion/FoilTiltCard";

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
  const [highlightedClaimId, setHighlightedClaimId] = useState<string | null>(null);
  const [evidenceFilter, setEvidenceFilter] = useState<
    "all" | "supported" | "interpretation" | "open_question"
  >("all");

  const [expandedComponentIdx, setExpandedComponentIdx] = useState<number | null>(0);
  const [activeLensFilter, setActiveLensFilter] = useState<Lens | "all">("all");
  const [activeLayerFilter, setActiveLayerFilter] = useState<string | null>(null);
  const [selectedConcept, setSelectedConcept] = useState<string | null>(null);

  const [rabbitHoleStack, setRabbitHoleStack] = useState<RabbitHoleLevel[]>([]);
  const [isDeepening, setIsDeepening] = useState(false);
  const [deepenError, setDeepenError] = useState<string | null>(null);
  const [customQuestion, setCustomQuestion] = useState("");
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reportedClaims, setReportedClaims] = useState<Record<string, boolean>>({});
  const [showPaywallModal, setShowPaywallModal] = useState(false);
  const [visualMode, setVisualMode] = useState<"constellation" | "flow">("constellation");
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

  const runEvidenceVerification = useCallback(
    async (targetRoot: StoredRoot) => {
      if (verifyingRef.current || targetRoot.isSeeded) return;
      verifyingRef.current = true;
      setIsVerifyingSources(true);

      try {
        const res = await fetch("/api/evidence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ claims: targetRoot.card.claims || [] }),
        });
        const data = await res.json();
        if (data.claims) {
          const updatedCard = { ...targetRoot.card, claims: data.claims };
          const updatedRoot = { ...targetRoot, card: updatedCard };
          setRoot(updatedRoot);
          saveRoot(updatedRoot);
        }
      } catch {
        // Leave existing state untouched if offline/unavailable
      } finally {
        verifyingRef.current = false;
        setIsVerifyingSources(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!root || root.isSeeded) return;
    const needsVerification = (root.card.claims || []).some(
      (c) => (!c.sources || c.sources.length === 0) && c.status === "established"
    );

    if (needsVerification && !verifyingRef.current) {
      runEvidenceVerification(root);
    }
  }, [root, runEvidenceVerification]);

  useEffect(() => {
    if (currentCard) {
      const defaultSpec = buildConstellationSpec(currentCard);
      setVisualSpec(defaultSpec);
      getCardVisualSpec(currentCard)
        .then((s) => {
          setVisualSpec(s);
          setVisualMode(s.archetype === "flow" ? "flow" : "constellation");
        })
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
  const currentVisualSpec =
    visualMode === "flow"
      ? buildFlowSpec(card)
      : visualSpec?.archetype === "constellation"
      ? visualSpec
      : buildConstellationSpec(card);
  const claims = card.claims || [];

  const verifiedSourcesCount = claims.filter(
    (c) => c.sources && c.sources.length > 0 && c.evidenceStatus === "supported"
  ).length;
  const establishedCount = claims.filter((c) => c.status === "established").length;
  const interpretationCount = claims.filter((c) => c.status === "interpretation").length;
  const openQuestionCount = claims.filter((c) => c.status === "open_question").length;

  const stats = getUserStats();
  const plan = stats.profile?.plan || "free";
  const maxAllowedDepth = plan === "pro" ? 5 : 3;
  const activeDepth = activeLevel ? activeLevel.depth : root.depth;

  const parentRootRecord = root.parentId
    ? allRoots.find((r) => r.id === root.parentId)
    : undefined;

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

  const handleSwitchArchetype = (mode: "constellation" | "flow") => {
    setVisualMode(mode);
    setVisualSpec(mode === "flow" ? buildFlowSpec(card) : buildConstellationSpec(card));
  };

  const scrollToElement = (id: string) => {
    if (typeof document === "undefined") return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const jumpToClaim = (claimId: string) => {
    setEvidenceFilter("all");
    setExpandedClaims((prev) => ({ ...prev, [claimId]: true }));
    setHighlightedClaimId(claimId);
    setTimeout(() => {
      scrollToElement(`claim-${claimId}`);
    }, 60);
    setTimeout(() => {
      setHighlightedClaimId((prev) => (prev === claimId ? null : prev));
    }, 2300);
  };

  const handleJumpToBreakdown = (componentIdx: number) => {
    setActiveLayerFilter(null);
    setExpandedComponentIdx(componentIdx);
    setTimeout(() => {
      scrollToElement(`component-${componentIdx}`);
    }, 60);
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
      setActiveLayerFilter(null);
      setCustomQuestion("");
      setSelectedConcept(null);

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

  const handleExploreConcept = (conceptLabel: string) => {
    const scanId = `scan-${Date.now()}`;
    sessionStorage.setItem(
      `deeproots_pending_${scanId}`,
      JSON.stringify({
        inputKind: "text",
        inputText: `${conceptLabel} (in context of ${card.title})`,
      })
    );
    router.push(`/scan/${scanId}`);
  };

  const filteredClaims = claims.filter((c) => {
    if (evidenceFilter === "all") return true;
    if (evidenceFilter === "supported") return c.evidenceStatus === "supported";
    if (evidenceFilter === "interpretation") {
      return c.status === "interpretation" || c.evidenceStatus === "insufficient";
    }
    return c.status === "open_question" || c.evidenceStatus === "contradicted";
  });

  const hasUnverifiedClaims =
    !root.isSeeded &&
    claims.some((c) => !c.sources || c.sources.length === 0);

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
    <div className="flex flex-col min-h-screen px-6 pt-6 pb-28 bg-[#0E1411]">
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

      {/* Parent Origin Pill (when viewing a saved child discovery directly) */}
      {rabbitHoleStack.length === 0 && (parentRootRecord || root.parentTitle) && (
        <div className="mb-3">
          {parentRootRecord ? (
            <Link
              href={`/root/${parentRootRecord.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#151D18] border border-[#2A372F] hover:border-[#FFC857]/50 text-[12px] text-[#9AAAA0] hover:text-[#EAF1EC] transition-colors"
            >
              <GitFork className="w-3 h-3 text-[#FFC857] rotate-180" />
              <span>Branched from</span>
              <span className="font-bold text-[#EAF1EC] truncate max-w-[200px]">
                {parentRootRecord.title}
              </span>
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#151D18] border border-[#2A372F] text-[12px] text-[#9AAAA0]">
              <GitFork className="w-3 h-3 text-[#FFC857] rotate-180" />
              <span>Branched from {root.parentTitle}</span>
            </span>
          )}
        </div>
      )}

      {/* Rabbit Hole Interactive Breadcrumbs & Depth Bar */}
      {(rabbitHoleStack.length > 0 || activeDepth > 0) && (
        <div className="mb-3 space-y-2">
          {rabbitHoleStack.length > 0 && (
            <div className="flex items-center gap-1.5 text-[13px] text-[#9AAAA0] overflow-x-auto whitespace-nowrap py-0.5 scrollbar-none">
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

          {/* Segmented Depth Meter */}
          <div className="flex items-center gap-1.5" aria-label={`Rabbit hole depth ${activeDepth} of ${maxAllowedDepth}`}>
            {Array.from({ length: maxAllowedDepth }, (_, idx) => {
              const step = idx + 1;
              const filled = step <= activeDepth;
              return (
                <div
                  key={step}
                  className={`h-1 flex-1 rounded-full transition-colors ${
                    filled ? "bg-[#FFC857]" : "bg-[#1D2822]"
                  }`}
                />
              );
            })}
            <span className="text-[10px] font-bold text-[#9AAAA0] tabular-nums-strict ml-1">
              D{activeDepth}/{maxAllowedDepth}
            </span>
          </div>
        </div>
      )}

      {/* Visual Discovery Engine */}
      <div className="mb-5">
        <VisualStage
          spec={currentVisualSpec}
          card={card}
          selectedComponentIndex={expandedComponentIdx}
          onSelectComponent={(idx) => setExpandedComponentIdx(idx)}
          onJumpToBreakdown={handleJumpToBreakdown}
          activeArchetype={visualMode}
          onSwitchArchetype={handleSwitchArchetype}
          onDigDeeper={(componentName) =>
            handleDeepen({ kind: "component", componentName })
          }
        />
      </div>

      {/* Title, One-Liner & Interactive Perspective Lenses */}
      <div className="mb-5">
        <h1 className="font-editorial text-[31px] font-bold text-[#EAF1EC] tracking-tight leading-[1.1]">
          {card.title}
        </h1>
        <p className="text-[15px] text-[#9AAAA0] leading-snug mt-2">
          {card.oneLiner}
        </p>

        {/* Honest Evidence Sourcing Counter */}
        <div className="mt-3 text-[12px] font-medium flex items-center justify-between gap-2">
          {verifiedSourcesCount > 0 ? (
            <button
              type="button"
              onClick={() => scrollToElement("section-evidence")}
              className="text-[#9BE564] flex items-center gap-1.5 hover:underline"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              {verifiedSourcesCount} of {claims.length} claims backed by external sources
            </button>
          ) : isVerifyingSources ? (
            <span className="text-[#FFC857] animate-pulse">
              Checking external references ({establishedCount} factual claims)...
            </span>
          ) : (
            <button
              type="button"
              onClick={() => scrollToElement("section-evidence")}
              className="text-[#9AAAA0] hover:text-[#EAF1EC] flex items-center gap-1"
            >
              <Info className="w-3.5 h-3.5" />
              {establishedCount} established claims, {interpretationCount} interpretations
            </button>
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

        {/* Section Quick-Jump Index Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-3 mt-3 border-t border-[#1D2822] scrollbar-none whitespace-nowrap">
          <button
            type="button"
            onClick={() => scrollToElement("section-root")}
            className="px-2.5 py-1 rounded-lg bg-[#151D18] hover:bg-[#1D2822] text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
          >
            The Root
          </button>
          {(card.layers || []).length > 0 && (
            <button
              type="button"
              onClick={() => scrollToElement("section-layers")}
              className="px-2.5 py-1 rounded-lg bg-[#151D18] hover:bg-[#1D2822] text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
            >
              Layers ({card.layers.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollToElement("section-parts")}
            className="px-2.5 py-1 rounded-lg bg-[#151D18] hover:bg-[#1D2822] text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
          >
            Parts ({(card.components || []).length})
          </button>
          <button
            type="button"
            onClick={() => scrollToElement("section-deepen")}
            className="px-2.5 py-1 rounded-lg bg-[#151D18] hover:bg-[#1D2822] text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
          >
            Rabbit holes
          </button>
          <button
            type="button"
            onClick={() => scrollToElement("section-evidence")}
            className="px-2.5 py-1 rounded-lg bg-[#151D18] hover:bg-[#1D2822] text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
          >
            Evidence ({claims.length})
          </button>
        </div>
      </div>

      {/* Deepen Error Alert (Honest failure handling) */}
      {deepenError && (
        <div className="mb-6 p-4 rounded-card bg-red-950/40 border border-red-500/40 text-red-200 text-[13px] flex items-start justify-between gap-3 animate-fade-in">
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

      {/* THE ROOT Panel with Signature Unearth Reveal & Citations */}
      <div id="section-root" className="mb-8">
        <UnearthReveal
          headline={card.root.headline}
          body={card.root.body}
          tag={card.root.lens ? `THE ROOT · ${LENSES[card.root.lens]?.label || ""}` : "THE ROOT"}
          citations={(card.root.claimIds || []).map((cid) => ({
            id: cid,
            label: `Claim ${cid}`,
            onClick: () => jumpToClaim(cid),
          }))}
        />
      </div>

      {/* Interactive Systemic Layers */}
      {(card.layers || []).length > 0 && (
        <div id="section-layers" className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#FFC857]" />
              <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight">
                Hidden layers & systems
              </h2>
            </div>
            <span className="text-[11px] text-[#9AAAA0]">Tap layer to filter parts</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {card.layers.map((layer, idx) => {
              const lensInfo = layer.lens ? LENSES[layer.lens] : undefined;
              const isLayerActive = activeLayerFilter === layer.name;
              const isDimmed =
                (activeLensFilter !== "all" && layer.lens && layer.lens !== activeLensFilter) ||
                (activeLayerFilter !== null && !isLayerActive);
              const linkedPartsCount = (card.components || []).filter(
                (c) => c.layer === layer.name
              ).length;

              return (
                <div
                  key={idx}
                  className={`p-4 bg-[#151D18] border rounded-[18px] transition-all ${
                    isLayerActive
                      ? "border-[#FFC857] bg-[#1A241E]"
                      : "border-[#2A372F] hover:border-[#3B4C42]"
                  } ${isDimmed ? "opacity-45" : "opacity-100"}`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setActiveLayerFilter((prev) => (prev === layer.name ? null : layer.name))
                    }
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <h3 className="text-[15px] font-bold text-[#EAF1EC]">
                        {layer.name}
                      </h3>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {linkedPartsCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#1D2822] text-[#9AAAA0]">
                            {linkedPartsCount} {linkedPartsCount === 1 ? "part" : "parts"}
                          </span>
                        )}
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
                    </div>
                    <p className="text-[13px] text-[#9AAAA0] leading-relaxed">
                      {layer.summary}
                    </p>
                  </button>

                  {layer.claimIds && layer.claimIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2.5 pt-2 border-t border-[#2A372F]/60">
                      {layer.claimIds.map((cid) => (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => jumpToClaim(cid)}
                          className="px-2 py-0.5 rounded-full bg-[#0E1411] border border-[#2A372F] hover:border-[#FFC857]/60 text-[10px] font-bold text-[#9AAAA0] hover:text-[#FFC857] transition-colors"
                        >
                          Source claim {cid} →
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Unfolding Components Breakdown */}
      <div id="section-parts" className="mb-8">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight">
            What it is made of
          </h2>
          {activeLayerFilter ? (
            <button
              type="button"
              onClick={() => setActiveLayerFilter(null)}
              className="text-[11px] font-bold text-[#FFC857] hover:underline flex items-center gap-1"
            >
              <span>Layer: {activeLayerFilter}</span>
              <X className="w-3 h-3" />
            </button>
          ) : (
            <span className="text-[12px] text-[#9AAAA0]">Tap a part to inspect</span>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {(card.components || []).map((comp, idx) => {
            const lensInfo = comp.lens ? LENSES[comp.lens] : undefined;
            const isExpanded = expandedComponentIdx === idx;
            const failsLens =
              activeLensFilter !== "all" && comp.lens && comp.lens !== activeLensFilter;
            const failsLayer =
              activeLayerFilter !== null && comp.layer !== activeLayerFilter;
            const isDimmed = failsLens || failsLayer;
            const compClaims = claims.filter((c) => comp.claimIds?.includes(c.id));

            return (
              <div
                key={idx}
                id={`component-${idx}`}
                className={`p-4 bg-[#151D18] border rounded-card transition-all ${
                  isExpanded ? "border-[#FFC857]/60" : "border-[#2A372F] hover:border-[#3B4C42]"
                } ${isDimmed ? "opacity-35" : "opacity-100"}`}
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
                      <button
                        type="button"
                        onClick={() =>
                          setActiveLayerFilter((prev) =>
                            prev === comp.layer ? null : comp.layer || null
                          )
                        }
                        className="inline-block text-[11px] font-semibold text-[#9AAAA0] hover:text-[#FFC857] uppercase tracking-wider transition-colors"
                      >
                        System Layer: {comp.layer}
                      </button>
                    )}

                    <p className="text-[14px] text-[#EAF1EC] leading-relaxed">
                      {comp.hiddenFact}
                    </p>

                    {compClaims.length > 0 && (
                      <div className="bg-[#0E1411] border border-[#2A372F] rounded-[12px] p-3 space-y-2">
                        <span className="text-[10px] font-bold text-[#9AAAA0] uppercase tracking-wider block">
                          Backed claims
                        </span>
                        {compClaims.map((cc) => (
                          <div key={cc.id} className="space-y-1">
                            <p className="text-[12px] text-[#C4D1C9] leading-snug">
                              &ldquo;{cc.text}&rdquo;
                            </p>
                            <button
                              type="button"
                              onClick={() => jumpToClaim(cc.id)}
                              className="text-[10px] font-bold text-[#FFC857] hover:underline"
                            >
                              Inspect in Evidence Ledger ({cc.id}) →
                            </button>
                          </div>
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

      {/* Rabbit Hole Next Questions + Custom Follow-up */}
      <div id="section-deepen" className="mb-8">
        <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight mb-3">
          Choose your next rabbit hole
        </h2>

        {(card.nextQuestions || []).length > 0 && (
          <div className="flex flex-col gap-2.5 mb-3">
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
        )}

        {/* Custom Follow-up Question Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customQuestion.trim() || isDeepening) return;
            handleDeepen({
              kind: "question",
              questionText: customQuestion.trim(),
              questionKind: "deepen",
            });
          }}
          className="p-2.5 bg-[#151D18] border border-[#2A372F] focus-within:border-[#FFC857]/70 rounded-[18px] flex items-center gap-2 transition-colors"
        >
          <input
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            disabled={isDeepening}
            placeholder="Ask your own follow-up question about this..."
            aria-label="Ask your own follow-up question about this"
            className="flex-1 bg-transparent px-2 text-[13px] text-[#EAF1EC] placeholder-[#6D7D74] outline-none"
          />
          <button
            type="submit"
            disabled={!customQuestion.trim() || isDeepening}
            className="h-9 px-3.5 rounded-[12px] bg-[#FFC857] hover:bg-[#E5B040] disabled:opacity-40 text-[#0E1411] font-bold text-[12px] flex items-center gap-1.5 flex-shrink-0 transition-all"
          >
            {isDeepening ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <>
                <span>Dig deeper</span>
                <Send className="w-3 h-3" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Evidence Ledger Section */}
      <div id="section-evidence" className="mb-8">
        <div className="flex items-center justify-between mb-3 gap-2">
          <div>
            <h2 className="text-[20px] font-bold text-[#EAF1EC] tracking-tight">
              Evidence
            </h2>
            <span className="text-[12px] text-[#9AAAA0]">
              Claims & Verifications
            </span>
          </div>

          {hasUnverifiedClaims && (
            <button
              type="button"
              disabled={isVerifyingSources}
              onClick={() => root && runEvidenceVerification(root)}
              className="px-3 py-1.5 rounded-full bg-[#1D2822] hover:bg-[#2A372F] border border-[#2A372F] hover:border-[#FFC857]/50 text-[11px] font-bold text-[#FFC857] flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              {isVerifyingSources ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Checking...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3 h-3" />
                  <span>Verify sources</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Evidence Filter Chips */}
        {claims.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-3 scrollbar-none whitespace-nowrap">
            <button
              type="button"
              onClick={() => setEvidenceFilter("all")}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                evidenceFilter === "all"
                  ? "bg-[#1D2822] border-[#FFC857] text-[#EAF1EC]"
                  : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0]"
              }`}
            >
              All ({claims.length})
            </button>
            <button
              type="button"
              onClick={() => setEvidenceFilter("supported")}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                evidenceFilter === "supported"
                  ? "bg-[#1B291B] border-[#9BE564] text-[#9BE564]"
                  : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0]"
              }`}
            >
              Supported ({verifiedSourcesCount})
            </button>
            <button
              type="button"
              onClick={() => setEvidenceFilter("interpretation")}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                evidenceFilter === "interpretation"
                  ? "bg-[#2A1D17] border-[#FF9B7A] text-[#FF9B7A]"
                  : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0]"
              }`}
            >
              Interpretations ({interpretationCount})
            </button>
            {openQuestionCount > 0 && (
              <button
                type="button"
                onClick={() => setEvidenceFilter("open_question")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                  evidenceFilter === "open_question"
                    ? "bg-[#241A2E] border-[#D4A5FF] text-[#D4A5FF]"
                    : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0]"
                }`}
              >
                Open ({openQuestionCount})
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {filteredClaims.length === 0 ? (
            <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card text-[13px] text-[#9AAAA0] flex items-center justify-between">
              <span>No claims in this category.</span>
              <button
                type="button"
                onClick={() => setEvidenceFilter("all")}
                className="text-[#FFC857] font-bold text-[12px]"
              >
                Show all
              </button>
            </div>
          ) : (
            filteredClaims.map((claim) => {
              const isClaimOpen = Boolean(expandedClaims[claim.id]);
              const isHighlighted = highlightedClaimId === claim.id;
              const refs = getClaimReferences(claim.id);

              return (
                <div
                  key={claim.id}
                  id={`claim-${claim.id}`}
                  className={`p-4 bg-[#151D18] border border-[#2A372F] rounded-card transition-all ${
                    isHighlighted ? "claim-highlight-ring" : ""
                  }`}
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
            })
          )}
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

      {/* Actionable Concept Anchors */}
      <div className="mb-6">
        <div className="flex items-baseline justify-between mb-2.5">
          <h2 className="text-[16px] font-bold text-[#EAF1EC] tracking-tight">
            Concept anchors
          </h2>
          <span className="text-[11px] text-[#9AAAA0]">Tap to scan or search Tree</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {(card.concepts || []).map((con, idx) => {
            const isSelected = selectedConcept === con.label;
            return (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setSelectedConcept((prev) => (prev === con.label ? null : con.label))
                }
                className={`px-3 py-1.5 rounded-full border text-[13px] font-medium flex items-center gap-2 transition-colors ${
                  isSelected
                    ? "bg-[#231A00] border-[#FFC857] text-[#EAF1EC]"
                    : "bg-[#151D18] border-[#2A372F] text-[#EAF1EC] hover:border-[#FFC857]/50"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: con.lens ? LENSES[con.lens]?.color : "#FFC857",
                  }}
                />
                <span>{con.label}</span>
              </button>
            );
          })}
        </div>

        {selectedConcept && (
          <div className="mt-3 p-3.5 rounded-[16px] bg-[#151D18] border border-[#FFC857]/40 flex flex-wrap items-center justify-between gap-2 animate-fade-in">
            <div className="text-[12px] text-[#9AAAA0]">
              Anchor: <span className="font-bold text-[#EAF1EC]">{selectedConcept}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExploreConcept(selectedConcept)}
                className="px-3 py-1.5 rounded-[10px] bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] text-[11px] font-bold flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                <span>Explore concept</span>
              </button>
              <Link
                href={`/tree?q=${encodeURIComponent(selectedConcept)}`}
                className="px-3 py-1.5 rounded-[10px] bg-[#1D2822] hover:bg-[#2A372F] border border-[#2A372F] text-[#EAF1EC] text-[11px] font-semibold flex items-center gap-1"
              >
                <Search className="w-3 h-3" />
                <span>Find in Tree</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Actions (Unobstructed because BottomTabBar hides on /root/*) */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] p-4 bg-[#0E1411]/95 backdrop-blur-md border-t border-[#2A372F] flex items-center gap-3 z-30">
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

      {/* Share Snapshot Modal with Signature 3D Foil Card */}
      {showShareModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-sm bg-[#0E1411] border border-[#2A372F] rounded-[24px] p-6 shadow-2xl relative flex flex-col justify-between animate-slideUp">
            <button
              onClick={() => setShowShareModal(false)}
              aria-label="Close share modal"
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#151D18] border border-[#2A372F] flex items-center justify-center text-[#9AAAA0] hover:text-[#EAF1EC]"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#FFC857]">
                Discovery Snapshot
              </span>
            </div>

            <div className="my-2 flex justify-center">
              <FoilTiltCard
                title={card.title}
                rootHeadline={card.root.headline}
                lenses={card.lenses}
                showSweepButton={true}
              />
            </div>

            <p className="text-[11px] text-[#9AAAA0] text-center my-3">
              Public snapshot only. Private photos, scan metadata, and notes are never shared.
            </p>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      const sharePath = root.isSeeded
                        ? `${window.location.origin}/r/${root.id}`
                        : `${window.location.origin}/root/${currentActiveRootId}`;
                      navigator.clipboard?.writeText(sharePath);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }
                  }}
                  className="flex-1 h-12 bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] font-bold rounded-btn text-[14px] flex items-center justify-center gap-2 transition-all"
                >
                  {copiedLink ? <Check className="w-4 h-4 stroke-[3]" /> : <Share2 className="w-4 h-4" />}
                  <span>{copiedLink ? "Snapshot Link Copied!" : "Copy Link"}</span>
                </button>

                {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                  <button
                    type="button"
                    onClick={() => {
                      const shareUrl = root.isSeeded
                        ? `${window.location.origin}/r/${root.id}`
                        : `${window.location.origin}/root/${currentActiveRootId}`;
                      navigator
                        .share({
                          title: `Deep Roots — ${card.title}`,
                          text: card.root.headline,
                          url: shareUrl,
                        })
                        .catch(() => {});
                    }}
                    className="h-12 px-4 bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] text-[#EAF1EC] font-bold rounded-btn text-[13px]"
                  >
                    Send
                  </button>
                )}
              </div>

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
