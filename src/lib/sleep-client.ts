import { parseSleepText } from "./sleep-parser";
import { SLEEP_2026_RAW } from "./sleep-2026-seed";
import type { SleepLog } from "./types";

const PREVIEW_STORAGE_KEY = "sleep_preview_logs_v1";

export interface AuthState {
  authenticated: boolean;
  user: string | null;
  authConfigured: boolean;
  supabaseConfigured: boolean;
}

let cachedLogs: SleepLog[] | null = null;
let cachedAt = 0;

export function notifySleepDataChanged() {
  cachedLogs = null;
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
    // Seed 2026 preview data on first visit before cloud env is configured
    const seeded = parseSleepText(SLEEP_2026_RAW, 2026).logs;
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  } catch {
    return parseSleepText(SLEEP_2026_RAW, 2026).logs;
  }
}

function savePreviewLogs(logs: SleepLog[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(logs));
  } catch {}
}

export async function loadSleepLogs(force = false): Promise<{
  logs: SleepLog[];
  previewMode: boolean;
}> {
  const now = Date.now();
  if (!force && cachedLogs && now - cachedAt < 8000) {
    return { logs: cachedLogs, previewMode: false };
  }

  const res = await fetch("/api/sleep", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (res.status === 503) {
    const logs = getPreviewLogs()
      .filter((l) => !l.deleted_at)
      .sort((a, b) => b.wake_date.localeCompare(a.wake_date) || a.id.localeCompare(b.id));
    return { logs, previewMode: true };
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `讀取失敗 (HTTP ${res.status})`);
  }

  const logs = ((data?.logs || []) as SleepLog[]).sort(
    (a, b) => b.wake_date.localeCompare(a.wake_date) || a.id.localeCompare(b.id)
  );
  cachedLogs = logs;
  cachedAt = now;
  return { logs, previewMode: false };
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
