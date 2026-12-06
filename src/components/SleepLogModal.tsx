"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { deleteSleepLog, saveSleepLog } from "@/lib/sleep-client";
import {
  calcDurationMinutes,
  formatDurationChinese,
  parseSleepText,
} from "@/lib/sleep-parser";
import {
  buildEstimatedLogForDate,
  roundToFiveMinutes,
} from "@/lib/sleep-stats";
import type { SleepLog, SleepStatus } from "@/lib/types";
import TimePicker from "@/components/TimePicker";

export interface SleepLogModalProps {
  logs: SleepLog[];
  previewMode: boolean;
  editingLog: SleepLog | null;
  initialDate: string;
  onClose: () => void;
  onSaved: (savedDate: string) => Promise<void> | void;
}

export default function SleepLogModal({
  logs,
  previewMode,
  editingLog,
  initialDate,
  onClose,
  onSaved,
}: SleepLogModalProps) {
  const [formDate, setFormDate] = useState(
    () => editingLog?.wake_date || initialDate
  );
  const [formSleepAt, setFormSleepAt] = useState(
    () => editingLog?.sleep_at || "01:15"
  );
  const [formWakeAt, setFormWakeAt] = useState(
    () => editingLog?.wake_at || "08:15"
  );
  const [formStatus, setFormStatus] = useState<SleepStatus>(
    () => editingLog?.status || "normal"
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

  function handleUserChangeSleepAt(val: string) {
    setFormSleepAt(val);
    if (formStatus === "estimated" && val !== formSleepAt) {
      setFormStatus("normal");
      setAutoSwitchedFromEstimated(true);
    }
  }

  function handleUserChangeWakeAt(val: string) {
    setFormWakeAt(val);
    if (formStatus === "estimated" && val !== formWakeAt) {
      setFormStatus("normal");
      setAutoSwitchedFromEstimated(true);
    }
  }

  function fillWithNearbyAvg() {
    setFormError(null);
    const est = buildEstimatedLogForDate(formDate, logs);
    if (!est) {
      setFormError("目前尚無實測夜眠紀錄可供計算平均補記");
      return;
    }
    setFormStatus("estimated");
    setFormIsNap(false);
    setAutoSwitchedFromEstimated(false);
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
    setFormError(null);
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const isSpecial = formStatus === "special";
      const isInProgress = formStatus === "in_progress";
      const effectiveIsNap = isSpecial ? false : formIsNap;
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
            targetId = `sleep_${formDate}_nap_${Date.now()}`;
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
              l.wake_date === formDate &&
              l.id !== editingLog.id
          );

          if (
            editingLog.status === "in_progress" &&
            existingMain &&
            existingMain.status === "estimated"
          ) {
            const newCanonicalId = `sleep_${formDate}`;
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
          } else if (
            (editingLog.wake_date !== formDate ||
              editingLog.is_nap ||
              editingLog.status === "in_progress") &&
            existingMain
          ) {
            setFormError(
              `${formDate} 已有主要睡眠紀錄，無法直接改期覆蓋；請先刪除該日紀錄或改用新增。`
            );
            return;
          } else if (!existingMain) {
            const newCanonicalId = `sleep_${formDate}`;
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
          const canonicalId = `sleep_${formDate}`;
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
        id: targetId,
        wake_date: formDate,
        month_key: formDate.slice(0, 7),
        year: parseInt(formDate.slice(0, 4), 10),
        sleep_at: isSpecial ? null : formSleepAt,
        wake_at: isSpecial || isInProgress ? null : formWakeAt,
        duration_min: dur,
        status: formStatus,
        is_nap: effectiveIsNap,
        note: formNote.trim() || null,
        created_at: createdAt,
        updated_at: nowIso,
      };
      await saveSleepLog(log, previewMode);
      for (const delId of idsToDeleteAfterSave) {
        if (delId && delId !== targetId) {
          await deleteSleepLog(delId, previewMode);
        }
      }
      await onSaved(formDate);
    } catch (err: any) {
      setFormError(err?.message || "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  const previewDur =
    formStatus === "normal" || formStatus === "estimated"
      ? calcDurationMinutes(formSleepAt, formWakeAt)
      : 0;

  const existingMainOnFormDate =
    !editingLog && !(formStatus === "special" ? false : formIsNap)
      ? logs.find(
          (l) =>
            !l.deleted_at &&
            !l.is_nap &&
            l.status !== "in_progress" &&
            l.wake_date === formDate
        )
      : undefined;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={handleSaveForm}
        className="w-full max-w-md bg-[#101626] border border-[#232e48] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-100">
            {editingLog ? "修改睡眠紀錄" : "記一筆睡眠"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!editingLog && (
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
              {formStatus === "in_progress" ? "入睡 / 記錄日期" : "起床日期"}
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
              onChange={(e) => {
                setFormStatus(e.target.value as SleepStatus);
                setAutoSwitchedFromEstimated(false);
              }}
              className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2 text-sm text-slate-100"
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
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-[#151d30] border border-[#232e48] text-indigo-300 hover:text-indigo-200 cursor-pointer"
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
                  handleUserChangeSleepAt(roundToFiveMinutes(new Date()))
                }
                accent="indigo"
              />
              {formStatus !== "in_progress" && (
                <TimePicker
                  label="起床時間"
                  value={formWakeAt}
                  onChange={handleUserChangeWakeAt}
                  stepMinutes={5}
                  quickActionLabel="帶入現在"
                  onQuickAction={() =>
                    handleUserChangeWakeAt(roundToFiveMinutes(new Date()))
                  }
                  accent="indigo"
                />
              )}
            </div>

            {formStatus !== "in_progress" && (
              <div className="flex items-center justify-between bg-[#0b101d] border border-[#232e48] rounded-xl px-3.5 py-2.5">
                <span className="text-xs text-slate-400">自動計算睡眠時長</span>
                <span className="text-sm font-bold text-teal-300 font-mono">
                  {formatDurationChinese(previewDur)}
                </span>
              </div>
            )}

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
          <div
            className={`text-xs rounded-xl px-3 py-2 border ${
              existingMainOnFormDate.status === "estimated"
                ? "text-teal-200 bg-teal-500/10 border-teal-500/30"
                : "text-amber-200 bg-amber-500/10 border-amber-500/30"
            }`}
          >
            {existingMainOnFormDate.status === "estimated"
              ? `提醒：${formDate} 目前為平均補記，儲存後將自動替換為此紀錄。`
              : `提醒：${formDate} 已有主要紀錄，儲存將新增為獨立紀錄（不會覆蓋原紀錄）。`}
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
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-[#151d30] text-slate-300 text-sm font-semibold cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {saving ? "儲存中…" : "儲存"}
          </button>
        </div>
      </form>
    </div>
  );
}
