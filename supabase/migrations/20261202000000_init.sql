-- Budget app: initial schema.
--
-- The server stores only encrypted data. Every row belongs to one user, and
-- row level security (RLS) makes Postgres itself refuse to show or change a row
-- unless it belongs to the logged-in user. This is a second wall: even if RLS
-- failed, the rows are ciphertext that only the owner's device can open.

-- ---------------------------------------------------------------------------
-- keyrings: one per user. Holds the user's data key in wrapped (encrypted)
-- form only, plus the public half of their bank-alert key pair.
create table public.keyrings (
  user_id               uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  kdf_version           smallint not null check (kdf_version between 1 and 100),
  wrapped_key_pw        text not null check (length(wrapped_key_pw) between 40 and 400),
  wrapped_key_recovery  text not null check (length(wrapped_key_recovery) between 40 and 400),
  alert_public_key      text not null check (length(alert_public_key) between 40 and 100),
  alert_secret_enc      text not null check (length(alert_secret_enc) between 40 and 400),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- records: every budget item (transaction, category, budget, rule, goal,
-- setting...) as one opaque encrypted blob. The server can't tell which is which.
create sequence public.records_rev_seq;

create table public.records (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null check (id ~ '^[A-Za-z0-9_-]{16,40}$'),
  data        text check (data is null or length(data) <= 65536),   -- ciphertext; null once deleted
  deleted     boolean not null default false,
  rev         bigint not null default nextval('public.records_rev_seq'),
  updated_at  timestamptz not null default now(),
  primary key (user_id, id),
  check (deleted or data is not null)
);
create index records_user_rev on public.records (user_id, rev);

-- Every insert/update gets a new, higher rev so devices can ask "what changed
-- since rev N". Clients can't pick their own rev or timestamps.
create function public.records_bump() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rev := nextval('public.records_rev_seq');
  new.updated_at := now();
  if new.deleted then new.data := null; end if;
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;   -- a row can never change owner
    new.id := old.id;
  end if;
  return new;
end $$;
create trigger records_bump before insert or update on public.records
  for each row execute function public.records_bump();

create function public.keyrings_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    -- the alert key pair is fixed once created (prevents swapping in a key
    -- someone else controls)
    new.alert_public_key := old.alert_public_key;
    new.alert_secret_enc := old.alert_secret_enc;
  end if;
  return new;
end $$;
create trigger keyrings_touch before insert or update on public.keyrings
  for each row execute function public.keyrings_touch();

-- Free-tier guard: cap how many records one account can hold, so a
-- misbehaving client can't fill the shared database.
create function public.records_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.records where user_id = new.user_id) >= 200000 then
    raise exception 'Storage limit reached for this account';
  end if;
  return new;
end $$;
revoke all on function public.records_quota() from public, anon, authenticated;
create trigger records_quota before insert on public.records
  for each row execute function public.records_quota();

-- ---------------------------------------------------------------------------
-- Row level security. FORCE makes it apply to the table owner too.
alter table public.keyrings enable row level security;
alter table public.keyrings force row level security;
alter table public.records  enable row level security;
alter table public.records  force row level security;

create policy keyrings_own_select on public.keyrings for select to authenticated
  using (user_id = (select auth.uid()));
create policy keyrings_own_insert on public.keyrings for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy keyrings_own_update on public.keyrings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- no delete policy: a keyring goes only when the account is deleted

create policy records_own_select on public.records for select to authenticated
  using (user_id = (select auth.uid()));
create policy records_own_insert on public.records for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy records_own_update on public.records for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy records_own_delete on public.records for delete to authenticated
  using (user_id = (select auth.uid()));

-- Logged-out visitors get nothing at all; logged-in users only what RLS allows.
revoke all on public.keyrings, public.records from anon, authenticated, public;
revoke all on sequence public.records_rev_seq from anon, authenticated, public;
grant select, insert, update on public.keyrings to authenticated;
grant select, insert, update, delete on public.records to authenticated;
grant usage on sequence public.records_rev_seq to authenticated;
revoke all on function public.records_bump(), public.keyrings_touch() from public, anon, authenticated;
