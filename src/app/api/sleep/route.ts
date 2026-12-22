import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSeedOwner } from "@/lib/server/auth";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/server/supabaseAdmin";
import { normalizeSleepLogInput } from "@/lib/sleep-log-validate";
import type { SleepLog } from "@/lib/types";

const PAGE_SIZE = 1000;
const CHUNK_SIZE = 200;
const MAX_BULK_LOGS = 5000;
const NO_STORE = { "Cache-Control": "no-store" };
// Delta 同步回溯重疊秒數：避免同一毫秒寫入或時鐘誤差漏抓；客戶端以 id 合併，重複無害
const SINCE_OVERLAP_MS = 5_000;
const SELECT_COLUMNS =
  "id,wake_date,month_key,year,sleep_at,wake_at,duration_min,reported_duration_min,status,is_nap,note,created_at,updated_at,deleted_at";

export async function GET(req: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          error: "尚未設定 SUPABASE_URL 或 SUPABASE_SECRET_KEY",
          configured: false,
          logs: [],
        },
        { status: 503, headers: NO_STORE }
      );
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401, headers: NO_STORE });
    }

    const { searchParams } = new URL(req.url);
    const rawSince = searchParams.get("since");
    const sinceMs = rawSince ? Date.parse(rawSince) : NaN;
    // since 無法解析時改為全量讀取，讓本機快取損壞的裝置能自行恢復
    const since = Number.isFinite(sinceMs)
      ? new Date(sinceMs - SINCE_OVERLAP_MS).toISOString()
      : null;
    const supabase = getSupabaseAdmin();

    const rows: SleepLog[] = [];
    let offset = 0;
    let seedAttempted = false;

    while (true) {
      let query = supabase
        .from("sleep_logs")
        .select(SELECT_COLUMNS)
        .eq("user_id", user)
        .order("wake_date", { ascending: false })
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (since) {
        query = query.gt("updated_at", since);
      } else {
        query = query.is("deleted_at", null);
      }

      const { data, error } = await query;

      if (error) {
        return NextResponse.json(
          { error: `讀取 sleep_logs 失敗: ${error.message}` },
          { status: 500, headers: NO_STORE }
        );
      }

      const page = (data || []) as SleepLog[];

      // 僅在全量讀取且第 1 頁為空時，才檢查是否需要首次自動匯入種子
      if (!since && offset === 0 && page.length === 0 && !seedAttempted) {
        const { count: existingTotalCount, error: countErr } = await supabase
          .from("sleep_logs")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user);

        if (countErr) {
          return NextResponse.json(
            { error: `檢查 sleep_logs 數量失敗: ${countErr.message}` },
            { status: 500, headers: NO_STORE }
          );
        }

        if (
          isSeedOwner(user) &&
          typeof existingTotalCount === "number" &&
          existingTotalCount === 0
        ) {
          const { getSeedSleepLogs } = await import("@/lib/sleep-seed");
          const seedLogs = getSeedSleepLogs();
          for (let i = 0; i < seedLogs.length; i += CHUNK_SIZE) {
            const chunk = seedLogs
              .slice(i, i + CHUNK_SIZE)
              .map((log) => ({ ...log, user_id: user }));
            const { error: seedErr } = await supabase
              .from("sleep_logs")
              .upsert(chunk, { onConflict: "user_id,id" });
            if (seedErr) {
              return NextResponse.json(
                { error: `自動匯入種子資料失敗: ${seedErr.message}` },
                { status: 500, headers: NO_STORE }
              );
            }
          }
          // 重新拉取剛匯入的第一批資料（僅重試一次避免異常無限迴圈）
          seedAttempted = true;
          continue;
        }
      }

      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    return NextResponse.json(
      { logs: rows, configured: true, delta: Boolean(since) },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "讀取雲端睡眠資料失敗" },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401, headers: NO_STORE });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "尚未設定 SUPABASE_URL 或 SUPABASE_SECRET_KEY" },
        { status: 503, headers: NO_STORE }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "請求格式錯誤" },
        { status: 400, headers: NO_STORE }
      );
    }
    const action = body?.action as string;
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();

    if (action === "upsert") {
      const result = normalizeSleepLogInput(body?.log, now);
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: 400, headers: NO_STORE }
        );
      }
      const payload = { ...result.log, user_id: user };
      const { error } = await supabase
        .from("sleep_logs")
        .upsert(payload, { onConflict: "user_id,id" });

      if (error) {
        return NextResponse.json(
          { error: `儲存失敗: ${error.message}` },
          { status: 500, headers: NO_STORE }
        );
      }
      return NextResponse.json({ success: true, log: payload });
    }

    if (action === "bulk_upsert") {
      const logs = Array.isArray(body?.logs) ? (body.logs as unknown[]) : [];
      if (logs.length === 0) {
        return NextResponse.json({
          success: true,
          count: 0,
          insertedIds: [],
          skipped: 0,
        });
      }

      if (logs.length > MAX_BULK_LOGS) {
        return NextResponse.json(
          { error: `一次最多匯入 ${MAX_BULK_LOGS} 筆，請分批匯入` },
          { status: 413, headers: NO_STORE }
        );
      }

      const rows: (SleepLog & { user_id: string })[] = [];
      for (let i = 0; i < logs.length; i++) {
        const result = normalizeSleepLogInput(logs[i], now);
        if (!result.ok) {
          return NextResponse.json(
            { error: `第 ${i + 1} 筆資料有誤：${result.error}` },
            { status: 400, headers: NO_STORE }
          );
        }
        rows.push({
          ...result.log,
          // 同一批每列欄位需一致，否則 PostgREST 會以 null 補齊
          reported_duration_min: result.log.reported_duration_min ?? null,
          raw_text: result.log.raw_text ?? null,
          user_id: user,
        });
      }

      // 只新增：已存在的 id（含 App 內編輯過或已刪除的紀錄）一律略過，
      // 不覆蓋內容、也不會把 deleted_at 改回 null 讓刪除的紀錄復活。
      const insertedIds: string[] = [];
      for (let i = 0; i < logs.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabase
          .from("sleep_logs")
          .upsert(chunk, { onConflict: "user_id,id", ignoreDuplicates: true })
          .select("id");
        if (!error) {
          for (const row of (data || []) as { id: string }[]) {
            insertedIds.push(row.id);
          }
        }
        if (error) {
          return NextResponse.json(
            { error: `批次匯入失敗 (第 ${i + 1} 筆起): ${error.message}` },
            { status: 500, headers: NO_STORE }
          );
        }
      }

      return NextResponse.json({
        success: true,
        count: insertedIds.length,
        insertedIds,
        skipped: logs.length - insertedIds.length,
      });
    }

    if (action === "delete") {
      const id = typeof body?.id === "string" ? body.id : "";
      if (!id) {
        return NextResponse.json({ error: "缺少紀錄 ID" }, { status: 400, headers: NO_STORE });
      }
      const { error } = await supabase
        .from("sleep_logs")
        .update({ deleted_at: now, updated_at: now })
        .eq("user_id", user)
        .eq("id", id);

      if (error) {
        return NextResponse.json(
          { error: `刪除失敗: ${error.message}` },
          { status: 500, headers: NO_STORE }
        );
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "不支援的操作類型" }, { status: 400, headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "寫入雲端睡眠資料失敗" },
      { status: 500, headers: NO_STORE }
    );
  }
}
