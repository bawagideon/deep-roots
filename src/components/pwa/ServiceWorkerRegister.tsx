"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, PlusSquare, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function ServiceWorkerRegister() {
  const pathname = usePathname();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isDismissed, setIsDismissed] = useState(true);
  const [showIosSheet, setShowIosSheet] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as any).standalone);
    setIsStandalone(standalone);
    setIsDismissed(sessionStorage.getItem("deeproots_pwa_dismissed") === "true");

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios|opios/.test(ua);
    setIsIosSafari(isIos && isSafari && !standalone);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowIosSheet(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    let cleanupLoad: (() => void) | undefined;
    if ("serviceWorker" in navigator) {
      const registerSw = () => {
        navigator.serviceWorker
          .register("/sw.js")
          .then((registration) => {
            console.log("Deep Roots Service Worker active:", registration.scope);
          })
          .catch((error) => {
            console.warn("Service Worker registration failed:", error);
          });
      };

      if (document.readyState === "complete") {
        registerSw();
      } else {
        window.addEventListener("load", registerSw);
        cleanupLoad = () => window.removeEventListener("load", registerSw);
      }
    }

    return () => {
      cleanupLoad?.();
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const hideOnRoute =
    !pathname ||
    pathname === "/welcome" ||
    pathname === "/scan" ||
    pathname.startsWith("/scan/") ||
    pathname.startsWith("/sign-in") ||
    pathname.startsWith("/sign-up") ||
    pathname.startsWith("/r/");

  if (isStandalone || isDismissed || hideOnRoute || (!deferredPrompt && !isIosSafari)) {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
    setShowIosSheet(false);
    try {
      sessionStorage.setItem("deeproots_pwa_dismissed", "true");
    } catch {}
  };

  const handleAndroidInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } catch {}
  };

  return (
    <>
      <div className="fixed bottom-[98px] left-1/2 -translate-x-1/2 z-30 w-max max-w-[390px] animate-fade-in">
        <div className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full bg-[#151D18]/95 border border-[#FFC857]/45 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md">
          <button
            type="button"
            onClick={deferredPrompt ? handleAndroidInstall : () => setShowIosSheet(true)}
            className="flex items-center gap-2 text-[12px] font-bold text-[#EAF1EC] hover:text-[#FFC857] transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#FFC857]" />
            <span>{deferredPrompt ? "Install Deep Roots" : "Add to Home Screen"}</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install prompt"
            className="w-6 h-6 rounded-full hover:bg-[#1D2822] text-[#9AAAA0] hover:text-[#EAF1EC] flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showIosSheet && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-end justify-center p-4">
          <div className="w-full max-w-sm bg-[#151D18] border border-[#2A372F] rounded-[24px] p-5 space-y-4 animate-slideUp">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#EAF1EC]">
                Install Deep Roots on iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIosSheet(false)}
                aria-label="Close iOS install guide"
                className="w-8 h-8 rounded-full bg-[#1D2822] flex items-center justify-center text-[#9AAAA0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-[13px] text-[#9AAAA0]">
              <div className="flex items-center gap-3 p-3 rounded-[14px] bg-[#0E1411] border border-[#2A372F]">
                <Share className="w-5 h-5 text-[#FFC857] flex-shrink-0" />
                <span>
                  1. Tap the <strong className="text-[#EAF1EC]">Share</strong> button in Safari&apos;s toolbar.
                </span>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-[14px] bg-[#0E1411] border border-[#2A372F]">
                <PlusSquare className="w-5 h-5 text-[#9BE564] flex-shrink-0" />
                <span>
                  2. Scroll down and tap <strong className="text-[#EAF1EC]">&ldquo;Add to Home Screen&rdquo;</strong>.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIosSheet(false)}
              className="w-full h-11 rounded-btn bg-[#FFC857] text-[#0E1411] font-bold text-[14px]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
