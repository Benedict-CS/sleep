"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Edit3, Plus, Trash2 } from "lucide-react";
import {
  deleteSleepLog,
  getInstantCachedLogs,
  loadSleepLogs,
  saveSleepLog,
} from "@/lib/sleep-client";
import { formatDurationShort } from "@/lib/sleep-parser";
import {
  buildEstimatedLogForDate,
  formatSleepDateTimeRange,
  getLocalDateString,
} from "@/lib/sleep-stats";
import { shiftMonth } from "@/lib/sleep-form";
import { useToday } from "@/lib/use-today";
import type { SleepLog } from "@/lib/types";
import SleepLogModal from "@/components/SleepLogModal";
import ErrorBanner from "@/components/ErrorBanner";
import Toast, { useToast } from "@/components/Toast";

/** 「2026-12-21」→「12/21（一）起床紀錄」，與其他頁面的日期格式一致 */
function formatWakeHeading(ymd: string): string {
  const [y, m, d] = ymd.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return `${ymd} 起床紀錄`;
  const weekday = "日一二三四五六"[new Date(y, m - 1, d).getDay()];
  return `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}（${weekday}）起床紀錄`;
}

export default function CalendarPage() {
  const [logs, setLogs] = useState<SleepLog[]>(() => getInstantCachedLogs());
  const [previewMode, setPreviewMode] = useState(false);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 至少成功讀過一次（或有本機快取）才能新增，避免不知道已有紀錄而覆寫同一天
  const [ready, setReady] = useState(() => getInstantCachedLogs().length > 0);
  const [loadFailed, setLoadFailed] = useState(false);
  const currentToday = useToday();
  const [monthKey, setMonthKey] = useState(() => currentToday.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(currentToday);

  // Quick add/edit modal state
  const [showForm, setShowForm] = useState(false);
  const [editingLog, setEditingLog] = useState<SleepLog | null>(null);
  const actionBusyRef = useRef(false);
  const { toast, showToast, clearToast } = useToast();

  const refresh = useCallback(async (force = false) => {
    try {
      const res = await loadSleepLogs(force);
      setLogs(res.logs);
      setPreviewMode(res.previewMode);
      setReady(true);
      setLoadFailed(false);
      setError(null);
    } catch (err: any) {
      setLoadFailed(true);
      setError(err?.message || "讀取睡眠資料失敗");
    }
  }, []);

  const goToMonth = useCallback(
    (delta: number) => {
      const next = shiftMonth(monthKey, delta);
      const today = getLocalDateString();
      setMonthKey(next);
      setSelectedDate(next === today.slice(0, 7) ? today : `${next}-01`);
    },
    [monthKey]
  );

  // 跨日後從背景回來，原本選的是「今天」就跟著換到新的今天
  const lastTodayRef = useRef(currentToday);
  useEffect(() => {
    const previous = lastTodayRef.current;
    if (previous === currentToday) return;
    lastTodayRef.current = currentToday;
    if (selectedDate === previous && !showForm) {
      setSelectedDate(currentToday);
      setMonthKey(currentToday.slice(0, 7));
    }
  }, [currentToday, selectedDate, showForm]);

  async function handleFillSelectedDate() {
    if (actionBusyRef.current) return;
    const est = buildEstimatedLogForDate(selectedDate, logs);
    if (!est) return;
    if (logs.some((l) => !l.deleted_at && l.id === est.id)) {
      est.id = `sleep_${selectedDate}_est_${Date.now()}`;
    }
    actionBusyRef.current = true;
    setFilling(true);
    setError(null);
    try {
      await saveSleepLog(est, previewMode);
      await refresh(true);
      showToast(`已補記 ${selectedDate.slice(5).replace("-", "/")}`);
    } catch (err: any) {
      setError(err?.message || "補記失敗，請稍後再試");
      showToast("補記失敗，請稍後再試");
    } finally {
      actionBusyRef.current = false;
      setFilling(false);
    }
  }

  async function handleDelete(log: SleepLog) {
    if (actionBusyRef.current) return;
    const what =
      log.status === "special"
        ? `${log.wake_date.slice(5).replace("-", "/")} ${log.note || "特殊紀錄"}`
        : formatSleepDateTimeRange(log) ||
          log.wake_date.slice(5).replace("-", "/");
    if (!confirm(`確定刪除這筆睡眠紀錄？\n${what}`)) return;
    actionBusyRef.current = true;
    setError(null);
    try {
      await deleteSleepLog(log.id, previewMode);
      await refresh(true);
      showToast("已刪除");
    } catch (err: any) {
      setError(err?.message || "刪除失敗");
      showToast("刪除失敗，請稍後再試");
    } finally {
      actionBusyRef.current = false;
    }
  }

  useEffect(() => {
    refresh();
    const handler = () => refresh(true);
    window.addEventListener("sleep:data_changed", handler);
    return () => window.removeEventListener("sleep:data_changed", handler);
  }, [refresh]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (showForm || e.altKey || e.ctrlKey || e.metaKey) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") goToMonth(-1);
      if (e.key === "ArrowRight") goToMonth(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showForm, goToMonth]);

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
  const hasNightSleep = selectedLogs.some(
    (l) => !l.is_nap && l.status !== "in_progress"
  );
  // 只有過去的日期才提供平均補記（今天與未來日期尚未結束）
  const estimatedForSelected =
    !hasNightSleep && selectedDate < currentToday
      ? buildEstimatedLogForDate(selectedDate, logs)
      : null;
  // 前後 7 天資料不足時會改用當月／當年平均，按鈕文字要照實顯示
  const estimateScope =
    /\((.+)\)/.exec(estimatedForSelected?.note || "")?.[1] ?? "";

  const currentMonthKey = currentToday.slice(0, 7);

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => goToMonth(-1)}
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-xl hover:bg-[#1a2238] text-slate-300 cursor-pointer active:scale-95"
            aria-label="上個月"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <h1 className="text-base font-bold font-mono text-slate-100">
              {monthKey} 睡眠月曆
            </h1>
            {monthKey !== currentMonthKey && (
              <button
                onClick={() => {
                  setMonthKey(currentMonthKey);
                  setSelectedDate(currentToday);
                }}
                className="min-h-[40px] text-xs px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
              >
                回到本月
              </button>
            )}
          </div>
          <button
            onClick={() => goToMonth(1)}
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-xl hover:bg-[#1a2238] text-slate-300 cursor-pointer active:scale-95"
            aria-label="下個月"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] text-slate-400 font-semibold">
          {["日", "一", "二", "三", "四", "五", "六"].map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((day, idx) => {
            if (!day) return <div key={`empty_${idx}`} />;
            const dateStr = `${monthKey}-${String(day).padStart(2, "0")}`;
            const dayLogs = logByDate.get(dateStr) || [];
            const nightLog =
              dayLogs.find((x) => !x.is_nap && x.status !== "in_progress") ||
              null;
            const inProgressLog =
              dayLogs.find((x) => x.status === "in_progress") || null;
            const napLogs = dayLogs.filter(
              (x) => x.is_nap && x.status !== "in_progress"
            );
            const mainLog = nightLog || inProgressLog;
            const dur = mainLog?.duration_min ?? 0;

            let tone = "bg-[#0b101d] border-[#232e48] text-slate-400";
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
            } else if (napLogs.length > 0) {
              tone = "bg-sky-500/15 border-sky-400/35 text-sky-200";
            }

            const isSelected = selectedDate === dateStr;
            const isToday = dateStr === currentToday;
            const summary = mainLog
              ? mainLog.status === "special"
                ? `特殊日 ${mainLog.note || ""}`
                : mainLog.status === "in_progress"
                ? "睡眠中"
                : `${mainLog.status === "estimated" ? "補記 " : ""}${formatDurationShort(dur)}`
              : napLogs.length > 0
              ? "午睡"
              : "無紀錄";

            return (
              <button
                key={dateStr}
                onClick={() => setSelectedDate(dateStr)}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${month} 月 ${day} 日${isToday ? "（今天）" : ""}，${summary}`}
                className={`min-h-[44px] sm:min-h-[54px] rounded-xl border py-2 sm:py-2.5 px-0.5 sm:px-1.5 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 ${tone} ${
                  isSelected ? "ring-2 ring-white/80 scale-[1.03]" : ""
                }`}
              >
                <span
                  className={`text-xs sm:text-sm font-mono font-bold leading-none ${
                    isToday
                      ? "px-1.5 py-0.5 -my-0.5 rounded-full bg-indigo-300 text-slate-950"
                      : ""
                  }`}
                >
                  {day}
                </span>
                <span className="text-[11px] font-mono mt-1 leading-none whitespace-nowrap tracking-tighter">
                  {mainLog
                    ? mainLog.status === "special"
                      ? "特殊"
                      : mainLog.status === "in_progress"
                      ? "睡眠中"
                      : `${(dur / 60).toFixed(1)}h`
                    : napLogs.length > 0
                    ? "午睡"
                    : "\u00A0"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-center flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-400">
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
            <span className="w-2.5 h-2.5 rounded bg-sky-400/70" /> 僅午睡
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-purple-400/70" /> 特殊日
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-slate-500/70 border border-dashed border-slate-300" /> 補記
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-300" /> 今天
          </span>
        </div>
      </div>

      {/* 選定日期明細 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-xs font-mono font-bold text-indigo-300">
            {formatWakeHeading(selectedDate)}
          </h2>
          <div className="flex items-center gap-2 flex-wrap">
            {estimatedForSelected && (
              <button
                onClick={handleFillSelectedDate}
                disabled={filling}
                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 text-xs font-semibold hover:bg-indigo-500/25 disabled:opacity-50 cursor-pointer active:scale-95"
              >
                {filling ? "補記中…" : `以${estimateScope.replace("±7日", " ±7 天")}平均補記這天`}
              </button>
            )}
            <button
              onClick={() => {
                setEditingLog(null);
                setShowForm(true);
              }}
              disabled={!ready}
              className="min-h-[44px] disabled:opacity-50 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#151d30] border border-[#232e48] text-slate-200 hover:text-indigo-200 text-xs font-semibold cursor-pointer active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              新增紀錄
            </button>
          </div>
        </div>

        {selectedLogs.length === 0 ? (
          <div className="text-xs text-slate-400 py-1">
            {ready ? (
              "這天沒有紀錄"
            ) : loadFailed ? (
              <button
                onClick={() => {
                  setLoadFailed(false);
                  refresh(true);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 font-semibold cursor-pointer active:scale-95"
              >
                重新讀取
              </button>
            ) : (
              "讀取睡眠紀錄中…"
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
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {l.status === "special" ? (
                    <div className="text-purple-200">
                      {l.note || "特殊紀錄"}
                    </div>
                  ) : l.status === "in_progress" ? (
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-slate-200 flex items-center gap-1.5 flex-wrap">
                        {l.sleep_at || "--"} → --
                        {l.is_nap && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25 font-sans">
                            午睡
                          </span>
                        )}
                      </span>
                      <span className="text-indigo-300 font-semibold font-sans">
                        進行中
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between font-mono gap-2">
                      <span className="text-slate-200 flex items-center gap-1.5 flex-wrap">
                        {l.sleep_at || "--"} → {l.wake_at || "--"}
                        {l.status === "estimated" && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200 font-sans">
                            平均補記
                          </span>
                        )}
                        {l.is_nap && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25 font-sans">
                            午睡
                          </span>
                        )}
                      </span>
                      <span className="text-teal-300 font-bold shrink-0">
                        {formatDurationShort(l.duration_min ?? 0)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center shrink-0 -mr-1.5">
                  <button
                    onClick={() => {
                      setEditingLog(l);
                      setShowForm(true);
                    }}
                    className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-[#1a2238] cursor-pointer active:scale-95"
                    aria-label="編輯這筆紀錄"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(l)}
                    className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-300 hover:bg-[#1a2238] cursor-pointer active:scale-95"
                    aria-label="刪除這筆紀錄"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {l.note && l.status !== "special" && (
                <div className="text-slate-400">{l.note}</div>
              )}
            </div>
          ))
        )}
      </div>

      {showForm && (
        <SleepLogModal
          logs={logs}
          previewMode={previewMode}
          editingLog={editingLog}
          initialWakeDate={selectedDate}
          onClose={() => setShowForm(false)}
          onSaved={async (savedDate, message) => {
            setShowForm(false);
            setMonthKey(savedDate.slice(0, 7));
            setSelectedDate(savedDate);
            await refresh(true);
            showToast(message);
          }}
        />
      )}

      <Toast toast={toast} onDone={clearToast} />
    </div>
  );
}
