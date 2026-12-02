import { getSeedSleepLogs } from "./sleep-seed";
import type { SleepLog } from "./types";

const PREVIEW_STORAGE_KEY = "sleep_preview_logs_v2";
const CLOUD_CACHE_KEY = "sleep_cloud_delta_cache_v1";

export interface AuthState {
  authenticated: boolean;
  user: string | null;
  authConfigured: boolean;
  supabaseConfigured: boolean;
}

let cachedLogs: SleepLog[] | null = null;
let cachedMaxUpdatedAt: string | null = null;
let cachedAt = 0;

export function notifySleepDataChanged() {
  cachedAt = 0;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sleep:data_changed"));
  }
}

export async function fetchAuthState(): Promise<AuthState> {
  const res = await fetch("/api/auth/me", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    return {
      authenticated: false,
      user: null,
      authConfigured: false,
      supabaseConfigured: false,
    };
  }
  return (await res.json()) as AuthState;
}

function getPreviewLogs(): SleepLog[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SleepLog[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const seeded = getSeedSleepLogs();
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  } catch {
    return getSeedSleepLogs();
  }
}

function savePreviewLogs(logs: SleepLog[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(logs));
  } catch {}
}

function computeMaxUpdatedAt(logs: SleepLog[], prev?: string | null): string | null {
  let maxTs = prev || "";
  for (const l of logs) {
    if (l.updated_at && l.updated_at > maxTs) {
      maxTs = l.updated_at;
    }
  }
  return maxTs || null;
}

function readCloudCache(): { logs: SleepLog[]; maxUpdatedAt: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CLOUD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed?.logs) &&
      typeof parsed?.maxUpdatedAt === "string" &&
      parsed.maxUpdatedAt
    ) {
      return parsed;
    }
  } catch {}
  return null;
}

function writeCloudCache(logs: SleepLog[], maxUpdatedAt: string | null) {
  if (typeof window === "undefined" || !maxUpdatedAt) return;
  try {
    localStorage.setItem(
      CLOUD_CACHE_KEY,
      JSON.stringify({ logs, maxUpdatedAt })
    );
  } catch {}
}

function sortActiveLogs(logs: SleepLog[]): SleepLog[] {
  return logs
    .filter((l) => !l.deleted_at)
    .sort((a, b) => b.wake_date.localeCompare(a.wake_date) || a.id.localeCompare(b.id));
}

export async function loadSleepLogs(force = false): Promise<{
  logs: SleepLog[];
  previewMode: boolean;
}> {
  const now = Date.now();
  if (!force && cachedLogs && now - cachedAt < 30_000) {
    return { logs: cachedLogs, previewMode: false };
  }

  // Read-through delta cache: only pull rows updated since last sync
  if (!cachedLogs) {
    const disk = readCloudCache();
    if (disk) {
      cachedLogs = disk.logs;
      cachedMaxUpdatedAt = disk.maxUpdatedAt;
    }
  }

  const qs = cachedMaxUpdatedAt
    ? `?since=${encodeURIComponent(cachedMaxUpdatedAt)}`
    : "";

  const res = await fetch(`/api/sleep${qs}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (res.status === 503) {
    const logs = sortActiveLogs(getPreviewLogs());
    return { logs, previewMode: true };
  }

  if (res.status === 401) {
    cachedLogs = null;
    cachedMaxUpdatedAt = null;
    try {
      localStorage.removeItem(CLOUD_CACHE_KEY);
    } catch {}
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `讀取失敗 (HTTP ${res.status})`);
  }

  const incoming = (data?.logs || []) as SleepLog[];

  let merged: SleepLog[];
  if (data?.delta && cachedLogs) {
    const map = new Map(cachedLogs.map((l) => [l.id, l]));
    for (const row of incoming) {
      if (row.deleted_at) {
        map.delete(row.id);
      } else {
        map.set(row.id, row);
      }
    }
    merged = sortActiveLogs(Array.from(map.values()));
    cachedMaxUpdatedAt = computeMaxUpdatedAt(incoming, cachedMaxUpdatedAt);
  } else {
    merged = sortActiveLogs(incoming);
    cachedMaxUpdatedAt = computeMaxUpdatedAt(incoming);
  }

  cachedLogs = merged;
  cachedAt = now;
  writeCloudCache(merged, cachedMaxUpdatedAt);
  return { logs: merged, previewMode: false };
}

export async function saveSleepLog(
  log: SleepLog,
  previewMode: boolean
): Promise<void> {
  if (previewMode) {
    const existing = getPreviewLogs();
    const idx = existing.findIndex((x) => x.id === log.id);
    const updated = { ...log, updated_at: new Date().toISOString(), deleted_at: null };
    if (idx >= 0) existing[idx] = updated;
    else existing.push(updated);
    savePreviewLogs(existing);
    notifySleepDataChanged();
    return;
  }

  const res = await fetch("/api/sleep", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ action: "upsert", log }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `儲存失敗 (HTTP ${res.status})`);
  }
  notifySleepDataChanged();
}

export async function bulkImportSleepLogs(
  logs: SleepLog[],
  previewMode: boolean
): Promise<number> {
  if (logs.length === 0) return 0;

  if (previewMode) {
    const existing = getPreviewLogs();
    const map = new Map(existing.map((l) => [l.id, l]));
    for (const l of logs) {
      map.set(l.id, { ...l, updated_at: new Date().toISOString(), deleted_at: null });
    }
    savePreviewLogs(Array.from(map.values()));
    notifySleepDataChanged();
    return logs.length;
  }

  const res = await fetch("/api/sleep", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ action: "bulk_upsert", logs }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `批次匯入失敗 (HTTP ${res.status})`);
  }
  notifySleepDataChanged();
  return data?.count ?? logs.length;
}

export async function deleteSleepLog(
  id: string,
  previewMode: boolean
): Promise<void> {
  if (previewMode) {
    const existing = getPreviewLogs().filter((x) => x.id !== id);
    savePreviewLogs(existing);
    notifySleepDataChanged();
    return;
  }

  const res = await fetch("/api/sleep", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ action: "delete", id }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `刪除失敗 (HTTP ${res.status})`);
  }
  notifySleepDataChanged();
}
