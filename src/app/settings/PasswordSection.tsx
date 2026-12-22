"use client";

import { useState } from "react";
import { ChevronDown, Lock } from "lucide-react";

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  minLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-slate-400 mb-1">
        {label}
      </label>
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        minLength={minLength}
        required
        className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 text-base text-slate-100 focus:outline-none focus:border-indigo-400"
      />
    </div>
  );
}

/** 變更密碼：很少用到，平常收合 */
export function PasswordSection({ user }: { user: string | null }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setMessage(null);
    if (next !== confirmation) {
      setMessage({ type: "error", text: "兩次輸入的新密碼不一致" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setMessage({
          type: "error",
          text: data?.error || `修改失敗（HTTP ${res.status}）`,
        });
        return;
      }
      setCurrent("");
      setNext("");
      setConfirmation("");
      setMessage({ type: "ok", text: "密碼已更新，下次登入請用新密碼。" });
    } catch {
      setMessage({ type: "error", text: "需連線才能修改密碼，請確認網路後再試。" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="bg-[#101626] border border-[#232e48] rounded-2xl">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="password-form"
          onClick={() => setOpen((v) => !v)}
          className="w-full min-h-[52px] px-4 flex items-center gap-2 rounded-2xl text-sm font-bold text-slate-100 cursor-pointer"
        >
          <Lock className="w-4 h-4 text-indigo-300" aria-hidden="true" />
          變更密碼
          <ChevronDown
            aria-hidden="true"
            className={`ml-auto w-4 h-4 text-indigo-300 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      </h2>
      <form
        id="password-form"
        hidden={!open}
        onSubmit={handleSubmit}
        className="px-4 pb-4 space-y-3"
      >
        {/* 讓密碼管理工具知道要更新哪個帳號 */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={user ?? ""}
          readOnly
          hidden
        />
        <PasswordField
          id="password-current"
          label="目前密碼"
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
        />
        <PasswordField
          id="password-next"
          label="新密碼（至少 6 個字元）"
          autoComplete="new-password"
          minLength={6}
          value={next}
          onChange={setNext}
        />
        <PasswordField
          id="password-confirm"
          label="再輸入一次新密碼"
          autoComplete="new-password"
          minLength={6}
          value={confirmation}
          onChange={setConfirmation}
        />
        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[44px] rounded-xl bg-[#151d30] border border-indigo-400/40 hover:bg-[#1b253d] text-indigo-200 text-sm font-semibold cursor-pointer disabled:opacity-50 active:scale-[0.99]"
        >
          {saving ? "更新中…" : "更新密碼"}
        </button>
        {message && (
          <p
            role={message.type === "error" ? "alert" : "status"}
            className={`text-xs ${
              message.type === "error" ? "text-rose-300" : "text-teal-300"
            }`}
          >
            {message.text}
          </p>
        )}
      </form>
    </section>
  );
}
