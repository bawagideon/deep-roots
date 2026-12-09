"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Deep Roots route error:", error);
  }, [error]);

  return (
    <div className="flex flex-col min-h-screen items-center justify-center p-6 text-center bg-[#0E1411] text-[#EAF1EC]">
      <div className="w-full max-w-sm p-6 rounded-[22px] bg-[#151D18] border border-[#2A372F] shadow-2xl space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#291B1B] border border-[#FF6B6B]/40 flex items-center justify-center text-[#FF9B7A] mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <div>
          <h1 className="text-[20px] font-extrabold text-[#EAF1EC] tracking-tight mb-1.5">
            Something interrupted this screen
          </h1>
          <p className="text-[13px] text-[#9AAAA0] leading-relaxed">
            Your saved discoveries on this device remain safe. Retry below or return home.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full h-12 rounded-btn bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] font-bold text-[14px] flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Try again</span>
          </button>

          <Link
            href="/"
            className="w-full h-11 rounded-btn bg-[#1D2822] hover:bg-[#2A372F] border border-[#2A372F] text-[#EAF1EC] font-semibold text-[13px] flex items-center justify-center gap-2 transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Return Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
