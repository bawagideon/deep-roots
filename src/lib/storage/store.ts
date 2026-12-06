"use client";

import {
  StoredRoot,
  RootSyncState,
  GraphEdge,
  UserStats,
  Lens,
  UserPreferences,
  UserProfile,
} from "@/types/roots";
import { SEEDED_ROOTS, SEEDED_EDGES } from "@/lib/constants";

const ACTIVE_USER_KEY = "deeproots_active_user_id";

let currentActiveUserId: string | null = null;

export function setActiveUser(userId: string | null | undefined): void {
  currentActiveUserId = userId || null;
  if (typeof window === "undefined") return;
  try {
    if (userId) {
      localStorage.setItem(ACTIVE_USER_KEY, userId);
    } else {
      localStorage.removeItem(ACTIVE_USER_KEY);
    }
  } catch {}
}

export function getActiveUser(): string | null {
  if (typeof window === "undefined") return null;
  if (currentActiveUserId) return currentActiveUserId;
  try {
    return localStorage.getItem(ACTIVE_USER_KEY);
  } catch {
    return null;
  }
}

function getRootsKey(userId?: string | null): string {
  const uid = userId !== undefined ? userId : getActiveUser();
  return uid ? `deeproots_${uid}_roots` : "deeproots_guest_roots";
}

function getEdgesKey(userId?: string | null): string {
  const uid = userId !== undefined ? userId : getActiveUser();
  return uid ? `deeproots_${uid}_edges` : "deeproots_guest_edges";
}

function getStatsKey(userId?: string | null): string {
  const uid = userId !== undefined ? userId : getActiveUser();
  return uid ? `deeproots_${uid}_stats` : "deeproots_guest_stats";
}

function getPendingDeletesKey(userId?: string | null): string {
  const uid = userId !== undefined ? userId : getActiveUser();
  return uid ? `deeproots_${uid}_pending_deletes` : "deeproots_guest_pending_deletes";
}

function getPendingDeletes(userId?: string | null): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(getPendingDeletesKey(userId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function addPendingDelete(id: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  const list = getPendingDeletes(userId);
  if (!list.includes(id)) {
    localStorage.setItem(getPendingDeletesKey(userId), JSON.stringify([...list, id]));
  }
}

function removePendingDelete(id: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  const list = getPendingDeletes(userId).filter((x) => x !== id);
  localStorage.setItem(getPendingDeletesKey(userId), JSON.stringify(list));
}

function migrateLegacyStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const legacyRoots = localStorage.getItem("deeproots_roots_v2");
    if (legacyRoots && !localStorage.getItem("deeproots_guest_roots")) {
      localStorage.setItem("deeproots_guest_roots", legacyRoots);
      localStorage.removeItem("deeproots_roots_v2");
    }

    const legacyEdges = localStorage.getItem("deeproots_edges_v2");
    if (legacyEdges && !localStorage.getItem("deeproots_guest_edges")) {
      localStorage.setItem("deeproots_guest_edges", legacyEdges);
      localStorage.removeItem("deeproots_edges_v2");
    }

    const legacyStats = localStorage.getItem("deeproots_stats_v2");
    if (legacyStats && !localStorage.getItem("deeproots_guest_stats")) {
      localStorage.setItem("deeproots_guest_stats", legacyStats);
      localStorage.removeItem("deeproots_stats_v2");
    }
  } catch {}
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  lenses: ["language", "culture", "tech"],
  depth: "standard",
  language: "English",
  tone: "playful",
  openTo: "home",
  timezone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "UTC",
  notifications: {
    dailyRoot: { enabled: true, time: "08:00" },
    streakReminder: true,
    weeklyRecap: true,
    quietHours: { from: "22:00", to: "07:00" },
  },
  privacy: {
    imageRetentionDays: 30,
    shareDefault: "ask",
    analytics: true,
  },
};

export const DEFAULT_PROFILE: UserProfile = {
  id: "guest_" + Math.random().toString(36).slice(2, 9),
  displayName: "Explorer",
  isAnonymous: true,
  plan: "free",
  memberSince: "October 2026",
};

