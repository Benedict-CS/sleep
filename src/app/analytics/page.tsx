"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PeriodAvgBarSvgChart,
  SleepDurationSvgChart,
  SleepWindowSvgChart,
} from "@/components/charts/SleepCharts";
import { getInstantCachedLogs, loadSleepLogs } from "@/lib/sleep-client";
import { formatDurationShort } from "@/lib/sleep-parser";
import {
  computeSleepStats,
  groupStatsByMonth,
  groupStatsByYear,
  offsetMinutesToTime,
} from "@/lib/sleep-stats";
import type { SleepLog } from "@/lib/types";
import ErrorBanner from "@/components/ErrorBanner";

export default function AnalyticsPage() {
  const [logs, setLogs] = useState<SleepLog[]>(() => getInstantCachedLogs());
  const [loading, setLoading] = useState(
    () => getInstantCachedLogs().length === 0
  );
  const [error, setError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>(() =>
    String(new Date().getFullYear())
  );

  const refresh = useCallback(async () => {
    try {
      const res = await loadSleepLogs();
      setLogs(res.logs);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "讀取睡眠資料失敗");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const handler = () => refresh();
    window.addEventListener("sleep:data_changed", handler);
    return () => window.removeEventListener("sleep:data_changed", handler);
  }, [refresh]);

  const years = Array.from(
    new Set(
      logs
        .filter((l) => !l.deleted_at && l.status !== "in_progress")
        .map((l) => l.year)
    )
  ).sort((a, b) => b - a);

  const effectiveSelectedYear =
    selectedYear === "all" || years.includes(Number(selectedYear))
      ? selectedYear
      : years.length > 0
      ? String(years[0])
      : selectedYear;

  const scopedLogs =
    effectiveSelectedYear === "all"
      ? logs
      : logs.filter((l) => String(l.year) === effectiveSelectedYear);

  const stats = computeSleepStats(scopedLogs);
  const yearRows = groupStatsByYear(logs);
  const monthRows =
    effectiveSelectedYear === "all"
      ? yearRows
      : groupStatsByMonth(logs, parseInt(effectiveSelectedYear, 10));

  if (years.length === 0) {
    return (
      <div className="space-y-4">
        {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
        <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center text-xs text-slate-400">
          {loading
            ? "讀取睡眠紀錄中…"
            : error
            ? "睡眠紀錄還沒讀取成功，請稍後再試。"
            : "還沒有睡眠紀錄，記下第一筆後就會出現分析圖表。"}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      {/* 年份篩選 */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          onClick={() => setSelectedYear("all")}
          aria-pressed={effectiveSelectedYear === "all"}
          className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 border cursor-pointer active:scale-95 ${
            effectiveSelectedYear === "all"
              ? "bg-indigo-500/20 border-indigo-400 text-indigo-200"
              : "bg-[#101626] border-[#232e48] text-slate-400"
          }`}
        >
          全部年份
        </button>
        {years.map((y) => (
          <button
            key={y}
            onClick={() => setSelectedYear(String(y))}
            aria-pressed={effectiveSelectedYear === String(y)}
            className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 border font-mono cursor-pointer active:scale-95 ${
              effectiveSelectedYear === String(y)
                ? "bg-indigo-500/20 border-indigo-400 text-indigo-200"
                : "bg-[#101626] border-[#232e48] text-slate-400"
            }`}
          >
            {y}
          </button>
        ))}
      </div>

      {/* 總覽指標卡 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-400">紀錄總天數</div>
          <div className="text-lg font-bold font-mono text-slate-100 mt-0.5">
            {stats.totalDays} 天
          </div>
          {(stats.count !== stats.totalDays ||
            stats.specialCount > 0 ||
            stats.estimatedCount > 0) && (
            <div className="text-[11px] text-slate-400 mt-0.5 font-mono space-y-0.5">
              <div>實測 {stats.count} 筆</div>
              {(stats.specialCount > 0 || stats.estimatedCount > 0) && (
                <div>
                  {[
                    stats.specialCount > 0 ? `特殊 ${stats.specialCount}` : null,
                    stats.estimatedCount > 0 ? `補記 ${stats.estimatedCount}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  筆
                </div>
              )}
            </div>
          )}
        </div>
        <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-400">平均睡眠時長</div>
          <div className="text-lg font-bold font-mono text-teal-300 mt-0.5">
            {stats.count > 0 ? formatDurationShort(stats.avgDurationMin) : "--"}
          </div>
        </div>
        <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-400">平均入睡 / 起床</div>
          <div className="text-[13px] sm:text-sm font-bold font-mono text-indigo-300 mt-1 whitespace-nowrap">
            {stats.count > 0
              ? `${offsetMinutesToTime(stats.avgSleepOffsetMin)} → ${offsetMinutesToTime(
                  stats.avgWakeMin
                )}`
              : "--"}
          </div>
        </div>
        <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-400">≥ 7 小時達標率</div>
          <div className="text-lg font-bold font-mono text-slate-100 mt-0.5">
            {stats.count > 0 ? `${stats.goalMetPct}%` : "--"}
          </div>
        </div>
      </div>

      {/* 1. 睡眠時段帶狀圖 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-100">
            入睡–起床作息帶狀圖（近 45 筆）
          </h2>
          <p className="text-[11px] text-slate-400">
            點選或左右滑動查看每天的入睡與起床；虛線為午夜 00:00
          </p>
        </div>
        <SleepWindowSvgChart logs={scopedLogs} />
      </div>

      {/* 2. 睡眠時長趨勢 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-100">
            每日睡眠時長趨勢（近 60 筆）
          </h2>
          <p className="text-[11px] text-slate-400">
            點選或左右滑動查看明細；青綠虛線為 7 小時，淡虛線代表中間有缺日
          </p>
        </div>
        <SleepDurationSvgChart logs={scopedLogs} />
      </div>

      {/* 3. 月度 / 年度平均對比 */}
      <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-100">
            {effectiveSelectedYear === "all"
              ? "歷年平均睡眠時長"
              : `${effectiveSelectedYear} 各月平均時長`}
          </h2>
          <p className="text-[11px] text-slate-400">
            點選長條查看平均入睡、起床與達標率
          </p>
        </div>
        <PeriodAvgBarSvgChart rows={monthRows} />
      </div>

      {/* 4. 歷年對比數據表 */}
      {yearRows.length > 0 && (
        <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-2.5">
          <div>
            <h2 className="text-sm font-bold text-slate-100">歷年作息總表</h2>
            <p className="text-[11px] text-slate-400">
              入睡、起床、時長皆為實測夜眠的平均
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead>
                <tr className="text-slate-400 border-b border-[#232e48]">
                  <th className="py-2 pr-1.5 sm:pr-3">年份</th>
                  <th className="py-2 px-1.5 sm:px-2.5">天數</th>
                  <th className="py-2 px-1.5 sm:px-2.5">實測</th>
                  <th className="py-2 px-1.5 sm:px-2.5">入睡</th>
                  <th className="py-2 px-1.5 sm:px-2.5">起床</th>
                  <th className="py-2 px-1.5 sm:px-2.5">時長</th>
                  <th className="py-2 pl-1.5 sm:pl-2.5 text-right">≥7h</th>
                </tr>
              </thead>
              <tbody>
                {yearRows.map((row) => (
                  <tr
                    key={row.key}
                    className="border-b border-[#232e48]/50 font-mono"
                  >
                    <td className="py-2.5 pr-1.5 sm:pr-3 font-bold text-indigo-300">
                      {row.key}
                    </td>
                    <td className="py-2.5 px-1.5 sm:px-2.5 text-slate-100 font-bold">
                      {row.stats.totalDays}
                    </td>
                    <td className="py-2.5 px-1.5 sm:px-2.5 text-slate-400">{row.stats.count}</td>
                    <td className="py-2.5 px-1.5 sm:px-2.5 text-slate-300">
                      {row.stats.count > 0
                        ? offsetMinutesToTime(row.stats.avgSleepOffsetMin)
                        : "—"}
                    </td>
                    <td className="py-2.5 px-1.5 sm:px-2.5 text-slate-300">
                      {row.stats.count > 0
                        ? offsetMinutesToTime(row.stats.avgWakeMin)
                        : "—"}
                    </td>
                    <td className="py-2.5 px-1.5 sm:px-2.5 text-teal-300">
                      {row.stats.count > 0
                        ? formatDurationShort(row.stats.avgDurationMin)
                        : "—"}
                    </td>
                    <td className="py-2.5 pl-1.5 sm:pl-2.5 text-right text-slate-200">
                      {row.stats.count > 0 ? `${row.stats.goalMetPct}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
