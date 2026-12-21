-- ========================================================
-- 004_sleep_account_passwords.sql: 可在 App 內修改的帳號密碼
-- 只存放「由 App 改過」的密碼；未建立紀錄的帳號仍使用 Vercel 環境變數。
-- 注意：這個表的密碼是明文，可在 Supabase Table Editor 直接查看。
-- 可安全執行於共用之 Workout Supabase Project。
-- ========================================================

create table if not exists public.sleep_account_passwords (
    username text primary key,
    password text not null,
    updated_at timestamptz not null default now()
);

-- 僅透過伺服器端 SUPABASE_SECRET_KEY 存取，禁止前端匿名讀寫
alter table public.sleep_account_passwords enable row level security;