const INITIAL_STATS: UserStats = {
  streak: 0,
  bestStreak: 0,
  lastActive: new Date().toISOString(),
  activeDays: [],
  scansToday: 0,
  scansLimit: 5,
  selectedLenses: ["language", "culture", "tech"],
  lensCounts: {
    language: 0,
    culture: 0,
    mind: 0,
    money: 0,
    tech: 0,
    origins: 0,
  },
  totalRoots: 0,
  totalRabbitHoles: 0,
  totalLinks: 0,
  badges: [
    {
      id: "first_root",
      name: "First root",
      description: "Discover your very first hidden system",
      unlocked: false,
      icon: "first_root",
    },
    {
      id: "streak_3",
      name: "3-day streak",
      description: "Explore 3 days in a row",
      unlocked: false,
      icon: "streak",
    },
    {
      id: "all_six",
      name: "All six lenses",
      description: "Touch every lens across your discoveries",
      unlocked: false,
      progress: "0/6",
      icon: "all_lenses",
    },
    {
      id: "rabbit_depth",
      name: "Deep diver",
      description: "Reach depth 3 in a rabbit hole journey",
      unlocked: false,
      icon: "rabbit_depth",
    },
  ],
  preferences: DEFAULT_PREFERENCES,
  profile: DEFAULT_PROFILE,
};

export function getStoredRoots(userId?: string | null): StoredRoot[] {
  if (typeof window === "undefined") return [];
  migrateLegacyStorage();
  try {
    const key = getRootsKey(userId);
    const raw = localStorage.getItem(key);
    if (!raw) {
      const initial = SEEDED_ROOTS.map((r) => ({ ...r, isSeeded: true, syncState: "local" as RootSyncState }));
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function getPersonalRoots(userId?: string | null): StoredRoot[] {
  return getStoredRoots(userId).filter((r) => !r.isSeeded);
}

export function getPersonalEdges(userId?: string | null): GraphEdge[] {
  const seededIds = new Set(SEEDED_EDGES.map((se) => se.id));
  return getStoredEdges(userId).filter((e) => !seededIds.has(e.id));
}

/**
 * Deterministically selects the daily featured discovery for the Home screen.
 * Uses personal discoveries if present (marked personalized), or rotates through curated starter examples.
 */
export function getDailyRoot(
  roots: StoredRoot[],
  dateStr?: string
): { root: StoredRoot; isPersonalized: boolean } {
  const dayKey = dateStr || new Date().toISOString().slice(0, 10);
  let hash = 0;
  for (let i = 0; i < dayKey.length; i++) {
    hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
  }

  const personal = roots.filter((r) => !r.isSeeded);
  if (personal.length > 0) {
    return {
      root: personal[hash % personal.length],
      isPersonalized: true,
    };
  }

  const pool = roots.length > 0 ? roots : SEEDED_ROOTS;
  return {
    root: pool[hash % pool.length],
    isPersonalized: false,
  };
}

function updateRootSyncState(
  rootId: string,
  syncState: RootSyncState,
  userId?: string | null,
  lastSyncedAt?: string
): void {
  if (typeof window === "undefined") return;
  const uid = userId !== undefined ? userId : getActiveUser();
  const key = getRootsKey(uid);
  const roots = getStoredRoots(uid);
  const idx = roots.findIndex((r) => r.id === rootId);
  if (idx >= 0) {
    const updated = [...roots];
    updated[idx] = {
      ...updated[idx],
      syncState,
      ...(lastSyncedAt ? { lastSyncedAt } : {}),
    };
    localStorage.setItem(key, JSON.stringify(updated));
    window.dispatchEvent(new Event("deeproots_storage_updated"));
  }
}

export function recordRootVisit(rootId: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  const uid = userId !== undefined ? userId : getActiveUser();
  const key = getRootsKey(uid);
  const roots = getStoredRoots(uid);
  const idx = roots.findIndex((r) => r.id === rootId);
  if (idx >= 0 && !roots[idx].isSeeded) {
    const updated = [...roots];
    updated[idx] = {
      ...updated[idx],
      lastVisitedAt: new Date().toISOString(),
    };
    localStorage.setItem(key, JSON.stringify(updated));
  }
}

export function saveRoot(
  root: StoredRoot,
  userId?: string | null,
  options?: { skipCloud?: boolean }
): void {
  if (typeof window === "undefined") return;
  const uid = userId !== undefined ? userId : getActiveUser();
  const key = getRootsKey(uid);
  const roots = getStoredRoots(uid);
  const existingIdx = roots.findIndex((r) => r.id === root.id);
  const isNewDiscovery = existingIdx < 0 && !root.isSeeded;

  const initialSyncState: RootSyncState = root.isSeeded
    ? "local"
    : options?.skipCloud
    ? root.syncState || "local"
    : typeof navigator !== "undefined" && navigator.onLine
    ? "syncing"
    : "local";

  const rootToStore: StoredRoot = {
    ...root,
    syncState: initialSyncState,
  };

  let updated: StoredRoot[];
  if (existingIdx >= 0) {
    updated = [...roots];
    updated[existingIdx] = rootToStore;
  } else {
    updated = [rootToStore, ...roots];
  }
  localStorage.setItem(key, JSON.stringify(updated));
  updateStatsOnSave(rootToStore, uid, isNewDiscovery);
  window.dispatchEvent(new Event("deeproots_storage_updated"));

  // Asynchronously persist to Supabase cloud if online and not already confirmed
  if (!root.isSeeded && !options?.skipCloud && typeof navigator !== "undefined" && navigator.onLine) {
    const relatedEdges = getPersonalEdges(uid).filter(
      (e) => e.fromRoot === root.id || e.toRoot === root.id
    );
    fetch("/api/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ root: rootToStore, edges: relatedEdges }),
    })
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data.persistedInCloud) {
            updateRootSyncState(root.id, "synced", uid, new Date().toISOString());
          } else {
            updateRootSyncState(root.id, "failed", uid);
          }
        } else if (res.status === 401) {
          updateRootSyncState(root.id, "local", uid);
        } else {
          updateRootSyncState(root.id, "failed", uid);
        }
      })
      .catch(() => {
        updateRootSyncState(root.id, "failed", uid);
      });
  }
}

