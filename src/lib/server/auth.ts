import crypto from "crypto";
import { cookies } from "next/headers";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/server/supabaseAdmin";

const PASSWORD_TABLE = "sleep_account_passwords";
/** Postgres 與 PostgREST 的「表不存在」錯誤碼：尚未執行 004 migration 時退回環境變數 */
const MISSING_TABLE_CODES = ["42P01", "PGRST205"];
export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 200;

export const SESSION_COOKIE_NAME = "sleep_session";
export const SESSION_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_MAX_AGE_SECONDS * 1000;
/** 登入憑證簽發超過一天才續期 */
const SESSION_RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
const VALID_USERNAME =
  process.env.SLEEP_USERNAME || process.env.WORKOUT_USERNAME || "Benedict";
const VALID_PASSWORD =
  process.env.SLEEP_PASSWORD || process.env.WORKOUT_PASSWORD || "";

export type CredentialCheck =
  | { valid: true; user: string }
  | { valid: false; error: string };

function getConfiguredAccounts(): Map<string, { username: string; password: string }> {
  const accountsJson = process.env.SLEEP_ACCOUNTS_JSON;
  if (!accountsJson) {
    return new Map([
      [VALID_USERNAME.toLowerCase(), { username: VALID_USERNAME, password: VALID_PASSWORD }],
    ]);
  }

  const accounts: unknown = JSON.parse(accountsJson);
  if (!accounts || typeof accounts !== "object" || Array.isArray(accounts)) {
    throw new Error("SLEEP_ACCOUNTS_JSON must be a JSON object of usernames and passwords");
  }

  const entries = Object.entries(accounts);
  if (entries.length === 0) {
    throw new Error("SLEEP_ACCOUNTS_JSON must contain non-empty usernames and passwords");
  }

  const configured = new Map<string, { username: string; password: string }>();
  for (const [username, password] of entries) {
    if (!username.trim() || typeof password !== "string" || !password) {
      throw new Error("SLEEP_ACCOUNTS_JSON must contain non-empty usernames and passwords");
    }
    const key = username.toLowerCase();
    if (configured.has(key)) {
      throw new Error("SLEEP_ACCOUNTS_JSON usernames must be unique ignoring case");
    }
    configured.set(key, { username, password });
  }
  return configured;
}

function getSigningSecret(): string {
  const secret =
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error("Server auth secret is not configured");
  }
  return secret;
}

export function isAuthConfigured(): boolean {
  return Boolean(
    process.env.AUTH_SESSION_SECRET ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/**
 * 取得帳號目前生效的密碼：有 App 內改過的（Supabase）就用它，否則用環境變數。
 * 表不存在（尚未執行 migration）時退回環境變數；其他資料庫錯誤則拋出，不放行。
 */
async function getEffectivePassword(
  account: { username: string; password: string }
): Promise<string> {
  if (!isSupabaseConfigured()) return account.password;
  const { data, error } = await getSupabaseAdmin()
    .from(PASSWORD_TABLE)
    .select("password")
    .eq("username", account.username)
    .maybeSingle();
  if (error) {
    if (MISSING_TABLE_CODES.indexOf(error.code) !== -1) return account.password;
    throw new Error("讀取密碼設定失敗，請稍後再試");
  }
  return data?.password || account.password;
}

/** 先雜湊再比對，比對時間不隨密碼內容或長度變化 */
function passwordsMatch(input: string, expected: string): boolean {
  const digest = (value: string) =>
    crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(input), digest(expected));
}

export async function verifyCredentials(
  username: string,
  password: string
): Promise<CredentialCheck> {
  const cleanUser = username.trim();
  const cleanPass = password.trim();
  const account = getConfiguredAccounts().get(cleanUser.toLowerCase());

  if (!account || !account.password) {
    return { valid: false, error: "帳號或密碼錯誤" };
  }
  const effective = await getEffectivePassword(account);
  if (!passwordsMatch(cleanPass, effective)) {
    return { valid: false, error: "帳號或密碼錯誤" };
  }
  return { valid: true, user: account.username };
}

export type PasswordChangeResult =
  | { ok: true }
  | { ok: false; error: string; status: number };

/** 已登入的使用者修改自己的密碼；需先驗證目前密碼。 */
export async function changeAccountPassword(
  user: string,
  currentPassword: string,
  newPassword: string
): Promise<PasswordChangeResult> {
  const account = getConfiguredAccounts().get(user.toLowerCase());
  if (!account) {
    return { ok: false, error: "帳號不存在", status: 404 };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "伺服器尚未連接資料庫，無法修改密碼", status: 503 };
  }

  const effective = await getEffectivePassword(account);
  if (!passwordsMatch(currentPassword.trim(), effective)) {
    return { ok: false, error: "目前密碼不正確", status: 401 };
  }
  const next = newPassword.trim();
  if (next.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `新密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元`,
      status: 400,
    };
  }
  if (next.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `新密碼最多 ${MAX_PASSWORD_LENGTH} 個字元`,
      status: 400,
    };
  }
  if (next === effective) {
    return { ok: false, error: "新密碼不能與目前密碼相同", status: 400 };
  }

  const { error } = await getSupabaseAdmin()
    .from(PASSWORD_TABLE)
    .upsert(
      {
        username: account.username,
        password: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "username" }
    );
  if (error) {
    if (MISSING_TABLE_CODES.indexOf(error.code) !== -1) {
      return {
        ok: false,
        error: "請先在 Supabase 執行 004_sleep_account_passwords.sql",
        status: 503,
      };
    }
    return { ok: false, error: "儲存新密碼失敗，請稍後再試", status: 500 };
  }
  return { ok: true };
}

export function signSessionToken(user: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      user,
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(payload)
      .digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded?.user || typeof decoded.exp !== "number") return null;
    if (decoded.exp < Date.now()) return null;
    if (!getConfiguredAccounts().has(String(decoded.user).toLowerCase())) return null;
    return String(decoded.user);
  } catch {
    return null;
  }
}

export function shouldRenewSession(token: string, now = Date.now()): boolean {
  try {
    const decoded = JSON.parse(
      Buffer.from(token.split(".")[0], "base64url").toString("utf8")
    );
    return decoded.exp - now < SESSION_TTL_MS - SESSION_RENEW_AFTER_MS;
  } catch {
    return false;
  }
}

export async function getAuthenticatedUser(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const user = verifySessionToken(token);
    if (!user || !token) return null;
    // 一天最多續期一次：登出時仍在途中的請求才不會又把登入 cookie 寫回來
    if (!shouldRenewSession(token)) return user;

    cookieStore.set(SESSION_COOKIE_NAME, signSessionToken(user), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return user;
  } catch {
    return null;
  }
}

export function getSeedOwner(): string {
  return (
    process.env.SLEEP_SEED_OWNER || process.env.SLEEP_USERNAME || "Benedict"
  );
}

export function isSeedOwner(user: string | null | undefined): boolean {
  return Boolean(user) && user!.toLowerCase() === getSeedOwner().toLowerCase();
}
