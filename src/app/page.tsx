"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Flame,
  ArrowRight,
  Sparkles,
  Camera,
  Type,
  Link2,
  Compass,
  Check,
  HardDrive,
  AlertTriangle,
  Shuffle,
} from "lucide-react";
import { StoredRoot, UserStats, Lens } from "@/types/roots";
import { LENSES } from "@/lib/constants";
import {
  getStoredRoots,
  getPersonalRoots,
  getUserStats,
  getDailyRoot,
  claimPendingGuestRoot,
} from "@/lib/storage/store";

const CURIOSITY_PROMPT_SETS = [
  [
    "Why are airplane windows rounded?",
    "How does asphalt heal in sunlight?",
    "Why is blue glass historically rare?",
  ],
  [
    "Why are chip bags filled with nitrogen?",
    "How do shipping containers enforce precision?",
    "Why do spiral staircases wind clockwise?",
  ],
  [
    "How did Venetian quarantine coin our word?",
    "Why do barcodes carry a silent check digit?",
    "Why do manhole covers never fall inside?",
  ],
];

export default function HomePage() {
  const router = useRouter();
  const [roots, setRoots] = useState<StoredRoot[]>([]);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [greeting, setGreeting] = useState("Good day");
  const [firstRootPlanted, setFirstRootPlanted] = useState<{
    title: string;
    synced: boolean;
  } | null>(null);
  const [curiosityInput, setCuriosityInput] = useState("");
  const [promptSetIndex, setPromptSetIndex] = useState(0);

  useEffect(() => {
    const welcomed = localStorage.getItem("deeproots_welcomed");
    if (!welcomed) {
      router.push("/welcome");
      return;
    }

    const currentHour = new Date().getHours();
    if (currentHour < 12) setGreeting("Good morning");
    else if (currentHour < 18) setGreeting("Good afternoon");
    else setGreeting("Good evening");

    // Awaited guest discovery claim with honest status banner
    claimPendingGuestRoot()
      .then((res) => {
        if (res.root) {
          setFirstRootPlanted({
            title: res.root.title,
            synced: Boolean(res.claimed),
          });
          window.dispatchEvent(new CustomEvent("deeproots_seed_landed"));
        }
      })
      .catch(() => {});

    const refreshData = () => {
      setRoots(getStoredRoots());
      setStats(getUserStats());
    };

    refreshData();
    window.addEventListener("deeproots_storage_updated", refreshData);
    return () => window.removeEventListener("deeproots_storage_updated", refreshData);
  }, [router]);

  if (!stats) return null;

  const personalRoots = getPersonalRoots();
  const starterRoots = roots.filter((r) => r.isSeeded);
  const daily = getDailyRoot(roots);
  const activePrompts =
    CURIOSITY_PROMPT_SETS[promptSetIndex % CURIOSITY_PROMPT_SETS.length];
  const dailyPrimaryLens = daily.root.lenses?.[0];
  const dailyAccentColor = dailyPrimaryLens
    ? LENSES[dailyPrimaryLens]?.color || "#FFC857"
    : "#FFC857";

  // Continue exploring picks most recently visited or created personal discovery
  const continueRoot =
    personalRoots.length > 0
      ? [...personalRoots].sort((a, b) => {
          const da = new Date(a.lastVisitedAt || a.createdAt).getTime();
          const db = new Date(b.lastVisitedAt || b.createdAt).getTime();
          return db - da;
        })[0]
      : null;

  const handleCuriositySubmit = (e: React.FormEvent, preset?: string) => {
    e.preventDefault();
    const query = (preset || curiosityInput).trim();
    if (!query) return;

    const scanId = `scan-${Date.now()}`;
    const isUrl = /^https?:\/\//i.test(query);
    sessionStorage.setItem(
      `deeproots_pending_${scanId}`,
      JSON.stringify({
        inputKind: isUrl ? "link" : query.includes("?") ? "question" : "text",
        inputText: query,
      })
    );
    router.push(`/scan/${scanId}`);
  };

  const renderSyncMiniPill = (root: StoredRoot) => {
    if (root.isSeeded) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#1D2822] border border-[#2A372F] text-[10px] font-semibold text-[#9AAAA0]">
          Example
        </span>
      );
    }
    if (root.syncState === "synced") {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#1B291B] text-[10px] font-bold text-[#9BE564] flex items-center gap-1">
          <Check className="w-2.5 h-2.5 stroke-[3]" />
          Synced
        </span>
      );
    }
    if (root.syncState === "failed") {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#291B1B] text-[10px] font-bold text-[#FF9B7A] flex items-center gap-1">
          <AlertTriangle className="w-2.5 h-2.5" />
          Retry
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-[#1D2822] text-[10px] font-semibold text-[#9AAAA0] flex items-center gap-1">
        <HardDrive className="w-2.5 h-2.5" />
        Local
      </span>
    );
  };

  return (
    <div className="flex flex-col min-h-screen px-6 pt-10 pb-28">
      {/* Top Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <span className="text-[14px] text-[#9AAAA0] font-medium block">
            {greeting}
          </span>
          <h1 className="text-[28px] font-extrabold text-[#EAF1EC] tracking-tight leading-tight mt-0.5">
            What will you dig into?
          </h1>
        </div>

        {/* Top Actions: Streak Pill & Profile Avatar */}
        <div className="flex items-center gap-2">
          <Link
            href="/me"
            aria-label="Exploration Progress"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1D2822] border border-[#2A372F] hover:border-[#FFC857]/50 transition-all text-[#EAF1EC]"
          >
            <Flame className="w-4 h-4 text-[#FFC857] fill-[#FFC857]" />
            <span className="text-[14px] font-bold">{stats.streak}</span>
          </Link>

          <Link
            href="/profile"
            aria-label="Account Profile"
            className="w-9 h-9 rounded-full bg-[#151D18] border border-[#2A372F] hover:border-[#FFC857] flex items-center justify-center text-[14px] font-bold text-[#EAF1EC] transition-all"
          >
            {stats.profile?.displayName?.charAt(0) || "E"}
          </Link>
        </div>
      </div>

      {/* Prominent Curiosity Entry Point */}
      <div className="bg-[#151D18] border border-[#2A372F] rounded-[22px] p-4 mb-6 shadow-sm">
        <form onSubmit={(e) => handleCuriositySubmit(e)} className="flex items-center gap-2 mb-3">
          <input
            type="text"
            value={curiosityInput}
            onChange={(e) => setCuriosityInput(e.target.value)}
            placeholder="What have you always wondered about?"
            aria-label="What have you always wondered about?"
            className="flex-1 bg-[#0E1411] border border-[#2A372F] focus:border-[#FFC857] rounded-[14px] px-3.5 h-11 text-[14px] text-[#EAF1EC] placeholder-[#6D7D74] outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!curiosityInput.trim()}
            aria-label="Explore topic"
            className="w-11 h-11 rounded-[14px] bg-[#FFC857] hover:bg-[#E5B040] disabled:opacity-40 text-[#0E1411] flex items-center justify-center flex-shrink-0 transition-all"
          >
            <ArrowRight className="w-5 h-5 stroke-[2.4]" />
          </button>
        </form>

        {/* Quick Launch Entry Modes */}
        <div className="flex items-center gap-2 mb-3">
          <Link
            href="/scan?mode=photo"
            className="flex-1 h-9 rounded-[12px] bg-[#1D2822] hover:bg-[#23312A] border border-[#2A372F] text-[12px] font-semibold text-[#EAF1EC] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-[#FFC857]" />
            <span>Photo</span>
          </Link>
          <Link
            href="/scan?mode=type"
            className="flex-1 h-9 rounded-[12px] bg-[#1D2822] hover:bg-[#23312A] border border-[#2A372F] text-[12px] font-semibold text-[#EAF1EC] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Type className="w-3.5 h-3.5 text-[#5FE0E8]" />
            <span>Type</span>
          </Link>
          <Link
            href="/scan?mode=link"
            className="flex-1 h-9 rounded-[12px] bg-[#1D2822] hover:bg-[#23312A] border border-[#2A372F] text-[12px] font-semibold text-[#EAF1EC] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Link2 className="w-3.5 h-3.5 text-[#9BE564]" />
            <span>Link</span>
          </Link>
        </div>

        {/* One-tap curiosity prompts + Shuffle */}
        <div className="flex items-center gap-1.5">
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto scrollbar-none whitespace-nowrap">
            {activePrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={(e) => handleCuriositySubmit(e, prompt)}
                className="px-2.5 py-1 rounded-full bg-[#0E1411] border border-[#2A372F] hover:border-[#FFC857]/50 text-[11px] text-[#9AAAA0] hover:text-[#EAF1EC] transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPromptSetIndex((i) => (i + 1) % CURIOSITY_PROMPT_SETS.length)}
            aria-label="Shuffle curiosity prompts"
            title="Shuffle prompt ideas"
            className="w-7 h-7 rounded-full bg-[#0E1411] border border-[#2A372F] hover:border-[#FFC857]/50 text-[#9AAAA0] hover:text-[#FFC857] flex items-center justify-center flex-shrink-0 transition-colors"
          >
            <Shuffle className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* First Root Planted Celebration Banner */}
      {firstRootPlanted && (
        <div className="mb-6 p-4 rounded-[18px] bg-[#231A00] border border-[#FFC857] shadow-[0_0_24px_rgba(255,200,87,0.25)] flex items-center justify-between animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#FFC857] text-[#0E1411] flex items-center justify-center font-bold">
              <Sparkles className="w-5 h-5 fill-current" />
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-[#EAF1EC]">
                Your first root is planted!
              </div>
              <div className="text-[12px] text-[#F3E7C4]">
                &ldquo;{firstRootPlanted.title}&rdquo;{" "}
                {firstRootPlanted.synced
                  ? "was backed up to your cloud Tree."
                  : "was saved on this device."}
              </div>
            </div>
          </div>
          <button
            onClick={() => setFirstRootPlanted(null)}
            className="text-[12px] font-bold text-[#FFC857] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Dynamic Deterministic Daily Root Card */}
      <Link
        href={`/root/${daily.root.id}`}
        style={{
          boxShadow: `inset 0 1px 0 ${dailyAccentColor}26`,
        }}
        className="group relative bg-[#151D18] hover:bg-[#18221C] border border-[#2A372F] hover:border-[#FFC857]/50 rounded-card p-5 mb-6 transition-all shadow-sm overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider text-[#FFC857] uppercase">
              {daily.isPersonalized ? "Your Root of the day" : "Daily Starter Root"}
            </span>
            {daily.root.lenses?.[0] && (
              <>
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: dailyAccentColor,
                  }}
                />
                <span className="text-[12px] text-[#9AAAA0] font-medium">
                  {LENSES[daily.root.lenses[0]]?.label || "Explore"}
                </span>
              </>
            )}
          </div>

          {!daily.isPersonalized && (
            <span className="px-2 py-0.5 rounded-full bg-[#1D2822] border border-[#2A372F] text-[10px] font-semibold text-[#9AAAA0]">
              Curated Example
            </span>
          )}
        </div>

        <div className="flex items-center justify-between mt-2">
          <div className="pr-4">
            <h2 className="font-editorial text-[24px] font-bold text-[#EAF1EC] tracking-tight">
              {daily.root.title}
            </h2>
            <p className="text-[14px] text-[#9AAAA0] leading-snug mt-1 line-clamp-2">
              {daily.root.card?.oneLiner || daily.root.card?.root?.headline}
            </p>
            <div className="flex items-center gap-2 mt-2.5 text-[11px] font-semibold text-[#6D7D74]">
              <span>{daily.root.card?.layers?.length || 2} layers</span>
              <span>·</span>
              <span>{daily.root.card?.components?.length || 3} parts</span>
            </div>
          </div>

          <div className="w-12 h-12 rounded-full bg-[#FFC857] text-[#0E1411] flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform shadow-[0_2px_8px_rgba(255,200,87,0.3)]">
            <ArrowRight className="w-5 h-5 stroke-[2.4]" />
          </div>
        </div>
      </Link>

      {/* Truthful Continue Exploring Banner (Only when user has real discoveries) */}
      {continueRoot && (
        <Link
          href={`/root/${continueRoot.id}`}
          className="mb-7 p-4 rounded-[18px] bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] hover:border-[#5FE0E8]/40 flex items-center justify-between gap-3 transition-all group"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5FE0E8] mb-0.5">
              <Compass className="w-3.5 h-3.5" />
              <span>Continue exploring</span>
            </div>
            <h3 className="text-[15px] font-bold text-[#EAF1EC] truncate">
              {continueRoot.title}
            </h3>
            <p className="text-[12px] text-[#9AAAA0] truncate mt-0.5">
              {continueRoot.card?.nextQuestions?.[0]?.text || continueRoot.card?.oneLiner}
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-[#9AAAA0] group-hover:text-[#FFC857] flex-shrink-0" />
        </Link>
      )}

      {/* This Week - Real Lens Exploration Rings */}
      <div className="mb-8">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-[18px] font-bold text-[#EAF1EC] tracking-tight">
            Your lenses
          </h2>
          <span className="text-[12px] text-[#9AAAA0]">
            Real scans per lens (out of 10)
          </span>
        </div>

        <div className="grid grid-cols-6 gap-2">
          {(Object.keys(LENSES) as Lens[]).map((key) => {
            const lens = LENSES[key];
            const count = stats.lensCounts[key] || 0;
            const progress = (count / 10) * 100;
            const circumference = 2 * Math.PI * 16;
            const strokeDashoffset = circumference - (progress / 100) * circumference;

            return (
              <Link
                key={key}
                href={`/tree?lens=${key}`}
                aria-label={`Filter Tree by ${lens.label} (${count} scans)`}
                className="flex flex-col items-center group"
              >
                <div className="relative w-12 h-12 flex items-center justify-center mb-1.5 group-hover:scale-105 transition-transform">
                  <svg className="w-12 h-12 -rotate-90" viewBox="0 0 36 36">
                    <circle
                      cx="18"
                      cy="18"
                      r="16"
                      fill="transparent"
                      stroke="#1D2822"
                      strokeWidth="3.2"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="16"
                      fill="transparent"
                      stroke={lens.color}
                      strokeWidth="3.2"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      className="transition-all duration-700 ease-out"
                    />
                  </svg>
                  <span className="absolute text-[13px] font-bold text-[#EAF1EC] tabular-nums-strict">
                    {count}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-[#9AAAA0] group-hover:text-[#EAF1EC] tracking-tight truncate max-w-full transition-colors">
                  {lens.shortLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Personal Discoveries vs Curated Starter Examples */}
      <div>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-[18px] font-bold text-[#EAF1EC] tracking-tight">
            {personalRoots.length > 0 ? "Your recent discoveries" : "Explore starter examples"}
          </h2>
          <Link
            href="/tree"
            className="text-[13px] font-semibold text-[#FFC857] hover:underline"
          >
            Open Tree
          </Link>
        </div>

        {personalRoots.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            {personalRoots.slice(0, 5).map((root) => (
              <Link
                key={root.id}
                href={`/root/${root.id}`}
                className="flex items-center justify-between p-3.5 bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] rounded-card transition-all"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <div
                    className="w-11 h-11 rounded-[14px] bg-[#1D2822] border border-[#2A372F] flex items-center justify-center text-lg flex-shrink-0 font-bold"
                    style={{
                      color: root.lenses?.[0]
                        ? LENSES[root.lenses[0]]?.color || "#FFC857"
                        : "#FFC857",
                    }}
                  >
                    {root.title.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15px] font-bold text-[#EAF1EC] tracking-tight truncate">
                        {root.title}
                      </h3>
                      {renderSyncMiniPill(root)}
                    </div>
                    <p className="text-[12px] text-[#9AAAA0] truncate mt-0.5">
                      {root.card?.components?.length || 3} parts ·{" "}
                      {root.depth > 0 ? `Depth ${root.depth}` : "Origin scan"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {root.lenses?.slice(0, 3).map((l) => (
                    <span
                      key={l}
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: LENSES[l]?.color || "#FFC857" }}
                    />
                  ))}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {starterRoots.slice(0, 3).map((root) => (
              <Link
                key={root.id}
                href={`/root/${root.id}`}
                className="flex items-center justify-between p-3.5 bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] rounded-card transition-all"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <div className="w-11 h-11 rounded-[14px] bg-[#1D2822] border border-[#2A372F] flex items-center justify-center text-lg flex-shrink-0 font-bold text-[#9AAAA0]">
                    {root.title.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15px] font-bold text-[#EAF1EC] tracking-tight truncate">
                        {root.title}
                      </h3>
                      {renderSyncMiniPill(root)}
                    </div>
                    <p className="text-[12px] text-[#9AAAA0] truncate mt-0.5">
                      {root.card?.oneLiner}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {root.lenses?.slice(0, 3).map((l) => (
                    <span
                      key={l}
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: LENSES[l]?.color || "#FFC857" }}
                    />
                  ))}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
