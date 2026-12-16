import crypto from "crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "sleep_session";
export const SESSION_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_MAX_AGE_SECONDS * 1000;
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

export function verifyCredentials(
  username: string,
  password: string
): CredentialCheck {
  const cleanUser = username.trim();
  const cleanPass = password.trim();
  const account = getConfiguredAccounts().get(cleanUser.toLowerCase());

  if (!account || !account.password || cleanPass !== account.password) {
    return {
      valid: false,
      error: "帳號或密碼錯誤",
    };
  }
  return { valid: true, user: account.username };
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

export async function getAuthenticatedUser(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const user = verifySessionToken(token);
    if (!user) return null;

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
