"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Moon,
  Plus,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteSleepLog,
  getInstantCachedLogs,
  loadSleepLogs,
  saveSleepLog,
} from "@/lib/sleep-client";
import {
  calcDurationMinutes,
  exportLogsToClassicText,
  formatDurationChinese,
  formatTimeAMPM,
  parseSleepText,
} from "@/lib/sleep-parser";
import {
  buildEstimatedLogForDate,
  computeSleepStats,
  getLocalDateString,
  offsetMinutesToTime,
  roundToFiveMinutes,
} from "@/lib/sleep-stats";
import type { SleepLog, SleepStatus } from "@/lib/types";

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map((n) => parseInt(n, 10));
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function HomePage() {
  const [logs, setLogs] = useState<SleepLog[]>(() => getInstantCachedLogs());
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(() => getInstantCachedLogs().length === 0);
  const [error, setError] = useState<string | null>(null);
  const [monthKey, setMonthKey] = useState(() => getLocalDateString().slice(0, 7));
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  // Modal / Form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(() => getLocalDateString());
  const [formSleepAt, setFormSleepAt] = useState("01:15");
  const [formWakeAt, setFormWakeAt] = useState("08:15");
  const [formStatus, setFormStatus] = useState<SleepStatus>("normal");
  const [formIsNap, setFormIsNap] = useState(false);
  const [formNote, setFormNote] = useState("");
  const [quickLine, setQuickLine] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = useCallback(async (force = false) => {
    try {
      const res = await loadSleepLogs(force);
      setLogs(res.logs);
      setPreviewMode(res.previewMode);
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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (showForm) return;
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

  function openNewForm() {
    const today = getLocalDateString();
    setEditingId(null);
    setFormDate(today);
    setFormSleepAt("01:15");
    setFormWakeAt("08:15");
    setFormStatus("normal");
    setFormIsNap(false);
    setFormNote("");
    setQuickLine("");
    setFormError(null);
    setShowForm(true);
  }

  function openEditForm(log: SleepLog) {
    setEditingId(log.id);
    setFormDate(log.wake_date);
    setFormSleepAt(log.sleep_at || "01:15");
    setFormWakeAt(log.wake_at || "08:15");
    setFormStatus(
      log.status === "special"
        ? "special"
        : log.status === "estimated"
        ? "estimated"
        : "normal"
    );
    setFormIsNap(Boolean(log.is_nap));
    setFormNote(log.note || "");
    setQuickLine("");
    setFormError(null);
    setShowForm(true);
  }

  function fillWithNearbyAvg() {
    const est = buildEstimatedLogForDate(formDate, logs);
    if (!est) return;
    setFormStatus("estimated");
    if (est.sleep_at) setFormSleepAt(est.sleep_at);
    if (est.wake_at) setFormWakeAt(est.wake_at);
    setFormNote(est.note || "平均補記 (±7日)");
  }

  function applyQuickLine(val: string) {
    setQuickLine(val);
    if (!val.trim()) return;
    const year = parseInt(formDate.slice(0, 4), 10) || new Date().getFullYear();
    const parsed = parseSleepText(val, year);
    const first = parsed.logs[0];
    if (first) {
      setFormDate(first.wake_date);
      if (first.status === "special") {
        setFormStatus("special");
        setFormNote(first.note || "");
      } else {
        setFormStatus("normal");
        if (first.sleep_at) setFormSleepAt(first.sleep_at);
        if (first.wake_at) setFormWakeAt(first.wake_at);
        if (first.note) setFormNote(first.note);
      }
    }
  }

  async function handleStartSleep() {
    setSaving(true);
    try {
      const today = getLocalDateString();
      const nowTime = roundToFiveMinutes(new Date());
      const nowIso = new Date().toISOString();
      const log: SleepLog = {
        id: `sleep_live_${Date.now()}`,
        wake_date: today,
        month_key: today.slice(0, 7),
        year: parseInt(today.slice(0, 4), 10),
        sleep_at: nowTime,
        wake_at: null,
        duration_min: null,
        status: "in_progress",
        is_nap: false,
        note: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await saveSleepLog(log, previewMode);
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || "開始睡眠紀錄失敗");
    } finally {
      setSaving(false);
    }
  }

  async function handleWakeUp(liveLog: SleepLog) {
    setSaving(true);
    try {
      const today = getLocalDateString();
      const wakeTime = roundToFiveMinutes(new Date());
      const sleepAt = liveLog.sleep_at || "01:00";
      const dur = calcDurationMinutes(sleepAt, wakeTime);
      const existingMain = logs.find(
        (l) =>
          !l.deleted_at &&
          !l.is_nap &&
          l.status !== "in_progress" &&
          l.wake_date === today
      );
      const canonicalId = `sleep_${today}`;
      const canAdoptCanonical =
        !existingMain &&
        !logs.some(
          (l) => !l.deleted_at && l.id === canonicalId && l.id !== liveLog.id
        );
      const targetId = canAdoptCanonical ? canonicalId : liveLog.id;
      const completed: SleepLog = {
        ...liveLog,
        id: targetId,
        wake_date: today,
        month_key: today.slice(0, 7),
        year: parseInt(today.slice(0, 4), 10),
        wake_at: wakeTime,
        duration_min: dur,
        status: "normal",
        updated_at: new Date().toISOString(),
      };
      await saveSleepLog(completed, previewMode);
      if (liveLog.id !== targetId) {
        await deleteSleepLog(liveLog.id, previewMode);
      }
      setMonthKey(today.slice(0, 7));
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || "完成起床紀錄失敗");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const isSpecial = formStatus === "special";
      const effectiveIsNap = isSpecial ? false : formIsNap;
      const dur = isSpecial ? null : calcDurationMinutes(formSleepAt, formWakeAt);

      let targetId = editingId;
      let createdAt = nowIso;
      let idToDeleteAfterSave: string | null = null;

      if (editingId) {
        const originalLog = logs.find((l) => l.id === editingId);
        if (originalLog) {
          createdAt = originalLog.created_at || nowIso;
          const oldCanonicalId = `sleep_${originalLog.wake_date}`;
          if (
            originalLog.wake_date !== formDate &&
            editingId === oldCanonicalId &&
            !effectiveIsNap
          ) {
            const newCanonicalId = `sleep_${formDate}`;
            const conflict = logs.find(
              (l) =>
                !l.deleted_at && l.id === newCanonicalId && l.id !== editingId
            );
            if (conflict) {
              setFormError(
                `${formDate} 已有主要睡眠紀錄，無法直接改期覆蓋；請先刪除該日紀錄或改用新增。`
              );
              return;
            }
            targetId = newCanonicalId;
            idToDeleteAfterSave = editingId;
          }
        }
      } else if (effectiveIsNap) {
        targetId = `sleep_${formDate}_nap_${Date.now()}`;
      } else {
        const existingMain = logs.find(
          (l) =>
            !l.deleted_at &&
            !l.is_nap &&
            l.status !== "in_progress" &&
            l.wake_date === formDate
        );
        if (existingMain && existingMain.status === "estimated") {
          targetId = existingMain.id;
          createdAt = existingMain.created_at || nowIso;
        } else {
          const canonicalId = `sleep_${formDate}`;
          const canonicalTaken = logs.some(
            (l) => !l.deleted_at && l.id === canonicalId
          );
          if (!existingMain && !canonicalTaken) {
            targetId = canonicalId;
          } else {
            targetId = `sleep_${formDate}_${Date.now()}`;
          }
        }
      }

      const log: SleepLog = {
        id: targetId!,
        wake_date: formDate,
        month_key: formDate.slice(0, 7),
        year: parseInt(formDate.slice(0, 4), 10),
        sleep_at: isSpecial ? null : formSleepAt,
        wake_at: isSpecial ? null : formWakeAt,
        duration_min: dur,
        status: isSpecial
          ? "special"
          : formStatus === "estimated"
          ? "estimated"
          : "normal",
        is_nap: effectiveIsNap,
        note: formNote.trim() || null,
        created_at: createdAt,
        updated_at: nowIso,
      };
      await saveSleepLog(log, previewMode);
      if (idToDeleteAfterSave && idToDeleteAfterSave !== targetId) {
        await deleteSleepLog(idToDeleteAfterSave, previewMode);
      }
      setShowForm(false);
      setMonthKey(formDate.slice(0, 7));
      await refresh(true);
    } catch (err: any) {
      setFormError(err?.message || "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("確定刪除這筆睡眠紀錄？")) return;
    try {
      await deleteSleepLog(id, previewMode);
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || "刪除失敗");
    }
  }

  async function handleCopyMonth() {
    const text = exportLogsToClassicText(monthLogs);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  const previewDur =
    formStatus === "normal" || formStatus === "estimated"
      ? calcDurationMinutes(formSleepAt, formWakeAt)
      : 0;

  const existingMainOnFormDate =
    !editingId && !(formStatus === "special" ? false : formIsNap)
      ? logs.find(
          (l) =>
            !l.deleted_at &&
            !l.is_nap &&
            l.status !== "in_progress" &&
            l.status !== "estimated" &&
            l.wake_date === formDate
        )
      : undefined;

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs rounded-xl px-3 py-2">
          {error}
        </div>
      )}

      {/* 1. 即時睡眠打卡卡片 */}
      {inProgressLog ? (
        <div className="bg-gradient-to-br from-indigo-950/70 to-[#151d30] border border-indigo-400/40 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-lg">
          <div>
            <div className="text-xs text-indigo-300 font-semibold flex items-center gap-1.5">
              <Moon className="w-4 h-4 animate-pulse" />
              正在睡眠中
            </div>
            <div className="text-sm text-slate-200 mt-1">
              入睡時間：
              <span className="font-mono font-bold text-white ml-1">
                {inProgressLog.sleep_at}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleWakeUp(inProgressLog)}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
            >
              <Sun className="w-4 h-4" />
              起床了
            </button>
            <button
              onClick={() => handleDelete(inProgressLog.id)}
              className="p-2.5 rounded-xl bg-[#0b101d] border border-[#232e48] text-slate-400 hover:text-rose-300 cursor-pointer"
              title="取消此次睡眠"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={handleStartSleep}
            disabled={saving}
            className="flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-[#151d30] hover:bg-[#1b253d] border border-indigo-400/30 text-indigo-200 font-semibold text-sm transition-colors active:scale-[0.98] cursor-pointer"
          >
            <Moon className="w-4 h-4 text-indigo-300" />
            準備睡覺
          </button>
          <button
            onClick={openNewForm}
            className="flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-sm transition-colors active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            記一筆睡眠
          </button>
        </div>
      )}

      {/* 2. 月份切換與概覽 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-lg hover:bg-[#1a2238] text-slate-300 cursor-pointer"
            aria-label="上個月"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center">
            <div className="text-base font-bold text-slate-100 font-mono">
              {monthKey}
            </div>
            <div className="text-[11px] text-slate-400">
              {monthStats.totalDays} 天紀錄
              {(monthStats.specialCount > 0 || monthStats.estimatedCount > 0) && (
                <span>
                  {" "}
                  (實測 {monthStats.count}
                  {monthStats.specialCount > 0
                    ? ` · 特殊 ${monthStats.specialCount}`
                    : ""}
                  {monthStats.estimatedCount > 0
                    ? ` · 補記 ${monthStats.estimatedCount}`
                    : ""}
                  )
                </span>
              )}
            </div>
          </div>
          <button
            onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-lg hover:bg-[#1a2238] text-slate-300 cursor-pointer"
            aria-label="下個月"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-1">
            <div className="text-[10px] text-slate-400">平均時長</div>
            <div className="text-sm font-bold text-teal-300 font-mono mt-0.5">
              {monthStats.count > 0
                ? `${Math.floor(monthStats.avgDurationMin / 60)}h${String(
                    monthStats.avgDurationMin % 60
                  ).padStart(2, "0")}m`
                : "--"}
            </div>
          </div>
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-1">
            <div className="text-[10px] text-slate-400">平均入睡</div>
            <div className="text-sm font-bold text-indigo-300 font-mono mt-0.5">
              {monthStats.count > 0
                ? offsetMinutesToTime(monthStats.avgSleepOffsetMin)
                : "--"}
            </div>
          </div>
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-1">
            <div className="text-[10px] text-slate-400">平均起床</div>
            <div className="text-sm font-bold text-slate-200 font-mono mt-0.5">
              {monthStats.count > 0
                ? offsetMinutesToTime(monthStats.avgWakeMin)
                : "--"}
            </div>
          </div>
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl py-2.5 px-1">
            <div className="text-[10px] text-slate-400">≥7h 達標</div>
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
            本月明細 ({monthLogs.length})
          </h2>
          {monthLogs.length > 0 && (
            <button
              onClick={handleCopyMonth}
              className="flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-teal-300" />
                  <span className="text-teal-300">已複製純文字</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>複製本月文字</span>
                </>
              )}
            </button>
          )}
        </div>

        {loading ? (
          <div className="text-center py-10 text-xs text-slate-500">
            讀取睡眠紀錄中…
          </div>
        ) : monthLogs.length === 0 ? (
          <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center text-xs text-slate-400">
            {monthKey} 尚無睡眠紀錄。可點擊上方「記一筆睡眠」或到「匯入備份」貼上歷史日誌。
          </div>
        ) : (
          <div className="space-y-1.5">
            {monthLogs.map((log) => {
              const dur = log.duration_min ?? 0;
              const isEst = log.status === "estimated";
              const badgeColor =
                log.status === "special"
                  ? "text-purple-300 bg-purple-500/15 border-purple-400/30"
                  : isEst
                  ? "text-slate-300 bg-slate-600/20 border-slate-400/30"
                  : dur >= 420
                  ? "text-teal-300 bg-teal-500/12 border-teal-400/25"
                  : dur >= 360
                  ? "text-indigo-300 bg-indigo-500/12 border-indigo-400/25"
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
                      <span className="font-mono text-xs font-bold text-slate-200">
                        {log.wake_date.slice(5).replace("-", "/")}
                      </span>
                      {log.status === "special" ? (
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full border ${badgeColor}`}
                        >
                          {log.note || "特殊紀錄"}
                        </span>
                      ) : (
                        <>
                          <span className="font-mono text-xs text-slate-300">
                            {log.sleep_at ? formatTimeAMPM(log.sleep_at) : "--"} →{" "}
                            {log.wake_at ? formatTimeAMPM(log.wake_at) : "--"}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badgeColor}`}
                          >
                            {Math.floor(dur / 60)}h
                            {String(dur % 60).padStart(2, "0")}m
                          </span>
                          {isEst && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200">
                              平均補記
                            </span>
                          )}
                          {log.is_nap && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/60 text-slate-300">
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

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEditForm(log)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-[#1a2238] cursor-pointer"
                      aria-label="編輯"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(log.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-[#1a2238] cursor-pointer"
                      aria-label="刪除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSaveForm}
            className="w-full max-w-md bg-[#101626] border border-[#232e48] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-100">
                {editingId ? "修改睡眠紀錄" : "記一筆睡眠"}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingId && (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  快速貼上單行文字（可選）
                </label>
                <input
                  type="text"
                  value={quickLine}
                  onChange={(e) => applyQuickLine(e.target.value)}
                  placeholder="例：12/02 01:15a.m. 08:15a.m."
                  className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-xs text-slate-200 font-mono"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  起床日期
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  required
                  className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">類型</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as SleepStatus)}
                  className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-sm text-slate-100"
                >
                  <option value="normal">正常睡眠 (實測)</option>
                  <option value="estimated">平均補記 (漏記補齊)</option>
                  <option value="special">特殊日 (例：飛機上)</option>
                </select>
              </div>
            </div>

            {formStatus !== "special" && (
              <>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={fillWithNearbyAvg}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-[#151d30] border border-[#232e48] text-indigo-300 hover:text-indigo-200 cursor-pointer"
                  >
                    帶入該日前後 ±7 天平均
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      入睡時間
                    </label>
                    <input
                      type="time"
                      value={formSleepAt}
                      onChange={(e) => setFormSleepAt(e.target.value)}
                      required
                      className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-sm text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-400">起床時間</label>
                      <button
                        type="button"
                        onClick={() => setFormWakeAt(roundToFiveMinutes(new Date()))}
                        className="text-[10px] text-indigo-300 hover:text-indigo-200 cursor-pointer"
                      >
                        帶入現在
                      </button>
                    </div>
                    <input
                      type="time"
                      value={formWakeAt}
                      onChange={(e) => setFormWakeAt(e.target.value)}
                      required
                      className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-sm text-slate-100 font-mono"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between bg-[#0b101d] border border-[#232e48] rounded-xl px-3.5 py-2.5">
                  <span className="text-xs text-slate-400">自動計算睡眠時長</span>
                  <span className="text-sm font-bold text-teal-300 font-mono">
                    {formatDurationChinese(previewDur)}
                  </span>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsNap}
                    onChange={(e) => setFormIsNap(e.target.checked)}
                    className="accent-indigo-400"
                  />
                  標記為日間小睡 / 午睡（不計入夜眠平均）
                </label>
              </>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                備註（可選）
              </label>
              <input
                type="text"
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                placeholder={
                  formStatus === "special"
                    ? "例：飛機上"
                    : "例：室友打呼大失眠"
                }
                className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-sm text-slate-100"
              />
            </div>

            {existingMainOnFormDate && (
              <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                提醒：{formDate} 已有主要紀錄，儲存將新增為獨立紀錄（不會覆蓋原紀錄）。
              </div>
            )}

            {formError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {formError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 py-2.5 rounded-xl bg-[#151d30] text-slate-300 text-sm font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold cursor-pointer"
              >
                {saving ? "儲存中…" : "儲存"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
