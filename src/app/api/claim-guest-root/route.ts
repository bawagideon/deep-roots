import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/supabase/server";
import { RootsCardSchema, validateRootsCardIntegrity } from "@/lib/schema";
import { StoredRoot, Lens } from "@/types/roots";
import { persistRootGraphToSupabase } from "@/lib/persistence/roots-db";

export const dynamic = "force-dynamic";

/**
 * POST /api/claim-guest-root
 * Claims a guest discovery card after user registration/sign-in.
 * Strictly verifies authentication, validates the card schema, and persists
 * the discovery into the user's private Supabase Tree under their verified user_id.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser(req);

  if (!user || user.isAnonymous) {
    return NextResponse.json(
      { error: "Authentication required to claim guest discovery.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const { card, visual, title, inputKind, inputText, imagePath } = body;

    if (!card) {
      return NextResponse.json(
        { error: "Missing required discovery card in request body.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    // 1. Validate Schema
    const parseResult = RootsCardSchema.safeParse(card);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: "Invalid card schema format",
          code: "VALIDATION_FAILED",
          details: parseResult.error.flatten(),
        },
        { status: 400 }
      );
    }

    const validatedCard = parseResult.data;

    // 2. Cross-reference integrity check
    const integrity = validateRootsCardIntegrity(validatedCard);
    if (!integrity.isValid) {
      return NextResponse.json(
        {
          error: "Card integrity check failed",
          code: "INTEGRITY_FAILED",
          details: integrity.errors,
        },
        { status: 400 }
      );
    }

    // 3. Construct Stored Root (never allow caller to supply arbitrary existing root IDs)
    const isSafeGuestId =
      typeof body.id === "string" && /^guest_[a-zA-Z0-9_-]{4,64}$/.test(body.id);
    const rootId = isSafeGuestId
      ? body.id
      : `root_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const rootTitle = title || validatedCard.title;
    const createdAt = new Date().toISOString();

    const storedRoot: StoredRoot = {
      id: rootId,
      userId: user.id,
      depth: 0,
      inputKind: inputKind || validatedCard.inputKind || "text",
      inputText: inputText || undefined,
      imagePath: imagePath || undefined,
      title: rootTitle,
      card: validatedCard,
      lenses: (validatedCard.lenses as Lens[]) || [],
      visual: visual || undefined,
      createdAt,
    };

    // 4. Atomically persist profile, root, claims, and sources
    const persistRes = await persistRootGraphToSupabase({
      userId: user.id,
      root: storedRoot,
    });

    if (!persistRes.ok) {
      return NextResponse.json(
        {
          error: persistRes.error || "Failed to persist claimed root to cloud database.",
          code: persistRes.code || "PERSISTENCE_FAILED",
          persistedInCloud: false,
        },
        { status: persistRes.status || 500 }
      );
    }

    return NextResponse.json({
      success: true,
      persistedInCloud: true,
      message: "Guest root successfully claimed and planted into your Tree.",
      root: { ...storedRoot, syncState: "synced", lastSyncedAt: createdAt },
    });
  } catch (err: any) {
    console.error("Error claiming guest root:", err);
    return NextResponse.json(
      { error: "Internal server error claiming root", details: err.message },
      { status: 500 }
    );
  }
}
