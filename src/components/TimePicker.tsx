"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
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

const HOLD_DELAY_MS = 450;
const HOLD_REPEAT_MS = 110;

/** ± 按鈕：點一下調一格，按住會連續調整。 */
function StepButton({
  label,
  text,
  icon: Icon,
  onStep,
}: {
  label: string;
  text: string;
  icon: typeof Plus;
  onStep: () => void;
}) {
  const onStepRef = useRef(onStep);
  const timerRef = useRef<number | undefined>(undefined);
  const heldRef = useRef(false);

  useEffect(() => {
    onStepRef.current = onStep;
  });
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const stop = () => window.clearTimeout(timerRef.current);
  const start = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    stop();
    heldRef.current = false;
    const repeat = () => {
      heldRef.current = true;
      onStepRef.current();
      timerRef.current = window.setTimeout(repeat, HOLD_REPEAT_MS);
    };
    timerRef.current = window.setTimeout(repeat, HOLD_DELAY_MS);
  };

  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        // 長按已經連續調整過，放開時的 click 不再多加一格
        if (heldRef.current) {
          heldRef.current = false;
          return;
        }
        onStep();
      }}
      title={label}
      aria-label={label}
      style={{ WebkitTouchCallout: "none" }}
      className="min-h-[44px] min-w-[52px] px-3 py-2 rounded-lg bg-[#111827] hover:bg-[#1a2438] text-slate-300 text-xs font-mono font-bold flex items-center justify-center gap-0.5 shrink-0 cursor-pointer select-none active:scale-95"
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{text}</span>
    </button>
  );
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
  const hourStr = String(hour).padStart(2, "0");
  const minStr = String(minute).padStart(2, "0");

  const [hourDraft, setHourDraft] = useState(hourStr);
  const [minDraft, setMinDraft] = useState(minStr);
  const [hourFocused, setHourFocused] = useState(false);
  const [minFocused, setMinFocused] = useState(false);

  const hourRef = useRef<HTMLInputElement | null>(null);
  const minRef = useRef<HTMLInputElement | null>(null);
  const hourJustFocusedRef = useRef(false);
  const minJustFocusedRef = useRef(false);

  // iOS 點按鈕不會讓輸入框失焦：±5／帶入現在改了時間時，輸入中的草稿也要跟上，
  // 否則失焦時會把舊草稿寫回去。使用者自己打字（草稿與數值相同）則保留原樣。
  useLayoutEffect(() => {
    setHourDraft((prev) =>
      hourFocused && prev !== "" && Number(prev) === Number(hourStr)
        ? prev
        : hourStr
    );
  }, [hourStr, hourFocused]);

  useLayoutEffect(() => {
    setMinDraft((prev) =>
      minFocused && prev !== "" && Number(prev) === Number(minStr)
        ? prev
        : minStr
    );
  }, [minStr, minFocused]);

  const focusRing =
    accent === "teal"
      ? "focus:border-teal-400 focus:ring-1 focus:ring-teal-400/30"
      : "focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400/30";
  const actionColor =
    accent === "teal"
      ? "text-teal-300 hover:text-teal-200"
      : "text-indigo-300 hover:text-indigo-200";
  const containerBorder =
    accent === "teal"
      ? "bg-[#070b12] border-[#202d42]"
      : "bg-[#080b14] border-[#232e48]";

  const commitHour = (rawDigits: string): string => {
    if (!rawDigits) return hourStr;
    const clamped = Math.min(23, Math.max(0, parseInt(rawDigits, 10) || 0));
    const padded = String(clamped).padStart(2, "0");
    if (padded !== hourStr) {
      onChange(`${padded}:${minStr}`);
    }
    return padded;
  };

  const commitMinute = (rawDigits: string): string => {
    if (!rawDigits) return minStr;
    const clamped = Math.min(59, Math.max(0, parseInt(rawDigits, 10) || 0));
    const padded = String(clamped).padStart(2, "0");
    if (padded !== minStr) {
      onChange(`${hourStr}:${padded}`);
    }
    return padded;
  };

  return (
    <div role="group" aria-label={label}>
      <div className="flex items-center justify-between mb-1.5 gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-slate-400">{label}</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800/80 text-[11px] text-slate-300 font-medium">
            {getPeriodLabel(hour)}
          </span>
          {badgeText && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/35 text-[11px] text-amber-300 font-bold">
              {badgeText}
            </span>
          )}
        </div>
        {quickActionLabel && onQuickAction && (
          <button
            type="button"
            onClick={onQuickAction}
            aria-label={`${label}${quickActionLabel}`}
            className={`px-3 py-1 rounded-lg bg-[#151d30] border border-[#232e48] min-h-[44px] text-xs font-semibold cursor-pointer active:scale-95 ${actionColor}`}
          >
            {quickActionLabel}
          </button>
        )}
      </div>

      <div className={`flex items-center gap-1.5 rounded-xl border p-1.5 ${containerBorder}`}>
        <StepButton
          label={`${label}減少 ${stepMinutes} 分鐘`}
          text={String(stepMinutes)}
          icon={Minus}
          onStep={() => onChange(formatHHMM(totalMin - stepMinutes))}
        />

        <div className="flex-1 flex items-center justify-center gap-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <input
              ref={hourRef}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={2}
              aria-label={`${label} 小時`}
              value={hourDraft}
              onFocus={(e) => {
                setHourFocused(true);
                setHourDraft(hourStr);
                hourJustFocusedRef.current = true;
                const el = e.currentTarget;
                el.select();
                try {
                  el.setSelectionRange(0, el.value.length);
                } catch {}
                requestAnimationFrame(() => {
                  // 已經開始打字就不再重新全選，否則快速輸入會被蓋掉
                  if (el.value !== hourStr) return;
                  el.select();
                  try {
                    el.setSelectionRange(0, el.value.length);
                  } catch {}
                });
              }}
              onMouseUp={(e) => {
                if (hourJustFocusedRef.current) {
                  e.preventDefault();
                  hourJustFocusedRef.current = false;
                }
              }}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
                if (!digits) {
                  setHourDraft("");
                  return;
                }
                if (digits.length === 2 || (digits.length === 1 && Number(digits) >= 3)) {
                  const padded = commitHour(digits);
                  setHourDraft(padded);
                  setHourFocused(false);
                  minRef.current?.focus();
                } else {
                  setHourDraft(digits);
                  commitHour(digits);
                }
              }}
              onBlur={() => {
                setHourFocused(false);
                hourJustFocusedRef.current = false;
                const padded = commitHour(hourDraft);
                setHourDraft(padded);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = formatHHMM(totalMin + 60);
                  onChange(next);
                  setHourDraft(next.slice(0, 2));
                  setMinDraft(next.slice(3, 5));
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = formatHHMM(totalMin - 60);
                  onChange(next);
                  setHourDraft(next.slice(0, 2));
                  setMinDraft(next.slice(3, 5));
                } else if (e.key === ":") {
                  e.preventDefault();
                  minRef.current?.focus();
                  minRef.current?.select();
                } else if (
                  e.key === "ArrowRight" &&
                  e.currentTarget.selectionStart === hourDraft.length &&
                  e.currentTarget.selectionEnd === hourDraft.length
                ) {
                  e.preventDefault();
                  minRef.current?.focus();
                  minRef.current?.select();
                }
              }}
              className={`w-full min-h-[44px] rounded-lg bg-[#101626] border border-[#232e48] pl-2 pr-5 py-2.5 text-center text-base font-mono font-bold text-slate-100 focus:outline-none ${focusRing}`}
            />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
              時
            </span>
          </div>

          <span className="text-slate-400 font-mono font-bold text-base select-none">
            :
          </span>

          <div className="relative flex-1 min-w-0">
            <input
              ref={minRef}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={2}
              aria-label={`${label} 分鐘`}
              value={minDraft}
              onFocus={(e) => {
                setMinFocused(true);
                setMinDraft(minStr);
                minJustFocusedRef.current = true;
                const el = e.currentTarget;
                el.select();
                try {
                  el.setSelectionRange(0, el.value.length);
                } catch {}
                requestAnimationFrame(() => {
                  // 已經開始打字就不再重新全選，否則快速輸入會被蓋掉
                  if (el.value !== minStr) return;
                  el.select();
                  try {
                    el.setSelectionRange(0, el.value.length);
                  } catch {}
                });
              }}
              onMouseUp={(e) => {
                if (minJustFocusedRef.current) {
                  e.preventDefault();
                  minJustFocusedRef.current = false;
                }
              }}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
                if (!digits) {
                  setMinDraft("");
                  return;
                }
                if (digits.length === 2) {
                  const padded = commitMinute(digits);
                  setMinDraft(padded);
                } else {
                  setMinDraft(digits);
                  commitMinute(digits);
                }
              }}
              onBlur={() => {
                setMinFocused(false);
                minJustFocusedRef.current = false;
                const padded = commitMinute(minDraft);
                setMinDraft(padded);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = formatHHMM(totalMin + 1);
                  onChange(next);
                  setHourDraft(next.slice(0, 2));
                  setMinDraft(next.slice(3, 5));
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = formatHHMM(totalMin - 1);
                  onChange(next);
                  setHourDraft(next.slice(0, 2));
                  setMinDraft(next.slice(3, 5));
                } else if (
                  (e.key === "Backspace" && minDraft === "") ||
                  (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0)
                ) {
                  e.preventDefault();
                  hourRef.current?.focus();
                  hourRef.current?.select();
                }
              }}
              className={`w-full min-h-[44px] rounded-lg bg-[#101626] border border-[#232e48] pl-2 pr-5 py-2.5 text-center text-base font-mono font-bold text-slate-100 focus:outline-none ${focusRing}`}
            />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
              分
            </span>
          </div>
        </div>

        <StepButton
          label={`${label}增加 ${stepMinutes} 分鐘`}
          text={String(stepMinutes)}
          icon={Plus}
          onStep={() => onChange(formatHHMM(totalMin + stepMinutes))}
        />
      </div>
    </div>
  );
}
