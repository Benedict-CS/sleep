"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import {
  deleteSleepLog,
  getAuthHint,
  saveSleepLog,
} from "@/lib/sleep-client";
import {
  calcDurationMinutes,
  formatDurationChinese,
  formatDurationShort,
  parseSleepText,
  timeToMinutes,
} from "@/lib/sleep-parser";
import {
  getDefaultSleepDateForWakeDate,
  getLocalDateString,
  getSleepDateForLog,
  getWakeDateForSleep,
  buildEstimatedLogForDate,
  isValidDateYMD,
  roundCurrentTimeForUser,
} from "@/lib/sleep-stats";
import { getSleepPreferences } from "@/lib/sleep-preferences";
import type { SleepLog, SleepStatus } from "@/lib/types";
import TimePicker from "@/components/TimePicker";

export interface SleepLogModalProps {
  logs: SleepLog[];
  previewMode: boolean;
  editingLog: SleepLog | null;
  /** 新增紀錄時的「起床日」（歸屬日）；入睡日期會依時間自動推算。 */
  initialWakeDate: string;
  /** 編輯進行中紀錄時，直接以「正常睡眠」+ 現在時間作為起床時間開啟。 */
  startAsCompleted?: boolean;
  notice?: string | null;
  onClose: () => void;
  onSaved: (savedDate: string, message: string) => Promise<void> | void;
}

function mmdd(ymd: string): string {
  return ymd.slice(5).replace("-", "/");
}

