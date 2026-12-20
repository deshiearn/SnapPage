-- SnapPages Chat (direct messages). Random Chat lives in server memory only and stores nothing.
create table if not exists chat_threads (
  id bigserial primary key,
  user_a text not null, user_b text not null,            -- user_a < user_b (text order)
  last_message text default '', last_sender text, last_at timestamptz default now(),
  unread_a int default 0, unread_b int default 0,
  unique (user_a, user_b)
);
create index if not exists chat_threads_a on chat_threads(user_a, last_at desc);
create index if not exists chat_threads_b on chat_threads(user_b, last_at desc);
create table if not exists chat_messages (
  id bigserial primary key,
  thread_id bigint not null references chat_threads(id) on delete cascade,
  sender_id text not null, body text not null,
  created_at timestamptz default now()
);
create index if not exists chat_messages_t on chat_messages(thread_id, id desc);
create table if not exists chat_blocks (blocker text not null, blocked text not null, created_at timestamptz default now(), primary key (blocker, blocked));
create table if not exists chat_reports (
  id bigserial primary key, reporter text, reported text, kind text, thread_id bigint,
  sample jsonb, created_at timestamptz default now()
);
alter table chat_threads enable row level security;
alter table chat_messages enable row level security;
alter table chat_blocks enable row level security;
alter table chat_reports enable row level security;