export async function retryRootSync(
  rootId: string,
  userId?: string | null
): Promise<{ synced: boolean; error?: string }> {
  if (typeof window === "undefined") return { synced: false, error: "Window undefined" };
  const uid = userId !== undefined ? userId : getActiveUser();
  const roots = getStoredRoots(uid);
  const root = roots.find((r) => r.id === rootId);
  if (!root) return { synced: false, error: "Discovery not found" };
  if (root.isSeeded) return { synced: false, error: "Starter examples stay local" };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    updateRootSyncState(rootId, "local", uid);
    return { synced: false, error: "Device is offline" };
  }

  updateRootSyncState(rootId, "syncing", uid);
  const relatedEdges = getPersonalEdges(uid).filter(
    (e) => e.fromRoot === root.id || e.toRoot === root.id
  );

  try {
    const res = await fetch("/api/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ root, edges: relatedEdges }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.persistedInCloud) {
      updateRootSyncState(rootId, "synced", uid, new Date().toISOString());
      return { synced: true };
    }
    if (res.status === 401) {
      updateRootSyncState(rootId, "local", uid);
      return { synced: false, error: "Sign in to back up this discovery" };
    }
    updateRootSyncState(rootId, "failed", uid);
    return { synced: false, error: data.error || `Server error (${res.status})` };
  } catch (err: any) {
    updateRootSyncState(rootId, "failed", uid);
    return { synced: false, error: err?.message || "Network error" };
  }
}

export function deleteRoot(id: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  const uid = userId !== undefined ? userId : getActiveUser();
  const rootsKey = getRootsKey(uid);
  const edgesKey = getEdgesKey(uid);
  const isSeededId = SEEDED_ROOTS.some((r) => r.id === id);

  const roots = getStoredRoots(uid).filter((r) => r.id !== id);
  localStorage.setItem(rootsKey, JSON.stringify(roots));

  const edges = getStoredEdges(uid).filter((e) => e.fromRoot !== id && e.toRoot !== id);
  localStorage.setItem(edgesKey, JSON.stringify(edges));

  recalculateStatsFromStorage(uid);
  window.dispatchEvent(new Event("deeproots_storage_updated"));

  // Delete from Supabase cloud and track pending deletions cleanly if offline or failed
  if (!isSeededId) {
    if (typeof navigator !== "undefined" && navigator.onLine) {
      fetch(`/api/roots/${id}`, { method: "DELETE" })
        .then((res) => {
          if (res.ok || res.status === 404 || res.status === 401) {
            removePendingDelete(id, uid);
          } else {
            addPendingDelete(id, uid);
          }
        })
        .catch(() => {
          addPendingDelete(id, uid);
        });
    } else {
      addPendingDelete(id, uid);
    }
  }
}

