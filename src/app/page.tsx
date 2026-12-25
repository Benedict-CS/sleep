"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Copy,
  Edit3,
  Moon,
  Plus,
  Sun,
  Trash2,
} from "lucide-react";
import {
  deleteSleepLog,
  getAuthHint,
  getInstantCachedLogs,
  loadSleepLogs,
  saveSleepLog,
} from "@/lib/sleep-client";
import {
  calcDurationMinutes,
  exportLogsToClassicText,
  formatDurationShort,
} from "@/lib/sleep-parser";
import {
  LONG_IN_PROGRESS_MINUTES,
  computeSleepStats,
  formatSleepDateTimeRange,
  getInProgressElapsedMinutes,
  getWakeDateForSleep,
  getLocalDateString,
  offsetMinutesToTime,
  roundCurrentDateTimeForUser,
} from "@/lib/sleep-stats";
import { findOwnSavedLog, shiftMonth } from "@/lib/sleep-form";
import { SLEEP_STARTED_EVENT } from "@/lib/season";
import { useToday } from "@/lib/use-today";
import type { SleepLog } from "@/lib/types";
import SleepLogModal from "@/components/SleepLogModal";
import ErrorBanner from "@/components/ErrorBanner";
import Toast, { useToast } from "@/components/Toast";

function mmdd(ymd: string): string {
  return ymd.slice(5).replace("-", "/");
}

