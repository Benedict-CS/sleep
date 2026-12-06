"use client";

import { useState } from "react";
import {
  calcDurationMinutes,
  formatDurationShort,
  formatTimeAMPM,
  timeToMinutes,
} from "@/lib/sleep-parser";
import type { PeriodStatsRow } from "@/lib/sleep-stats";
import type { SleepLog } from "@/lib/types";

/**
 * 睡眠時段帶狀圖 (Sleep Window Band Chart) - 100% 原生 React 19 SVG
 * Y 軸以午夜 00:00 為基準，往上到 21:00 (-180)，往下到 13:00 (+780)
 */
export function SleepWindowSvgChart({ logs }: { logs: SleepLog[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
      <div className="h-44 flex items-center justify-center text-xs text-slate-500">
        尚無足夠睡眠區間資料
      </div>
    );
  }

  const width = 640;
  const height = 230;
  const padLeft = 44;
  const padRight = 14;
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

  const yTicks: number[] = [];
  for (
    let t = Math.ceil(minOffset / 120) * 120;
    t <= maxWake;
    t += 120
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
  const selected = valid.find((l) => l.id === selectedId) || valid[valid.length - 1];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-300 bg-[#0b101d] border border-[#232e48] rounded-xl px-3 py-2">
        <span className="font-mono text-indigo-300 flex items-center gap-1.5">
          {selected.wake_date}
          {selected.status === "estimated" && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200">
              平均補記
            </span>
          )}
        </span>
        <span>
          {selected.sleep_at ? formatTimeAMPM(selected.sleep_at) : "--"} →{" "}
          {selected.wake_at ? formatTimeAMPM(selected.wake_at) : "--"}
        </span>
        <span className="font-semibold text-teal-300">
          {formatDurationShort(selected.duration_min ?? 0)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none overflow-visible"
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
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill={isMidnight ? "#a5b4fc" : "#64748b"}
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
          const x = padLeft + idx * stepW + (stepW - barW) / 2;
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
            <g
              key={l.id}
              onClick={() => setSelectedId(l.id)}
              className="cursor-pointer"
            >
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
              {(idx === 0 ||
                idx === valid.length - 1 ||
                idx % Math.max(1, Math.floor(valid.length / 5)) === 0) && (
                <text
                  x={x + barW / 2}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize="9"
                  fill="#64748b"
                  fontFamily="monospace"
                >
                  {l.wake_date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-end gap-4 text-[11px] text-slate-400">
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
 * 睡眠時長趨勢折線圖 - 原生 SVG
 */
export function SleepDurationSvgChart({ logs }: { logs: SleepLog[] }) {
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
      <div className="h-40 flex items-center justify-center text-xs text-slate-500">
        至少需要 2 筆紀錄才會繪製趨勢線
      </div>
    );
  }

  const width = 640;
  const height = 190;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 24;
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
  const yTicks = Array.from(
    new Set([minMin, 240, 360, 420, 480, 540, maxMin])
  )
    .filter((m) => m >= minMin && m <= maxMin)
    .sort((a, b) => a - b);

  const points = valid.map((l, idx) => {
    const x = padLeft + (idx / (valid.length - 1)) * plotW;
    const y = yForMin(l.duration_min ?? 0);
    return { x, y, log: l };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    padTop + plotH
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
        <defs>
          <linearGradient id="sleepDurGrad" x1="0" y1="0" x2="0" y2="1">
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
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill={isGoal ? "#2dd4bf" : "#64748b"}
                fontFamily="monospace"
              >
                {m / 60}h
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#sleepDurGrad)" />
        <path d={linePath} fill="none" stroke="#818cf8" strokeWidth="2" />

        {points.map((p, idx) => {
          const dur = p.log.duration_min ?? 0;
          const isEstimated = p.log.status === "estimated";
          const color = isEstimated
            ? "#64748b"
            : dur >= 420
            ? "#2dd4bf"
            : dur >= 360
            ? "#a5b4fc"
            : "#fbbf24";
          return (
            <g key={p.log.id}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isEstimated ? 3 : 2.6}
                fill={color}
                stroke={isEstimated ? "#cbd5e1" : "none"}
                strokeWidth={isEstimated ? 1 : 0}
                strokeDasharray={isEstimated ? "2 1.5" : undefined}
              >
                <title>
                  {p.log.wake_date} {formatDurationShort(dur)}
                  {isEstimated ? "（平均補記）" : ""}
                </title>
              </circle>
              {(idx === 0 ||
                idx === points.length - 1 ||
                idx % Math.max(1, Math.floor(points.length / 5)) === 0) && (
                <text
                  x={p.x}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize="9"
                  fill="#64748b"
                  fontFamily="monospace"
                >
                  {p.log.wake_date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-end gap-4 text-[11px] text-slate-400">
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
 * 月度 / 年度平均時長柱狀圖 - 原生 SVG
 */
export function PeriodAvgBarSvgChart({ rows }: { rows: PeriodStatsRow[] }) {
  if (rows.length === 0 || rows.every((r) => r.stats.count === 0)) {
    return (
      <div className="h-36 flex items-center justify-center text-xs text-slate-500">
        尚無統計資料
      </div>
    );
  }

  const width = 640;
  const height = 175;
  const padLeft = 36;
  const padRight = 12;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxAvg = Math.max(
    480,
    ...rows.filter((r) => r.stats.count > 0).map((r) => r.stats.avgDurationMin)
  );
  const maxMin = Math.max(540, Math.ceil((maxAvg + 15) / 60) * 60);
  const tickStep = maxMin > 720 ? 120 : 60;
  const yTicks: number[] = [360, 420];
  for (let m = 480; m < maxMin; m += tickStep) {
    if (!yTicks.includes(m)) yTicks.push(m);
  }
  yTicks.sort((a, b) => a - b);

  const stepW = plotW / rows.length;
  const barW = Math.max(14, Math.min(38, stepW * 0.58));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
      {yTicks.map((m) => {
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
              y={y + 3}
              textAnchor="end"
              fontSize="10"
              fill={isGoal ? "#2dd4bf" : "#64748b"}
              fontFamily="monospace"
            >
              {m / 60}h
            </text>
          </g>
        );
      })}

      {rows.map((r, idx) => {
        const x = padLeft + idx * stepW + (stepW - barW) / 2;
        if (r.stats.count === 0) {
          return (
            <g key={r.key}>
              <text
                x={x + barW / 2}
                y={padTop + plotH - 6}
                textAnchor="middle"
                fontSize="10"
                fill="#64748b"
                fontFamily="monospace"
              >
                —
              </text>
              <text
                x={x + barW / 2}
                y={height - 6}
                textAnchor="middle"
                fontSize="10"
                fill="#94a3b8"
              >
                {r.label}
              </text>
            </g>
          );
        }
        const avg = r.stats.avgDurationMin;
        const h = Math.max(4, (Math.min(maxMin, avg) / maxMin) * plotH);
        const y = padTop + plotH - h;
        const fill = avg >= 420 ? "#2dd4bf" : "#818cf8";
        return (
          <g key={r.key}>
            <rect x={x} y={y} width={barW} height={h} rx={5} fill={fill} opacity={0.85} />
            <text
              x={x + barW / 2}
              y={y - 4}
              textAnchor="middle"
              fontSize="9.5"
              fill="#e2e8f0"
              fontFamily="monospace"
            >
              {(avg / 60).toFixed(1)}h
            </text>
            <text
              x={x + barW / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize="10"
              fill="#94a3b8"
            >
              {r.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
