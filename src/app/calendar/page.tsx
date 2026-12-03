"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  getInstantCachedLogs,
  loadSleepLogs,
  saveSleepLog,
} from "@/lib/sleep-client";
import { formatDurationLabel, formatTimeAMPM } from "@/lib/sleep-parser";
import { buildEstimatedLogForDate, getLocalDateString } from "@/lib/sleep-stats";
import type { SleepLog } from "@/lib/types";

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map((n) => parseInt(n, 10));
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function CalendarPage() {
  const [logs, setLogs] = useState<SleepLog[]>(() => getInstantCachedLogs());
  const [previewMode, setPreviewMode] = useState(false);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [monthKey, setMonthKey] = useState(() => getLocalDateString().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateString());

  const refresh = useCallback(async () => {
    try {
      const res = await loadSleepLogs();
      setLogs(res.logs);
      setPreviewMode(res.previewMode);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "讀取睡眠資料失敗");
    }
  }, []);

  async function handleFillSelectedDate() {
    const est = buildEstimatedLogForDate(selectedDate, logs);
    if (!est) return;
    setFilling(true);
    setError(null);
    try {
      await saveSleepLog(est, previewMode);
      await refresh();
    } catch (err: any) {
      setError(err?.message || "補記失敗，請稍後再試");
    } finally {
      setFilling(false);
    }
  }

  useEffect(() => {
    refresh();
    const handler = () => refresh();
    window.addEventListener("sleep:data_changed", handler);
    return () => window.removeEventListener("sleep:data_changed", handler);
  }, [refresh]);

  const year = parseInt(monthKey.slice(0, 4), 10);
  const month = parseInt(monthKey.slice(5, 7), 10);
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const logByDate = new Map<string, SleepLog[]>();
  for (const l of logs) {
    if (l.deleted_at || l.month_key !== monthKey) continue;
    const arr = logByDate.get(l.wake_date) || [];
    arr.push(l);
    logByDate.set(l.wake_date, arr);
  }

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const selectedLogs = logs.filter(
    (l) => !l.deleted_at && l.wake_date === selectedDate
  );
  const estimatedForSelected =
    selectedLogs.length === 0 ? buildEstimatedLogForDate(selectedDate, logs) : null;

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs rounded-xl px-3 py-2">
          {error}
        </div>
      )}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-lg hover:bg-[#1a2238] text-slate-300 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base font-bold font-mono text-slate-100">
            {monthKey} 睡眠月曆
          </h1>
          <button
            onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-lg hover:bg-[#1a2238] text-slate-300 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500 font-semibold">
          {["日", "一", "二", "三", "四", "五", "六"].map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((day, idx) => {
            if (!day) return <div key={`empty_${idx}`} />;
            const dateStr = `${monthKey}-${String(day).padStart(2, "0")}`;
            const dayLogs = logByDate.get(dateStr) || [];
            const mainLog =
              dayLogs.find((x) => !x.is_nap && x.status !== "in_progress") ||
              dayLogs.find((x) => x.status !== "in_progress") ||
              dayLogs[0] ||
              null;
            const dur = mainLog?.duration_min ?? 0;

            let tone = "bg-[#0b101d] border-[#232e48] text-slate-500";
            if (mainLog) {
              if (mainLog.status === "special") {
                tone = "bg-purple-500/20 border-purple-400/40 text-purple-200";
              } else if (mainLog.status === "in_progress") {
                tone = "bg-indigo-500/15 border-indigo-400/40 text-indigo-200";
              } else if (mainLog.status === "estimated") {
                tone =
                  "bg-slate-600/20 border-dashed border-slate-400/50 text-slate-300";
              } else if (dur >= 420) {
                tone = "bg-teal-500/20 border-teal-400/40 text-teal-200";
              } else if (dur >= 360) {
                tone = "bg-indigo-500/20 border-indigo-400/40 text-indigo-200";
              } else {
                tone = "bg-amber-500/20 border-amber-400/40 text-amber-200";
              }
            }

            const isSelected = selectedDate === dateStr;

            return (
              <button
                key={dateStr}
                onClick={() => setSelectedDate(dateStr)}
                className={`rounded-xl border py-2 px-1 flex flex-col items-center justify-center transition-all cursor-pointer ${tone} ${
                  isSelected ? "ring-2 ring-white/80 scale-[1.03]" : ""
                }`}
              >
                <span className="text-xs font-mono font-bold">{day}</span>
                <span className="text-[9px] font-mono mt-0.5 leading-none">
                  {mainLog
                    ? mainLog.status === "special"
                      ? "特殊"
                      : mainLog.status === "in_progress"
                      ? "進行中"
                      : `${(dur / 60).toFixed(1)}h`
                    : "·"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-4 pt-1 text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-teal-400/70" /> ≥ 7h
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-indigo-400/70" /> 6–7h
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-amber-400/70" /> &lt; 6h
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-purple-400/70" /> 特殊日
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-slate-500/70 border border-dashed border-slate-300" /> 補記
          </span>
        </div>
      </div>

      {/* 選定日期明細 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-2">
        <div className="text-xs font-mono font-bold text-indigo-300">
          {selectedDate} 紀錄明細
        </div>
        {selectedLogs.length === 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>這天沒有記錄</span>
            {estimatedForSelected && (
              <button
                onClick={handleFillSelectedDate}
                disabled={filling}
                className="px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 font-semibold hover:bg-indigo-500/25 cursor-pointer"
              >
                {filling ? "補記中…" : "以 ±7 天平均補記這天"}
              </button>
            )}
          </div>
        ) : (
          selectedLogs.map((l) => (
            <div
              key={l.id}
              className={`bg-[#0b101d] border rounded-xl px-3 py-2 text-xs space-y-1 ${
                l.status === "estimated"
                  ? "border-dashed border-slate-500/60"
                  : "border-[#232e48]"
              }`}
            >
              {l.status === "special" ? (
                <div className="text-purple-200">{l.note || "特殊紀錄"}</div>
              ) : l.status === "in_progress" ? (
                <div className="flex items-center justify-between font-mono">
                  <span className="text-slate-200">
                    {l.sleep_at ? formatTimeAMPM(l.sleep_at) : "--"} → --
                  </span>
                  <span className="text-indigo-300 font-semibold font-sans">
                    進行中
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between font-mono">
                  <span className="text-slate-200 flex items-center gap-1.5">
                    {l.sleep_at ? formatTimeAMPM(l.sleep_at) : "--"} →{" "}
                    {l.wake_at ? formatTimeAMPM(l.wake_at) : "--"}
                    {l.status === "estimated" && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200 font-sans">
                        平均補記
                      </span>
                    )}
                  </span>
                  <span className="text-teal-300 font-bold">
                    {formatDurationLabel(l.duration_min ?? 0)}
                  </span>
                </div>
              )}
              {l.note && l.status !== "special" && (
                <div className="text-slate-400">{l.note}</div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
