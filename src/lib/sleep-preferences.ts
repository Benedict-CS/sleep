export interface SleepPreferences {
  bedtime: string;
  wakeTime: string;
}

export const DEFAULT_SLEEP_PREFERENCES: SleepPreferences = {
  bedtime: "01:15",
  wakeTime: "08:15",
};

function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function storageKey(user: string | null | undefined): string {
  return `sleep_preferences_v1:${encodeURIComponent(user || "preview")}`;
}

export function getSleepPreferences(
  user?: string | null
): SleepPreferences {
  if (typeof window === "undefined") return DEFAULT_SLEEP_PREFERENCES;
  try {
    const raw = localStorage.getItem(storageKey(user));
    if (!raw) return DEFAULT_SLEEP_PREFERENCES;
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== "object" ||
      !("bedtime" in value) ||
      !("wakeTime" in value) ||
      !isTime(value.bedtime) ||
      !isTime(value.wakeTime)
    ) {
      return DEFAULT_SLEEP_PREFERENCES;
    }
    return { bedtime: value.bedtime, wakeTime: value.wakeTime };
  } catch {
    return DEFAULT_SLEEP_PREFERENCES;
  }
}

export function saveSleepPreferences(
  preferences: SleepPreferences,
  user?: string | null
): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(storageKey(user), JSON.stringify(preferences));
}
