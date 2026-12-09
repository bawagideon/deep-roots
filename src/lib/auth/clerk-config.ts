/**
 * Pure runtime validator for Clerk publishable keys.
 * Prevents @clerk/nextjs from crashing Next.js SSR / client hydration with
 * "Missing publishableKey" when deployed before Vercel env vars are configured.
 */
export function isValidClerkPublishableKey(key?: string | null): boolean {
  if (!key || typeof key !== "string") return false;
  const trimmed = key.trim();
  if (!trimmed.startsWith("pk_test_") && !trimmed.startsWith("pk_live_")) {
    return false;
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.includes("placeholder") ||
    lower.includes("mock") ||
    lower.includes("your_") ||
    lower.includes("example")
  ) {
    return false;
  }

  const encoded = trimmed.replace(/^pk_(test|live)_/, "");
  if (encoded.length < 10) return false;

  try {
    const normalizedB64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const decoded =
      typeof Buffer !== "undefined"
        ? Buffer.from(normalizedB64, "base64").toString("utf8")
        : atob(normalizedB64);

    // Clerk publishable keys base64-encode "<instance-domain>$"
    return decoded.endsWith("$") && decoded.includes(".");
  } catch {
    return false;
  }
}

export function getValidClerkPublishableKey(): string | null {
  const candidate =
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    process.env.CLERK_PUBLISHABLE_KEY ||
    null;
  return isValidClerkPublishableKey(candidate) ? candidate!.trim() : null;
}
