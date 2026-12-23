import type { SleepLog } from "./types";

const PREVIEW_STORAGE_KEY = "sleep_preview_logs_v3";
const CLOUD_CACHE_KEY = "sleep_cloud_delta_cache_v4";
const LEGACY_CLOUD_CACHE_KEYS = [
  "sleep_cloud_delta_cache_v2",
  "sleep_cloud_delta_cache_v3",
];
const AUTH_HINT_KEY = "sleep_auth_ok_v1";
const AUTH_USER_KEY = "sleep_auth_user_v1";

export interface AuthState {
  authenticated: boolean;
  user: string | null;
  isSeedOwner?: boolean;
  authConfigured: boolean;
  supabaseConfigured: boolean;
}

/** 網路半斷線時 fetch 可能一直不回應，逾時後讓畫面能提示並重試 */
const REQUEST_TIMEOUT_MS = 25_000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let cachedLogs: SleepLog[] | null = null;
let cachedMaxUpdatedAt: string | null = null;
let cachedAt = 0;
let mutationEpoch = 0;
let latestLoadSeq = 0;
let inFlightLoad: Promise<{ logs: SleepLog[]; previewMode: boolean }> | null = null;
let inFlightEpoch = -1;
let cachedOwner: string | null = null;

function getCurrentOwner(): string {
  return getAuthHint()?.user || "preview";
}

function syncCacheOwner(): string {
  const owner = getCurrentOwner();
  if (cachedOwner !== owner) {
    mutationEpoch++;
    latestLoadSeq++;
    inFlightLoad = null;
    cachedLogs = null;
    cachedMaxUpdatedAt = null;
    cachedAt = 0;
    cachedOwner = owner;
    if (typeof window !== "undefined") {
      try {
        for (const key of LEGACY_CLOUD_CACHE_KEYS) localStorage.removeItem(key);
      } catch {}
    }
  }
  return owner;
}

function getCloudCacheKey(): string {
  return `${CLOUD_CACHE_KEY}:${encodeURIComponent(syncCacheOwner())}`;
}

export function notifySleepDataChanged() {
  cachedAt = 0;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sleep:data_changed"));
  }
}

export function notifyAuthExpired() {
  clearSleepClientCache();
  clearAuthHint();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sleep:auth_expired"));
  }
}

export function clearAuthHint() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AUTH_HINT_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  } catch {}
  try {
    sessionStorage.removeItem(AUTH_HINT_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
  } catch {}
}

export function clearSleepClientCache() {
  mutationEpoch++;
  latestLoadSeq++;
  inFlightLoad = null;
  cachedLogs = null;
  cachedMaxUpdatedAt = null;
  cachedAt = 0;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(getCloudCacheKey());
      for (const key of LEGACY_CLOUD_CACHE_KEYS) localStorage.removeItem(key);
    } catch {}
  }
}

export function getAuthHint(): AuthState | null {
  if (typeof window === "undefined") return null;
  try {
    if (localStorage.getItem(AUTH_HINT_KEY) === "1") {
      return {
        authenticated: true,
        user: localStorage.getItem(AUTH_USER_KEY) || "Benedict",
        authConfigured: true,
        supabaseConfigured: true,
      };
    }
  } catch {}
  try {
    if (sessionStorage.getItem(AUTH_HINT_KEY) === "1") {
      return {
        authenticated: true,
        user: sessionStorage.getItem(AUTH_USER_KEY) || "Benedict",
        authConfigured: true,
        supabaseConfigured: true,
      };
    }
  } catch {}
  return null;
}

export function setAuthHint(auth: AuthState) {
  if (typeof window === "undefined") return;
  if (!auth.authenticated || !auth.authConfigured) {
    clearAuthHint();
    return;
  }

  try {
    localStorage.setItem(AUTH_HINT_KEY, "1");
    if (auth.user) localStorage.setItem(AUTH_USER_KEY, auth.user);
  } catch {}
  try {
    sessionStorage.removeItem(AUTH_HINT_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
  } catch {}
  syncCacheOwner();
}

export async function fetchAuthState(): Promise<AuthState> {
  let res: Response;
  try {
    res = await fetchWithTimeout("/api/auth/me", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new Error("目前無法連線至伺服器，請確認網路狀態後再試");
  }
  if (!res.ok) {
    throw new Error(`驗證狀態取得失敗 (HTTP ${res.status})`);
  }
  const data = (await res.json()) as AuthState;
  setAuthHint(data);
  return data;
}

async function getPreviewLogs(): Promise<SleepLog[]> {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SleepLog[];
      if (Array.isArray(parsed)) return repairAmigoPreviewLog(parsed);
    }
  } catch {}
  return [];
}

