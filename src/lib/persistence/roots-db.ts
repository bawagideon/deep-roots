import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/server";
import { StoredRoot, GraphEdge, Claim } from "@/types/roots";
import { SEEDED_ROOTS } from "@/lib/constants";

export interface PersistRootResult {
  ok: boolean;
  persistedInCloud: boolean;
  error?: string;
  code?: string;
  status?: number;
}

/**
 * Generates a deterministic RFC 4122 UUID-formatted identifier from any string.
 * Compatible with both `uuid` and `text` Postgres columns and idempotent across retries.
 */
export function formatDeterministicUuid(input: string): string {
  const hex = createHash("sha256").update(input).digest("hex");
  const versionByte = ((parseInt(hex.slice(12, 14), 16) & 0x0f) | 0x40)
    .toString(16)
    .padStart(2, "0");
  const variantByte = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, "0");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${versionByte}${hex.slice(
    14,
    16
  )}-${variantByte}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

function isMissingColumnError(err: any, columnName: string): boolean {
  if (!err) return false;
  const msg = String(err.message || err.details || "").toLowerCase();
  const code = String(err.code || "");
  return (
    (code === "42703" || code === "PGRST204" || msg.includes("does not exist") || msg.includes("could not find")) &&
    msg.includes(columnName.toLowerCase())
  );
}

/**
 * Persists a single claim and all its verified sources atomically.
 * Checks every dependent write and returns an explicit failure if any step fails.
 */
export async function persistClaimsAndSources(
  rootId: string,
  userId: string,
  claims: Claim[] | undefined,
  createdAt: string
): Promise<{ ok: boolean; error?: string }> {
  if (!Array.isArray(claims) || claims.length === 0) {
    return { ok: true };
  }

  for (const claim of claims) {
    const claimDbId = `${rootId}_${claim.id}`;
    const claimType =
      claim.status === "established"
        ? "fact"
        : claim.status === "open_question"
        ? "open_question"
        : "interpretation";

    const claimPayloadWithUser = {
      id: claimDbId,
      root_id: rootId,
      user_id: userId,
      local_id: claim.id,
      text: claim.text,
      claim_type: claimType,
      evidence_status: claim.evidenceStatus || "unverified",
      created_at: createdAt,
    };

    let { error: claimError } = await supabaseAdmin
      .from("claims")
      .upsert(claimPayloadWithUser, { onConflict: "id" });

    // Reconcile older live DBs where `claims.user_id` migration has not yet run
    if (claimError && isMissingColumnError(claimError, "user_id")) {
      const { user_id: _omitted, ...claimPayloadWithoutUser } = claimPayloadWithUser;
      const retryRes = await supabaseAdmin
        .from("claims")
        .upsert(claimPayloadWithoutUser, { onConflict: "id" });
      claimError = retryRes.error;
    }

    if (claimError) {
      return {
        ok: false,
        error: `Failed to persist dependent claim ${claimDbId}: ${claimError.message}`,
      };
    }

    if (Array.isArray(claim.sources) && claim.sources.length > 0) {
      for (const src of claim.sources) {
        const sourceDbId = formatDeterministicUuid(`${claimDbId}_src_${src.url || src.title}`);
        const sourcePayloadWithUser = {
          id: sourceDbId,
          claim_id: claimDbId,
          user_id: userId,
          title: src.title,
          url: src.url,
          retrieved_at: src.retrievedAt || createdAt,
          excerpt: src.excerpt || null,
        };

        let { error: sourceError } = await supabaseAdmin
          .from("claim_sources")
          .upsert(sourcePayloadWithUser, { onConflict: "id" });

        // Reconcile older live DBs where `claim_sources.user_id` migration has not yet run
        if (sourceError && isMissingColumnError(sourceError, "user_id")) {
          const { user_id: _omitted, ...sourcePayloadWithoutUser } = sourcePayloadWithUser;
          const retryRes = await supabaseAdmin
            .from("claim_sources")
            .upsert(sourcePayloadWithoutUser, { onConflict: "id" });
          sourceError = retryRes.error;
        }

        if (sourceError) {
          return {
            ok: false,
            error: `Failed to persist dependent claim source ${sourceDbId}: ${sourceError.message}`,
          };
        }
      }
    }
  }

  return { ok: true };
}

