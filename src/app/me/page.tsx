"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Flame,
  Check,
  Lock,
  GitFork,
  Trash2,
  ShieldCheck,
  Compass,
  Layers,
  ScanLine,
} from "lucide-react";
import { UserStats, Lens, StoredRoot } from "@/types/roots";
import {
  getUserStats,
  clearAllData,
  getPersonalRoots,
  getPersonalEdges,
  getActiveUser,
} from "@/lib/storage/store";
import { LENSES } from "@/lib/constants";

interface DayStripItem {
  iso: string;
  label: string;
  isCompleted: boolean;
  isToday: boolean;
}

export default function ProgressPage() {
  const router = useRouter();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [rootsCount, setRootsCount] = useState(0);
  const [edgesCount, setEdgesCount] = useState(0);
  const [continueRoot, setContinueRoot] = useState<StoredRoot | null>(null);
  const [isSignedInUser, setIsSignedInUser] = useState(false);
  const [dayStrip, setDayStrip] = useState<DayStripItem[]>([]);

  useEffect(() => {
    const load = () => {
      const loadedStats = getUserStats();
      const personalRoots = getPersonalRoots();
      const personalEdges = getPersonalEdges();

      setStats(loadedStats);
      setRootsCount(personalRoots.length);
      setEdgesCount(personalEdges.length);
      setIsSignedInUser(Boolean(getActiveUser()));

      if (personalRoots.length > 0) {
        const sorted = [...personalRoots].sort((a, b) => {
          const da = new Date(a.lastVisitedAt || a.createdAt).getTime();
          const db = new Date(b.lastVisitedAt || b.createdAt).getTime();
          return db - da;
        });
        setContinueRoot(sorted[0]);
      } else {
        setContinueRoot(null);
      }

      const strip: DayStripItem[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000);
        const iso = d.toISOString().split("T")[0];
        const isToday = i === 0;
        const label = isToday ? "Today" : d.toLocaleDateString("en-US", { weekday: "short" });
        strip.push({
          iso,
          label,
          isCompleted: loadedStats.activeDays.includes(iso),
          isToday,
        });
      }
      setDayStrip(strip);
    };

    load();
    window.addEventListener("deeproots_storage_updated", load);
    return () => window.removeEventListener("deeproots_storage_updated", load);
  }, []);

  if (!stats) return null;

  const scansRemaining = Math.max(0, stats.scansLimit - (stats.scansToday || 0));
  const meterRatio = Math.max(0, Math.min(100, (scansRemaining / Math.max(1, stats.scansLimit)) * 100));

  return (
    <div className="flex flex-col min-h-screen px-6 pt-6 pb-28 bg-[#0E1411]">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={() => router.back()}
          aria-label="Back"
          className="w-10 h-10 rounded-full bg-[#151D18] border border-[#2A372F] flex items-center justify-center text-[#EAF1EC] hover:bg-[#1D2822] transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[18px] font-bold text-[#EAF1EC]">Progress</h1>
        <div className="w-10" />
      </div>

      {/* Streak Card */}
      <div className="bg-[#151D18] border border-[#2A372F] rounded-card p-5 mb-5 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <Flame className="w-7 h-7 text-[#FFC857] fill-[#FFC857]" />
          <div>
            <h2 className="text-[26px] font-extrabold text-[#EAF1EC] tracking-tight leading-none">
              {stats.streak} day streak
            </h2>
            <p className="text-[12px] text-[#9AAAA0] font-medium mt-1">
              Best: {stats.bestStreak} days
            </p>
          </div>
        </div>

        {/* Dynamic Rolling 7-day strip */}
        <div className="grid grid-cols-7 gap-2 mt-5">
          {dayStrip.map((item) => (
            <div key={item.iso} className="flex flex-col items-center gap-1.5">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                  item.isCompleted
                    ? item.isToday
                      ? "bg-[#FFC857] text-[#0E1411] ring-4 ring-[#FFC857]/20 font-bold"
                      : "bg-[#FFC857] text-[#0E1411] font-bold"
                    : "bg-[#1D2822] text-[#9AAAA0]/40 border border-[#2A372F]"
                }`}
              >
                {item.isCompleted ? <Check className="w-5 h-5 stroke-[3]" /> : null}
              </div>
              <span
                className={`text-[11px] font-semibold ${
                  item.isToday ? "text-[#FFC857]" : "text-[#9AAAA0]"
                }`}
              >
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Actual Honest Counts Summary (Starter examples excluded) */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card">
          <span className="text-[26px] font-extrabold text-[#EAF1EC] tracking-tight block">
            {rootsCount}
          </span>
          <span className="text-[12px] font-semibold text-[#9AAAA0]">Your roots</span>
        </div>

        <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card">
          <span className="text-[26px] font-extrabold text-[#EAF1EC] tracking-tight block">
            {stats.totalRabbitHoles}
          </span>
          <span className="text-[12px] font-semibold text-[#9AAAA0]">Rabbit holes</span>
        </div>

        <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card">
          <span className="text-[26px] font-extrabold text-[#EAF1EC] tracking-tight block">
            {edgesCount}
          </span>
          <span className="text-[12px] font-semibold text-[#9AAAA0]">Your links</span>
        </div>
      </div>

      {/* Continue Exploring (Real recent activity only) */}
      {continueRoot ? (
        <Link
          href={`/root/${continueRoot.id}`}
          className="mb-6 p-4 bg-[#151D18] hover:bg-[#1D2822] border border-[#2A372F] hover:border-[#FFC857]/50 rounded-card flex items-center justify-between gap-3 transition-all group"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5FE0E8] flex items-center gap-1.5 mb-1">
              <Compass className="w-3.5 h-3.5" />
              Continue exploring
            </span>
            <h3 className="text-[16px] font-bold text-[#EAF1EC] truncate">
              {continueRoot.title}
            </h3>
            <p className="text-[12px] text-[#9AAAA0] truncate mt-0.5">
              {continueRoot.card?.nextQuestions?.[0]?.text || continueRoot.card?.oneLiner}
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-[#9AAAA0] group-hover:text-[#FFC857] flex-shrink-0" />
        </Link>
      ) : (
        <Link
          href="/scan"
          className="mb-6 p-4 bg-[#151D18] hover:bg-[#1D2822] border border-dashed border-[#2A372F] hover:border-[#FFC857]/50 rounded-card flex items-center justify-between gap-3 transition-all"
        >
          <div>
            <span className="text-[14px] font-bold text-[#EAF1EC] block">
              Plant your first discovery
            </span>
            <span className="text-[12px] text-[#9AAAA0]">
              Starter examples do not count toward personal milestones.
            </span>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#FFC857] text-[#0E1411] flex items-center justify-center flex-shrink-0">
            <ScanLine className="w-4 h-4" />
          </div>
        </Link>
      )}

      {/* Lens Levels */}
      <div className="mb-6">
        <h2 className="text-[18px] font-bold text-[#EAF1EC] tracking-tight mb-3">
          Lens exploration
        </h2>

        <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card flex flex-col gap-3.5">
          {(Object.keys(LENSES) as Lens[]).map((key) => {
            const lens = LENSES[key];
            const count = stats.lensCounts[key] || 0;
            const level = Math.max(0, Math.floor(count / 3));
            const progress = Math.min(100, (count / 10) * 100);

            return (
              <div key={key} className="flex items-center gap-3">
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: lens.color }}
                />
                <span className="text-[13px] font-bold text-[#EAF1EC] w-24 truncate">
                  {lens.label}
                </span>

                <div className="flex-1 h-2 bg-[#1D2822] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${progress}%`,
                      backgroundColor: lens.color,
                    }}
                  />
                </div>

                <span className="text-[12px] font-bold text-[#9AAAA0] w-9 text-right">
                  {count > 0 ? `Lv ${level}` : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* All 4 Badges Section */}
      <div className="mb-6">
        <h2 className="text-[18px] font-bold text-[#EAF1EC] tracking-tight mb-3">
          Badges
        </h2>

        <div className="grid grid-cols-2 gap-3">
          {stats.badges.map((badge) => (
            <div
              key={badge.id}
              className={`p-3.5 rounded-card border flex items-center gap-3 ${
                badge.unlocked
                  ? "bg-[#151D18] border-[#2A372F]"
                  : "bg-[#151D18]/50 border-[#2A372F]/50 opacity-60"
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                  badge.unlocked
                    ? "bg-[#231A00] border border-[#FFC857]/50 text-[#FFC857]"
                    : "bg-[#1D2822] text-[#9AAAA0]"
                }`}
              >
                {badge.icon === "first_root" ? (
                  <GitFork className="w-4 h-4 rotate-180" />
                ) : badge.icon === "streak" ? (
                  <Flame className="w-4 h-4 fill-current" />
                ) : badge.icon === "rabbit_depth" ? (
                  <Layers className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
              </div>

              <div className="min-w-0">
                <span className="text-[12px] font-bold text-[#EAF1EC] block leading-tight truncate">
                  {badge.name}
                </span>
                <span className="text-[10px] text-[#9AAAA0] block truncate mt-0.5">
                  {badge.progress || badge.description}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Scans Left Today Meter */}
      <div className="p-4 bg-[#151D18] border border-[#2A372F] rounded-card mb-6 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#9AAAA0]">
            Scans left today
          </span>
          <span className="text-[12px] font-bold text-[#EAF1EC]">
            {scansRemaining} of {stats.scansLimit}
          </span>
        </div>
        <div className="w-full h-2 bg-[#1D2822] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#FFC857] transition-all duration-500 rounded-full"
            style={{ width: `${meterRatio}%` }}
          />
        </div>
      </div>

      {/* Privacy & Account Controls */}
      <div className="pt-2 border-t border-[#2A372F] flex flex-col gap-3">
        <div className="flex items-center gap-2 text-[12px] text-[#9AAAA0]">
          <ShieldCheck className="w-4 h-4 text-[#9BE564]" />
          <span>
            {isSignedInUser
              ? "Private account workspace. Sync status tracked per discovery."
              : "Local guest session. Sign in on Profile to back up to cloud."}
          </span>
        </div>

        <button
          onClick={() => {
            if (confirm("Reset all local roots and progress on this device?")) {
              clearAllData();
              window.location.reload();
            }
          }}
          className="text-left text-[12px] font-semibold text-red-400 hover:text-red-300 flex items-center gap-2 py-1 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          <span>Clear local workspace data</span>
        </button>
      </div>
    </div>
  );
}