/** 讀取本人早期的文字紀錄（需登入；內容只存在伺服器，不在前端檔案裡） */
export async function fetchSeedText(): Promise<string> {
  let res: Response;
  try {
    res = await fetchWithTimeout("/api/sleep/seed", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new Error("網路連線異常，請確認網路後再試");
  }
  if (res.status === 401) notifyAuthExpired();
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.text !== "string") {
    throw new Error(data?.error || "載入預載資料失敗");
  }
  return data.text;
}

function repairAmigoPreviewLog(logs: SleepLog[]): SleepLog[] {
  if (getCurrentOwner().toLowerCase() !== "amigo") return logs;
  let changed = false;
  const repaired = logs.map((log) => {
    if (
      log.wake_date !== "2026-12-12" ||
      log.sleep_at !== "23:10" ||
      log.wake_at !== "06:45"
    ) {
      return log;
    }
    changed = true;
    return {
      ...log,
      wake_date: "2026-12-13",
      month_key: "2026-12",
      year: 2026,
      is_nap: false,
      note:
        log.note?.trim() === "午睡" || log.note?.trim() === "[午睡]"
          ? null
          : log.note,
      updated_at: new Date().toISOString(),
    };
  });
  if (changed) savePreviewLogs(repaired);
  return repaired;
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
    const raw = localStorage.getItem(getCloudCacheKey());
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
      getCloudCacheKey(),
      JSON.stringify({ logs, maxUpdatedAt })
    );
  } catch {}
}

function sortActiveLogs(logs: SleepLog[]): SleepLog[] {
  return logs
    .filter((l) => !l.deleted_at)
    .sort((a, b) => b.wake_date.localeCompare(a.wake_date) || a.id.localeCompare(b.id));
}

/**
 * 同步讀取記憶體或本機快取，讓頁面與分頁切換在 0ms 即時渲染不閃爍
 */
export function getInstantCachedLogs(): SleepLog[] {
  syncCacheOwner();
  if (cachedLogs && cachedLogs.length > 0) return cachedLogs;
  const disk = readCloudCache();
  if (disk && disk.logs.length > 0) {
    cachedLogs = disk.logs;
    cachedMaxUpdatedAt = disk.maxUpdatedAt;
    return disk.logs;
  }
  return [];
}

export async function loadSleepLogs(
  force = false,
  _retryDepth = 0
): Promise<{
  logs: SleepLog[];
  previewMode: boolean;
}> {
  syncCacheOwner();
  const now = Date.now();
  if (!force && cachedLogs && now - cachedAt < 30_000) {
    return { logs: cachedLogs, previewMode: false };
  }

  if (inFlightLoad && inFlightEpoch === mutationEpoch) {
    return inFlightLoad;
  }

  const seq = ++latestLoadSeq;
  const startEpoch = mutationEpoch;
  let task: Promise<{ logs: SleepLog[]; previewMode: boolean }> | null = null;

  task = (async (): Promise<{ logs: SleepLog[]; previewMode: boolean }> => {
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

    let res: Response;
    try {
      res = await fetchWithTimeout(`/api/sleep${qs}`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
    } catch {
      throw new Error(
        cachedLogs && cachedLogs.length > 0
          ? "目前離線或無法連線至雲端，先顯示本機快取紀錄"
          : "目前無法連線至雲端，請確認網路狀態後再試"
      );
    }

    if (seq !== latestLoadSeq || startEpoch !== mutationEpoch) {
      if (inFlightLoad && inFlightLoad !== task) {
        return inFlightLoad;
      }
      if (inFlightLoad === task && _retryDepth < 3) {
        inFlightLoad = null;
        return loadSleepLogs(true, _retryDepth + 1);
      }
      return { logs: sortActiveLogs(cachedLogs ?? []), previewMode: false };
    }

    if (res.status === 401) {
      notifyAuthExpired();
    }

    const data = await res.json().catch(() => ({}));

    // 只有伺服器明確回報「尚未設定資料庫」才進預覽模式；
    // 平台暫時性的 503 若也切換，會顯示不是自己的內建紀錄，且之後的儲存只留在本機
    if (res.status === 503 && data?.configured === false) {
      const logs = sortActiveLogs(await getPreviewLogs());
      return { logs, previewMode: true };
    }

    if (!res.ok) {
      throw new Error(data?.error || `讀取失敗 (HTTP ${res.status})`);
    }

    if (seq !== latestLoadSeq || startEpoch !== mutationEpoch) {
      if (inFlightLoad && inFlightLoad !== task) {
        return inFlightLoad;
      }
      if (inFlightLoad === task && _retryDepth < 3) {
        inFlightLoad = null;
        return loadSleepLogs(true, _retryDepth + 1);
      }
      return { logs: sortActiveLogs(cachedLogs ?? []), previewMode: false };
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
    cachedAt = Date.now();
    writeCloudCache(merged, cachedMaxUpdatedAt);
    return { logs: merged, previewMode: false };
  })();

  inFlightLoad = task;
  inFlightEpoch = startEpoch;
  const currentTask = task;
  const clearInFlight = () => {
    if (inFlightLoad === currentTask) {
      inFlightLoad = null;
    }
  };
  // 兩個分支都處理，讀取失敗時才不會多出一個未處理的 rejection
  currentTask.then(clearInFlight, clearInFlight);

  return currentTask;
}

export async function saveSleepLog(
  log: SleepLog,
  previewMode: boolean,
  options?: { notify?: boolean }
): Promise<void> {
  const shouldNotify = options?.notify !== false;
  if (previewMode) {
    const existing = await getPreviewLogs();
    const idx = existing.findIndex((x) => x.id === log.id);
    const updated = { ...log, updated_at: new Date().toISOString(), deleted_at: null };
    if (idx >= 0) existing[idx] = updated;
    else existing.push(updated);
    savePreviewLogs(existing);
    if (shouldNotify) notifySleepDataChanged();
    else cachedAt = 0;
    return;
  }

  let res: Response;
  try {
    res = await fetchWithTimeout("/api/sleep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "upsert", log }),
    });
  } catch {
    throw new Error("網路連線異常，儲存失敗，請確認網路後再試");
  }
  if (res.status === 401) {
    notifyAuthExpired();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `儲存失敗 (HTTP ${res.status})`);
  }

  mutationEpoch++;
  const savedLog: SleepLog = { ...(data?.log || log), deleted_at: null };
  if (cachedLogs !== null) {
    const map = new Map(cachedLogs.map((l) => [l.id, l]));
    map.set(savedLog.id, savedLog);
    cachedLogs = sortActiveLogs(Array.from(map.values()));
    writeCloudCache(cachedLogs, cachedMaxUpdatedAt);
  }
  if (shouldNotify) notifySleepDataChanged();
  else cachedAt = 0;
}

