-- Telegram reaction totals of channel posts + Admin follower boosts
alter table posts add column if not exists tg_reacts integer default 0;
alter table videos add column if not exists tg_reacts integer default 0;
create table if not exists snap_boost (target_id text primary key, followers integer not null default 0, updated_at timestamptz default now());
alter table snap_boost enable row level security;
