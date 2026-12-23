import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSeedOwner } from "@/lib/server/auth";

const NO_STORE = { "Cache-Control": "no-store" };

export const dynamic = "force-dynamic";

/** 早期的文字紀錄只在登入後、由本人帳號讀取，不放進公開的前端檔案 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "未登入" }, { status: 401, headers: NO_STORE });
  }
  if (!isSeedOwner(user)) {
    return NextResponse.json({ error: "沒有權限" }, { status: 403, headers: NO_STORE });
  }
  const { SLEEP_ALL_SEED_RAW } = await import("@/lib/sleep-seed");
  return NextResponse.json({ text: SLEEP_ALL_SEED_RAW }, { headers: NO_STORE });
}