export function clearAllData(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("deeproots_")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {}
  currentActiveUserId = null;
  window.dispatchEvent(new Event("deeproots_storage_updated"));
}

/**
 * Clean sign-out data wipe:
 * Per Deep Roots spec section 1.5, shared devices must never show the previous user's roots.
 * Clears localStorage, sessionStorage, IndexedDB, and in-memory caches.
 */
export async function clearUserDataOnSignOut(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("deeproots_")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    sessionStorage.clear();

    // Clear IndexedDB databases if supported by browser
    if (typeof window !== "undefined" && window.indexedDB && window.indexedDB.databases) {
      try {
        const dbs = await window.indexedDB.databases();
        for (const db of dbs) {
          if (db.name && (db.name.includes("deeproots") || db.name.includes("clerk"))) {
            window.indexedDB.deleteDatabase(db.name);
          }
        }
      } catch {}
    }

    // Clear user-specific cache storage
    if (typeof window !== "undefined" && "caches" in window) {
      try {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (name.includes("data") || name.includes("roots") || name.includes("user")) {
            await caches.delete(name);
          }
        }
      } catch {}
    }
  } catch {}

  currentActiveUserId = null;
  window.dispatchEvent(new Event("deeproots_user_signed_out"));
  window.dispatchEvent(new Event("deeproots_storage_updated"));
}

export function getStoredEdges(userId?: string | null): GraphEdge[] {
  if (typeof window === "undefined") return [];
  migrateLegacyStorage();
  try {
    const key = getEdgesKey(userId);
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(SEEDED_EDGES));
      return SEEDED_EDGES;
    }
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveEdge(edge: GraphEdge, userId?: string | null): void {
  if (typeof window === "undefined") return;
  const uid = userId !== undefined ? userId : getActiveUser();
  const key = getEdgesKey(uid);
  const edges = getStoredEdges(uid);
  if (!edges.some((e) => e.id === edge.id || (e.fromRoot === edge.fromRoot && e.toRoot === edge.toRoot))) {
    const updated = [...edges, edge];
    localStorage.setItem(key, JSON.stringify(updated));

    const stats = getUserStats(uid);
    stats.totalLinks = getPersonalEdges(uid).length;
    saveUserStats(stats, uid);

    window.dispatchEvent(new Event("deeproots_storage_updated"));
  }
}

/**
 * Claims any pending guest discovery saved during `/try` onboarding.
 * Awaits server confirmation before marking `syncState: "synced"`.
 * Never discards the discovery if offline or server rejects the claim.
 */
export async function claimPendingGuestRoot(userId?: string | null): Promise<{
  claimed: boolean;
  root?: StoredRoot;
  error?: string;
}> {
  if (typeof window === "undefined") {
    return { claimed: false, error: "Window undefined" };
  }

  const raw = localStorage.getItem("deeproots_guest_pending_claim");
  if (!raw) {
    return { claimed: false };
  }

  try {
    const item = JSON.parse(raw);
    const uid = userId !== undefined ? userId : getActiveUser();
    const localCandidate: StoredRoot = {
      id: item.id || `root_${Date.now()}`,
      depth: 0,
      inputKind: item.inputKind || item.card?.inputKind || "text",
      inputText: item.inputText,
      imagePath: item.imagePath,
      title: item.title || item.card?.title || "Discovery",
      card: item.card,
      lenses: item.lenses || item.card?.lenses || [],
      visual: item.visual,
      createdAt: item.createdAt || new Date().toISOString(),
      isSeeded: false,
      syncState: "local",
    };

    if (typeof navigator === "undefined" || !navigator.onLine) {
      saveRoot(localCandidate, uid, { skipCloud: true });
      localStorage.removeItem("deeproots_guest_pending_claim");
      return { claimed: false, root: localCandidate, error: "offline" };
    }

    const res = await fetch("/api/claim-guest-root", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.persistedInCloud && data.root) {
      const syncedRoot: StoredRoot = {
        ...data.root,
        isSeeded: false,
        syncState: "synced",
        lastSyncedAt: new Date().toISOString(),
      };
      saveRoot(syncedRoot, uid, { skipCloud: true });
      localStorage.removeItem("deeproots_guest_pending_claim");
      return { claimed: true, root: syncedRoot };
    }

    if (res.status === 401) {
      // Not signed in yet; preserve in local user storage as local discovery and clear pending key
      saveRoot({ ...localCandidate, syncState: "local" }, uid, { skipCloud: true });
      localStorage.removeItem("deeproots_guest_pending_claim");
      return { claimed: false, root: localCandidate, error: "Not authenticated" };
    }

    // Cloud error: preserve locally as failed so user can retry without losing their work
    const failedRoot: StoredRoot = { ...localCandidate, syncState: "failed" };
    saveRoot(failedRoot, uid, { skipCloud: true });
    localStorage.removeItem("deeproots_guest_pending_claim");
    return {
      claimed: false,
      root: failedRoot,
      error: data.error || `Server returned ${res.status}`,
    };
  } catch (err: any) {
    return { claimed: false, error: err?.message || "Failed to process guest claim" };
  }
}

