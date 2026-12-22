"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Moon, Sparkles } from "lucide-react";
import {
  fetchAuthState,
  getAuthHint,
  setAuthHint,
  type AuthState,
} from "@/lib/sleep-client";

type PreviewKind = "no-auth" | "no-supabase" | null;
const PreviewBannerContext = createContext<PreviewKind>(null);

/**
 * 預覽模式提示：放在 header 下方的內容區（由 layout 放進 <main>），
 * 不再自行加 safe-area-top，避免與 sticky header 的安全區重複計算。
 */
export function PreviewBanner() {
  const kind = useContext(PreviewBannerContext);
  if (!kind) return null;
  return (
    <div className="mb-4 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 text-xs text-amber-200 text-center">
      {kind === "no-auth" ? (
        <>
          預覽模式（已預載 2026 紀錄）：尚未設定{" "}
          <code className="font-mono text-amber-300">SUPABASE_URL</code> 與{" "}
          <code className="font-mono text-amber-300">SUPABASE_SECRET_KEY</code>
          ，目前變更暫存於本機瀏覽器。
        </>
      ) : (
        <>
          預覽模式：尚未設定{" "}
          <code className="font-mono text-amber-300">SUPABASE_URL</code>
          ，目前暫存於本機。
        </>
      )}
    </div>
  );
}

export function AuthGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<AuthState | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function refresh(): Promise<AuthState | null> {
    try {
      const s = await fetchAuthState();
      setState(s);
      setError(null);
      return s;
    } catch {
      const hint = getAuthHint();
      if (hint) {
        setState(hint);
      } else {
        setState(
          (prev) =>
            prev ?? {
              authenticated: false,
              user: null,
              authConfigured: true,
              supabaseConfigured: true,
            }
        );
        setError((prev) => prev ?? "目前無法連線至伺服器，請連線後再試");
      }
      return null;
    }
  }

  useEffect(() => {
    const hint = getAuthHint();
    if (hint) {
      setState((prev) => prev ?? hint);
    }
    refresh();

    // 開啟時離線而停在登入畫面：恢復連線後自動再確認一次登入狀態
    const onOnline = () => {
      if (!getAuthHint()) refresh();
    };
    const onAuthExpired = () => {
      setState({
        authenticated: false,
        user: null,
        authConfigured: true,
        supabaseConfigured: true,
      });
      setError("登入狀態已失效，請重新登入");
    };
    const onLoggedOut = () => {
      setState({
        authenticated: false,
        user: null,
        authConfigured: true,
        supabaseConfigured: true,
      });
      setError(null);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("sleep:auth_expired", onAuthExpired);
    window.addEventListener("sleep:logged_out", onLoggedOut);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("sleep:auth_expired", onAuthExpired);
      window.removeEventListener("sleep:logged_out", onLoggedOut);
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!username.trim() || !password) {
      setError("請輸入帳號和密碼");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "登入失敗");
      } else {
        setAuthHint(
          {
            authenticated: true,
            user: data?.user || username.trim() || "Benedict",
            authConfigured: true,
            supabaseConfigured: true,
          }
        );
        const next = await refresh();
        if (next && next.authConfigured && !next.authenticated) {
          setError("無法保持登入，請確認瀏覽器允許 Cookie 後再試。");
          return;
        }
        // 登入表單的狀態會保留到登出後，密碼用完就清掉
        setPassword("");
        setShowPass(false);
        router.replace("/");
      }
    } catch {
      setError("網路連線異常，請重試");
    } finally {
      setSubmitting(false);
    }
  }

  if (state === null) {
    return (
      <div className="min-h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] flex items-center justify-center bg-[#080b14] text-slate-400">
        <div className="flex items-center gap-2 text-sm">
          <Moon className="w-5 h-5 text-indigo-400 animate-pulse" />
          <span>載入睡眠紀錄中…</span>
        </div>
      </div>
    );
  }

  // If server secret isn't configured yet, allow preview mode with a clear banner
  if (!state.authConfigured) {
    return (
      <PreviewBannerContext.Provider value="no-auth">
        {children}
      </PreviewBannerContext.Provider>
    );
  }

  if (!state.authenticated) {
    return (
      <div className="min-h-[100dvh] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] flex items-center justify-center bg-[#080b14] px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-[#101626] border border-[#232e48] rounded-2xl p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center">
              <Moon className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-100 flex items-center gap-1.5">
                Sleep 日誌
                <Sparkles className="w-4 h-4 text-teal-300" />
              </h1>
              <p className="text-xs text-slate-400">個人雲端睡眠與作息追蹤</p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <label htmlFor="login-username" className="block text-xs text-slate-400 mb-1">帳號</label>
              <input
                id="login-username"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="輸入帳號"
                className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 text-base text-slate-100 focus:outline-none focus:border-indigo-400"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-xs text-slate-400 mb-1">密碼</label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="輸入密碼"
                  className="w-full rounded-xl bg-[#080b14] border border-[#232e48] px-3 py-2.5 pr-12 text-base text-slate-100 focus:outline-none focus:border-indigo-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg cursor-pointer"
                  aria-label={showPass ? "隱藏密碼" : "顯示密碼"}
                >
                  {showPass ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              使用時會自動延長登入；手動登出或清除此裝置的瀏覽資料後才需重新登入。
            </p>
          </div>

          {error && (
            <div role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-semibold py-2.5 text-sm transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            {submitting ? "驗證中…" : "登入"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <PreviewBannerContext.Provider
      value={state.supabaseConfigured ? null : "no-supabase"}
    >
      {children}
    </PreviewBannerContext.Provider>
  );
}
