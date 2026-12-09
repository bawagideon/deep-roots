import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { BottomTabBar } from "@/components/navigation/BottomTabBar";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { ClerkAvailabilityProvider } from "@/components/auth/ClerkAvailabilityContext";
import { getValidClerkPublishableKey } from "@/lib/auth/clerk-config";

export const metadata: Metadata = {
  title: "Deep Roots — Everything has roots",
  description: "Snap, paste, or type anything. See what it's made of, where it came from, and what it connects to.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Deep Roots",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0E1411",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const publishableKey = getValidClerkPublishableKey();

  const shell = (
    <html lang="en" className="dark">
      <body className="min-h-screen ambient-backdrop text-[#EAF1EC] antialiased selection:bg-[#FFC857] selection:text-[#0E1411]">
        <ClerkAvailabilityProvider available={Boolean(publishableKey)}>
          <main className="mx-auto flex min-h-screen max-w-[440px] flex-col relative shadow-2xl bg-[#0E1411] border-x border-[#1A231E]">
            {children}
            <BottomTabBar />
            <ServiceWorkerRegister />
          </main>
        </ClerkAvailabilityProvider>
      </body>
    </html>
  );

  if (!publishableKey) {
    return shell;
  }

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      afterSignOutUrl="/welcome"
      appearance={{
        variables: {
          colorPrimary: "#FFC857",
          colorBackground: "#0E1411",
          colorText: "#EAF1EC",
          colorTextSecondary: "#9AAAA0",
          colorInputBackground: "#151D18",
          colorInputText: "#EAF1EC",
        },
      }}
    >
      {shell}
    </ClerkProvider>
  );
}