/**
 * Bidirectional cloud synchronization:
 * Replays pending deletions, claims pending guest items, fetches user discoveries from Supabase,
 * pushes any offline/failed discoveries up to the authenticated cloud account, and reconciles stats.
 */
export async function syncRootsFromCloud(userId?: string | null): Promise<{
  synced: boolean;
  count: number;
  error?: string;
}> {
  if (typeof window === "undefined") {
    return { synced: false, count: 0, error: "Window undefined" };
  }
  if (!navigator.onLine) {
    return { synced: false, count: 0, error: "offline" };
  }

  if (userId) {
    setActiveUser(userId);
  }

  const activeUid = userId !== undefined ? userId : getActiveUser();

  try {
    // 0. Replay pending offline deletions so deleted items do not resurrect
    const pendingDeletes = getPendingDeletes(activeUid);
    const remainingPendingDeletes: string[] = [];
    for (const delId of pendingDeletes) {
      try {
        const delRes = await fetch(`/api/roots/${delId}`, { method: "DELETE" });
        if (!delRes.ok && delRes.status !== 404 && delRes.status !== 401) {
          remainingPendingDeletes.push(delId);
        }
      } catch {
        remainingPendingDeletes.push(delId);
      }
    }
    localStorage.setItem(
      getPendingDeletesKey(activeUid),
      JSON.stringify(remainingPendingDeletes)
    );

    // Process pending guest claim if any exists
    await claimPendingGuestRoot(activeUid);

    const res = await fetch("/api/roots");
    if (!res.ok) {
      return { synced: false, count: 0, error: `Server returned ${res.status}` };
    }

    const data = await res.json();
    if (!data.authenticated) {
      return { synced: false, count: 0, error: "Not authenticated" };
    }

    const blockedDeletedSet = new Set(remainingPendingDeletes);
    const cloudRoots: StoredRoot[] = (data.roots || [])
      .filter((r: StoredRoot) => !blockedDeletedSet.has(r.id))
      .map((r: StoredRoot) => ({ ...r, syncState: "synced" as RootSyncState }));
    const cloudMap = new Map(cloudRoots.map((r) => [r.id, r]));

    // 1. Process Guest Discoveries (Migrate guest items created prior to sign in)
    const guestRoots = getStoredRoots(null).filter(
      (r) => !r.isSeeded && !blockedDeletedSet.has(r.id)
    );
    const uploadedGuestIds: string[] = [];

    if (guestRoots.length > 0) {
      for (const gr of guestRoots) {
        if (!cloudMap.has(gr.id)) {
          const upRes = await fetch("/api/roots", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ root: gr }),
          });
          const upData = await upRes.json().catch(() => ({}));
          if (!upRes.ok || !upData.persistedInCloud) {
            return {
              synced: false,
              count: cloudRoots.length,
              error: `Failed to migrate guest discovery: ${gr.title}`,
            };
          }
          cloudMap.set(gr.id, { ...gr, syncState: "synced", lastSyncedAt: new Date().toISOString() });
        }
        uploadedGuestIds.push(gr.id);
      }

      // Clean up migrated guest discoveries from guest storage
      const remainingGuest = getStoredRoots(null).filter(
        (r) => !uploadedGuestIds.includes(r.id)
      );
      localStorage.setItem(getRootsKey(null), JSON.stringify(remainingGuest));
    }

    // 2. Identify and upload any pending local roots for THIS user created offline or failed previously
    const localUserRoots = getStoredRoots(activeUid).filter(
      (r) => !r.isSeeded && !blockedDeletedSet.has(r.id)
    );
    const pendingUpload = localUserRoots.filter(
      (r) => !cloudMap.has(r.id) || r.syncState === "failed"
    );

    for (const r of pendingUpload) {
      const upRes = await fetch("/api/roots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ root: r }),
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok || !upData.persistedInCloud) {
        updateRootSyncState(r.id, "failed", activeUid);
        return {
          synced: false,
          count: cloudRoots.length,
          error: upData.error || `Failed to upload discovery: ${r.title}`,
        };
      }
      cloudMap.set(r.id, {
        ...r,
        syncState: "synced",
        lastSyncedAt: new Date().toISOString(),
      });
    }

    // 3. Update local user storage with full authoritative cloud set + seeded
    const seeded = SEEDED_ROOTS.map((r) => ({ ...r, isSeeded: true, syncState: "local" as RootSyncState }));
    const mergedMap = new Map<string, StoredRoot>();

    cloudMap.forEach((r) => mergedMap.set(r.id, { ...r, syncState: "synced" }));
    seeded.forEach((r) => {
      if (!mergedMap.has(r.id)) mergedMap.set(r.id, r);
    });

    const finalRoots = Array.from(mergedMap.values());
    localStorage.setItem(getRootsKey(activeUid), JSON.stringify(finalRoots));

    // 4. Sync & Merge Edges
    const localPersonalEdges = getPersonalEdges(activeUid).filter(
      (e) => !blockedDeletedSet.has(e.fromRoot) && !blockedDeletedSet.has(e.toRoot)
    );
    const cloudEdgeIds = new Set((data.edges || []).map((e: GraphEdge) => e.id));
    const unsyncedEdges = localPersonalEdges.filter((e) => !cloudEdgeIds.has(e.id));
    if (unsyncedEdges.length > 0) {
      await fetch("/api/roots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edges: unsyncedEdges }),
      }).catch(() => {});
    }

    const seededIds = new Set(SEEDED_EDGES.map((se) => se.id));
    const edgeMap = new Map<string, GraphEdge>();
    SEEDED_EDGES.forEach((e) => edgeMap.set(e.id, e));
    localPersonalEdges.forEach((e) => edgeMap.set(e.id, e));
    if (Array.isArray(data.edges)) {
      data.edges.forEach((e: GraphEdge) => {
        if (!seededIds.has(e.id) && !blockedDeletedSet.has(e.fromRoot) && !blockedDeletedSet.has(e.toRoot)) {
          edgeMap.set(e.id, e);
        }
      });
    }
    localStorage.setItem(getEdgesKey(activeUid), JSON.stringify(Array.from(edgeMap.values())));

    // 5. Reconcile authoritative stats count
    recalculateStatsFromStorage(activeUid);

    window.dispatchEvent(new Event("deeproots_storage_updated"));
    return {
      synced: true,
      count: finalRoots.filter((r) => !r.isSeeded).length,
    };
  } catch (err: any) {
    return { synced: false, count: 0, error: err?.message || "Sync network error" };
  }
}

