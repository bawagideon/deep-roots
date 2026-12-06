import { NextRequest, NextResponse } from "next/server";
import { verifyClaimsPass2 } from "@/lib/ai/evidence";
import { getClientIdentifier, checkAndIncrementQuota, refundQuota } from "@/lib/security/quota";
import { getEntitlements } from "@/lib/security/entitlements";
import { Claim } from "@/types/roots";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let reservedClientId: string | null = null;

  try {
    // 1. Enforce payload size cap (64 KB)
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > 65536) {
      return NextResponse.json(
        { error: "Evidence request payload exceeds 64 KB limit.", code: "PAYLOAD_TOO_LARGE" },
        { status: 413 }
      );
    }

    const body = await req.json().catch(() => null);
    const claims = body?.claims;

    if (!claims || !Array.isArray(claims)) {
      return NextResponse.json(
        { error: "Missing or invalid claims array", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    if (claims.length === 0) {
      return NextResponse.json({ claims: [] });
    }

    if (claims.length > 8) {
      return NextResponse.json(
        { error: "Maximum 8 claims may be verified per request.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    for (const c of claims) {
      if (!c || typeof c.id !== "string" || typeof c.text !== "string" || c.text.length > 250) {
        return NextResponse.json(
          { error: "Invalid claim entry or claim text exceeds 250 characters.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }
    }

    // 2. Identity, Entitlement & Atomic Quota Enforcement
    const { clientId, userId } = await getClientIdentifier(req);
    const entitlements = await getEntitlements(userId);
    const quota = await checkAndIncrementQuota(clientId, userId, "evidence");

    if (quota.isKillSwitch) {
      return NextResponse.json(
        { error: "Evidence verification is temporarily paused for maintenance.", code: "PROVIDER_UNAVAILABLE" },
        { status: 503 }
      );
    }

    if (!quota.allowed) {
      const isUnavailable =
        quota.error === "QUOTA_SERVICE_UNAVAILABLE" ||
        quota.error === "DATABASE_CONNECTION_ERROR";
      return NextResponse.json(
        {
          error: isUnavailable
            ? "Quota verification service is temporarily unavailable."
            : "Daily evidence verification limit reached.",
          code: isUnavailable ? "QUOTA_SERVICE_UNAVAILABLE" : "QUOTA_EXCEEDED",
          quota,
        },
        { status: isUnavailable ? 503 : 429 }
      );
    }

    reservedClientId = clientId;

    // 3. Respect Free vs Pro Evidence Depth (Free verifies primary claims; Pro verifies all)
    const maxClaimsToVerify = entitlements.allClaimsEvidence ? claims.length : Math.min(3, claims.length);
    const targetClaims: Claim[] = claims.slice(0, maxClaimsToVerify);
    const remainingClaims: Claim[] = claims.slice(maxClaimsToVerify);

    const verifiedTarget = await verifyClaimsPass2(targetClaims);
    return NextResponse.json({
      claims: [...verifiedTarget, ...remainingClaims],
      quota,
    });
  } catch (error: any) {
    console.error("Evidence API error:", error);
    if (reservedClientId) {
      try {
        await refundQuota(reservedClientId, "evidence");
      } catch {}
    }
    return NextResponse.json(
      { error: "Failed to verify claims", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
