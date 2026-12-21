import { NextResponse } from "next/server";

// 建置時靜態產生，由 CDN 直接回應，不會呼叫伺服器函式
export const dynamic = "force-static";

export function GET() {
  return NextResponse.json({
    version: process.env.NEXT_PUBLIC_APP_VERSION || "",
  });
}
