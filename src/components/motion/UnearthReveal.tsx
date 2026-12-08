"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Haptics, isLowPowerDevice, prefersReducedMotion } from "@/lib/motion/haptics";

export interface UnearthCitation {
  id: string;
  label?: string;
  onClick: () => void;
}

interface UnearthRevealProps {
  headline: string;
  body: string;
  tag?: string;
  autoPlay?: boolean;
  citations?: UnearthCitation[];
  onRevealed?: () => void;
  className?: string;
}

export function UnearthReveal({
  headline,
  body,
  tag = "THE ROOT",
  autoPlay = true,
  citations,
  onRevealed,
  className = "",
}: UnearthRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const onRevealedRef = useRef(onRevealed);

  const [isLit, setIsLit] = useState(false);
  const [activeWords, setActiveWords] = useState<number[]>([]);
  const [showBody, setShowBody] = useState(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    onRevealedRef.current = onRevealed;
  }, [onRevealed]);

  const words = React.useMemo(
    () => headline.trim().split(/\s+/).filter(Boolean),
    [headline]
  );

  const triggerReveal = useCallback(() => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }

    setIsLit(false);
    setActiveWords([]);
    setShowBody(false);
    setRevealed(false);

    const isReduced = prefersReducedMotion();
    const isLow = isLowPowerDevice();

    if (isReduced) {
      setIsLit(true);
      setActiveWords(words.map((_, i) => i));
      setShowBody(true);
      setRevealed(true);
      onRevealedRef.current?.();
      return;
    }

    const cv = canvasRef.current;
    const container = containerRef.current;
    if (!cv || !container) {
      setIsLit(true);
      setActiveWords(words.map((_, i) => i));
      setShowBody(true);
      setRevealed(true);
      return;
    }

    const rect = container.getBoundingClientRect();
    const W = rect.width || 300;
    const H = rect.height || 200;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.width = `${W}px`;
    cv.style.height = `${H}px`;

    const ctx = cv.getContext("2d");
    if (!ctx) {
      setIsLit(true);
      setActiveWords(words.map((_, i) => i));
      setShowBody(true);
      setRevealed(true);
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Soil particle distribution
    const cols = ["#2A1F12", "#3A2A18", "#1A130B", "#4A3622"];
    const count = isLow ? 45 : 100;
    const particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 6 + Math.random() * 10,
      c: cols[i % 4],
    }));

    // Draw initial cover
    ctx.clearRect(0, 0, W, H);
    particles.forEach((p) => {
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.283);
      ctx.fill();
    });

    const t0 = performance.now();
    let rafId = 0;

    // Timeline triggers scaled cleanly for any word count
    const wordStep = Math.min(80, Math.max(45, Math.floor(650 / Math.max(1, words.length))));
    const bodyDelay = Math.max(900, 380 + words.length * wordStep + 140);

    const timerLit = setTimeout(() => setIsLit(true), 220);
    const wordTimers = words.map((_, i) =>
      setTimeout(() => {
        setActiveWords((prev) => (prev.includes(i) ? prev : [...prev, i]));
      }, 320 + i * wordStep)
    );
    const timerHaptic = setTimeout(() => Haptics.unearth(), 460);
    const timerBody = setTimeout(() => {
      setShowBody(true);
      setRevealed(true);
      onRevealedRef.current?.();
    }, bodyDelay);

    // Particle dispersal animation loop
    function frame(now: number) {
      const t = now - t0;
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);

      const k = t > 220 ? Math.min(1, (t - 220) / 820) : 0;
      const e = 1 - Math.pow(1 - k, 3);

      particles.forEach((p) => {
        const dx = p.x - W / 2;
        const dy = p.y - H / 2;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const x = p.x + (dx / d) * e * (130 + d);
        const y = p.y + (dy / d) * e * (90 + d * 0.6) + e * e * 50;
        ctx.globalAlpha = Math.max(0, 1 - e);
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(x, y, p.r * (1 - e * 0.4), 0, 6.283);
        ctx.fill();
      });

      if (t < 1100) {
        rafId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, W, H);
      }
    }

    rafId = requestAnimationFrame(frame);

    cleanupRef.current = () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerLit);
      clearTimeout(timerHaptic);
      clearTimeout(timerBody);
      wordTimers.forEach(clearTimeout);
    };
  }, [words]);

  useEffect(() => {
    if (!autoPlay) return;

    const timer = setTimeout(() => {
      triggerReveal();
    }, 120);

    return () => {
      clearTimeout(timer);
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
    };
  }, [autoPlay, triggerReveal]);

  return (
    <div ref={containerRef} className={`relative w-full overflow-hidden rounded-[22px] ${className}`}>
      {/* Root Glow Panel */}
      <div
        className={`w-full bg-[#231A00] border-2 border-[#FFC857] rounded-[22px] p-6 transition-all duration-700 relative z-10 ${
          isLit ? "panel-lit" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div
            className={`text-[11px] font-bold tracking-[0.14em] text-[#FFC857] uppercase transition-opacity duration-500 ${
              isLit ? "opacity-100" : "opacity-0"
            }`}
          >
            {tag}
          </div>

          {revealed && (
            <button
              type="button"
              onClick={triggerReveal}
              aria-label="Replay root unearth animation"
              className="text-[11px] font-semibold text-[#FFC857]/75 hover:text-[#FFC857] flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Replay</span>
            </button>
          )}
        </div>

        <h2 className="font-editorial text-[23px] font-bold text-[#EAF1EC] leading-[1.2] tracking-tight mb-3">
          {words.map((w, idx) => (
            <span
              key={`${idx}-${w}`}
              className={`unearth-word ${activeWords.includes(idx) ? "on" : ""}`}
            >
              {w}
            </span>
          ))}
        </h2>

        <p
          className={`text-[14px] leading-relaxed text-[#F3E7C4] transition-opacity duration-500 ${
            showBody ? "opacity-100" : "opacity-0"
          }`}
        >
          {body}
        </p>

        {citations && citations.length > 0 && showBody && (
          <div className="flex flex-wrap items-center gap-1.5 mt-4 pt-3 border-t border-[#FFC857]/20 animate-fade-in">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFC857]/80 mr-1">
              Cited evidence:
            </span>
            {citations.map((cit) => (
              <button
                key={cit.id}
                type="button"
                onClick={cit.onClick}
                className="px-2 py-0.5 rounded-full bg-[#0E1411]/70 border border-[#FFC857]/40 hover:border-[#FFC857] text-[11px] font-bold text-[#FFC857] transition-colors"
              >
                {cit.label || cit.id}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Dispersing Soil Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none z-20 ${revealed ? "hidden" : "block"}`}
      />
    </div>
  );
}
