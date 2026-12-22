import { NextResponse } from "next/server";
import {
  isAuthConfigured,
  SESSION_MAX_AGE_SECONDS,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyCredentials,
} from "@/lib/server/auth";
import {
  clearFailures,
  getLoginThrottleKey,
  getThrottleWaitSeconds,
  recordFailure,
  throttleMessage,
} from "@/lib/server/throttle";

export async function POST(req: Request) {
  try {
    if (!isAuthConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: "伺服器尚未設定 AUTH_SESSION_SECRET 或 SUPABASE_SECRET_KEY",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "請求格式錯誤" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    const username = typeof body?.username === "string" ? body.username : "";
    const password = typeof body?.password === "string" ? body.password : "";

    const throttleKey = getLoginThrottleKey(req, username);
    const waitSeconds = getThrottleWaitSeconds(throttleKey);
    if (waitSeconds > 0) {
      return NextResponse.json(
        { success: false, error: throttleMessage(waitSeconds) },
        {
          status: 429,
          headers: { "Cache-Control": "no-store", "Retry-After": String(waitSeconds) },
        }
      );
    }

    const check = await verifyCredentials(username, password);
    if (!check.valid) {
      recordFailure(throttleKey);
      return NextResponse.json(
        { success: false, error: check.error || "帳號或密碼錯誤" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    clearFailures(throttleKey);
    const user = check.user;
    const token = signSessionToken(user);
    const res = NextResponse.json(
      { success: true, user },
      { headers: { "Cache-Control": "no-store" } }
    );

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    return res;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "登入處理失敗" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
