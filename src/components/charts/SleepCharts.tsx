"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  calcDurationMinutes,
  formatDurationShort,
  timeToMinutes,
} from "@/lib/sleep-parser";
import { daysBetweenYMD } from "@/lib/sleep-form";
import { offsetMinutesToTime, type PeriodStatsRow } from "@/lib/sleep-stats";
import type { SleepLog } from "@/lib/types";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** 圖表文字的實際像素大小（viewBox 與容器同寬，因此 1 單位 = 1px） */
const AXIS_FONT = 11;
const AXIS_COLOR = "#94a3b8";

const SVG_CLASS =
  "w-full h-auto select-none overflow-visible cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60";
/** 橫向滑動用來選資料，直向仍可捲動頁面 */
const SVG_STYLE: CSSProperties = { touchAction: "pan-y" };

/**
 * 圖表選取：點一下或左右滑動選最接近的資料，鍵盤用方向鍵。
 * 45 根長條在手機上每根只有約 6px，光靠點很難選準。
 */
function getScrubProps({
  count,
  selectedIndex,
  indexForX,
  onSelect,
  width,
  valueText,
}: {
  count: number;
  selectedIndex: number;
  indexForX: (x: number) => number;
  onSelect: (index: number) => void;
  width: number;
  valueText: string;
}) {
  const clamp = (i: number) => Math.max(0, Math.min(count - 1, i));
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width <= 0) return;
    const x = ((e.clientX - box.left) / box.width) * width;
    const next = clamp(indexForX(x));
    if (next !== selectedIndex) onSelect(next);
  };
  return {
    role: "slider",
    tabIndex: 0,
    "aria-valuemin": 1,
    "aria-valuemax": count,
    "aria-valuenow": selectedIndex + 1,
    "aria-valuetext": valueText,
    onPointerDown: pick,
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === "mouse" && e.buttons !== 1) return;
      pick(e);
    },
    onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => {
      const next =
        e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? selectedIndex - 1
          : e.key === "ArrowRight" || e.key === "ArrowUp"
          ? selectedIndex + 1
          : e.key === "Home"
          ? 0
          : e.key === "End"
          ? count - 1
          : null;
      if (next === null) return;
      e.preventDefault();
      onSelect(clamp(next));
    },
  };
}

function describeLog(log: SleepLog): string {
  return `${log.wake_date}，${log.sleep_at || "--"} 到 ${
    log.wake_at || "--"
  }，${formatDurationShort(log.duration_min ?? 0)}`;
}

/** 日期標籤盡量對齊資料點，只有會超出圖表邊界時才往內推 */
function clampLabelX(x: number, width: number): number {
  const half = 18;
  return Math.max(half, Math.min(width - half, x));
}

/**
 * 量測圖表容器寬度，讓 SVG viewBox 與實際像素 1:1，
 * 手機（320–390px）上文字不會被等比縮小到 6–7px。
 * 只在尺寸改變時（ResizeObserver / resize 事件）更新，不做輪詢。
 */
function useChartWidth(fallback = 460): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(fallback);
  useIsomorphicLayoutEffect(() => {
    if (!el) return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setWidth(Math.max(240, Math.min(900, w)));
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, width];
}

/**
 * Compute non-overlapping X-axis tick indices based on rendered SVG x-positions.
 */
function getSparseTickIndices(
  total: number,
  xForIndex: (idx: number) => number,
  minPxGap = 46,
  maxLabels = 5
): Set<number> {
  const result = new Set<number>();
  if (total <= 0) return result;
  result.add(0);
  if (total === 1) return result;

  const firstX = xForIndex(0);
  const lastIdx = total - 1;
  const lastX = xForIndex(lastIdx);

  if (lastX - firstX < minPxGap) {
    return result;
  }

  let prevX = firstX;
  const segments = Math.max(1, maxLabels - 1);
  for (let k = 1; k < segments; k++) {
    const idx = Math.round((k * lastIdx) / segments);
    if (idx <= 0 || idx >= lastIdx) continue;
    const cx = xForIndex(idx);
    if (cx - prevX >= minPxGap && lastX - cx >= minPxGap) {
      result.add(idx);
      prevX = cx;
    }
  }
  result.add(lastIdx);
  return result;
}