export default function SleepLogModal({
  logs,
  previewMode,
  editingLog,
  initialWakeDate,
  startAsCompleted = false,
  notice = null,
  onClose,
  onSaved,
}: SleepLogModalProps) {
  const [formSleepAt, setFormSleepAt] = useState(
    () =>
      editingLog?.sleep_at ||
      getSleepPreferences(getAuthHint()?.user).bedtime
  );
  const [formWakeAt, setFormWakeAt] = useState(() => {
    if (startAsCompleted && editingLog?.status === "in_progress") {
      return roundCurrentTimeForUser(new Date(), getAuthHint()?.user);
    }
    return (
      editingLog?.wake_at ||
      getSleepPreferences(getAuthHint()?.user).wakeTime
    );
  });
  // 新增時以「起床日」為錨點：跨午夜（入睡晚於起床）則入睡日期預設為前一天
  const [formDate, setFormDate] = useState(() =>
    editingLog
      ? getSleepDateForLog(editingLog)
      : getDefaultSleepDateForWakeDate(initialWakeDate, formSleepAt, formWakeAt)
  );
  const [formStatus, setFormStatus] = useState<SleepStatus>(() =>
    startAsCompleted && editingLog?.status === "in_progress"
      ? "normal"
      : editingLog?.status || "normal"
  );
  const [formIsNap, setFormIsNap] = useState(
    () => Boolean(editingLog?.is_nap)
  );
  const [formNote, setFormNote] = useState(() => editingLog?.note || "");
  const [quickLine, setQuickLine] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [autoSwitchedFromEstimated, setAutoSwitchedFromEstimated] =
    useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wakeEditedByUserRef = useRef(
    Boolean(startAsCompleted && editingLog?.status === "in_progress")
  );
  const dateTouchedRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const [viewportBox, setViewportBox] = useState<{
    top: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !savingRef.current) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // iOS 15：overflow:hidden 鎖不住背景捲動，改以 position:fixed 鎖住 body 並在關閉時還原位置
  useEffect(() => {
    const body = document.body;
    const scrollY = window.scrollY;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
    };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.left = prev.left;
      body.style.right = prev.right;
      body.style.width = prev.width;
      body.style.overflow = prev.overflow;
      window.scrollTo(0, scrollY);
    };
  }, []);

  // iOS 鍵盤彈出時，以 visualViewport 事件（非輪詢）讓視窗只佔可見區域，避免欄位與儲存鈕被遮住
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const covered = window.innerHeight - vv.height;
      setViewportBox(
        covered > 80 ? { top: vv.offsetTop, height: vv.height } : null
      );
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    let timer: number | undefined;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLSelectElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          target.scrollIntoView({ block: "center" });
        } catch {}
      }, 300);
    };
    form.addEventListener("focusin", onFocusIn);
    return () => {
      window.clearTimeout(timer);
      form.removeEventListener("focusin", onFocusIn);
    };
  }, []);

  /** 新增紀錄且使用者未手動改過日期時，讓入睡日期跟著時間變動，維持起床日不變 */
  function syncDateToWakeAnchor(
    status: SleepStatus,
    sleepAt: string,
    wakeAt: string
  ) {
    if (editingLog || dateTouchedRef.current) return;
    setFormDate(
      status === "special" || status === "in_progress"
        ? initialWakeDate
        : getDefaultSleepDateForWakeDate(initialWakeDate, sleepAt, wakeAt)
    );
  }

  const isDefaultEstimatedNote = (note: string) =>
    /^平均補記(?:\s*\([^)]+\))?$/.test(note.trim());

  function handleUserChangeSleepAt(val: string) {
    setFormSleepAt(val);
    syncDateToWakeAnchor(formStatus, val, formWakeAt);
    if (formStatus === "estimated" && val !== formSleepAt) {
      setFormStatus("normal");
      setAutoSwitchedFromEstimated(true);
      if (isDefaultEstimatedNote(formNote)) {
        setFormNote("");
      }
    }
  }

  function handleUserChangeWakeAt(val: string) {
    wakeEditedByUserRef.current = true;
    setFormWakeAt(val);
    syncDateToWakeAnchor(formStatus, formSleepAt, val);
    if (formStatus === "estimated" && val !== formWakeAt) {
      setFormStatus("normal");
      setAutoSwitchedFromEstimated(true);
      if (isDefaultEstimatedNote(formNote)) {
        setFormNote("");
      }
    }
  }

  function fillWithNearbyAvg() {
    setFormError(null);
    const targetDate = getWakeDateForSleep(formDate, formSleepAt, formWakeAt);
    const est = buildEstimatedLogForDate(targetDate, logs);
    if (!est) {
      setFormError("目前尚無實測夜眠紀錄可供計算平均補記");
      return;
    }
    setFormStatus("estimated");
    setFormIsNap(false);
    setAutoSwitchedFromEstimated(false);
    if (est.sleep_at) setFormSleepAt(est.sleep_at);
    if (est.wake_at) setFormWakeAt(est.wake_at);
    if (est.sleep_at && est.wake_at) {
      // 以目標起床日為準，避免補記時間跨午夜後歸屬日跑掉
      setFormDate(
        getDefaultSleepDateForWakeDate(targetDate, est.sleep_at, est.wake_at)
      );
    }
    setFormNote(est.note || "平均補記 (±7日)");
  }

  /**
   * 快速貼上：輸入過程中只在解析出「完整的入睡＋起床時間」時才自動套用；
   * 其他情況（如特殊日文字）需按「套用」才會生效，避免打字到一半就切成特殊日。
   */
  function applyQuickLine(val: string, explicit: boolean) {
    if (!val.trim()) return;
    const year = parseInt(formDate.slice(0, 4), 10) || new Date().getFullYear();
    const parsed = parseSleepText(val, year);
    const first = parsed.logs[0];
    const isComplete =
      Boolean(first) &&
      first.status !== "special" &&
      Boolean(first.sleep_at) &&
      Boolean(first.wake_at);
    if (!explicit && !isComplete) return;
    if (!first) {
      setFormError("無法解析這行文字，請確認格式（例：12/02 01:15 08:15）");
      return;
    }
    setFormError(null);
    if (first) {
      dateTouchedRef.current = true;
      setFormDate(getSleepDateForLog(first));
      setAutoSwitchedFromEstimated(false);
      if (first.status === "special") {
        setFormStatus("special");
        setFormIsNap(false);
        setFormNote(first.note || "");
      } else {
        setFormStatus(first.status === "estimated" ? "estimated" : "normal");
        setFormIsNap(Boolean(first.is_nap));
        if (first.sleep_at) setFormSleepAt(first.sleep_at);
        if (first.wake_at) setFormWakeAt(first.wake_at);
        setFormNote(first.note || "");
      }
    }
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (savingRef.current) return;
    setFormError(null);
    if (!isValidDateYMD(formDate)) {
      setFormError("請輸入有效的日期格式 (YYYY-MM-DD)");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const isSpecial = formStatus === "special";
      const isInProgress = formStatus === "in_progress";
      const effectiveIsNap = isSpecial ? false : formIsNap;
      const recordDate =
        isSpecial || isInProgress
          ? formDate
          : getWakeDateForSleep(formDate, formSleepAt, formWakeAt);
      const dur =
        isSpecial || isInProgress
          ? null
          : calcDurationMinutes(formSleepAt, formWakeAt);

      let targetId = editingLog?.id || "";
      let createdAt = nowIso;
      const idsToDeleteAfterSave: string[] = [];

      if (editingLog) {
        createdAt = editingLog.created_at || nowIso;
        const wasCanonical =
          editingLog.id === `sleep_${editingLog.wake_date}` ||
          /^sleep_\d{4}-\d{2}-\d{2}$/.test(editingLog.id);

        if (effectiveIsNap) {
          if (wasCanonical) {
            targetId = `sleep_${recordDate}_nap_${Date.now()}`;
            idsToDeleteAfterSave.push(editingLog.id);
          } else {
            targetId = editingLog.id;
          }
        } else if (isInProgress) {
          targetId = editingLog.id;
        } else {
          const existingMain = logs.find(
            (l) =>
              !l.deleted_at &&
              !l.is_nap &&
              l.status !== "in_progress" &&
              l.wake_date === recordDate &&
              l.id !== editingLog.id
          );

          if (
            editingLog.status === "in_progress" &&
            existingMain &&
            existingMain.status === "estimated"
          ) {
            const newCanonicalId = `sleep_${recordDate}`;
            const canonicalTaken = logs.some(
              (l) =>
                !l.deleted_at &&
                l.id === newCanonicalId &&
                l.id !== editingLog.id &&
                l.id !== existingMain.id
            );
            targetId = !canonicalTaken ? newCanonicalId : existingMain.id;
            createdAt = existingMain.created_at || createdAt;
            if (editingLog.id !== targetId) {
              idsToDeleteAfterSave.push(editingLog.id);
            }
            if (existingMain.id !== targetId) {
              idsToDeleteAfterSave.push(existingMain.id);
            }
          } else if (!existingMain) {
            const newCanonicalId = `sleep_${recordDate}`;
            const canonicalTaken = logs.some(
              (l) =>
                !l.deleted_at &&
                l.id === newCanonicalId &&
                l.id !== editingLog.id
            );
            if (
              (wasCanonical ||
                editingLog.is_nap ||
                editingLog.status === "in_progress") &&
              !canonicalTaken &&
              editingLog.id !== newCanonicalId
            ) {
              targetId = newCanonicalId;
              idsToDeleteAfterSave.push(editingLog.id);
            } else {
              targetId = editingLog.id;
            }
          } else {
            targetId = editingLog.id;
          }
        }
      } else if (effectiveIsNap) {
        targetId = `sleep_${recordDate}_nap_${Date.now()}`;
      } else {
        const existingMain = logs.find(
          (l) =>
            !l.deleted_at &&
            !l.is_nap &&
            l.status !== "in_progress" &&
            l.wake_date === recordDate
        );
        if (existingMain && existingMain.status === "estimated") {
          const canonicalId = `sleep_${recordDate}`;
          const canonicalTaken = logs.some(
            (l) =>
              !l.deleted_at &&
              l.id === canonicalId &&
              l.id !== existingMain.id
          );
          targetId = !canonicalTaken ? canonicalId : existingMain.id;
          createdAt = existingMain.created_at || nowIso;
          if (existingMain.id !== targetId) {
            idsToDeleteAfterSave.push(existingMain.id);
          }
        } else {
          const canonicalId = `sleep_${recordDate}`;
          const canonicalTaken = logs.some(
            (l) => !l.deleted_at && l.id === canonicalId
          );
          if (!existingMain && !canonicalTaken) {
            targetId = canonicalId;
          } else {
            targetId = `sleep_${recordDate}_${Date.now()}`;
          }
        }
      }

      const log: SleepLog = {
        id: targetId,
        wake_date: recordDate,
        month_key: recordDate.slice(0, 7),
        year: parseInt(recordDate.slice(0, 4), 10),
        sleep_at: isSpecial ? null : formSleepAt,
        wake_at: isSpecial || isInProgress ? null : formWakeAt,
        duration_min: dur,
        status: formStatus,
        is_nap: effectiveIsNap,
        note: formNote.trim() || null,
        created_at: createdAt,
        updated_at: nowIso,
      };
      const hasDeletes = idsToDeleteAfterSave.some(
        (delId) => delId && delId !== targetId
      );
      await saveSleepLog(log, previewMode, { notify: !hasDeletes });
      for (const delId of idsToDeleteAfterSave) {
        if (delId && delId !== targetId) {
          await deleteSleepLog(delId, previewMode);
        }
      }
      const message = isSpecial
        ? `已儲存 · ${mmdd(recordDate)} ${log.note || "特殊日"}`
        : isInProgress
        ? `已更新入睡時間 ${formSleepAt}`
        : `已記錄 ${formatDurationShort(dur ?? 0)} · ${mmdd(recordDate)} 起床`;
      await onSaved(recordDate, message);
    } catch (err: any) {
      setFormError(err?.message || "儲存失敗");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const previewDur =
    formStatus === "normal" || formStatus === "estimated"
      ? calcDurationMinutes(formSleepAt, formWakeAt)
      : 0;

  const isOvernightCross =
    formStatus !== "in_progress" &&
    formStatus !== "special" &&
    timeToMinutes(formSleepAt) > timeToMinutes(formWakeAt);

  const effectiveIsNapPreview = formStatus === "special" ? false : formIsNap;
  const existingMainOnFormDate =
    formStatus !== "in_progress" && !effectiveIsNapPreview
      ? logs.find(
          (l) =>
            !l.deleted_at &&
            !l.is_nap &&
            l.status !== "in_progress" &&
            l.wake_date ===
              (formStatus === "special"
                ? formDate
                : getWakeDateForSleep(formDate, formSleepAt, formWakeAt)) &&
            l.id !== editingLog?.id
        )
      : undefined;
  const attributedDate =
    formStatus === "special" || formStatus === "in_progress"
      ? formDate
      : getWakeDateForSleep(formDate, formSleepAt, formWakeAt);
  const isFutureDate =
    isValidDateYMD(attributedDate) && attributedDate > getLocalDateString();

  const overlayStyle: CSSProperties | undefined = viewportBox
    ? { top: viewportBox.top, height: viewportBox.height, bottom: "auto" }
    : undefined;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !savingRef.current) {
          onClose();
        }
      }}
      style={overlayStyle}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain"
    >
      <form
        ref={formRef}
        onSubmit={handleSaveForm}
        className={`sleep-log-modal w-full max-w-md sm:max-w-lg bg-[#101626] border border-[#232e48] rounded-t-2xl sm:rounded-2xl p-5 sm:pb-5 space-y-4 overflow-y-auto overscroll-contain ${
          viewportBox
            ? "max-h-full pb-5"
            : "max-h-[90%] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        }`}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-100">
            {editingLog ? "修改睡眠紀錄" : "記一筆睡眠"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-2 -mr-1 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-200 hover:bg-[#1a2238] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {notice && (
          <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
            {notice}
          </div>
        )}

        {!editingLog && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              快速貼上單行文字（可選）
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={quickLine}
                onChange={(e) => {
                  setQuickLine(e.target.value);
                  applyQuickLine(e.target.value, false);
                }}
                placeholder="例：12/02 01:15 08:15"
                className="flex-1 min-w-0 rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 text-base text-slate-200 font-mono focus:outline-none focus:border-indigo-400"
              />
              <button
                type="button"
                onClick={() => applyQuickLine(quickLine, true)}
                disabled={!quickLine.trim()}
                className="shrink-0 min-h-[44px] px-3.5 rounded-xl bg-[#151d30] border border-[#232e48] text-indigo-300 text-sm font-semibold disabled:opacity-40 cursor-pointer active:scale-95"
              >
                套用
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="block text-xs text-slate-400 mb-1">
              {formStatus === "special" ? "紀錄日期" : "入睡日期"}
            </label>
            <input
              type="date"
              value={formDate}
              onChange={(e) => {
                dateTouchedRef.current = true;
                setFormDate(e.target.value);
              }}
              required
              className="w-full min-w-0 rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 text-base text-slate-100 focus:outline-none focus:border-indigo-400"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs text-slate-400 mb-1">類型</label>
            <select
              value={formStatus}
              onChange={(e) => {
                const nextStatus = e.target.value as SleepStatus;
                const prevStatus = formStatus;
                setFormStatus(nextStatus);
                setAutoSwitchedFromEstimated(false);
                syncDateToWakeAnchor(nextStatus, formSleepAt, formWakeAt);
                if (nextStatus === "estimated") {
                  setFormIsNap(false);
                } else if (prevStatus === "estimated" && isDefaultEstimatedNote(formNote)) {
                  setFormNote("");
                }
                if (
                  editingLog?.status === "in_progress" &&
                  prevStatus === "in_progress" &&
                  nextStatus !== "in_progress"
                ) {
                  if (!wakeEditedByUserRef.current && editingLog.wake_at === null) {
                    setFormWakeAt(
                      roundCurrentTimeForUser(new Date(), getAuthHint()?.user)
                    );
                  }
                }
              }}
              className="w-full min-w-0 rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 text-base text-slate-100 focus:outline-none focus:border-indigo-400"
            >
              {editingLog?.status === "in_progress" && (
                <option value="in_progress">進行中 (尚未起床)</option>
              )}
              <option value="normal">正常睡眠 (實測)</option>
              <option value="estimated">平均補記 (漏記補齊)</option>
              <option value="special">特殊日 (例：飛機上)</option>
            </select>
          </div>
        </div>

        {autoSwitchedFromEstimated && (
          <div className="text-[11px] text-teal-200 bg-teal-500/10 border border-teal-500/30 rounded-xl px-3 py-2">
            已自動從「平均補記」切換為「正常睡眠 (實測)」，以計入睡眠平均。
          </div>
        )}

        {formStatus !== "special" && (
          <>
            {formStatus !== "in_progress" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={fillWithNearbyAvg}
                  className="text-xs px-3 py-1.5 min-h-[40px] rounded-lg bg-[#151d30] border border-[#232e48] text-indigo-300 hover:text-indigo-200 cursor-pointer active:scale-95"
                >
                  帶入該日前後 ±7 天平均
                </button>
              </div>
            )}
            <div className="space-y-3">
              <TimePicker
                label="入睡時間"
                value={formSleepAt}
                onChange={handleUserChangeSleepAt}
                stepMinutes={5}
                quickActionLabel="帶入現在"
                onQuickAction={() =>
                  handleUserChangeSleepAt(
                    roundCurrentTimeForUser(new Date(), getAuthHint()?.user)
                  )
                }
                accent="indigo"
                badgeText={isOvernightCross ? "起床於翌日" : null}
              />
              {formStatus !== "in_progress" && (
                <TimePicker
                  label="起床時間"
                  value={formWakeAt}
                  onChange={handleUserChangeWakeAt}
                  stepMinutes={5}
                  quickActionLabel="帶入現在"
                  onQuickAction={() =>
                    handleUserChangeWakeAt(
                      roundCurrentTimeForUser(new Date(), getAuthHint()?.user)
                    )
                  }
                  accent="indigo"
                />
              )}
            </div>

            {formStatus !== "in_progress" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between bg-[#0b101d] border border-[#232e48] rounded-xl px-3.5 py-2.5">
                  <span className="text-xs text-slate-400">自動計算睡眠時長</span>
                  <span className="text-sm font-bold text-teal-300 font-mono">
                    {formatDurationChinese(previewDur)}
                  </span>
                </div>
                {isValidDateYMD(attributedDate) && (
                  <div className="px-1 text-sm text-slate-300">
                    歸屬：
                    <span className="font-mono font-bold text-indigo-200">
                      {mmdd(attributedDate)}
                    </span>
                    （起床日）
                  </div>
                )}
                {isFutureDate && (
                  <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                    提醒：起床日 {mmdd(attributedDate)} 晚於今天，請確認入睡日期是否正確。
                  </div>
                )}
                {previewDur === 0 && (
                  <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                    提醒：入睡與起床時間相同（0 分鐘），請確認是否需要調整。
                  </div>
                )}
                {previewDur > 16 * 60 && (
                  <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                    提醒：本次計算睡眠時長超過 16 小時，請確認入睡／起床時間是否正確。
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2.5 py-1.5 min-h-[40px] text-xs sm:text-sm text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formIsNap}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setFormIsNap(checked);
                  if (checked && formStatus === "estimated") {
                    setFormStatus("normal");
                    if (isDefaultEstimatedNote(formNote)) {
                      setFormNote("");
                    }
                  }
                }}
                className="w-4 h-4 accent-indigo-400"
              />
              標記為日間小睡 / 午睡（不計入夜眠平均；同日多段夜眠請勿勾選）
            </label>
          </>
        )}

        {formStatus === "special" && isFutureDate && (
          <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
            提醒：紀錄日 {mmdd(attributedDate)} 晚於今天，請確認日期是否正確。
          </div>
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
            className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 text-base text-slate-100 focus:outline-none focus:border-indigo-400"
          />
        </div>

        {existingMainOnFormDate &&
          (!editingLog ||
            (editingLog.status === "in_progress" &&
              existingMainOnFormDate.status === "estimated")) && (
          <div
            className={`text-xs rounded-xl px-3 py-2 border ${
              existingMainOnFormDate.status === "estimated"
                ? "text-teal-200 bg-teal-500/10 border-teal-500/30"
                : "text-amber-200 bg-amber-500/10 border-amber-500/30"
            }`}
          >
            {existingMainOnFormDate.status === "estimated"
              ? `提醒：${attributedDate} 目前為平均補記，儲存後將自動替換為此紀錄。`
              : `提醒：${attributedDate} 已有主要紀錄；這筆會保留為同日的另一段睡眠，不會覆蓋原紀錄。`}
          </div>
        )}

        {formError && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
            {formError}
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[#151d30] hover:bg-[#1b253d] text-slate-300 text-sm font-semibold cursor-pointer active:scale-[0.98]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer active:scale-[0.98]"
          >
            {saving ? "儲存中…" : "儲存"}
          </button>
        </div>
      </form>
    </div>
  );
}
