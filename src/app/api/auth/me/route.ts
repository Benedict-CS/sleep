import { NextResponse } from "next/server";
import {
  getAuthenticatedUser,
  isAuthConfigured,
  isSeedOwner,
} from "@/lib/server/auth";
import { isSupabaseConfigured } from "@/lib/server/supabaseAdmin";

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