/**
 * 批次匯入（只新增）：伺服器以 ignoreDuplicates 略過已存在的 id，
 * 不覆蓋既有／已刪除紀錄。回傳實際新增筆數。
 */
export async function bulkImportSleepLogs(
  logs: SleepLog[],
  previewMode: boolean
): Promise<number> {
  if (logs.length === 0) return 0;

  if (previewMode) {
    const existing = await getPreviewLogs();
    const map = new Map(existing.map((l) => [l.id, l]));
    let inserted = 0;
    for (const l of logs) {
      if (map.has(l.id)) continue;
      map.set(l.id, { ...l, updated_at: new Date().toISOString(), deleted_at: null });
      inserted++;
    }
    savePreviewLogs(Array.from(map.values()));
    notifySleepDataChanged();
    return inserted;
  }

  let res: Response;
  try {
    res = await fetchWithTimeout("/api/sleep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "bulk_upsert", logs }),
    });
  } catch {
    throw new Error("網路連線異常，批次匯入失敗，請確認網路後再試");
  }
  if (res.status === 401) {
    notifyAuthExpired();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 大量匯入分批寫入，失敗前的批次可能已存進雲端
    cachedAt = 0;
    throw new Error(data?.error || `批次匯入失敗 (HTTP ${res.status})`);
  }

  mutationEpoch++;
  const insertedIds = new Set<string>(
    Array.isArray(data?.insertedIds) ? (data.insertedIds as string[]) : []
  );
  if (cachedLogs !== null) {
    const map = new Map(cachedLogs.map((l) => [l.id, l]));
    for (const l of logs) {
      if (insertedIds.has(l.id) && !map.has(l.id)) {
        map.set(l.id, { ...l, deleted_at: null });
      }
    }
    cachedLogs = sortActiveLogs(Array.from(map.values()));
    writeCloudCache(cachedLogs, cachedMaxUpdatedAt);
  }
  notifySleepDataChanged();
  return typeof data?.count === "number" ? data.count : insertedIds.size;
}

export async function deleteSleepLog(
  id: string,
  previewMode: boolean,
  options?: { notify?: boolean }
): Promise<void> {
  const shouldNotify = options?.notify !== false;
  if (previewMode) {
    const existing = (await getPreviewLogs()).filter((x) => x.id !== id);
    savePreviewLogs(existing);
    if (shouldNotify) notifySleepDataChanged();
    else cachedAt = 0;
    return;
  }

  let res: Response;
  try {
    res = await fetchWithTimeout("/api/sleep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "delete", id }),
    });
  } catch {
    throw new Error("網路連線異常，刪除失敗，請確認網路後再試");
  }
  if (res.status === 401) {
    notifyAuthExpired();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `刪除失敗 (HTTP ${res.status})`);
  }

  mutationEpoch++;
  if (cachedLogs !== null) {
    cachedLogs = sortActiveLogs(cachedLogs.filter((x) => x.id !== id));
    writeCloudCache(cachedLogs, cachedMaxUpdatedAt);
  }
  if (shouldNotify) notifySleepDataChanged();
  else cachedAt = 0;
}
