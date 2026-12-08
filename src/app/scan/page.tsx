"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { X, Image as ImageIcon, Sparkles, AlertCircle } from "lucide-react";
import { getUserStats } from "@/lib/storage/store";
import { DailyLimitSheet } from "@/components/paywall/DailyLimitSheet";
import { PaywallModal } from "@/components/paywall/PaywallModal";
import {
  RealtimeCameraScanner,
  RealtimeCameraScannerHandle,
} from "@/components/scan/RealtimeCameraScanner";

export default function ScanPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<RealtimeCameraScannerHandle>(null);
  const [tab, setTab] = useState<"photo" | "type" | "link">("photo");
  const [isCameraStreaming, setIsCameraStreaming] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLimitSheet, setShowLimitSheet] = useState(false);
  const [showPaywallModal, setShowPaywallModal] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("mode");
    const q = params.get("q");
    if (mode === "type" || mode === "link" || mode === "photo") {
      setTab(mode);
    }
    if (q) {
      setTextInput(q);
      if (!mode) setTab("type");
    }
  }, []);

  const stats = getUserStats();
  const scansRemaining = Math.max(0, stats.scansLimit - stats.scansToday);

  // Quick curiosity trigger chips
  const hintChips = [
    "Why are chip bags mostly air?",
    "Sourdough fermentation",
    "Roman concrete",
    "Barcode check digits",
    "Post-it micro-adhesive",
  ];

  const handleSelectHint = (hint: string) => {
    setTextInput(hint);
    setTab("type");
  };

  // Image resizing to 1280px & EXIF stripping via HTML Canvas
  const processImageFile = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1280;
          let width = img.width;
          let height = img.height;

          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.82);
          resolve(compressedDataUrl);
        };
        img.onerror = reject;
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const submitPhotoPayload = (base64: string, detectedHint?: string) => {
    const scanId = `scan-${Date.now()}`;
    sessionStorage.setItem(
      `deeproots_pending_${scanId}`,
      JSON.stringify({
        inputKind: "photo",
        imageBase64: base64,
        mimeType: "image/jpeg",
        ...(detectedHint ? { inputText: detectedHint } : {}),
      })
    );
    router.push(`/scan/${scanId}`);
  };

  const handleCameraCapture = (dataUrl: string, detectedHint?: string) => {
    if (scansRemaining <= 0) {
      setShowLimitSheet(true);
      return;
    }
    setIsProcessing(true);
    setError(null);
    submitPhotoPayload(dataUrl, detectedHint);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (scansRemaining <= 0) {
      setShowLimitSheet(true);
      return;
    }

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }

    try {
      setIsProcessing(true);
      setError(null);
      const base64 = await processImageFile(file);
      submitPhotoPayload(base64);
    } catch (err: any) {
      setError("Failed to process image. Please try again.");
      setIsProcessing(false);
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;

    if (scansRemaining <= 0) {
      setShowLimitSheet(true);
      return;
    }

    const scanId = `scan-${Date.now()}`;
    sessionStorage.setItem(
      `deeproots_pending_${scanId}`,
      JSON.stringify({
        inputKind: textInput.includes("?") ? "question" : "text",
        inputText: textInput.trim(),
      })
    );

    router.push(`/scan/${scanId}`);
  };

  const handleLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;

    if (scansRemaining <= 0) {
      setShowLimitSheet(true);
      return;
    }

    const scanId = `scan-${Date.now()}`;
    sessionStorage.setItem(
      `deeproots_pending_${scanId}`,
      JSON.stringify({
        inputKind: "link",
        inputText: urlInput.trim(),
      })
    );

    router.push(`/scan/${scanId}`);
  };

  return (
    <div className="flex flex-col min-h-screen px-6 pt-6 pb-8 justify-between bg-[#0E1411]">
      {/* Top Bar */}
      <div>
        <div className="flex items-center justify-between mb-5">
          <button
            onClick={() => router.back()}
            className="w-10 h-10 rounded-full bg-[#151D18] border border-[#2A372F] flex items-center justify-center text-[#EAF1EC] hover:bg-[#1D2822] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <h1 className="text-[18px] font-bold text-[#EAF1EC] tracking-tight">
            Scan
          </h1>

          <button
            type="button"
            onClick={() => {
              if (scansRemaining <= 0) setShowLimitSheet(true);
            }}
            className={`px-3 py-1 rounded-full border text-[12px] font-semibold transition-colors ${
              scansRemaining <= 0
                ? "bg-red-950/40 border-red-500/40 text-red-300 cursor-pointer"
                : "bg-[#151D18] border-[#2A372F] text-[#9AAAA0]"
            }`}
          >
            {scansRemaining} of {stats.scansLimit} left
          </button>
        </div>

        {/* Segmented Mode Control */}
        <div className="grid grid-cols-3 p-1 bg-[#151D18] border border-[#2A372F] rounded-[16px] mb-6">
          <button
            type="button"
            onClick={() => setTab("photo")}
            className={`h-10 rounded-[12px] text-[14px] font-bold transition-all ${
              tab === "photo"
                ? "bg-[#FFC857] text-[#0E1411] shadow-sm"
                : "text-[#9AAAA0] hover:text-[#EAF1EC]"
            }`}
          >
            Photo
          </button>
          <button
            type="button"
            onClick={() => setTab("type")}
            className={`h-10 rounded-[12px] text-[14px] font-bold transition-all ${
              tab === "type"
                ? "bg-[#FFC857] text-[#0E1411] shadow-sm"
                : "text-[#9AAAA0] hover:text-[#EAF1EC]"
            }`}
          >
            Type
          </button>
          <button
            type="button"
            onClick={() => setTab("link")}
            className={`h-10 rounded-[12px] text-[14px] font-bold transition-all ${
              tab === "link"
                ? "bg-[#FFC857] text-[#0E1411] shadow-sm"
                : "text-[#9AAAA0] hover:text-[#EAF1EC]"
            }`}
          >
            Link
          </button>
        </div>

        {error && (
          <div className="p-3 mb-4 rounded-xl bg-red-950/40 border border-red-500/30 text-red-200 text-[13px] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* PHOTO VIEW */}
        {tab === "photo" && (
          <div className="flex flex-col items-center">
            <RealtimeCameraScanner
              ref={cameraRef}
              onCaptureFrame={handleCameraCapture}
              onFallbackUploadClick={() => fileInputRef.current?.click()}
              onStreamStateChange={setIsCameraStreaming}
              disabled={isProcessing}
            />

            {/* Hidden file input for photo library / native fallback */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Quick Hint Chips */}
            <div className="w-full flex flex-wrap gap-2 mt-5">
              {hintChips.map((hint) => (
                <button
                  key={hint}
                  type="button"
                  onClick={() => handleSelectHint(hint)}
                  className="px-3.5 py-1.5 rounded-full bg-[#151D18] border border-[#2A372F] text-[13px] text-[#9AAAA0] hover:text-[#EAF1EC] hover:border-[#FFC857]/40 transition-colors"
                >
                  {hint}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TYPE VIEW */}
        {tab === "type" && (
          <form onSubmit={handleTextSubmit} className="flex flex-col gap-4">
            <div className="bg-[#151D18] border border-[#2A372F] rounded-card p-4">
              <label className="text-[12px] font-bold text-[#FFC857] uppercase tracking-wider block mb-2">
                What do you want to decompose?
              </label>
              <textarea
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="e.g. Sourdough bread, 'A rolling stone gathers no moss', Elevator buttons, Inflation..."
                rows={5}
                className="w-full bg-transparent text-[#EAF1EC] text-[16px] placeholder-[#9AAAA0]/50 outline-none resize-none leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {hintChips.map((hint) => (
                <button
                  key={hint}
                  type="button"
                  onClick={() => setTextInput(hint)}
                  className="px-3 py-1 rounded-full bg-[#151D18] border border-[#2A372F] text-[12px] text-[#9AAAA0] hover:text-[#EAF1EC] transition-colors"
                >
                  {hint}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={!textInput.trim() || isProcessing}
              className="w-full h-14 bg-[#FFC857] hover:bg-[#E5B040] disabled:opacity-40 text-[#0E1411] font-bold text-[16px] rounded-btn flex items-center justify-center transition-all mt-2"
            >
              Decompose
            </button>
          </form>
        )}

        {/* LINK VIEW */}
        {tab === "link" && (
          <form onSubmit={handleLinkSubmit} className="flex flex-col gap-4">
            <div className="bg-[#151D18] border border-[#2A372F] rounded-card p-4">
              <label className="text-[12px] font-bold text-[#FFC857] uppercase tracking-wider block mb-2">
                Paste an article, concept or Wikipedia link
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://..."
                className="w-full bg-transparent text-[#EAF1EC] text-[15px] placeholder-[#9AAAA0]/50 outline-none leading-relaxed py-1"
              />
            </div>

            <p className="text-[12px] text-[#9AAAA0] px-1">
              Links are safely fetched server-side to extract core concepts without tracking cookies or ads.
            </p>

            <button
              type="submit"
              disabled={!urlInput.trim() || isProcessing}
              className="w-full h-14 bg-[#FFC857] hover:bg-[#E5B040] disabled:opacity-40 text-[#0E1411] font-bold text-[16px] rounded-btn flex items-center justify-center transition-all mt-2"
            >
              Inspect Link
            </button>
          </form>
        )}
      </div>

      {/* Bottom Photo Controls */}
      {tab === "photo" && (
        <div className="w-full pt-6 flex items-center justify-between px-4">
          {/* Gallery button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-13 h-13 p-3.5 rounded-[16px] bg-[#151D18] border border-[#2A372F] text-[#EAF1EC] hover:bg-[#1D2822] transition-colors"
          >
            <ImageIcon className="w-6 h-6 text-[#9AAAA0]" />
          </button>

          {/* Shutter Button */}
          <button
            type="button"
            aria-label={isCameraStreaming ? "Capture live object" : "Select image to scan"}
            disabled={isProcessing}
            onClick={() => {
              const captured = cameraRef.current?.captureFrame();
              if (captured) {
                handleCameraCapture(captured.dataUrl, captured.detectedHint);
              } else {
                fileInputRef.current?.click();
              }
            }}
            className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center p-1 active:scale-95 transition-transform disabled:opacity-50"
          >
            <div className="w-full h-full rounded-full bg-[#FFC857] shadow-[0_0_20px_rgba(255,200,87,0.4)]" />
          </button>

          {/* Switch to type / link button */}
          <button
            type="button"
            onClick={() => setTab("type")}
            className="w-13 h-13 p-3.5 rounded-[16px] bg-[#151D18] border border-[#2A372F] text-[#EAF1EC] hover:bg-[#1D2822] transition-colors"
          >
            <Sparkles className="w-6 h-6 text-[#9AAAA0]" />
          </button>
        </div>
      )}

      {/* Daily limit reached bottom sheet */}
      <DailyLimitSheet
        isOpen={showLimitSheet}
        onClose={() => setShowLimitSheet(false)}
        limitCount={stats.scansLimit}
        onSeePro={() => {
          setShowLimitSheet(false);
          setShowPaywallModal(true);
        }}
      />

      {/* Pro Paywall Modal */}
      <PaywallModal
        isOpen={showPaywallModal}
        onClose={() => setShowPaywallModal(false)}
      />
    </div>
  );
}
