import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSeedOwner } from "@/lib/server/auth";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/server/supabaseAdmin";
import { getSeedSleepLogs } from "@/lib/sleep-seed";
import type { SleepLog } from "@/lib/types";

const PAGE_SIZE = 1000;
const CHUNK_SIZE = 200;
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
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const rawSince = searchParams.get("since");
    const sinceMs = rawSince ? Date.parse(rawSince) : NaN;
    const since = rawSince
      ? Number.isFinite(sinceMs)
        ? new Date(sinceMs - SINCE_OVERLAP_MS).toISOString()
        : rawSince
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
          { status: 500, headers: { "Cache-Control": "no-store" } }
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
            { status: 500, headers: { "Cache-Control": "no-store" } }
          );
        }

        if (
          isSeedOwner(user) &&
          typeof existingTotalCount === "number" &&
          existingTotalCount === 0
        ) {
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
                { status: 500, headers: { "Cache-Control": "no-store" } }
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
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "讀取雲端睡眠資料失敗" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "尚未設定 SUPABASE_URL 或 SUPABASE_SECRET_KEY" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const body = await req.json();
    const action = body?.action as string;
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();

    if (action === "upsert") {
      const log = body?.log as SleepLog | undefined;
      if (
        !log ||
        typeof log.id !== "string" ||
        !log.id ||
        typeof log.wake_date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(log.wake_date)
      ) {
        return NextResponse.json({ error: "無效的睡眠紀錄資料" }, { status: 400 });
      }
      const payload = {
        ...log,
        user_id: user,
        month_key: log.wake_date.slice(0, 7),
        year: parseInt(log.wake_date.slice(0, 4), 10),
        updated_at: now,
        deleted_at: null,
      };
      const { error } = await supabase
        .from("sleep_logs")
        .upsert(payload, { onConflict: "user_id,id" });

      if (error) {
        return NextResponse.json(
          { error: `儲存失敗: ${error.message}` },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true, log: payload });
    }

    if (action === "bulk_upsert") {
      const logs = Array.isArray(body?.logs) ? (body.logs as SleepLog[]) : [];
      if (logs.length === 0) {
        return NextResponse.json({
          success: true,
          count: 0,
          insertedIds: [],
          skipped: 0,
        });
      }

      for (const l of logs) {
        if (
          !l?.id ||
          typeof l.id !== "string" ||
          typeof l?.wake_date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(l.wake_date)
        ) {
          return NextResponse.json(
            { error: "包含無效的睡眠紀錄資料 (缺少 id 或 wake_date 格式錯誤)" },
            { status: 400 }
          );
        }
      }

      // 只新增：已存在的 id（含 App 內編輯過或已刪除的紀錄）一律略過，
      // 不覆蓋內容、也不會把 deleted_at 改回 null 讓刪除的紀錄復活。
      const insertedIds: string[] = [];
      for (let i = 0; i < logs.length; i += CHUNK_SIZE) {
        const chunk = logs.slice(i, i + CHUNK_SIZE).map((l) => ({
          ...l,
          user_id: user,
          month_key: l.wake_date.slice(0, 7),
          year: parseInt(l.wake_date.slice(0, 4), 10),
          updated_at: now,
          deleted_at: null,
        }));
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
            { status: 500 }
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
        return NextResponse.json({ error: "缺少紀錄 ID" }, { status: 400 });
      }
      const { error } = await supabase
        .from("sleep_logs")
        .update({ deleted_at: now, updated_at: now })
        .eq("user_id", user)
        .eq("id", id);

      if (error) {
        return NextResponse.json(
          { error: `刪除失敗: ${error.message}` },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "不支援的操作類型" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "寫入雲端睡眠資料失敗" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