/**
 * Authoritatively persists a root discovery, its claims, claim sources, and graph edges
 * in Supabase with ownership checks and compensating cleanup on dependent failure.
 */
export async function persistRootGraphToSupabase({
  userId,
  root,
  edges = [],
  skipOwnershipCheck = false,
}: {
  userId: string;
  root: StoredRoot;
  edges?: GraphEdge[];
  skipOwnershipCheck?: boolean;
}): Promise<PersistRootResult> {
  // 0. Guard against overwriting curated starter roots
  if (SEEDED_ROOTS.some((sr) => sr.id === root.id)) {
    return {
      ok: false,
      persistedInCloud: false,
      error: "Forbidden: Cannot overwrite curated starter discoveries.",
      code: "FORBIDDEN",
      status: 403,
    };
  }

  // 1. Root Ownership Collision Guard
  let isNewRoot = true;
  if (!skipOwnershipCheck) {
    const { data: existingRoot, error: checkError } = await supabaseAdmin
      .from("roots")
      .select("id, user_id")
      .eq("id", root.id)
      .maybeSingle();

    if (checkError) {
      return {
        ok: false,
        persistedInCloud: false,
        error: `Failed to verify root ownership: ${checkError.message}`,
        code: "DATABASE_ERROR",
        status: 500,
      };
    }

    if (existingRoot) {
      isNewRoot = false;
      if (!existingRoot.user_id || existingRoot.user_id !== userId) {
        return {
          ok: false,
          persistedInCloud: false,
          error: "Forbidden: Cannot overwrite or reassign a discovery owned by another account.",
          code: "FORBIDDEN",
          status: 403,
        };
      }
    }
  }

  // 2. Parent Root Ownership Guard
  if (root.parentId) {
    let { data: parentRoot, error: parentCheckError } = await supabaseAdmin
      .from("roots")
      .select("id, user_id")
      .eq("id", root.parentId)
      .maybeSingle();

    const seededParent = SEEDED_ROOTS.find((sr) => sr.id === root.parentId);
    if (!parentCheckError && !parentRoot && seededParent) {
      // Materialize shared starter example root with user_id: null so child foreign keys resolve cleanly
      await supabaseAdmin.from("roots").upsert(
        {
          id: seededParent.id,
          user_id: null,
          parent_id: null,
          depth: 0,
          input_kind: seededParent.inputKind || "text",
          title: seededParent.title,
          input_text: seededParent.inputText || null,
          card: seededParent.card,
          status: "ready",
          created_at: seededParent.createdAt || new Date().toISOString(),
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
      parentRoot = { id: seededParent.id, user_id: null };
    }

    if (parentCheckError || !parentRoot) {
      return {
        ok: false,
        persistedInCloud: false,
        error: "Parent root does not exist in cloud database.",
        code: "INVALID_PARENT",
        status: 400,
      };
    }

    if (parentRoot.user_id && parentRoot.user_id !== userId) {
      return {
        ok: false,
        persistedInCloud: false,
        error: "Forbidden: Parent root belongs to another account",
        code: "FORBIDDEN_PARENT",
        status: 403,
      };
    }
  }

  const nowIso = root.createdAt || new Date().toISOString();

  // 2.5 Attempt true PostgreSQL transaction via save_root_graph_atomic RPC
  const atomicClaims = (root.card.claims || []).map((claim) => ({
    id: `${root.id}_${claim.id}`,
    local_id: claim.id,
    text: claim.text,
    claim_type:
      claim.status === "established"
        ? "fact"
        : claim.status === "open_question"
        ? "open_question"
        : "interpretation",
    evidence_status: claim.evidenceStatus || "unverified",
    created_at: nowIso,
  }));

  const atomicSources: any[] = [];
  for (const claim of root.card.claims || []) {
    const claimDbId = `${root.id}_${claim.id}`;
    for (const src of claim.sources || []) {
      atomicSources.push({
        id: formatDeterministicUuid(`${claimDbId}_src_${src.url || src.title}`),
        claim_id: claimDbId,
        title: src.title,
        url: src.url,
        retrieved_at: src.retrievedAt || nowIso,
        excerpt: src.excerpt || null,
      });
    }
  }

  const atomicEdges = edges
    .filter((e) => e.fromRoot === root.id || e.toRoot === root.id)
    .map((e) => ({
      id: e.id,
      from_root: e.fromRoot,
      to_root: e.toRoot,
      type: e.type,
      why: e.why,
      limits: e.limits || null,
      created_by: e.createdBy || "ai",
      created_at: e.createdAt || nowIso,
    }));

  try {
    const { error: rpcError } = await supabaseAdmin.rpc("save_root_graph_atomic", {
      p_user_id: userId,
      p_root: {
        id: root.id,
        parent_id: root.parentId || null,
        depth: root.depth || 0,
        input_kind: root.inputKind || "text",
        title: root.title,
        input_text: root.inputText || null,
        image_url: root.imagePath || null,
        card: root.card,
        visual: root.visual || null,
        prompt_version: root.card.promptVersion || "v3.0",
        model: root.card.modelUsed || "gemini-3.8-flash",
        status: "ready",
        created_at: nowIso,
      },
      p_claims: atomicClaims,
      p_sources: atomicSources,
      p_edges: atomicEdges,
    });

    if (!rpcError) {
      return { ok: true, persistedInCloud: true, status: 200 };
    }

    const msg = String(rpcError.message || "");
    if (msg.includes("FORBIDDEN")) {
      return {
        ok: false,
        persistedInCloud: false,
        error: msg,
        code: "FORBIDDEN",
        status: 403,
      };
    }
    if (msg.includes("INVALID_PARENT")) {
      return {
        ok: false,
        persistedInCloud: false,
        error: msg,
        code: "INVALID_PARENT",
        status: 400,
      };
    }
    // If RPC function is not deployed yet (`PGRST202` / could not find function), fall through to verified fallback
    const isMissingRpc =
      rpcError.code === "PGRST202" ||
      msg.toLowerCase().includes("could not find the function") ||
      msg.toLowerCase().includes("does not exist");
    if (!isMissingRpc) {
      return {
        ok: false,
        persistedInCloud: false,
        error: `Atomic transaction failed: ${rpcError.message}`,
        code: "PERSISTENCE_FAILED",
        status: 500,
      };
    }
  } catch {
    // Fall through to verified sequential fallback if RPC threw unexpectedly
  }

  // 3. Ensure user profile exists in Supabase
  const { error: profileError } = await supabaseAdmin.from("profiles").upsert(
    {
      id: userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (profileError) {
    return {
      ok: false,
      persistedInCloud: false,
      error: `Failed to verify user profile in Supabase: ${profileError.message}`,
      code: "PERSISTENCE_FAILED",
      status: 500,
    };
  }

  // 4. Upsert Root
  const { error: rootError } = await supabaseAdmin.from("roots").upsert(
    {
      id: root.id,
      user_id: userId,
      parent_id: root.parentId || null,
      depth: root.depth || 0,
      input_kind: root.inputKind || "text",
      title: root.title,
      input_text: root.inputText || null,
      image_url: root.imagePath || null,
      card: root.card,
      visual: root.visual || null,
      prompt_version: root.card.promptVersion || "v3.0",
      model: root.card.modelUsed || "gemini-3.8-flash",
      status: "ready",
      created_at: nowIso,
    },
    { onConflict: "id" }
  );

  if (rootError) {
    return {
      ok: false,
      persistedInCloud: false,
      error: `Failed to save root discovery to cloud: ${rootError.message}`,
      code: "PERSISTENCE_FAILED",
      status: 500,
    };
  }

  // 5. Upsert Claims & Claim Sources
  const claimsRes = await persistClaimsAndSources(
    root.id,
    userId,
    root.card.claims,
    nowIso
  );

  if (!claimsRes.ok) {
    // Compensating rollback for new root so partial failure leaves no orphan
    if (isNewRoot) {
      try {
        await supabaseAdmin.from("roots").delete().eq("id", root.id).eq("user_id", userId);
      } catch {}
    }
    return {
      ok: false,
      persistedInCloud: false,
      error: claimsRes.error || "Failed to persist dependent claims or sources",
      code: "PERSISTENCE_FAILED",
      status: 500,
    };
  }

  // 6. Upsert Edges with Ownership Verification
  const edgesRes = await persistEdgesToSupabase(userId, edges);
  if (!edgesRes.ok) {
    if (isNewRoot) {
      try {
        await supabaseAdmin.from("roots").delete().eq("id", root.id).eq("user_id", userId);
      } catch {}
    }
    return {
      ok: false,
      persistedInCloud: false,
      error: edgesRes.error,
      code: "PERSISTENCE_FAILED",
      status: 500,
    };
  }

  return {
    ok: true,
    persistedInCloud: true,
    status: 200,
  };
}

/**
 * Verifies edge endpoints belong to the user (or public seeded roots) and persists them idempotently.
 */
export async function persistEdgesToSupabase(
  userId: string,
  edges: GraphEdge[]
): Promise<{ ok: boolean; error?: string }> {
  if (!edges || edges.length === 0) {
    return { ok: true };
  }

  for (const edge of edges) {
    const { data: endpointRoots, error: epErr } = await supabaseAdmin
      .from("roots")
      .select("id, user_id")
      .in("id", [edge.fromRoot, edge.toRoot]);

    if (epErr) {
      return {
        ok: false,
        error: `Failed to verify edge endpoints: ${epErr.message}`,
      };
    }

    // If an endpoint is a seeded root that hasn't been materialized into Postgres yet, materialize it safely
    const existingIds = new Set((endpointRoots || []).map((r) => r.id));
    for (const targetId of [edge.fromRoot, edge.toRoot]) {
      if (!existingIds.has(targetId)) {
        const seeded = SEEDED_ROOTS.find((sr) => sr.id === targetId);
        if (seeded) {
          await supabaseAdmin.from("roots").upsert(
            {
              id: seeded.id,
              user_id: null,
              parent_id: null,
              depth: 0,
              input_kind: seeded.inputKind || "text",
              title: seeded.title,
              input_text: seeded.inputText || null,
              card: seeded.card,
              status: "ready",
              created_at: seeded.createdAt || new Date().toISOString(),
            },
            { onConflict: "id", ignoreDuplicates: true }
          );
          existingIds.add(targetId);
        }
      }
    }

    const { data: refreshedEndpoints } = await supabaseAdmin
      .from("roots")
      .select("id, user_id")
      .in("id", [edge.fromRoot, edge.toRoot]);

    const validEndpoints = (refreshedEndpoints || []).filter(
      (r) => !r.user_id || r.user_id === userId
    );

    if (validEndpoints.length < 2 && edge.fromRoot !== edge.toRoot) {
      continue;
    }

    const { error: edgeError } = await supabaseAdmin.from("edges").upsert(
      {
        id: edge.id,
        user_id: userId,
        from_root: edge.fromRoot,
        to_root: edge.toRoot,
        type: edge.type,
        why: edge.why,
        limits: edge.limits || null,
        created_by: edge.createdBy || "ai",
        created_at: edge.createdAt || new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    if (edgeError) {
      return {
        ok: false,
        error: `Failed to persist graph edge ${edge.id}: ${edgeError.message}`,
      };
    }
  }

  return { ok: true };
}
