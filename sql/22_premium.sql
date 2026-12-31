-- SnapPages Premium: users.premium_until + payment orders (BSC USDT manual approval / Stars)
alter table users add column if not exists premium_until timestamptz;
create table if not exists premium_orders (
  id bigserial primary key,
  user_id text not null,
  plan int not null,                         -- months: 1 / 3 / 12
  usd numeric(10,2) not null,
  method text not null,                      -- 'bsc' | 'stars' | 'gift'
  txid text,
  status text not null default 'pending',    -- pending | approved | rejected
  note text,
  created_at timestamptz default now(),
  decided_at timestamptz
);
create unique index if not exists premium_orders_txid on premium_orders(lower(txid)) where txid is not null;
create index if not exists premium_orders_status on premium_orders(status, created_at desc);
create index if not exists premium_orders_user on premium_orders(user_id, created_at desc);
alter table premium_orders enable row level security;
