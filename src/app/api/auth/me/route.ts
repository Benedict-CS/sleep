import { NextResponse } from "next/server";
import {
  getAuthenticatedUser,
  isAuthConfigured,
  isSeedOwner,
} from "@/lib/server/auth";
import { isSupabaseConfigured } from "@/lib/server/supabaseAdmin";

// 建置環境沒有環境變數時也不可被預先產生成固定的「未登入」回應
export const dynamic = "force-dynamic";

export async function GET() {
  const authConfigured = isAuthConfigured();
  const supabaseConfigured = isSupabaseConfigured();
  const user = authConfigured ? await getAuthenticatedUser() : null;

  return NextResponse.json(
    {
      authenticated: Boolean(user),
      user,
      isSeedOwner: isSeedOwner(user),
      authConfigured,
      supabaseConfigured,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
