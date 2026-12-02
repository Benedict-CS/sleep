-- ========================================================
-- 001_sleep_init.sql: 睡眠紀錄系統 (Sleep Tracker) 資料表
-- 可安全執行於共用之 Workout Supabase Project，不影響現有資料表
-- ========================================================

create table if not exists public.sleep_logs (
    id text primary key,
    wake_date date not null,
    month_key text not null,
    year int not null,
    sleep_at text,                  -- 24小時制 HH:MM (例: "03:40", "23:30")
    wake_at text,                   -- 24小時制 HH:MM (例: "10:40", "08:15")
    duration_min int,               -- 實際睡眠分鐘數 (例: 420 = 7hrs00mins)
    reported_duration_min int,      -- 原始手寫時長分鐘數 (若有誤差時保留稽核用)
    status text not null default 'normal', -- 'normal' | 'special' | 'in_progress'
    is_nap boolean not null default false,
    note text,
    raw_text text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    deleted_at timestamptz
);

create index if not exists idx_sleep_logs_wake_date
    on public.sleep_logs (wake_date desc);

create index if not exists idx_sleep_logs_month_key
    on public.sleep_logs (month_key);

create index if not exists idx_sleep_logs_year
    on public.sleep_logs (year);

-- 啟用 RLS (僅透過伺服器端 SUPABASE_SECRET_KEY / service_role 存取，禁止前端匿名讀寫)
alter table public.sleep_logs enable row level security;
