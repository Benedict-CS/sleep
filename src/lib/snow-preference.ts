/**
 * 「下雪特效」開關：只存在此裝置，預設開啟。
 * 儲存空間被封鎖時改用記憶體保存，這次開啟期間仍然有效。
 */
export const SNOW_PREFERENCE_KEY = "sleep_snow_effect_v1";

let memoryValue: boolean | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

export function isSnowEnabled(): boolean {
  if (memoryValue !== null) return memoryValue;
  try {
    return localStorage.getItem(SNOW_PREFERENCE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSnowEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SNOW_PREFERENCE_KEY, enabled ? "on" : "off");
    memoryValue = null;
  } catch {
    memoryValue = enabled;
  }
  notify();
}

function onStorage(event: StorageEvent) {
  // key 為 null 代表整個儲存空間被清除
  if (event.key !== null && event.key !== SNOW_PREFERENCE_KEY) return;
  memoryValue = null;
  notify();
}

/** 同分頁立即通知；其他分頁透過 storage 事件同步 */
export function subscribeSnowEnabled(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}
