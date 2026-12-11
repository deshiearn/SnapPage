-- ================= SnapPages: Monetization & Earn =================
-- Paste this CODE into Supabase -> SQL Editor and Run. Safe to re-run.

alter table posts  add column if not exists shares int default 0;
alter table videos add column if not exists shares int default 0;

-- One row per monetized creator (a user or one of their channels). Earnings are paid to payee_id's Stars balance.
create table if not exists monet_accounts (
    owner_id    text primary key,                 -- user tg_id or channel id
    kind        text not null default 'user',     -- 'user' | 'channel'
    payee_id    text not null,                    -- user who receives the Stars
    status      text not null default 'active',   -- 'active' | 'revoked'
    pending     numeric not null default 0,       -- fractions of a Star not paid out yet
    earned      numeric not null default 0,       -- lifetime Stars credited
    day_date    date,
    day_earned  numeric not null default 0,
    joined_at   timestamptz default now()
);
create index if not exists idx_monet_payee on monet_accounts(payee_id);

-- Snapshot of the engagement that was already paid for (so every view/like is paid once)
create table if not exists monet_items (
    content_type text not null,
    content_id   text not null,
    owner_id     text not null,
    views int not null default 0, likes int not null default 0, comments int not null default 0, shares int not null default 0,
    updated_at   timestamptz default now(),
    primary key (content_type, content_id)
);
create index if not exists idx_monet_items_owner on monet_items(owner_id);

-- Pays out new engagement since the last run. Set based, one call per hour from the server.
create or replace function monet_accrue(r_view numeric, r_like numeric, r_comment numeric, r_share numeric, p_days int default 30, p_daycap numeric default 1000)
returns int language plpgsql as $$
declare rec record; earn numeric; room numeric; whole bigint; n int := 0; today date := (now() at time zone 'utc')::date;
begin
    create temp table if not exists _mq (owner_id text primary key, dv bigint, dl bigint, dc bigint, ds bigint) on commit drop;
    truncate _mq;
    with cur as (
        select 'post'::text ct, p.id::text cid, p.author_id::text owner, coalesce(p.views,0) v, coalesce(p.likes_count,0) l,
               (select count(*) from comments c where c.post_id::text = p.id::text and coalesce(c.content_type,'post') = 'post' and c.author_id::text <> p.author_id::text)::int cm,
               coalesce(p.shares,0) s, (p.created_at < a.joined_at) old
          from posts p join monet_accounts a on a.owner_id = p.author_id::text and a.status = 'active'
         where p.created_at > now() - make_interval(days => p_days)
        union all
        select 'video', v.id::text, v.author_id::text, coalesce(v.views,0), coalesce(v.likes_count,0),
               (select count(*) from comments c where c.post_id::text = v.id::text and c.content_type = 'video' and c.author_id::text <> v.author_id::text)::int,
               coalesce(v.shares,0), (v.created_at < a.joined_at)
          from videos v join monet_accounts a on a.owner_id = v.author_id::text and a.status = 'active'
         where v.created_at > now() - make_interval(days => p_days)
    ), d as (
        select cur.*, greatest(cur.v - coalesce(m.views,0),0) dv, greatest(cur.l - coalesce(m.likes,0),0) dl,
               greatest(cur.cm - coalesce(m.comments,0),0) dc, greatest(cur.s - coalesce(m.shares,0),0) ds,
               (m.content_id is null and cur.old) fresh
          from cur left join monet_items m on m.content_type = cur.ct and m.content_id = cur.cid
    ), up as (
        insert into monet_items(content_type, content_id, owner_id, views, likes, comments, shares, updated_at)
        select ct, cid, owner, v, l, cm, s, now() from d
        on conflict (content_type, content_id) do update
            set views = excluded.views, likes = excluded.likes, comments = excluded.comments, shares = excluded.shares, updated_at = now()
        returning 1
    )
    insert into _mq select owner, sum(case when fresh then 0 else dv end), sum(case when fresh then 0 else dl end), sum(case when fresh then 0 else dc end), sum(case when fresh then 0 else ds end) from d group by owner;
    -- (items that existed before the creator joined start at their current numbers, so only new engagement is paid)

    for rec in select q.*, a.payee_id, a.pending, a.day_date, a.day_earned from _mq q join monet_accounts a on a.owner_id = q.owner_id loop
        earn := rec.dv * r_view / 1000.0 + rec.dl * r_like + rec.dc * r_comment + rec.ds * r_share;
        if earn <= 0 and rec.pending < 1 then continue; end if;
        room := case when rec.day_date = today then greatest(p_daycap - rec.day_earned, 0) else p_daycap end;
        whole := floor(least(rec.pending + earn, rec.pending + room));
        if whole < 0 then whole := 0; end if;
        if whole > 0 then
            perform stars_adjust(rec.payee_id, whole, 'earn', 'Monetization');
            update users set stars_earned = coalesce(stars_earned,0) + whole where tg_id = rec.payee_id;
            n := n + 1;
        end if;
        update monet_accounts set pending = least(rec.pending + earn, rec.pending + room) - whole, earned = earned + whole,
               day_date = today, day_earned = case when rec.day_date = today then rec.day_earned else 0 end + whole
         where owner_id = rec.owner_id;
    end loop;
    return n;
end $$;

-- Totals per owner for the "Monetization & Earn" page (one cheap query)
create or replace function monet_stats(p_owners text[])
returns table(owner_id text, views bigint, likes bigint, comments bigint, shares bigint, items bigint)
language sql stable as $$
    select owner_id, sum(views)::bigint, sum(likes)::bigint, sum(comments)::bigint, sum(shares)::bigint, count(*)::bigint
      from monet_items where owner_id = any(p_owners) group by owner_id
$$;

-- Each person can add one share per item (stops share-spamming)
create table if not exists monet_shares (
    user_id text not null, content_type text not null, content_id text not null,
    primary key (user_id, content_type, content_id)
);
create or replace function monet_share(p_user text, p_type text, p_id text) returns void language plpgsql as $$
begin
    insert into monet_shares(user_id, content_type, content_id) values (p_user, p_type, p_id) on conflict do nothing;
    if not found then return; end if;
    if p_type = 'video' then update videos set shares = coalesce(shares,0) + 1 where id::text = p_id;
    else update posts set shares = coalesce(shares,0) + 1 where id::text = p_id; end if;
end $$;
