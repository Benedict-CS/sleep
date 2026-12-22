"use client";

import { Snowflake } from "lucide-react";
import { setSnowEnabled } from "@/lib/snow-preference";
import { useReducedMotion, useSnowEnabled } from "@/lib/use-snow";

/** 「下雪特效」開關：切換後立即生效，不需按儲存 */
export function SnowSetting() {
  const enabled = useSnowEnabled();
  const reducedMotion = useReducedMotion();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-labelledby="snow-setting-label"
      aria-describedby="snow-setting-hint"
      onClick={() => setSnowEnabled(!enabled)}
      className="w-full bg-[#101626] border border-[#232e48] rounded-2xl p-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:border-indigo-400/40"
    >
      <span className="min-w-0">
        <span
          id="snow-setting-label"
          className="text-sm font-bold text-slate-100 flex items-center gap-2"
        >
          <Snowflake className="w-4 h-4 text-indigo-300 shrink-0" />
          下雪特效
        </span>
        <span
          id="snow-setting-hint"
          className="block text-[11px] leading-relaxed text-slate-400 mt-1"
        >
          {reducedMotion
            ? "此裝置已開啟「減少動態效果」，因此目前不會顯示下雪。"
            : "12 月到 2 月和聖誕、元旦時飄雪，只套用在此裝置。"}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`relative shrink-0 w-12 h-7 rounded-full border transition-colors ${
          enabled
            ? "bg-indigo-500 border-indigo-400"
            : "bg-[#080b14] border-slate-500"
        }`}
      >
        <span
          className={`absolute top-[3px] left-[3px] w-5 h-5 rounded-full transition-transform ${
            enabled ? "translate-x-5 bg-white" : "translate-x-0 bg-slate-400"
          }`}
        />
      </span>
    </button>
  );
}
