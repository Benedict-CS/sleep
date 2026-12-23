"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileUp,
  Sparkles,
} from "lucide-react";
import {
  bulkImportSleepLogs,
  fetchAuthState,
  fetchSeedText,
  getInstantCachedLogs,
  loadSleepLogs,
  type AuthState,
} from "@/lib/sleep-client";
import {
  exportLogsToClassicText,
  formatDurationLabel,
  formatDurationShort,
  parseSleepText,
  planSleepImport,
} from "@/lib/sleep-parser";
import {
  getLogDateRange,
  looksLikeMistypedTime,
  parseSleepBackup,
  sortNewestFirst,
} from "@/lib/sleep-backup";
import {
  addDaysYMD,
  formatSleepDateTimeRange,
  getLocalDateString,
} from "@/lib/sleep-stats";
import type { SleepLog } from "@/lib/types";
import ErrorBanner from "@/components/ErrorBanner";

const PREVIEW_ROWS = 30;

function mmdd(ymd: string): string {
  return ymd.slice(5).replace("-", "/");
}

export default function ImportPage() {
  const [logs, setLogs] = useState<SleepLog[]>(() => getInstantCachedLogs());
  // 還沒讀到現有紀錄前無法判斷重複，先不開放匯入
  const [ready, setReady] = useState(() => getInstantCachedLogs().length > 0);
  const [previewMode, setPreviewMode] = useState(false);
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [rawText, setRawText] = useState("");
  const [defaultYear, setDefaultYear] = useState(() =>
    getLocalDateString().slice(0, 4)
  );
  const [backup, setBackup] = useState<{
    name: string;
    logs: SleepLog[];
    invalid: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const [importMsg, setImportMsg] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [dataRes, auth] = await Promise.all([
        loadSleepLogs(),
        fetchAuthState(),
      ]);
      setLogs(dataRes.logs);
      setPreviewMode(dataRes.previewMode);
      setReady(true);
      setAuthState(auth);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || "讀取資料失敗");
    }
  }, []);

  useEffect(() => {
    refresh();
    const handler = () => refresh();
    window.addEventListener("sleep:data_changed", handler);
    return () => window.removeEventListener("sleep:data_changed", handler);
  }, [refresh]);

  const yearValid = /^20\d{2}$/.test(defaultYear.trim());
  const parsedYear = yearValid
    ? parseInt(defaultYear.trim(), 10)
    : new Date().getFullYear();
  const parsed = useMemo(
    () =>
      !backup && rawText.trim() ? parseSleepText(rawText, parsedYear) : null,
    [backup, rawText, parsedYear]
  );
  // 預設只新增：與現有紀錄相同 id 或相同「起床日＋入睡＋起床＋午睡」者略過
  const incoming = backup ? backup.logs : parsed?.logs ?? null;
  const plan = useMemo(
    () => (incoming ? planSleepImport(incoming, logs) : null),
    [incoming, logs]
  );
  const previewRows = useMemo(
    () => (plan ? sortNewestFirst(plan.toInsert) : []),
    [plan]
  );
  const range = getLogDateRange(previewRows);
  const suspicious = (parsed?.specials ?? []).filter((s) =>
    looksLikeMistypedTime(s.note)
  );

  async function handlePickFile(file: File | undefined) {
    if (!file) return;
    setImportMsg(null);
    try {
      const text = await file.text();
      if (/\.json$/i.test(file.name) || /^\s*\[\s*\{/.test(text)) {
        setBackup({ name: file.name, ...parseSleepBackup(text) });
      } else {
        setBackup(null);
        setRawText(text);
      }
    } catch (err: any) {
      setImportMsg({ text: err?.message || "讀取檔案失敗", isError: true });
    }
  }

  async function handleImport() {
    if (!plan || plan.toInsert.length === 0 || importingRef.current) return;
    importingRef.current = true;
    setImporting(true);
    setImportMsg(null);
    try {
      const count = await bulkImportSleepLogs(plan.toInsert, previewMode);
      const serverSkipped = plan.toInsert.length - count;
      const added =
        count > 0
          ? `已新增 ${count} 筆紀錄${
              previewMode ? "（預覽本機暫存）" : "至雲端資料庫"
            }`
          : "沒有新增紀錄";
      setImportMsg({
        text: `${added}${
          plan.skipped.length > 0
            ? `，略過已存在 ${plan.skipped.length} 筆`
            : ""
        }${
          serverSkipped > 0
            ? `，另有 ${serverSkipped} 筆在雲端已存在或曾被刪除，未匯入`
            : ""
        }。`,
        isError: false,
      });
      // 已完成的內容清掉，避免重複按匯入
      setRawText("");
      setBackup(null);
      await refresh();
    } catch (err: any) {
      setImportMsg({
        text: `匯入失敗：${err?.message || "未知錯誤"}`,
        isError: true,
      });
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
  }

  async function handleCopyAllText() {
    const text = exportLogsToClassicText(logs);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("此瀏覽器不支援自動複製，請改用下載 JSON 備份。");
      }
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch (err: any) {
      setImportMsg({
        text: err?.message || "複製失敗，請確認瀏覽器剪貼簿權限",
        isError: true,
      });
    }
  }

  function handleDownloadJson() {
    const blob = new Blob([JSON.stringify(logs, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sleep-backup-${getLocalDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // iOS 主畫面 PWA 需要時間開始下載，延遲釋放 object URL
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-4">
      {loadError && (
        <ErrorBanner message={loadError} onClose={() => setLoadError(null)} />
      )}
      {/* 1. 純文字匯入工具 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold text-slate-100 flex items-center gap-1.5">
              <FileUp className="w-4 h-4 text-indigo-300" />
              純文字歷史日誌匯入
            </h1>
            <p className="text-[11px] text-slate-400 mt-0.5">
              貼上原格式文字，或選擇之前下載的備份檔。支援 <code className="font-mono">## 2025 睡覺</code>、全形冒號、<code className="font-mono">12:00a.m.</code> / <code className="font-mono">00:45a.m.</code>。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label htmlFor="import-year" className="text-xs text-slate-400">
            預設起始年份：
          </label>
          <input
            id="import-year"
            type="number"
            inputMode="numeric"
            min={2000}
            max={2099}
            value={defaultYear}
            onChange={(e) => setDefaultYear(e.target.value)}
            aria-invalid={!yearValid}
            className={`w-24 min-h-[44px] rounded-lg bg-[#080b14] border px-2.5 py-1.5 text-base font-mono text-slate-100 focus:outline-none focus:border-indigo-400 ${
              yearValid ? "border-[#232e48]" : "border-amber-400/60"
            }`}
          />
          <input
            ref={fileRef}
            type="file"
            accept=".json,.txt,application/json,text/plain"
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => {
              handlePickFile(e.target.files?.[0]);
              // 清空才能再次選同一個檔案
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[44px] flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#151d30] border border-[#232e48] text-slate-200 text-xs font-semibold hover:text-indigo-200 cursor-pointer active:scale-95"
          >
            <FileUp className="w-3.5 h-3.5" />
            選擇備份檔
          </button>
          {authState?.isSeedOwner && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const text = await fetchSeedText();
                  setBackup(null);
                  setRawText(text);
                } catch (err: any) {
                  setImportMsg({
                    text: err?.message || "載入預載資料失敗",
                    isError: true,
                  });
                }
              }}
              className="min-h-[44px] flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 text-xs font-semibold hover:bg-indigo-500/25 cursor-pointer active:scale-95"
            >
              <Sparkles className="w-3.5 h-3.5" />
              預載 2024–2026 全部紀錄
            </button>
          )}
        </div>

        {!yearValid && (
          <p className="text-xs text-amber-200">
            年份請填 2000–2099；目前先以 {parsedYear} 年計算。
          </p>
        )}

        {backup ? (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#080b14] border border-[#232e48] pl-3 pr-1 py-1 text-xs text-slate-200">
            <span className="min-w-0 truncate">備份檔：{backup.name}</span>
            <button
              type="button"
              onClick={() => setBackup(null)}
              className="shrink-0 min-h-[44px] px-3 text-indigo-300 font-semibold cursor-pointer"
            >
              改貼文字
            </button>
          </div>
        ) : (
        <textarea
          aria-label="睡眠紀錄文字"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={7}
          placeholder={`貼上你的睡眠筆記，例如：\n## 2025 睡覺\n2025\n01/01 02:30a.m. 09:30a.m. 7hrs00mins`}
          className="w-full rounded-xl bg-[#080b14] border border-[#232e48] p-3 text-base font-mono text-slate-200 focus:outline-none focus:border-indigo-400"
        />
        )}

        {plan && (
          <div className="bg-[#0b101d] border border-[#232e48] rounded-xl p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-teal-300 font-semibold">
                新增 {plan.toInsert.length} 筆、略過已存在{" "}
                {plan.skipped.length} 筆
                {parsed && parsed.specials.length > 0
                  ? `（解析含 ${parsed.specials.length} 筆特殊日）`
                  : ""}
              </span>
              <div className="flex items-center gap-3">
                {backup && backup.invalid > 0 && (
                  <span className="text-amber-200">
                    略過不完整或進行中 {backup.invalid} 筆
                  </span>
                )}
                {parsed && parsed.comments.length > 0 && (
                  <span className="text-slate-400">
                    略過純文字行 {parsed.comments.length} 筆
                  </span>
                )}
                {parsed && parsed.unparsed.length > 0 && (
                  <span className="text-rose-300 font-semibold">
                    無效/無法解析 {parsed.unparsed.length} 筆
                  </span>
                )}
              </div>
            </div>

            {range && (
              <details className="rounded-lg bg-[#080b14] border border-[#232e48]">
                <summary className="min-h-[44px] px-3 py-3 text-slate-300 cursor-pointer">
                  查看要新增的紀錄（
                  <span className="font-mono">
                    {range[0] === range[1]
                      ? range[0]
                      : `${range[0]} – ${range[1]}`}
                  </span>
                  ）
                </summary>
                <ul className="max-h-60 overflow-y-auto overscroll-contain px-3 pb-2 space-y-1.5 text-slate-300">
                  {previewRows.slice(0, PREVIEW_ROWS).map((l) => (
                    <li key={l.id} className="flex justify-between gap-2">
                      <span className="min-w-0">
                        <span className="font-mono">
                          {l.status === "special"
                            ? mmdd(l.wake_date)
                            : formatSleepDateTimeRange(l)}
                        </span>
                        {l.is_nap && " 午睡"}
                        {l.status === "special" && ` ${l.note || "特殊日"}`}
                      </span>
                      <span className="shrink-0 font-mono text-teal-300">
                        {l.duration_min !== null &&
                          formatDurationShort(l.duration_min)}
                      </span>
                    </li>
                  ))}
                  {previewRows.length > PREVIEW_ROWS && (
                    <li className="text-slate-400">
                      …還有 {previewRows.length - PREVIEW_ROWS} 筆
                    </li>
                  )}
                </ul>
              </details>
            )}

            {range && range[1] > addDaysYMD(getLocalDateString(), 1) && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 text-amber-200">
                有些紀錄的日期在未來（最晚 {range[1]}），請確認起始年份是否正確。
              </div>
            )}

            {suspicious.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 space-y-1 text-amber-200">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                  {suspicious.length} 行的時間可能打錯，會被當成特殊日：
                </div>
                {suspicious.slice(0, 8).map((s) => (
                  <div
                    key={s.lineNumber}
                    className="font-mono text-[11px] pl-5 break-all"
                  >
                    第 {s.lineNumber} 行：{s.raw}
                  </div>
                ))}
                {suspicious.length > 8 && (
                  <div className="text-[11px] pl-5">
                    …還有 {suspicious.length - 8} 行
                  </div>
                )}
              </div>
            )}

            {parsed && parsed.unparsed.length > 0 && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-2.5 space-y-1 text-rose-200">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-300" />
                  偵測到 {parsed.unparsed.length} 筆無效日期或無法解析的行（將不會匯入）：
                </div>
                {parsed.unparsed.slice(0, 8).map((u) => (
                  <div
                    key={u.lineNumber}
                    className="font-mono text-[11px] pl-5 break-all"
                  >
                    第 {u.lineNumber} 行：{u.raw}
                  </div>
                ))}
                {parsed.unparsed.length > 8 && (
                  <div className="text-[11px] pl-5 text-rose-300/80">
                    …還有 {parsed.unparsed.length - 8} 筆
                  </div>
                )}
              </div>
            )}

            {parsed && parsed.mismatches.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 space-y-1 text-amber-200">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                  偵測到 {parsed.mismatches.length} 筆手算時長誤差（匯入將自動以實際時間差為準）：
                </div>
                {parsed.mismatches.slice(0, 8).map((m) => (
                  <div key={m.lineNumber} className="font-mono text-[11px] pl-5">
                    {m.wake_date}：原寫{" "}
                    {formatDurationLabel(m.reported_duration_min ?? 0)} → 實際應為{" "}
                    <span className="text-teal-300 font-bold">
                      {formatDurationLabel(m.duration_min ?? 0)}
                    </span>
                  </div>
                ))}
                {parsed.mismatches.length > 8 && (
                  <div className="text-[11px] pl-5">
                    …還有 {parsed.mismatches.length - 8} 筆
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleImport}
              disabled={importing || !ready || plan.toInsert.length === 0}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer active:scale-[0.99]"
            >
              {importing
                ? "匯入中…"
                : !ready
                ? "正在讀取現有紀錄…"
                : plan.toInsert.length > 0
                ? `確認新增 ${plan.toInsert.length} 筆`
                : "沒有新的紀錄可匯入"}
            </button>
          </div>
        )}

        {importMsg && (
          <div
            role={importMsg.isError ? "alert" : "status"}
            className={
              importMsg.isError
                ? "text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2"
                : "text-xs text-teal-300 bg-teal-500/10 border border-teal-500/30 rounded-xl px-3 py-2"
            }
          >
            {importMsg.text}
          </div>
        )}
      </div>

      {/* 2. 匯出與備份 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-100">
          資料備份與匯出（目前共 {logs.length} 筆）
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={handleCopyAllText}
            disabled={logs.length === 0}
            className="min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#0b101d] border border-[#232e48] hover:border-indigo-400/40 text-xs font-semibold text-slate-200 cursor-pointer active:scale-[0.98] disabled:opacity-50"
          >
            {copiedAll ? (
              <>
                <Check className="w-4 h-4 text-teal-300" />
                已複製純文字
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-indigo-300" />
                複製全部純文字
              </>
            )}
          </button>
          <button
            onClick={handleDownloadJson}
            disabled={logs.length === 0}
            className="min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#0b101d] border border-[#232e48] hover:border-indigo-400/40 text-xs font-semibold text-slate-200 cursor-pointer active:scale-[0.98] disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-teal-300" />
            下載 JSON 備份
          </button>
        </div>
      </div>

      {/* 3. 雲端連線與帳號狀態 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-slate-400">資料庫狀態</span>
          <span
            className={`font-semibold ${
              !authState
                ? "text-slate-400"
                : authState.supabaseConfigured
                ? "text-teal-300"
                : "text-amber-300"
            }`}
          >
            {!authState
              ? loadError
                ? "無法確認"
                : "確認中…"
              : authState.supabaseConfigured
              ? "已連線至 Supabase 雲端"
              : "預覽模式（等待設定 SUPABASE_URL / KEY）"}
          </span>
        </div>

        {authState && !authState.supabaseConfigured && (
          <p className="text-slate-400 leading-relaxed">
            共用 <code className="font-mono text-indigo-300">workout</code> 的 Supabase Project 時，請在 Supabase Dashboard 的 SQL Editor 執行{" "}
            <code className="font-mono text-indigo-300">
              supabase/migrations/001_sleep_init.sql
            </code>
            ，並在 Vercel 加入 <code className="font-mono">SUPABASE_URL</code> 與{" "}
            <code className="font-mono">SUPABASE_SECRET_KEY</code>。
          </p>
        )}

      </div>
    </div>
  );
}
