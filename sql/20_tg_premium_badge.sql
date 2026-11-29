-- ================= SnapPages: Telegram Premium badge =================
-- Paste into Supabase -> SQL Editor and Run. Safe to re-run.
alter table users add column if not exists is_tg_premium boolean default false;
