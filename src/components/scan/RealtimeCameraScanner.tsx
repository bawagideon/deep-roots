"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Camera,
  RefreshCw,
  Scan,
  CheckCircle2,
  Pause,
  Play,
  Image as ImageIcon,
} from "lucide-react";
import {
  DetectedRegion,
  RawDetection,
  RealtimeObjectTracker,
  detectSalientObjectsFromImageData,
} from "@/lib/vision/realtime-detector";
import { Haptics } from "@/lib/motion/haptics";

export interface RealtimeCameraScannerHandle {
  captureFrame: () => { dataUrl: string; detectedHint?: string; regionLabel?: string } | null;
  isStreaming: () => boolean;
}

interface RealtimeCameraScannerProps {
  onCaptureFrame: (dataUrl: string, detectedHint?: string) => void;
  onFallbackUploadClick: () => void;
  onStreamStateChange?: (streaming: boolean) => void;
  disabled?: boolean;
}

export const RealtimeCameraScanner = forwardRef<
  RealtimeCameraScannerHandle,
  RealtimeCameraScannerProps
>(function RealtimeCameraScanner(
  { onCaptureFrame, onFallbackUploadClick, onStreamStateChange, disabled = false },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<RealtimeObjectTracker>(new RealtimeObjectTracker());
  const barcodeDetectorRef = useRef<any>(null);
  const wasLockedRef = useRef<boolean>(false);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraStatus, setCameraStatus] = useState<
    "initializing" | "active" | "paused" | "unavailable" | "denied"
  >("initializing");
  const [regions, setRegions] = useState<DetectedRegion[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    onStreamStateChange?.(false);
  }, [onStreamStateChange]);

  const startCameraStream = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("unavailable");
      onStreamStateChange?.(false);
      return;
    }

    stopCameraStream();
    setCameraStatus("initializing");
    trackerRef.current.reset();
    wasLockedRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 1600 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraStatus("active");
      onStreamStateChange?.(true);
    } catch (err: any) {
      const name = String(err?.name || "");
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraStatus("denied");
      } else {
        setCameraStatus("unavailable");
      }
      onStreamStateChange?.(false);
    }
  }, [facingMode, onStreamStateChange, stopCameraStream]);

  // Initialize optional native BarcodeDetector if supported by browser
  useEffect(() => {
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      try {
        const DetectorCtor = (window as any).BarcodeDetector;
        barcodeDetectorRef.current = new DetectorCtor({
          formats: ["qr_code", "ean_13", "ean_8", "upc_a", "upc_e", "code_128"],
        });
      } catch {
        barcodeDetectorRef.current = null;
      }
    }
  }, []);

  // Start stream on mount & clean up on unmount or visibility change
  useEffect(() => {
    startCameraStream();

    const handleVisibility = () => {
      if (document.hidden) {
        stopCameraStream();
        setCameraStatus((prev) => (prev === "active" ? "paused" : prev));
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      stopCameraStream();
    };
  }, [startCameraStream, stopCameraStream]);

  // Realtime ~11 FPS object detection loop
  useEffect(() => {
    if (cameraStatus !== "active" || disabled) {
      return;
    }

    let cancelled = false;
    let tickCount = 0;

    if (!workCanvasRef.current && typeof document !== "undefined") {
      workCanvasRef.current = document.createElement("canvas");
      workCanvasRef.current.width = 160;
      workCanvasRef.current.height = 200;
    }

    const runDetectionTick = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = workCanvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) {
        return;
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rawDetections: RawDetection[] = detectSalientObjectsFromImageData(
        imgData.data,
        canvas.width,
        canvas.height
      );

      // Run native BarcodeDetector every 3rd tick (~3-4x/sec) when supported
      tickCount++;
      if (barcodeDetectorRef.current && tickCount % 3 === 0) {
        try {
          const codes = await barcodeDetectorRef.current.detect(video);
          if (!cancelled && Array.isArray(codes) && codes.length > 0) {
            const vw = video.videoWidth || 1;
            const vh = video.videoHeight || 1;
            for (const code of codes.slice(0, 2)) {
              const box = code.boundingBox;
              if (box) {
                rawDetections.unshift({
                  x: Math.max(0.02, box.x / vw),
                  y: Math.max(0.02, box.y / vh),
                  width: Math.min(0.95, box.width / vw),
                  height: Math.min(0.95, box.height / vh),
                  confidence: 0.98,
                  kind: "barcode",
                  rawValue: code.rawValue,
                  label: code.rawValue
                    ? `Code: ${String(code.rawValue).slice(0, 22)}`
                    : "Barcode / QR",
                });
              }
            }
          }
        } catch {}
      }

      if (cancelled) return;

      const tracked = trackerRef.current.update(rawDetections);
      setRegions(tracked);

      const hasLocked = tracked.some((t) => t.isLocked);
      if (hasLocked && !wasLockedRef.current) {
        wasLockedRef.current = true;
        Haptics.tick();
      } else if (!hasLocked) {
        wasLockedRef.current = false;
      }
    };

    const interval = setInterval(runDetectionTick, 90);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [cameraStatus, disabled]);

  const captureFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || cameraStatus !== "active" || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }

    const maxDim = 1280;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const captureCanvas = document.createElement("canvas");
    captureCanvas.width = width;
    captureCanvas.height = height;
    const ctx = captureCanvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = captureCanvas.toDataURL("image/jpeg", 0.85);

    const activeRegion =
      regions.find((r) => r.id === selectedRegionId) ||
      regions.find((r) => r.isLocked) ||
      regions[0];

    const detectedHint = activeRegion?.rawValue
      ? `Detected code/barcode value: ${activeRegion.rawValue}`
      : activeRegion
      ? `Focused ${activeRegion.label.toLowerCase()} in viewfinder center (${Math.round(
          activeRegion.confidence * 100
        )}% contrast salience)`
      : undefined;

    Haptics.tick();
    return { dataUrl, detectedHint, regionLabel: activeRegion?.label };
  }, [cameraStatus, regions, selectedRegionId]);

  useImperativeHandle(
    ref,
    () => ({
      captureFrame,
      isStreaming: () => cameraStatus === "active",
    }),
    [captureFrame, cameraStatus]
  );

  const focusedRegion =
    regions.find((r) => r.id === selectedRegionId) ||
    regions.find((r) => r.isLocked) ||
    regions[0] ||
    null;

  return (
    <div className="relative w-full aspect-[4/5] rounded-[24px] bg-[#151D18] border-2 border-[#2A372F] overflow-hidden shadow-inner">
      {/* Live Camera Video */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          cameraStatus === "active" ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Realtime Bounding Box Overlays */}
      {cameraStatus === "active" && (
        <div className="absolute inset-0 pointer-events-none">
          {/* Top Status Pill + Controls */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-auto z-20">
            <div className="px-3 py-1 rounded-full bg-[#0E1411]/85 backdrop-blur-md border border-[#2A372F] flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  focusedRegion?.isLocked
                    ? "bg-[#9BE564] shadow-[0_0_8px_#9BE564]"
                    : "bg-[#FFC857] animate-pulse"
                }`}
              />
              <span className="text-[11px] font-bold text-[#EAF1EC] tracking-tight">
                {focusedRegion?.isLocked
                  ? focusedRegion.kind === "barcode"
                    ? focusedRegion.label
                    : "Subject locked · Tap shutter"
                  : regions.length > 0
                  ? "Tracking object..."
                  : "Live detection · Point at an object"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === "environment" ? "user" : "environment"))}
                aria-label="Flip camera"
                className="w-8 h-8 rounded-full bg-[#0E1411]/85 backdrop-blur-md border border-[#2A372F] flex items-center justify-center text-[#EAF1EC] hover:border-[#FFC857]/60 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setCameraStatus("paused");
                }}
                aria-label="Pause live camera"
                className="w-8 h-8 rounded-full bg-[#0E1411]/85 backdrop-blur-md border border-[#2A372F] flex items-center justify-center text-[#EAF1EC] hover:border-[#FFC857]/60 transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Live Optical Scanline Sweep */}
          <div className="absolute inset-x-4 top-12 bottom-12 overflow-hidden pointer-events-none">
            <div className="w-full h-full scanline-sweep">
              <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-[#FFC857]/80 to-transparent shadow-[0_0_12px_rgba(255,200,87,0.6)]" />
            </div>
          </div>

          {/* Interactive Tracked Bounding Boxes */}
          {regions.map((reg) => {
            const isActive =
              selectedRegionId === reg.id || (!selectedRegionId && focusedRegion?.id === reg.id);
            const borderColor = reg.isLocked ? "#9BE564" : "#FFC857";

            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => {
                  setSelectedRegionId(reg.id);
                  Haptics.tick();
                }}
                style={{
                  left: `${reg.x * 100}%`,
                  top: `${reg.y * 100}%`,
                  width: `${reg.width * 100}%`,
                  height: `${reg.height * 100}%`,
                }}
                aria-label={`Select ${reg.label}`}
                className="absolute pointer-events-auto transition-all duration-100 ease-out focus:outline-none"
              >
                {/* Reticle Corners */}
                <div
                  className="w-full h-full relative rounded-lg transition-all"
                  style={{
                    boxShadow: isActive ? `inset 0 0 0 1.5px ${borderColor}55` : "none",
                  }}
                >
                  <span
                    className="absolute top-0 left-0 w-4 h-4 border-t-[2.5px] border-l-[2.5px] rounded-tl-md"
                    style={{ borderColor }}
                  />
                  <span
                    className="absolute top-0 right-0 w-4 h-4 border-t-[2.5px] border-r-[2.5px] rounded-tr-md"
                    style={{ borderColor }}
                  />
                  <span
                    className="absolute bottom-0 left-0 w-4 h-4 border-b-[2.5px] border-l-[2.5px] rounded-bl-md"
                    style={{ borderColor }}
                  />
                  <span
                    className="absolute bottom-0 right-0 w-4 h-4 border-b-[2.5px] border-r-[2.5px] rounded-br-md"
                    style={{ borderColor }}
                  />
                </div>

                {/* Floating Region Tag */}
                <span
                  className="absolute -top-6 left-0 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shadow-sm"
                  style={{
                    backgroundColor: "#0E1411E6",
                    color: borderColor,
                    border: `1px solid ${borderColor}66`,
                  }}
                >
                  {reg.isLocked ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <Scan className="w-3 h-3" />
                  )}
                  <span>{reg.label}</span>
                </span>
              </button>
            );
          })}

          {/* Subtle center reticle when idle */}
          {regions.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-28 h-28 rounded-2xl border border-dashed border-[#FFC857]/35 flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-[#FFC857]/60" />
              </div>
            </div>
          )}

          {/* Quick-capture locked subject CTA pill or guidance micro-hint */}
          {focusedRegion?.isLocked ? (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  const cap = captureFrame();
                  if (cap) onCaptureFrame(cap.dataUrl, cap.detectedHint);
                }}
                className="px-4 py-1.5 rounded-full bg-[#FFC857] hover:bg-[#E5B040] text-[#0E1411] text-[12px] font-extrabold shadow-lg flex items-center gap-1.5 transition-transform active:scale-95"
              >
                <Camera className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>
                  {focusedRegion.kind === "barcode"
                    ? "Analyze detected code"
                    : "Scan locked object"}
                </span>
              </button>
            </div>
          ) : (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#0E1411]/80 backdrop-blur-sm border border-[#2A372F]/80 text-[10px] font-semibold text-[#9AAAA0] whitespace-nowrap">
              {regions.length > 0
                ? "Tap any box to target · Hold steady to lock"
                : "Frame any object, sign, or barcode"}
            </div>
          )}
        </div>
      )}

      {/* Fallback / Initializing / Paused Overlay */}
      {cameraStatus !== "active" && (
        <div
          onClick={() => {
            if (cameraStatus !== "initializing") onFallbackUploadClick();
          }}
          className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center cursor-pointer"
        >
          {/* Corner yellow brackets */}
          <div className="absolute top-4 left-4 w-6 h-6 border-t-2 border-l-2 border-[#FFC857]" />
          <div className="absolute top-4 right-4 w-6 h-6 border-t-2 border-r-2 border-[#FFC857]" />
          <div className="absolute bottom-4 left-4 w-6 h-6 border-b-2 border-l-2 border-[#FFC857]" />
          <div className="absolute bottom-4 right-4 w-6 h-6 border-b-2 border-r-2 border-[#FFC857]" />

          <div className="w-16 h-16 rounded-2xl bg-[#1D2822] border border-[#2A372F] flex items-center justify-center text-[#FFC857] mb-3">
            {cameraStatus === "initializing" ? (
              <Camera className="w-7 h-7 animate-pulse" />
            ) : (
              <ImageIcon className="w-7 h-7" />
            )}
          </div>

          <div className="px-4 py-1.5 rounded-full bg-[#1D2822] border border-[#2A372F] text-[13px] font-semibold text-[#EAF1EC] mb-2">
            {cameraStatus === "initializing"
              ? "Starting live camera..."
              : cameraStatus === "paused"
              ? "Live camera paused"
              : cameraStatus === "denied"
              ? "Camera access blocked"
              : "Point at anything or upload"}
          </div>

          <p className="text-[12px] text-[#9AAAA0] max-w-[230px] mb-4">
            {cameraStatus === "denied"
              ? "Grant camera permission for live object detection, or pick a photo from your library."
              : "Tap anywhere to choose an image, or resume live camera detection."}
          </p>

          <div
            className="flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onFallbackUploadClick}
              className="px-3.5 py-2 rounded-full bg-[#FFC857] text-[#0E1411] text-[12px] font-bold"
            >
              Choose photo
            </button>

            {(cameraStatus === "paused" || cameraStatus === "denied" || cameraStatus === "unavailable") && (
              <button
                type="button"
                onClick={startCameraStream}
                className="px-3.5 py-2 rounded-full bg-[#1D2822] border border-[#2A372F] text-[#EAF1EC] text-[12px] font-semibold flex items-center gap-1.5 hover:border-[#FFC857]/50"
              >
                <Play className="w-3 h-3" />
                <span>{cameraStatus === "paused" ? "Resume camera" : "Retry camera"}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