/**
 * 睡眠時段帶狀圖 (Sleep Window Band Chart) - 原生 React SVG
 * Y 軸以午夜 00:00 為基準，往上到 21:00 (-180)，往下到 13:00 (+780)
 */
export function SleepWindowSvgChart({ logs }: { logs: SleepLog[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chartRef, width] = useChartWidth();

  const valid = logs
    .filter(
      (l) =>
        !l.deleted_at &&
        !l.is_nap &&
        (l.status === "normal" || l.status === "estimated") &&
        l.sleep_at &&
        l.wake_at &&
        typeof l.duration_min === "number"
    )
    .sort(
      (a, b) => a.wake_date.localeCompare(b.wake_date) || a.id.localeCompare(b.id)
    )
    .slice(-45);

  if (valid.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-400">
        尚無足夠睡眠區間資料
      </div>
    );
  }

  const height = 220;
  const padLeft = 46;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  // Dynamic Y bounds (derived from wake_at and duration so sOff < wOff always holds)
  const items = valid.map((l) => {
    const wOff = timeToMinutes(l.wake_at!);
    const dur =
      typeof l.duration_min === "number"
        ? l.duration_min
        : calcDurationMinutes(l.sleep_at!, l.wake_at!);
    const sOff = wOff - dur;
    return { log: l, sOff, wOff: Math.max(sOff + 15, wOff) };
  });

  let minOffset = -60; // 23:00
  let maxWake = 720; // 12:00
  for (const item of items) {
    if (item.sOff < minOffset) minOffset = Math.floor(item.sOff / 60) * 60;
    if (item.wOff > maxWake) maxWake = Math.ceil(item.wOff / 60) * 60;
  }
  minOffset = Math.max(-720, minOffset);
  maxWake = Math.max(maxWake, 660);
  const span = Math.max(120, maxWake - minOffset);

  const yForOffset = (off: number) =>
    padTop + ((off - minOffset) / span) * plotH;

  // 有白天睡眠時範圍會拉長，改用較疏的刻度避免文字重疊
  const tickStep = span > 1200 ? 240 : 120;
  const yTicks: number[] = [];
  for (
    let t = Math.ceil(minOffset / tickStep) * tickStep;
    t <= maxWake;
    t += tickStep
  ) {
    yTicks.push(t);
  }

  const formatTick = (off: number) => {
    const m = ((off % 1440) + 1440) % 1440;
    const h = Math.floor(m / 60);
    return `${String(h).padStart(2, "0")}:00`;
  };

  const stepW = plotW / valid.length;
  const barW = Math.max(3, Math.min(12, stepW * 0.68));
  const xCenterForIdx = (idx: number) => padLeft + (idx + 0.5) * stepW;
  const xTickSet = getSparseTickIndices(valid.length, xCenterForIdx, 52, 5);
  const foundIndex = valid.findIndex((l) => l.id === selectedId);
  const selectedIndex = foundIndex >= 0 ? foundIndex : valid.length - 1;
  const selected = valid[selectedIndex];
  const scrub = getScrubProps({
    count: valid.length,
    selectedIndex,
    indexForX: (x) => Math.floor((x - padLeft) / stepW),
    onSelect: (i) => setSelectedId(valid[i].id),
    width,
    valueText: describeLog(selected),
  });

  return (
    <div ref={chartRef} className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-1 text-xs text-slate-300 bg-[#0b101d] border border-[#232e48] rounded-xl px-3 py-2">
        <span className="font-mono text-indigo-300 flex items-center gap-1.5">
          {selected.wake_date}
          {selected.status === "estimated" && (
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200">
              平均補記
            </span>
          )}
        </span>
        <span className="font-mono text-[11px] sm:text-xs">
          {selected.sleep_at || "--"} → {selected.wake_at || "--"}
        </span>
        <span className="font-semibold text-teal-300 font-mono">
          {formatDurationShort(selected.duration_min ?? 0)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={SVG_CLASS}
        style={SVG_STYLE}
        aria-label="作息帶狀圖，用左右方向鍵切換日期"
        {...scrub}
      >
        {yTicks.map((t) => {
          const y = yForOffset(t);
          const isMidnight = t === 0;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={isMidnight ? "#818cf8" : "#1e293b"}
                strokeWidth={isMidnight ? 1.2 : 1}
                strokeDasharray={isMidnight ? "4 3" : undefined}
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize={AXIS_FONT}
                fill={isMidnight ? "#a5b4fc" : AXIS_COLOR}
                fontFamily="monospace"
              >
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        {items.map(({ log: l, sOff, wOff }, idx) => {
          const rawY1 = yForOffset(sOff);
          const rawY2 = yForOffset(wOff);
          const y1 = Math.max(padTop, Math.min(padTop + plotH - 4, rawY1));
          const y2 = Math.max(y1 + 4, Math.min(padTop + plotH, rawY2));
          const slotX = padLeft + idx * stepW;
          const x = slotX + (stepW - barW) / 2;
          const dur = l.duration_min ?? 0;
          const isEstimated = l.status === "estimated";
          const fill = isEstimated
            ? "#64748b"
            : dur >= 420
            ? "#2dd4bf"
            : dur >= 360
            ? "#818cf8"
            : "#fbbf24";
          const isSelected = l.id === selected.id;

          return (
            <g key={l.id}>
              {isSelected && (
                <line
                  x1={x + barW / 2}
                  x2={x + barW / 2}
                  y1={padTop}
                  y2={padTop + plotH}
                  stroke="#94a3b8"
                  strokeOpacity="0.28"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              )}
              <rect
                x={x}
                y={y1}
                width={barW}
                height={Math.max(4, y2 - y1)}
                rx={Math.min(4, barW / 2)}
                fill={fill}
                opacity={isSelected ? 1 : isEstimated ? 0.55 : 0.78}
                stroke={isSelected ? "#f8fafc" : isEstimated ? "#94a3b8" : "none"}
                strokeWidth={isSelected ? 1.5 : isEstimated ? 1 : 0}
                strokeDasharray={isEstimated && !isSelected ? "2 2" : undefined}
              />
              {xTickSet.has(idx) && (
                <text
                  x={clampLabelX(x + barW / 2, width)}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize={AXIS_FONT}
                  fill={AXIS_COLOR}
                  fontFamily="monospace"
                >
                  {l.wake_date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-end flex-wrap gap-x-3.5 gap-y-1 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#2dd4bf]" /> ≥ 7h
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#818cf8]" /> 6–7h
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#fbbf24]" /> &lt; 6h
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-500 border border-dashed border-slate-300" /> 補記
        </span>
      </div>
    </div>
  );
}

/**
 * 睡眠時長趨勢折線圖 - 原生 SVG (支援手機/平板觸控點選)
 */
export function SleepDurationSvgChart({ logs }: { logs: SleepLog[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const gradId = useId();
  const [chartRef, width] = useChartWidth();

  const valid = logs
    .filter(
      (l) =>
        !l.deleted_at &&
        !l.is_nap &&
        (l.status === "normal" || l.status === "estimated") &&
        typeof l.duration_min === "number"
    )
    .sort(
      (a, b) => a.wake_date.localeCompare(b.wake_date) || a.id.localeCompare(b.id)
    )
    .slice(-60);

  if (valid.length < 2) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-slate-400">
        至少需要 2 筆紀錄才會繪製趨勢線
      </div>
    );
  }

  const height = 190;
  const padLeft = 36;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  let minMin = 240; // 4h default floor, expands downward for <4h sleeps
  let maxMin = 600; // 10h default ceiling, expands upward for >10h sleeps
  for (const l of valid) {
    const d = l.duration_min ?? 0;
    if (d < minMin) minMin = Math.max(0, Math.floor(d / 60) * 60);
    if (d > maxMin) maxMin = Math.ceil(d / 60) * 60;
  }
  const spanMin = Math.max(60, maxMin - minMin);
  const yForMin = (m: number) => {
    const clamped = Math.max(minMin, Math.min(maxMin, m));
    return padTop + ((maxMin - clamped) / spanMin) * plotH;
  };
  const candidateTicks = [minMin, 240, 360, 420, 480, 540, 600, 720, 840, maxMin];
  const sortedTicks = Array.from(new Set(candidateTicks))
    .filter((m) => m >= minMin && m <= maxMin)
    .sort((a, b) => a - b);
  const yTicks: number[] = [];
  for (const m of sortedTicks) {
    const prev = yTicks[yTicks.length - 1];
    const tooClose =
      prev !== undefined && Math.abs(yForMin(prev) - yForMin(m)) < 14;
    if (tooClose && m !== 420) continue;
    if (tooClose) yTicks.pop(); // 7h 目標線一定要標
    yTicks.push(m);
  }

  const points = valid.map((l, idx) => {
    const x = padLeft + (idx / (valid.length - 1)) * plotW;
    const y = yForMin(l.duration_min ?? 0);
    return { x, y, log: l };
  });

  // 中間有缺日時斷開實線，改用淡虛線相連，避免看起來像每天都有紀錄
  const segments: (typeof points)[] = [];
  points.forEach((p, idx) => {
    const prev = points[idx - 1];
    if (prev && daysBetweenYMD(prev.log.wake_date, p.log.wake_date) <= 1) {
      segments[segments.length - 1].push(p);
    } else {
      segments.push([p]);
    }
  });
  const toPath = (ps: typeof points) =>
    ps
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
  const baseY = (padTop + plotH).toFixed(1);
  const linePath = segments.map(toPath).join(" ");
  const gapPath = segments
    .slice(1)
    .map((seg, idx) => {
      const before = segments[idx];
      return toPath([before[before.length - 1], seg[0]]);
    })
    .join(" ");
  const areaPath = `${toPath(points)} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;

  const xTickSet = getSparseTickIndices(
    points.length,
    (idx) => points[idx].x,
    52,
    5
  );
  const foundIndex = valid.findIndex((l) => l.id === selectedId);
  const selectedIndex = foundIndex >= 0 ? foundIndex : valid.length - 1;
  const selected = valid[selectedIndex];
  const slotW = plotW / Math.max(1, points.length - 1);
  const scrub = getScrubProps({
    count: valid.length,
    selectedIndex,
    indexForX: (x) => Math.round((x - padLeft) / slotW),
    onSelect: (i) => setSelectedId(valid[i].id),
    width,
    valueText: describeLog(selected),
  });

  return (
    <div ref={chartRef} className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-1 text-xs text-slate-300 bg-[#0b101d] border border-[#232e48] rounded-xl px-3 py-2">
        <span className="font-mono text-indigo-300 flex items-center gap-1.5">
          {selected.wake_date}
          {selected.status === "estimated" && (
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200">
              平均補記
            </span>
          )}
        </span>
        <span className="font-mono text-[11px] sm:text-xs text-slate-400">
          {selected.sleep_at || "--"} → {selected.wake_at || "--"}
        </span>
        <span className="font-semibold text-teal-300 font-mono">
          {formatDurationShort(selected.duration_min ?? 0)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={SVG_CLASS}
        style={SVG_STYLE}
        aria-label="睡眠時長趨勢，用左右方向鍵切換日期"
        {...scrub}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#818cf8" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((m) => {
          const y = yForMin(m);
          const isGoal = m === 420;
          return (
            <g key={m}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={isGoal ? "#2dd4bf" : "#1e293b"}
                strokeWidth={isGoal ? 1.2 : 1}
                strokeDasharray={isGoal ? "4 3" : undefined}
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize={AXIS_FONT}
                fill={isGoal ? "#2dd4bf" : AXIS_COLOR}
                fontFamily="monospace"
              >
                {m / 60}h
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${gradId})`} />
        {gapPath && (
          <path
            d={gapPath}
            fill="none"
            stroke="#818cf8"
            strokeOpacity="0.45"
            strokeWidth="1.2"
            strokeDasharray="2 4"
          />
        )}
        <path
          d={linePath}
          fill="none"
          stroke="#818cf8"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {points.map((p, idx) => {
          const dur = p.log.duration_min ?? 0;
          const isEstimated = p.log.status === "estimated";
          const isSelected = p.log.id === selected.id;
          const color = isEstimated
            ? "#64748b"
            : dur >= 420
            ? "#2dd4bf"
            : dur >= 360
            ? "#a5b4fc"
            : "#fbbf24";

          return (
            <g key={p.log.id}>
              {isSelected && (
                <line
                  x1={p.x}
                  x2={p.x}
                  y1={padTop}
                  y2={padTop + plotH}
                  stroke="#94a3b8"
                  strokeOpacity="0.35"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isSelected ? 4.5 : isEstimated ? 3 : 2.6}
                fill={color}
                stroke={isSelected ? "#f8fafc" : isEstimated ? "#cbd5e1" : "none"}
                strokeWidth={isSelected ? 1.5 : isEstimated ? 1 : 0}
                strokeDasharray={isEstimated && !isSelected ? "2 1.5" : undefined}
              />
              {xTickSet.has(idx) && (
                <text
                  x={clampLabelX(p.x, width)}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize={AXIS_FONT}
                  fill={AXIS_COLOR}
                  fontFamily="monospace"
                >
                  {p.log.wake_date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-end flex-wrap gap-x-3.5 gap-y-1 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2dd4bf]" /> ≥ 7h
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#a5b4fc]" /> 6–7h
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#fbbf24]" /> &lt; 6h
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-500 border border-dashed border-slate-300" /> 補記
        </span>
      </div>
    </div>
  );
}

/**
 * 月度 / 年度平均時長柱狀圖 - 原生 SVG (支援手機/平板觸控點選)
 */
export function PeriodAvgBarSvgChart({ rows }: { rows: PeriodStatsRow[] }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [chartRef, width] = useChartWidth();
  const nonEmptyRows = rows.filter((r) => r.stats.count > 0);

  if (rows.length === 0 || nonEmptyRows.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center text-xs text-slate-400">
        尚無統計資料
      </div>
    );
  }

  const height = 185;
  const padLeft = 34;
  const padRight = 10;
  const padTop = 22;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxAvg = Math.max(
    480,
    ...nonEmptyRows.map((r) => r.stats.avgDurationMin)
  );
  const maxMin = Math.max(540, Math.ceil((maxAvg + 15) / 60) * 60);
  const tickStep = maxMin > 720 ? 120 : 60;
  const yTicks: number[] = [360, 420];
  for (let m = 480; m < maxMin; m += tickStep) {
    if (!yTicks.includes(m)) yTicks.push(m);
  }
  yTicks.sort((a, b) => a - b);
  // 上限拉高時 6h／8h 會擠到 7h 目標線的文字，太近就不標
  const shownTicks = yTicks.filter(
    (m) => m === 420 || (Math.abs(m - 420) / maxMin) * plotH >= 13
  );

  const stepW = plotW / rows.length;
  const barW = Math.max(8, Math.min(34, stepW * 0.6));
  // 窄螢幕（如 12 個月擠在 320px）時，標籤省略「月／年」、數值只顯示選取中的那根，避免文字重疊
  const labelFor = (r: PeriodStatsRow) =>
    stepW < (r.label.length > 3 ? 44 : 28)
      ? r.label.replace(/\s*[月年]$/, "")
      : r.label;
  const showAllValues = stepW >= 30;
  const foundIndex = nonEmptyRows.findIndex((r) => r.key === selectedKey);
  const selectedIndex = foundIndex >= 0 ? foundIndex : nonEmptyRows.length - 1;
  const selectedRow = nonEmptyRows[selectedIndex];
  const scrub = getScrubProps({
    count: nonEmptyRows.length,
    selectedIndex,
    indexForX: (x) => {
      const slot = Math.max(
        0,
        Math.min(rows.length - 1, Math.floor((x - padLeft) / stepW))
      );
      const hit = nonEmptyRows.indexOf(rows[slot]);
      return hit >= 0 ? hit : selectedIndex;
    },
    onSelect: (i) => setSelectedKey(nonEmptyRows[i].key),
    width,
    valueText: `${selectedRow.label}，平均 ${formatDurationShort(
      selectedRow.stats.avgDurationMin
    )}，${selectedRow.stats.count} 筆`,
  });

  return (
    <div ref={chartRef} className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-1 text-xs text-slate-300 bg-[#0b101d] border border-[#232e48] rounded-xl px-3 py-2">
        <span className="font-mono font-semibold text-indigo-300">
          {selectedRow.key} ({selectedRow.stats.count} 筆實測)
        </span>
        <span className="font-mono text-[11px] sm:text-xs text-slate-400">
          {offsetMinutesToTime(selectedRow.stats.avgSleepOffsetMin)} →{" "}
          {offsetMinutesToTime(selectedRow.stats.avgWakeMin)}
        </span>
        <span className="font-semibold text-teal-300 font-mono">
          {formatDurationShort(selectedRow.stats.avgDurationMin)} · ≥7h{" "}
          {selectedRow.stats.goalMetPct}%
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={SVG_CLASS}
        style={SVG_STYLE}
        aria-label="平均時長長條圖，用左右方向鍵切換"
        {...scrub}
      >
        {shownTicks.map((m) => {
          const y = padTop + ((maxMin - m) / maxMin) * plotH;
          const isGoal = m === 420;
          return (
            <g key={m}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={isGoal ? "#2dd4bf" : "#1e293b"}
                strokeDasharray={isGoal ? "4 3" : undefined}
              />
              <text
                x={padLeft - 5}
                y={y + 3.5}
                textAnchor="end"
                fontSize={AXIS_FONT}
                fill={isGoal ? "#2dd4bf" : AXIS_COLOR}
                fontFamily="monospace"
              >
                {m / 60}h
              </text>
            </g>
          );
        })}

        {rows.map((r, idx) => {
          const slotX = padLeft + idx * stepW;
          const x = slotX + (stepW - barW) / 2;
          if (r.stats.count === 0) {
            return (
              <g key={r.key}>
                <text
                  x={x + barW / 2}
                  y={padTop + plotH - 6}
                  textAnchor="middle"
                  fontSize={AXIS_FONT}
                  fill="#64748b"
                  fontFamily="monospace"
                >
                  —
                </text>
                <text
                  x={x + barW / 2}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize={AXIS_FONT}
                  fill={AXIS_COLOR}
                >
                  {labelFor(r)}
                </text>
              </g>
            );
          }
          const avg = r.stats.avgDurationMin;
          const h = Math.max(4, (Math.min(maxMin, avg) / maxMin) * plotH);
          const y = padTop + plotH - h;
          const fill = avg >= 420 ? "#2dd4bf" : "#818cf8";
          const isSelected = r.key === selectedRow.key;

          return (
            <g key={r.key}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx={Math.min(5, barW / 2)}
                fill={fill}
                opacity={isSelected ? 1 : 0.78}
                stroke={isSelected ? "#f8fafc" : "none"}
                strokeWidth={isSelected ? 1.5 : 0}
              />
              {(showAllValues || isSelected) && (
                <text
                  x={Math.max(
                    padLeft + 14,
                    Math.min(width - padRight - 14, x + barW / 2)
                  )}
                  y={y - 5}
                  textAnchor="middle"
                  fontSize={AXIS_FONT}
                  fill={isSelected ? "#ffffff" : "#e2e8f0"}
                  fontWeight={isSelected ? "bold" : "normal"}
                  fontFamily="monospace"
                >
                  {(avg / 60).toFixed(1)}h
                </text>
              )}
              <text
                x={x + barW / 2}
                y={height - 6}
                textAnchor="middle"
                fontSize={AXIS_FONT}
                fill={isSelected ? "#e2e8f0" : AXIS_COLOR}
                fontWeight={isSelected ? "bold" : "normal"}
              >
                {labelFor(r)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
