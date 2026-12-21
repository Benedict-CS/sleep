import { NextResponse } from "next/server";
import {
  isAuthConfigured,
  SESSION_MAX_AGE_SECONDS,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyCredentials,
} from "@/lib/server/auth";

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

    const body = await req.json();
    const username = typeof body?.username === "string" ? body.username : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const check = await verifyCredentials(username, password);
    if (!check.valid) {
      return NextResponse.json(
        { success: false, error: check.error || "帳號或密碼錯誤" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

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