export function getUserStats(userId?: string | null): UserStats {
  if (typeof window === "undefined") return INITIAL_STATS;
  migrateLegacyStorage();
  try {
    const key = getStatsKey(userId);
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(INITIAL_STATS));
      return INITIAL_STATS;
    }
    const parsed = JSON.parse(raw);
    return {
      ...INITIAL_STATS,
      ...parsed,
      preferences: { ...DEFAULT_PREFERENCES, ...(parsed.preferences || {}) },
      profile: { ...DEFAULT_PROFILE, ...(parsed.profile || {}) },
    };
  } catch {
    return INITIAL_STATS;
  }
}

export function saveUserStats(stats: UserStats, userId?: string | null): void {
  if (typeof window === "undefined") return;
  const key = getStatsKey(userId);
  localStorage.setItem(key, JSON.stringify(stats));
  window.dispatchEvent(new Event("deeproots_storage_updated"));
}

export function getUserPreferences(userId?: string | null): UserPreferences {
  return getUserStats(userId).preferences || DEFAULT_PREFERENCES;
}

export function saveUserPreferences(prefs: UserPreferences, userId?: string | null): void {
  const stats = getUserStats(userId);
  stats.preferences = prefs;
  stats.selectedLenses = prefs.lenses;
  saveUserStats(stats, userId);
}

