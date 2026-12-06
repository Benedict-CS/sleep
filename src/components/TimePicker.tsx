"use client";

import { Minus, Plus } from "lucide-react";

export interface TimePickerProps {
  label: string;
  value: string; // "HH:MM"
  onChange: (hhmm: string) => void;
  stepMinutes?: number;
  quickActionLabel?: string;
  onQuickAction?: () => void;
  accent?: "indigo" | "teal";
  badgeText?: string | null;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

function parseHHMM(value: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec((value || "").trim());
  if (!m) return { hour: 0, minute: 0 };
  const h = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const min = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  return { hour: h, minute: min };
}

function formatHHMM(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getPeriodLabel(hour: number): string {
  if (hour < 6) return "凌晨";
  if (hour < 12) return "早上";
  if (hour < 18) return "下午";
  return "晚上";
}

export default function TimePicker({
  label,
  value,
  onChange,
  stepMinutes = 5,
  quickActionLabel,
  onQuickAction,
  accent = "indigo",
  badgeText,
}: TimePickerProps) {
  const { hour, minute } = parseHHMM(value);
  const totalMin = hour * 60 + minute;

  const focusRing =
    accent === "teal"
      ? "focus:border-teal-400"
      : "focus:border-indigo-400";
  const actionColor =
    accent === "teal"
      ? "text-teal-300 hover:text-teal-200"
      : "text-indigo-300 hover:text-indigo-200";
  const containerBorder =
    accent === "teal"
      ? "bg-[#070b12] border-[#202d42]"
      : "bg-[#080b14] border-[#232e48]";

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5 gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <label className="text-xs text-slate-400">{label}</label>
          <span className="px-1.5 py-0.5 rounded bg-slate-800/80 text-[10px] text-slate-300 font-medium">
            {getPeriodLabel(hour)}
          </span>
          {badgeText && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/35 text-[10px] text-amber-300 font-bold">
              {badgeText}
            </span>
          )}
        </div>
        {quickActionLabel && onQuickAction && (
          <button
            type="button"
            onClick={onQuickAction}
            className={`text-[11px] font-semibold cursor-pointer ${actionColor}`}
          >
            {quickActionLabel}
          </button>
        )}
      </div>

      <div className={`flex items-center gap-1.5 rounded-xl border p-1.5 ${containerBorder}`}>
        <button
          type="button"
          onClick={() => onChange(formatHHMM(totalMin - stepMinutes))}
          title={`減少 ${stepMinutes} 分鐘`}
          aria-label={`減少 ${stepMinutes} 分鐘`}
          className="px-2.5 py-2 rounded-lg bg-[#111827] hover:bg-[#1a2438] text-slate-300 text-xs font-mono font-bold flex items-center gap-0.5 shrink-0 cursor-pointer active:scale-95"
        >
          <Minus className="w-3 h-3" />
          <span>{stepMinutes}</span>
        </button>

        <div className="flex-1 flex items-center justify-center gap-1 min-w-0">
          <select
            aria-label={`${label} 小時`}
            value={String(hour).padStart(2, "0")}
            onChange={(e) =>
              onChange(`${e.target.value}:${String(minute).padStart(2, "0")}`)
            }
            className={`flex-1 min-w-0 rounded-lg bg-[#101626] border border-[#232e48] px-2 py-2 text-center text-sm font-mono font-bold text-slate-100 focus:outline-none cursor-pointer ${focusRing}`}
          >
            {HOURS.map((h) => (
              <option key={h} value={h} className="bg-[#0e1522] text-slate-100">
                {h} 時
              </option>
            ))}
          </select>

          <span className="text-slate-400 font-mono font-bold text-base select-none">
            :
          </span>

          <select
            aria-label={`${label} 分鐘`}
            value={String(minute).padStart(2, "0")}
            onChange={(e) =>
              onChange(`${String(hour).padStart(2, "0")}:${e.target.value}`)
            }
            className={`flex-1 min-w-0 rounded-lg bg-[#101626] border border-[#232e48] px-2 py-2 text-center text-sm font-mono font-bold text-slate-100 focus:outline-none cursor-pointer ${focusRing}`}
          >
            {MINUTES.map((m) => (
              <option key={m} value={m} className="bg-[#0e1522] text-slate-100">
                {m} 分
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => onChange(formatHHMM(totalMin + stepMinutes))}
          title={`增加 ${stepMinutes} 分鐘`}
          aria-label={`增加 ${stepMinutes} 分鐘`}
          className="px-2.5 py-2 rounded-lg bg-[#111827] hover:bg-[#1a2438] text-slate-300 text-xs font-mono font-bold flex items-center gap-0.5 shrink-0 cursor-pointer active:scale-95"
        >
          <Plus className="w-3 h-3" />
          <span>{stepMinutes}</span>
        </button>
      </div>
    </div>
  );
}
