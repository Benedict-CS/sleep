"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Clock3, LogOut, Settings } from "lucide-react";
import {
  clearAuthHint,
  clearSleepClientCache,
  fetchAuthState,
  getAuthHint,
  notifyAuthExpired,
  type AuthState,
} from "@/lib/sleep-client";
import { PasswordSection } from "./PasswordSection";
import { SnowSetting } from "./SnowSetting";
import {
  getSleepPreferences,
  saveSleepPreferences,
  type SleepPreferences,
} from "@/lib/sleep-preferences";

/** 24 小時制的時／分下拉選單（不受手機系統語言影響，固定顯示 00–23 時） */
function TimeSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hhmm: string) => void;
}) {
  const [hh, mm] = /^\d{1,2}:\d{2}$/.test(value) ? value.split(":") : ["23", "30"];
  const selectClass =
    "min-h-[44px] rounded-xl bg-[#080b14] border border-[#232e48] px-2.5 py-2.5 text-base text-slate-100 font-mono focus:outline-none focus:border-indigo-400";
  return (
    <div className="mt-1 flex items-center gap-1.5">
      <select
        aria-label={`${label}（時）`}
        value={String(parseInt(hh, 10)).padStart(2, "0")}
        onChange={(e) => onChange(`${e.target.value}:${mm}`)}
        className={`flex-1 min-w-0 ${selectClass}`}
      >
        {Array.from({ length: 24 }, (_, i) => (
          <option key={i} value={String(i).padStart(2, "0")}>
            {String(i).padStart(2, "0")}
          </option>
        ))}
      </select>
      <span className="text-slate-400 font-mono">:</span>
      <select
        aria-label={`${label}（分）`}
        value={mm}
        onChange={(e) => onChange(`${hh.padStart(2, "0")}:${e.target.value}`)}
        className={`flex-1 min-w-0 ${selectClass}`}
      >
        {Array.from({ length: 60 }, (_, i) => (
          <option key={i} value={String(i).padStart(2, "0")}>
            {String(i).padStart(2, "0")}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<AuthState | null>(() => getAuthHint());
  const [preferences, setPreferences] = useState<SleepPreferences>(() =>
    getSleepPreferences(auth?.user)
  );
  // 使用者已動過選單時，較晚回來的登入狀態不可蓋掉尚未儲存的時間
  const editedRef = useRef(false);
  const savedTimer = useRef<number | undefined>(undefined);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    if (!confirm("確定要登出嗎？")) return;
    setLogoutError(null);
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      // 離線時伺服器 cookie 無法清除，保留登入狀態避免下次連線又自動登入造成混淆
      setLogoutError("需連線才能登出，請確認網路後再試。");
      setLoggingOut(false);
      return;
    }
    clearSleepClientCache();
    clearAuthHint();
    window.dispatchEvent(new CustomEvent("sleep:logged_out"));
    router.replace("/");
  }

  useEffect(() => {
    let active = true;
    const hintUser = getAuthHint()?.user ?? null;
    fetchAuthState()
      .then((state) => {
        if (!active) return;
        if (state.authConfigured && !state.authenticated) {
          notifyAuthExpired();
          return;
        }
        setAuth(state);
        if (!editedRef.current || state.user !== hintUser) {
          editedRef.current = false;
          setPreferences(getSleepPreferences(state.user));
        }
      })
      .catch(() => {
        // 離線時沿用畫面上已載入的偏好
      });
    return () => {
      active = false;
      window.clearTimeout(savedTimer.current);
    };
  }, []);

  function updatePreferences(change: Partial<SleepPreferences>) {
    editedRef.current = true;
    setSaved(false);
    setPreferences((current) => ({ ...current, ...change }));
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    try {
      saveSleepPreferences(preferences, auth?.user);
      editedRef.current = false;
      setSaved(true);
      window.clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setSaved(false), 1800);
    } catch {
      setSaveError("設定儲存失敗，請檢查此裝置的儲存空間。");
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSave}
        className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 space-y-4"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-base font-bold text-slate-100 flex items-center gap-2 shrink-0">
            <Settings className="w-4 h-4 text-indigo-300" />
            設定
          </h1>
          {auth?.user && (
            <span className="min-w-0 truncate text-xs text-slate-400">帳號：{auth.user}</span>
          )}
        </div>
        <div className="border-t border-[#232e48] pt-4">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Clock3 className="w-4 h-4 text-indigo-300" />
            預設目標睡眠時間
          </h2>
          <p className="text-[11px] leading-relaxed text-slate-400 mt-1">
            「記一筆睡眠」的預設值，只存在此裝置。「準備睡覺」仍記錄按下當時的時間。
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="text-xs text-slate-400">
            預設目標入睡時間
            <TimeSelect
              label="預設目標入睡時間"
              value={preferences.bedtime}
              onChange={(v) => updatePreferences({ bedtime: v })}
            />
          </div>
          <div className="text-xs text-slate-400">
            預設目標起床時間
            <TimeSelect
              label="預設目標起床時間"
              value={preferences.wakeTime}
              onChange={(v) => updatePreferences({ wakeTime: v })}
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold cursor-pointer active:scale-[0.99]"
        >
          {saved ? <Check className="w-4 h-4" /> : null}
          {saved ? "已儲存" : "儲存設定"}
        </button>
        {saveError && (
          <p className="text-xs text-rose-300" role="alert">
            {saveError}
          </p>
        )}
      </form>

      <SnowSetting />

      {auth?.authenticated && <PasswordSection user={auth.user} />}

      <Link
        href="/import"
        className="bg-[#101626] border border-[#232e48] rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-indigo-400/40"
      >
        <div>
          <div className="text-sm font-bold text-slate-100">匯入與備份</div>
          <div className="text-[11px] text-slate-400 mt-1">
            歷史紀錄匯入、文字匯出與 JSON 備份
          </div>
        </div>
        <ArrowRight className="w-4 h-4 text-indigo-300 shrink-0" />
      </Link>
      {auth?.authenticated && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm font-semibold cursor-pointer disabled:opacity-50 active:scale-[0.99]"
          >
            <LogOut className="w-4 h-4" />
            {loggingOut ? "登出中…" : `登出 (${auth.user})`}
          </button>
          {logoutError && (
            <p className="text-xs text-rose-300 text-center" role="alert">
              {logoutError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
