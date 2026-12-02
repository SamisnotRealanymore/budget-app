-- Bank alerts drop-off.
--
-- Each person runs a small script in their OWN Gmail. It locks every bank
-- alert with their alert public key (a sealed box: only their own device can
-- open it) and drops it here using a random "drop-off token". The token can
-- only ADD sealed alerts for that one person: it can't read anything, and the
-- server can't read what it stores. The app opens the alerts on the person's
-- device, adds the transactions, and deletes them from here.

create table public.alert_tokens (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),   -- sha256 of the token, never the token
  created_at  timestamptz not null default now()
);

create table public.alert_inbox (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  sealed      text not null check (length(sealed) between 60 and 24000),
  created_at  timestamptz not null default now()
);
create index alert_inbox_user on public.alert_inbox (user_id, id);

alter table public.alert_tokens enable row level security;
alter table public.alert_tokens force row level security;
alter table public.alert_inbox  enable row level security;
alter table public.alert_inbox  force row level security;

create policy alert_tokens_own_select on public.alert_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy alert_tokens_own_insert on public.alert_tokens for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy alert_tokens_own_update on public.alert_tokens for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy alert_tokens_own_delete on public.alert_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- the owner reads and clears their inbox; nobody inserts directly
create policy alert_inbox_own_select on public.alert_inbox for select to authenticated
  using (user_id = (select auth.uid()));
create policy alert_inbox_own_delete on public.alert_inbox for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.alert_tokens, public.alert_inbox from anon, authenticated, public;
grant select, insert, update, delete on public.alert_tokens to authenticated;
grant select, delete on public.alert_inbox to authenticated;

create function public.alert_tokens_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  new.created_at := now();
  return new;
end $$;
create trigger alert_tokens_touch before insert or update on public.alert_tokens
  for each row execute function public.alert_tokens_touch();
revoke all on function public.alert_tokens_touch() from public, anon, authenticated;

-- The one way in: the Gmail script calls this with its token and one sealed alert.
create function public.drop_alert(token text, sealed text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if token is null or length(token) not between 32 and 128 or sealed is null or length(sealed) not between 60 and 24000 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  select t.user_id into uid from public.alert_tokens t
    where t.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex');
  if uid is null then
    raise exception 'unknown token' using errcode = '28000';
  end if;
  -- free-tier guard: an inbox holds at most 1000 unopened alerts
  if (select count(*) from public.alert_inbox i where i.user_id = uid) >= 1000 then
    raise exception 'inbox full' using errcode = '53400';
  end if;
  insert into public.alert_inbox (user_id, sealed) values (uid, sealed);
end $$;
revoke all on function public.drop_alert(text, text) from public;
grant execute on function public.drop_alert(text, text) to anon, authenticated;
