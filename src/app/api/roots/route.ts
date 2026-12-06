import { NextRequest, NextResponse } from "next/server";
import { getServerUser, supabaseAdmin } from "@/lib/supabase/server";
import { StoredRoot, GraphEdge, Lens } from "@/types/roots";
import { RootsCardSchema, validateRootsCardIntegrity } from "@/lib/schema";
import { persistRootGraphToSupabase, persistEdgesToSupabase } from "@/lib/persistence/roots-db";

export const dynamic = "force-dynamic";

/**
 * GET /api/roots
 * Fetches all saved roots and graph edges belonging to the authenticated user.
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser(req);

  if (!user || user.isAnonymous) {
    return NextResponse.json({
      roots: [],
      edges: [],
      authenticated: false,
    });
  }

  try {
    // 1. Fetch user roots
    const { data: dbRoots, error: rootsError } = await supabaseAdmin
      .from("roots")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (rootsError) {
      console.error("Failed to fetch roots from Supabase:", rootsError.message);
      return NextResponse.json(
        { error: "Failed to fetch user discoveries", code: "DATABASE_ERROR" },
        { status: 500 }
      );
    }

    // 2. Fetch user edges
    const { data: dbEdges, error: edgesError } = await supabaseAdmin
      .from("edges")
      .select("*")
      .eq("user_id", user.id);

    if (edgesError) {
      console.warn("Failed to fetch edges from Supabase:", edgesError.message);
    }

    // Format roots
    const roots: StoredRoot[] = (dbRoots || []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      parentId: r.parent_id,
      depth: r.depth || 0,
      inputKind: r.input_kind,
      inputText: r.input_text || undefined,
      imagePath: r.image_url || undefined,
      title: r.title,
      card: r.card,
      lenses: (r.card?.lenses as Lens[]) || [],
      visual: r.visual || undefined,
      createdAt: r.created_at,
      syncState: "synced",
      lastSyncedAt: r.created_at,
    }));

    // Format edges
    const edges: GraphEdge[] = (dbEdges || []).map((e) => ({
      id: e.id,
      fromRoot: e.from_root,
      toRoot: e.to_root,
      type: e.type,
      why: e.why,
      limits: e.limits || undefined,
      createdBy: e.created_by || "ai",
      createdAt: e.created_at,
    }));

    return NextResponse.json({
      roots,
      edges,
      authenticated: true,
      count: roots.length,
    });
  } catch (err: any) {
    console.error("Error in GET /api/roots:", err);
    return NextResponse.json(
      { error: "Internal server error fetching roots", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/roots
 * Persists a new or updated root, its claims, claim sources, and graph edges to Supabase.
 * Enforces ownership invariants, atomic dependent writes, and idempotent retries.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser(req);

  if (!user || user.isAnonymous) {
    return NextResponse.json(
      { error: "Authentication required to persist discoveries to cloud.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json(
        { error: "Invalid payload: missing request body.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    const edges: GraphEdge[] = Array.isArray(body.edges) ? body.edges : [];

    // Support edge-only cloud sync when root was already persisted directly by /api/scan
    if (!body.root && edges.length > 0) {
      const edgesRes = await persistEdgesToSupabase(user.id, edges);
      if (!edgesRes.ok) {
        return NextResponse.json(
          { error: edgesRes.error, code: "PERSISTENCE_FAILED", persistedInCloud: false },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        persistedInCloud: true,
      });
    }

    if (!body.root) {
      return NextResponse.json(
        { error: "Invalid payload: missing root object.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    const root: StoredRoot = body.root;

    // Basic structural checks
    if (!root.id || typeof root.id !== "string" || !root.title || !root.card) {
      return NextResponse.json(
        { error: "Invalid root payload. Missing required fields.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    // 1. Validate Card Schema & Cross-reference Integrity
    const parsedCard = RootsCardSchema.safeParse(root.card);
    if (!parsedCard.success) {
      return NextResponse.json(
        {
          error: "Invalid card schema format",
          code: "VALIDATION_FAILED",
          details: parsedCard.error.flatten(),
        },
        { status: 400 }
      );
    }

    const integrity = validateRootsCardIntegrity(parsedCard.data);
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

    // 2. Authoritative Ownership, Parent Verification & Atomic Graph Persistence
    const result = await persistRootGraphToSupabase({
      userId: user.id,
      root: { ...root, card: parsedCard.data },
      edges,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error || "Failed to persist root discovery to cloud",
          code: result.code || "PERSISTENCE_FAILED",
          persistedInCloud: false,
        },
        { status: result.status || 500 }
      );
    }

    // Only return persistedInCloud: true when all writes succeeded
    return NextResponse.json({
      success: true,
      rootId: root.id,
      persistedInCloud: true,
    });
  } catch (err: any) {
    console.error("Error in POST /api/roots:", err);
    return NextResponse.json(
      { error: "Internal server error saving root", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
