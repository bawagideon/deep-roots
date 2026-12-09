"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0E1411] text-[#EAF1EC] flex items-center justify-center p-6">
        <div className="w-full max-w-sm p-6 rounded-[22px] bg-[#151D18] border border-[#2A372F] text-center space-y-4">
          <h1 className="text-[20px] font-extrabold text-[#EAF1EC]">
            Deep Roots hit an unexpected error
          </h1>
          <p className="text-[13px] text-[#9AAAA0] leading-relaxed">
            {error?.message || "A temporary rendering issue occurred."}
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => reset()}
              className="w-full h-12 rounded-[16px] bg-[#FFC857] text-[#0E1411] font-bold text-[14px]"
            >
              Try again
            </button>
            <a
              href="/welcome"
              className="w-full h-11 rounded-[16px] bg-[#1D2822] border border-[#2A372F] text-[#EAF1EC] font-semibold text-[13px] flex items-center justify-center"
            >
              Open Welcome
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