export function getUserProfile(userId?: string | null): UserProfile {
  return getUserStats(userId).profile || DEFAULT_PROFILE;
}

export function saveUserProfile(prof: UserProfile, userId?: string | null): void {
  const stats = getUserStats(userId);
  stats.profile = prof;
  saveUserStats(stats, userId);
}

export function upgradePlan(plan: "free" | "pro", userId?: string | null): void {
  const stats = getUserStats(userId);
  if (stats.profile) stats.profile.plan = plan;
  stats.scansLimit = plan === "pro" ? 50 : 5;
  saveUserStats(stats, userId);
}

function recalculateStatsFromStorage(userId?: string | null): UserStats {
  const stats = getUserStats(userId);
  const personalRoots = getPersonalRoots(userId);
  const personalEdges = getPersonalEdges(userId);

  stats.totalRoots = personalRoots.length;
  stats.totalRabbitHoles = personalRoots.filter((r) => (r.depth || 0) > 0).length;
  stats.totalLinks = personalEdges.length;

  // Compute lensCounts exclusively from personal non-seeded discoveries
  const lensCounts: Record<Lens, number> = {
    language: 0,
    culture: 0,
    mind: 0,
    money: 0,
    tech: 0,
    origins: 0,
  };
  let maxDepthReached = 0;

  personalRoots.forEach((r) => {
    if ((r.depth || 0) > maxDepthReached) {
      maxDepthReached = r.depth || 0;
    }
    (r.lenses || r.card?.lenses || []).forEach((lens) => {
      if (lensCounts[lens] !== undefined) {
        lensCounts[lens] = Math.min(10, lensCounts[lens] + 1);
      }
    });
  });

  stats.lensCounts = lensCounts;

  // Re-evaluate badges cleanly from real non-seeded state
  const firstRootBadge = stats.badges.find((x) => x.id === "first_root");
  if (firstRootBadge) firstRootBadge.unlocked = stats.totalRoots >= 1;

  const streakBadge = stats.badges.find((x) => x.id === "streak_3");
  if (streakBadge) streakBadge.unlocked = stats.streak >= 3;

  const depthBadge = stats.badges.find((x) => x.id === "rabbit_depth");
  if (depthBadge) depthBadge.unlocked = maxDepthReached >= 3;

  const exploredLensesCount = Object.values(stats.lensCounts).filter((c) => c > 0).length;
  const allSixBadge = stats.badges.find((b) => b.id === "all_six");
  if (allSixBadge) {
    allSixBadge.progress = `${exploredLensesCount}/6`;
    allSixBadge.unlocked = exploredLensesCount >= 6;
  }

  saveUserStats(stats, userId);
  return stats;
}

function updateStatsOnSave(
  newRoot: StoredRoot,
  userId?: string | null,
  isNewDiscovery: boolean = true
): void {
  if (newRoot.isSeeded) {
    recalculateStatsFromStorage(userId);
    return;
  }

  const stats = getUserStats(userId);
  if (isNewDiscovery) {
    const today = new Date().toISOString().split("T")[0];
    stats.scansToday = (stats.scansToday || 0) + 1;

    if (!stats.activeDays.includes(today)) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().split("T")[0];
      if (stats.activeDays.includes(yesterday)) {
        stats.streak = (stats.streak || 0) + 1;
      } else {
        stats.streak = 1;
      }
      stats.activeDays.push(today);
      if (stats.streak > stats.bestStreak) {
        stats.bestStreak = stats.streak;
      }
    }
    saveUserStats(stats, userId);
  }

  recalculateStatsFromStorage(userId);
}