export default function HomePage() {
  const [logs, setLogs] = useState<SleepLog[]>(() => getInstantCachedLogs());
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(
    () => getInstantCachedLogs().length === 0
  );
  // 至少成功讀過一次（或有本機快取）才能新增，避免不知道已有紀錄而覆寫同一天
  const [ready, setReady] = useState(() => getInstantCachedLogs().length > 0);
  const [error, setError] = useState<string | null>(null);
  const today = useToday();
  const currentMonthKey = today.slice(0, 7);
  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // 逾時後可能其實已存進雲端；重按「準備睡覺」沿用同一個編號，不會多出第二筆進行中
  const pendingLiveIdRef = useRef<string | null>(null);

  // Modal state
  const [showForm, setShowForm] = useState(false);
  const [editingLog, setEditingLog] = useState<SleepLog | null>(null);
  const [modalInitialWakeDate, setModalInitialWakeDate] = useState(() =>
    getLocalDateString()
  );
  const [modalNotice, setModalNotice] = useState<string | null>(null);
  const [modalStartAsCompleted, setModalStartAsCompleted] = useState(false);
  const { toast, showToast, clearToast } = useToast();

  const refresh = useCallback(async (force = false) => {
    try {
      const res = await loadSleepLogs(force);
      setLogs(res.logs);
      setPreviewMode(res.previewMode);
      setReady(true);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "讀取資料失敗");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const handler = () => refresh(true);
    window.addEventListener("sleep:data_changed", handler);
    return () => window.removeEventListener("sleep:data_changed", handler);
  }, [refresh]);

  // 跨月後從背景回來，原本停在「本月」的話就跟著換到新的本月
  const lastMonthRef = useRef(currentMonthKey);
  useEffect(() => {
    const previous = lastMonthRef.current;
    if (previous === currentMonthKey) return;
    lastMonthRef.current = currentMonthKey;
    setMonthKey((m) => (m === previous ? currentMonthKey : m));
  }, [currentMonthKey]);

  // 睡眠進行中時每分鐘更新「已睡」時間（純本機計時，不連網）
  const [, setTick] = useState(0);
  const hasInProgress = logs.some(
    (l) => !l.deleted_at && l.status === "in_progress"
  );
  useEffect(() => {
    if (!hasInProgress) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, [hasInProgress]);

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
      if (e.key === "ArrowLeft") setMonthKey((m) => shiftMonth(m, -1));
      if (e.key === "ArrowRight") setMonthKey((m) => shiftMonth(m, 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showForm]);

  const inProgressLog = logs.find(
    (l) => !l.deleted_at && l.status === "in_progress"
  );
  const monthLogs = logs.filter(
    (l) => !l.deleted_at && l.month_key === monthKey && l.status !== "in_progress"
  );
  const monthStats = computeSleepStats(monthLogs);
  const inProgressElapsed = inProgressLog
    ? getInProgressElapsedMinutes(inProgressLog)
    : 0;

  function openNewForm() {
    setEditingLog(null);
    // 「記一筆睡眠」預設記錄「今天起床」的這一晚
    setModalInitialWakeDate(getLocalDateString());
    setModalNotice(null);
    setModalStartAsCompleted(false);
    setShowForm(true);
  }

  function openEditForm(
    log: SleepLog,
    options?: { notice?: string; startAsCompleted?: boolean }
  ) {
    setEditingLog(log);
    setModalInitialWakeDate(log.wake_date);
    setModalNotice(options?.notice ?? null);
    setModalStartAsCompleted(Boolean(options?.startAsCompleted));
    setShowForm(true);
  }

  async function handleStartSleep() {
    if (savingRef.current) return;
    if (logs.some((l) => !l.deleted_at && l.status === "in_progress")) return;
    savingRef.current = true;
    setSaving(true);
    try {
      // 取整若跨過午夜（如 23:58 → 00:00），日期一併進到隔天
      const rounded = roundCurrentDateTimeForUser(
        new Date(),
        getAuthHint()?.user
      );
      const sleepDate = rounded.date;
      const nowIso = new Date().toISOString();
      // 上次其實有存成功且已同步回來：那個編號已是另一段睡眠，不能再用，否則會蓋掉它
      if (logs.some((l) => l.id === pendingLiveIdRef.current)) {
        pendingLiveIdRef.current = null;
      }
      pendingLiveIdRef.current ??= `sleep_live_${Date.now()}`;
      const log: SleepLog = {
        id: pendingLiveIdRef.current,
        wake_date: sleepDate,
        month_key: sleepDate.slice(0, 7),
        year: parseInt(sleepDate.slice(0, 4), 10),
        sleep_at: rounded.time,
        wake_at: null,
        duration_min: null,
        status: "in_progress",
        is_nap: false,
        note: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await saveSleepLog(log, previewMode);
      pendingLiveIdRef.current = null;
      await refresh(true);
      showToast(`已開始記錄 · ${rounded.time} 入睡`);
      // 聖誕節當天，SeasonalTheme 會讓雪橇飛過
      window.dispatchEvent(new Event(SLEEP_STARTED_EVENT));
    } catch (err: any) {
      setError(err?.message || "開始睡眠紀錄失敗");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleWakeUp(liveLog: SleepLog, asNap = false) {
    if (savingRef.current) return;
    // 只比 HH:MM 會把「隔了一整天才按起床」誤算成很短的睡眠；改用實際經過時間判斷
    const now = new Date();
    const elapsedMin = getInProgressElapsedMinutes(liveLog, now);
    if (elapsedMin > LONG_IN_PROGRESS_MINUTES) {
      openEditForm(liveLog, {
        startAsCompleted: true,
        notice: `這筆睡眠已進行約 ${Math.floor(
          elapsedMin / 60
        )} 小時，可能忘了按「起床了」。請確認入睡日期與起床時間後再儲存。`,
      });
      return;
    }
    const sleepAt = liveLog.sleep_at || "01:00";
    // 上次按「起床了」已存好、只差移除進行中這筆：沿用當時的起床時間
    const ownSaved = findOwnSavedLog(logs, liveLog.created_at, liveLog.id);
    const wakeTime =
      ownSaved?.sleep_at === sleepAt && ownSaved.wake_at
        ? ownSaved.wake_at
        : roundCurrentDateTimeForUser(now, getAuthHint()?.user).time;
    const dur = calcDurationMinutes(sleepAt, wakeTime);
    // 剛按就起床（0 分鐘），或入睡時間被改成比現在晚（會算成將近 24 小時）→ 先確認再存
    if (dur === 0 || dur > LONG_IN_PROGRESS_MINUTES) {
      openEditForm(liveLog, {
        startAsCompleted: true,
        notice:
          dur === 0
            ? "入睡和起床時間相同，請確認時間；若只是誤按，可關閉後選「取消紀錄」。"
            : "入睡時間比現在還晚，請確認入睡與起床時間後再儲存。",
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const sleepDate = liveLog.wake_date || getLocalDateString(now);
      const wakeDate = getWakeDateForSleep(sleepDate, sleepAt, wakeTime);
      const isNap = asNap || Boolean(liveLog.is_nap);

      const others = logs.filter((l) => l !== ownSaved);
      let targetId = liveLog.id;
      const idsToDeleteAfterSave: string[] = [];

      if (isNap) {
        // 編號由開始時間決定：失敗後重按不會多出第二筆午睡
        targetId = `sleep_${wakeDate}_nap_${
          Date.parse(liveLog.created_at) || Date.now()
        }`;
        if (liveLog.id !== targetId) {
          idsToDeleteAfterSave.push(liveLog.id);
        }
      } else {
        const existingMain = others.find(
          (l) =>
            !l.deleted_at &&
            !l.is_nap &&
            l.status !== "in_progress" &&
            l.wake_date === wakeDate
        );
        const canonicalId = `sleep_${wakeDate}`;

        if (existingMain && existingMain.status === "estimated") {
          const canonicalTaken = others.some(
            (l) =>
              !l.deleted_at &&
              l.id === canonicalId &&
              l.id !== liveLog.id &&
              l.id !== existingMain.id
          );
          targetId = !canonicalTaken ? canonicalId : existingMain.id;
          if (existingMain.id !== targetId) {
            idsToDeleteAfterSave.push(existingMain.id);
          }
          if (liveLog.id !== targetId) {
            idsToDeleteAfterSave.push(liveLog.id);
          }
        } else {
          const canAdoptCanonical =
            !existingMain &&
            !others.some(
              (l) =>
                !l.deleted_at && l.id === canonicalId && l.id !== liveLog.id
            );
          targetId = canAdoptCanonical ? canonicalId : liveLog.id;
          if (liveLog.id !== targetId) {
            idsToDeleteAfterSave.push(liveLog.id);
          }
        }
      }

      if (ownSaved && ownSaved.id !== targetId) {
        idsToDeleteAfterSave.push(ownSaved.id);
      }

      const completed: SleepLog = {
        ...liveLog,
        id: targetId,
        wake_date: wakeDate,
        month_key: wakeDate.slice(0, 7),
        year: parseInt(wakeDate.slice(0, 4), 10),
        wake_at: wakeTime,
        duration_min: dur,
        status: "normal",
        is_nap: isNap,
        note: liveLog.note ?? ownSaved?.note ?? null,
        updated_at: new Date().toISOString(),
      };
      const hasDeletes = idsToDeleteAfterSave.some(
        (delId) => delId && delId !== targetId
      );
      await saveSleepLog(completed, previewMode, { notify: !hasDeletes });
      for (const delId of idsToDeleteAfterSave) {
        if (delId && delId !== targetId) {
          await deleteSleepLog(delId, previewMode);
        }
      }
      setMonthKey(wakeDate.slice(0, 7));
      await refresh(true);
      showToast(
        `已記錄${isNap ? "午睡" : ""} ${formatDurationShort(dur)} · ${mmdd(
          wakeDate
        )} 起床`
      );
    } catch (err: any) {
      setError(err?.message || "完成起床紀錄失敗");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleCancelInProgress(id: string) {
    if (savingRef.current) return;
    if (!confirm("確定取消此次進行中的睡眠紀錄？")) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await deleteSleepLog(id, previewMode);
      await refresh(true);
      showToast("已取消這次紀錄");
    } catch (err: any) {
      setError(err?.message || "取消失敗");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleDelete(log: SleepLog) {
    if (savingRef.current) return;
    const what =
      log.status === "special"
        ? `${mmdd(log.wake_date)} ${log.note || "特殊紀錄"}`
        : formatSleepDateTimeRange(log) || mmdd(log.wake_date);
    if (!confirm(`確定刪除這筆睡眠紀錄？\n${what}`)) return;
    savingRef.current = true;
    try {
      await deleteSleepLog(log.id, previewMode);
      await refresh(true);
      showToast("已刪除");
    } catch (err: any) {
      // 清單可能捲到很下面，錯誤橫幅在頁首看不到，所以同時用提示告知
      setError(err?.message || "刪除失敗");
      showToast("刪除失敗，請稍後再試");
    } finally {
      savingRef.current = false;
    }
  }

  async function handleCopyMonth() {
    const text = exportLogsToClassicText(monthLogs);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("此瀏覽器不支援自動複製，請到「設定」的匯入與備份匯出。");
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err: any) {
      setError(err?.message || "複製失敗，請確認瀏覽器剪貼簿權限");
      showToast("複製失敗");
    }
  }

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

      {/* 1. 即時睡眠打卡卡片 */}
      {inProgressLog ? (
        <div className="bg-gradient-to-br from-indigo-950/70 to-[#151d30] border border-indigo-400/40 rounded-2xl p-4 space-y-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-indigo-300 font-semibold flex items-center gap-1.5">
                <Moon className="w-4 h-4 animate-pulse" />
                正在睡眠中
                {inProgressLog.is_nap && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200">
                    午睡
                  </span>
                )}
              </div>
              <div className="text-sm text-slate-200 mt-1 flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs text-slate-400">
                  {inProgressLog.wake_date.slice(5).replace("-", "/")}
                </span>
                <span>
                  入睡時間：
                  <span className="font-mono font-bold text-white ml-1">
                    {inProgressLog.sleep_at || "--"}
                  </span>
                </span>
                {inProgressElapsed > 0 && (
                  <span className="text-xs text-slate-400">
                    已過{" "}
                    <span className="font-mono text-slate-200">
                      {formatDurationShort(inProgressElapsed)}
                    </span>
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => openEditForm(inProgressLog)}
                disabled={saving}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0b101d] border border-[#232e48] text-slate-300 hover:text-indigo-300 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 active:scale-95"
                title="編輯入睡時間"
              >
                <Edit3 className="w-3.5 h-3.5" />
                編輯
              </button>
              <button
                onClick={() => handleCancelInProgress(inProgressLog.id)}
                disabled={saving}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0b101d] border border-[#232e48] text-slate-400 hover:text-rose-300 text-xs font-semibold cursor-pointer disabled:opacity-50 active:scale-95 whitespace-nowrap"
              >
                取消紀錄
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleWakeUp(inProgressLog, false)}
              disabled={saving}
              className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-400 hover:bg-teal-300 disabled:opacity-50 text-slate-950 font-bold text-sm transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap"
            >
              <Sun className="w-4 h-4 shrink-0" />
              起床了
            </button>
            <button
              onClick={() => handleWakeUp(inProgressLog, true)}
              disabled={saving}
              className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0b101d] hover:bg-[#1a2238] border border-indigo-400/35 disabled:opacity-50 text-indigo-200 font-semibold text-sm transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap"
            >
              <Coffee className="w-4 h-4 text-indigo-300 shrink-0" />
              午睡起床
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={handleStartSleep}
            disabled={saving || !ready}
            className="min-h-[48px] flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-indigo-500/20 hover:bg-indigo-500/30 disabled:opacity-50 border border-indigo-400/50 text-indigo-100 font-semibold text-sm transition-colors active:scale-[0.98] cursor-pointer"
          >
            <Moon className="w-4 h-4 text-indigo-200 shrink-0" />
            準備睡覺
          </button>
          <button
            onClick={openNewForm}
            disabled={!ready}
            className="min-h-[48px] disabled:opacity-50 flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-sm transition-colors active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            記一筆睡眠
          </button>
        </div>
      )}

      {/* 2. 月份切換與概覽 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-xl hover:bg-[#1a2238] text-slate-300 cursor-pointer active:scale-95"
            aria-label="上個月"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0">
            <div className="flex items-center justify-center gap-2">
              <span className="text-base font-bold text-slate-100 font-mono">
                {monthKey}
              </span>
              {monthKey !== currentMonthKey && (
                <button
                  onClick={() => setMonthKey(currentMonthKey)}
                  className="min-h-[40px] text-xs px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                >
                  回到本月
                </button>
              )}
            </div>
            <div className="text-[11px] text-slate-400" aria-live="polite">
              {monthStats.totalDays} 天紀錄
              {(monthStats.count !== monthStats.totalDays ||
                monthStats.specialCount > 0 ||
                monthStats.estimatedCount > 0) && (
                <span>
                  （實測 {monthStats.count}
                  {monthStats.specialCount > 0
                    ? ` · 特殊 ${monthStats.specialCount}`
                    : ""}
                  {monthStats.estimatedCount > 0
                    ? ` · 補記 ${monthStats.estimatedCount}`
                    : ""}
                  ）
                </span>
              )}
            </div>
          </div>
          <button
            onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-xl hover:bg-[#1a2238] text-slate-300 cursor-pointer active:scale-95"
            aria-label="下個月"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-2">
            <div className="text-[11px] text-slate-400">平均時長</div>
            <div className="text-sm font-bold text-teal-300 font-mono mt-0.5">
              {monthStats.count > 0
                ? formatDurationShort(monthStats.avgDurationMin)
                : "--"}
            </div>
          </div>
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-2">
            <div className="text-[11px] text-slate-400">平均入睡</div>
            <div className="text-sm font-bold text-indigo-300 font-mono mt-0.5">
              {monthStats.count > 0
                ? offsetMinutesToTime(monthStats.avgSleepOffsetMin)
                : "--"}
            </div>
          </div>
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-2">
            <div className="text-[11px] text-slate-400">平均起床</div>
            <div className="text-sm font-bold text-slate-200 font-mono mt-0.5">
              {monthStats.count > 0
                ? offsetMinutesToTime(monthStats.avgWakeMin)
                : "--"}
            </div>
          </div>
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-2">
            <div className="text-[11px] text-slate-400">≥7h 達標</div>
            <div className="text-sm font-bold text-slate-100 font-mono mt-0.5">
              {monthStats.count > 0 ? `${monthStats.goalMetPct}%` : "--"}
            </div>
          </div>
        </div>
      </div>

      {/* 3. 本月睡眠日誌清單 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold text-slate-400">
            {monthKey === currentMonthKey ? "本月" : `${monthKey.slice(0, 4)} 年 ${Number(monthKey.slice(5))} 月`}明細 ({monthLogs.length})
          </h2>
          {monthLogs.length > 0 && (
            <button
              onClick={handleCopyMonth}
              className="min-h-[40px] flex items-center gap-1 py-1 px-2.5 rounded-lg text-xs text-indigo-300 hover:text-indigo-200 hover:bg-[#101626] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-teal-300" />
                  <span className="text-teal-300">已複製純文字</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>複製{monthKey === currentMonthKey ? "本月" : "此月"}文字</span>
                </>
              )}
            </button>
          )}
        </div>

        {loading ? (
          <div className="text-center py-10 text-xs text-slate-400">
            讀取睡眠紀錄中…
          </div>
        ) : !ready ? (
          <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center text-xs text-slate-400 space-y-3">
            <p>睡眠紀錄還沒讀取成功，資料仍在雲端。</p>
            <button
              onClick={() => {
                setLoading(true);
                refresh(true);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 font-semibold cursor-pointer active:scale-95"
            >
              重新讀取
            </button>
          </div>
        ) : monthLogs.length === 0 ? (
          <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center text-xs text-slate-400">
            {monthKey} 尚無睡眠紀錄。
            {logs.length === 0 && (
              <>
                {" "}
                可用上方「記一筆睡眠」，或到
                <Link
                  href="/import"
                  className="inline-block py-1 text-indigo-300 underline underline-offset-2"
                >
                  匯入與備份
                </Link>
                貼上歷史日誌。
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {monthLogs.map((log) => {
              const dur = log.duration_min ?? 0;
              const isEst = log.status === "estimated";
              const badgeColor =
                log.status === "special"
                  ? "text-purple-300 bg-purple-500/15 border-purple-400/30"
                  : isEst
                  ? "text-slate-300 bg-slate-600/20 border-slate-400/30"
                  : log.is_nap
                  ? "text-sky-300 bg-sky-500/15 border-sky-400/30"
                  : dur >= 420
                  ? "text-teal-300 bg-teal-500/10 border-teal-400/25"
                  : dur >= 360
                  ? "text-indigo-300 bg-indigo-500/10 border-indigo-400/25"
                  : "text-amber-300 bg-amber-500/15 border-amber-400/30";

              return (
                <div
                  key={log.id}
                  className={`bg-[#101626] border rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                    isEst
                      ? "border-dashed border-slate-500/50"
                      : "border-[#232e48]"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {log.status === "special" ? (
                        <>
                          <span className="font-mono text-xs font-bold text-slate-200">
                            {log.wake_date.slice(5).replace("-", "/")}
                          </span>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full border ${badgeColor}`}
                          >
                            {log.note || "特殊紀錄"}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-mono text-xs text-slate-200">
                            {formatSleepDateTimeRange(log) ||
                              `${log.wake_date.slice(5).replace("-", "/")} ${log.sleep_at || "--"} → ${log.wake_at || "--"}`}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badgeColor}`}
                          >
                            {formatDurationShort(dur)}
                          </span>
                          {isEst && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200">
                              平均補記
                            </span>
                          )}
                          {log.is_nap && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25">
                              午睡
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    {log.note && log.status !== "special" && (
                      <div className="text-xs text-slate-400 truncate">
                        {log.note}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center shrink-0 -mr-1.5">
                    <button
                      onClick={() => openEditForm(log)}
                      className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-[#1a2238] cursor-pointer active:scale-95"
                      aria-label={`編輯 ${mmdd(log.wake_date)} 紀錄`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(log)}
                      className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-300 hover:bg-[#1a2238] cursor-pointer active:scale-95"
                      aria-label={`刪除 ${mmdd(log.wake_date)} 紀錄`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 新增/編輯 Modal */}
      {showForm && (
        <SleepLogModal
          logs={logs}
          previewMode={previewMode}
          editingLog={editingLog}
          initialWakeDate={modalInitialWakeDate}
          startAsCompleted={modalStartAsCompleted}
          notice={modalNotice}
          onClose={() => setShowForm(false)}
          onSaved={async (savedDate, message) => {
            setShowForm(false);
            setMonthKey(savedDate.slice(0, 7));
            await refresh(true);
            showToast(message);
          }}
        />
      )}

      <Toast toast={toast} onDone={clearToast} />
    </div>
  );
}
