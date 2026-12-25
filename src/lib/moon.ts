/** 月相計算（純函式）。用日月黃經差的主要週期項，誤差約一小時，足夠畫圖示與判斷滿月當天。 */

const RAD = Math.PI / 180;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const wrap360 = (deg: number) => ((deg % 360) + 360) % 360;

/** 日月黃經差（度）：0 新月、90 上弦、180 滿月、270 下弦 */
export function moonElongation(date: Date): number {
  const d = (date.getTime() - J2000_MS) / 86_400_000;
  const D = 297.8502 + 12.19074912 * d;
  const M = (357.5291 + 0.98560028 * d) * RAD;
  const Mp = (134.9634 + 13.06499295 * d) * RAD;
  const F = (93.2721 + 13.22935024 * d) * RAD;
  const D2 = 2 * D * RAD;
  const moon =
    6.289 * Math.sin(Mp) +
    1.274 * Math.sin(D2 - Mp) +
    0.658 * Math.sin(D2) +
    0.214 * Math.sin(2 * Mp) -
    0.186 * Math.sin(M) -
    0.114 * Math.sin(2 * F);
  const sun = 1.915 * Math.sin(M) + 0.02 * Math.sin(2 * M);
  return wrap360(D + moon - sun);
}

/** 滿月的那一刻落在這個當地日期內 */
export function isFullMoonDay(date: Date): boolean {
  const y = date.getFullYear();
  const m = date.getMonth();
  const start = moonElongation(new Date(y, m, date.getDate()));
  const end = moonElongation(new Date(y, m, date.getDate() + 1));
  return start < 180 && end >= 180;
}

export function moonPhaseName(elongation: number): string {
  const names = ["新月", "眉月", "上弦月", "盈凸月", "滿月", "虧凸月", "下弦月", "殘月"];
  return names[Math.round(wrap360(elongation) / 45) % 8];
}

/**
 * 月亮亮面的 SVG 路徑（北半球看到的方向：漸盈亮右邊、漸虧亮左邊）。
 * 接近新月時保留一道細邊，圖示才不會消失。
 */
export function moonLitPath(elongation: number, cx = 12, cy = 12, r = 9): string {
  const e = wrap360(elongation);
  const waxing = e <= 180;
  const half = Math.min(180, Math.max(28, waxing ? e : 360 - e));
  const rx = Math.round(Math.abs(Math.cos(half * RAD)) * r * 100) / 100;
  const limb = waxing ? 1 : 0;
  // 未到半月：明暗線彎向亮側；過了半月：彎向暗側
  const terminator = half < 90 ? 1 - limb : limb;
  const top = `${cx} ${cy - r}`;
  return `M${top} A${r} ${r} 0 0 ${limb} ${cx} ${cy + r} A${rx} ${r} 0 0 ${terminator} ${top} Z`;
}
