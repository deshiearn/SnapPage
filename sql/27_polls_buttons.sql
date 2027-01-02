-- Channel post buttons + polls (mirrored from Telegram channels), with in-app voting
alter table posts add column if not exists poll jsonb;
alter table posts add column if not exists buttons jsonb;
create table if not exists post_votes (
  post_id bigint not null, user_id text not null, opt int not null,
  created_at timestamptz default now(),
  primary key (post_id, user_id)
);
create index if not exists post_votes_post on post_votes(post_id);
alter table post_votes enable row level security;
