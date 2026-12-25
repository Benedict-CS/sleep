/** 節日主題與下雪的日期判斷（純函式，不碰 DOM 與儲存） */

export type Season = "xmas" | "newyear" | "lunar";
export type SeasonPreview = Season | "off" | null;

const SLEEP_RECORDED_EVENT = "sleep:recorded";

/** 新的睡眠存好後呼叫：正要睡（準備睡覺、先記今晚）或已經睡過（補記）；修改舊紀錄不算 */
export function notifySleepRecorded(goingToSleep: boolean): void {
  window.dispatchEvent(new CustomEvent(SLEEP_RECORDED_EVENT, { detail: goingToSleep }));
}

export function onSleepRecorded(listener: (goingToSleep: boolean) => void): () => void {
  const handler = (e: Event) => listener((e as CustomEvent<boolean>).detail);
  window.addEventListener(SLEEP_RECORDED_EVENT, handler);
  return () => window.removeEventListener(SLEEP_RECORDED_EVENT, handler);
}

/** 農曆春節（初一）國曆日期，MMDD。2027、2028 已查證；其餘為農曆換算。 */
const LUNAR_NEW_YEAR: Record<number, string> = {
  2025: "0129",
  2026: "0217",
  2027: "0206",
  2028: "0126",
  2029: "0213",
  2030: "0203",
  2031: "0123",
  2032: "0211",
  2033: "0131",
  2034: "0219",
  2035: "0208",
};

/** 鍵盤預覽碼 */
export const SEASON_KEY_CODES: Record<string, Season> = {
  "1225": "xmas",
  "0101": "newyear",
  "0206": "lunar",
};

const PREVIEW_ORDER: (Season | "off")[] = ["xmas", "newyear", "lunar", "off"];

/** 依裝置當地日期取得當天的節日；沒有節日回傳 null */
export function getSeasonForDate(d = new Date()): Season | null {
  const mmdd = `${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`;
  if (mmdd === "0101") return "newyear";
  if (mmdd === "1225") return "xmas";
  if (LUNAR_NEW_YEAR[d.getFullYear()] === mmdd) return "lunar";
  return null;
}

/** 連點標誌時的下一個預覽：聖誕 → 元旦 → 春節 → 關閉 → 聖誕 */
export function nextSeasonPreview(current: SeasonPreview): Season | "off" {
  const i = current ? PREVIEW_ORDER.indexOf(current) : -1;
  return PREVIEW_ORDER[(i + 1) % PREVIEW_ORDER.length];
}

/** 冬天：裝置當地日期的 12、1、2 月 */
export function isWinter(d = new Date()): boolean {
  const month = d.getMonth();
  return month === 11 || month <= 1;
}

/**
 * 是否下雪：整個冬天都下，不需要節日；聖誕與元旦主題（含其他季節的預覽）也下。
 * 使用者關閉特效或系統要求減少動態時一律不下。
 */
export function shouldSnow({
  winter,
  season,
  enabled,
  reducedMotion,
}: {
  winter: boolean;
  season: Season | null;
  enabled: boolean;
  reducedMotion: boolean;
}): boolean {
  if (!enabled || reducedMotion) return false;
  return winter || season === "xmas" || season === "newyear";
}
