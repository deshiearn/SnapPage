-- SnapPages Pages & Blogs (Premium creators)
create table if not exists pages (
  id bigserial primary key,
  owner_id text not null unique,
  name text not null,
  bio text,
  photo_url text,
  links jsonb not null default '[]',
  created_at timestamptz default now()
);
create table if not exists page_articles (
  id bigserial primary key,
  page_id bigint not null references pages(id) on delete cascade,
  owner_id text not null,
  title text not null,
  body text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists page_articles_recent on page_articles(id desc);
create index if not exists page_articles_page on page_articles(page_id, id desc);
alter table pages enable row level security;
alter table page_articles enable row level security;
