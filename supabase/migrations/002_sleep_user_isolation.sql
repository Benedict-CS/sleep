-- Existing single-account records are assigned to Benedict.
-- Change this value to the current account name if SLEEP_USERNAME was customized.
alter table public.sleep_logs
    add column if not exists user_id text;

update public.sleep_logs
set user_id = 'Benedict'
where user_id is null;

alter table public.sleep_logs
    alter column user_id set not null;

alter table public.sleep_logs
    drop constraint if exists sleep_logs_pkey;

alter table public.sleep_logs
    add constraint sleep_logs_pkey primary key (user_id, id);

create index if not exists idx_sleep_logs_user_wake_date
    on public.sleep_logs (user_id, wake_date desc);
