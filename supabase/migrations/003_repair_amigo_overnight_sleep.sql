-- Repair the specifically misclassified Amigo session from 2026-12-12.
-- Its sleep-start date was stored as its wake date and it was marked as a nap.
update public.sleep_logs
set
    wake_date = '2026-12-13',
    month_key = '2026-12',
    year = 2026,
    is_nap = false,
    note = case
        when trim(coalesce(note, '')) in ('午睡', '[午睡]') then null
        else note
    end,
    updated_at = now()
where user_id = 'Amigo'
  and wake_date = '2026-12-12'
  and sleep_at = '23:10'
  and wake_at = '06:45';
