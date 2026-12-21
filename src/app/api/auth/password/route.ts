import { NextResponse } from "next/server";
import {
  changeAccountPassword,
  getAuthenticatedUser,
} from "@/lib/server/auth";

export async function POST(req: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: "請先登入" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "請求格式錯誤" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const currentPassword =
    typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

  try {
    const result = await changeAccountPassword(user, currentPassword, newPassword);
    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: result.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "修改密碼失敗" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
