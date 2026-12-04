-- Bank alerts: the Gmail script checks in on every run, so the app can show
-- "your Gmail script last checked 3 minutes ago" (or that it has stopped, and
-- the last error it hit). The token still can't read anything.
alter table public.alert_tokens add column if not exists last_seen timestamptz;
alter table public.alert_tokens add column if not exists last_error text check (last_error is null or length(last_error) <= 300);

create or replace function public.alert_tokens_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    -- a new token starts fresh; check-ins only touch last_seen / last_error
    if new.token_hash is distinct from old.token_hash then
      new.created_at := now(); new.last_seen := null; new.last_error := null;
    else
      new.created_at := old.created_at;
    end if;
  else
    new.created_at := now(); new.last_seen := null; new.last_error := null;
  end if;
  return new;
end $$;

create or replace function public.alert_checkin(token text, error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if token is null or length(token) not between 32 and 128 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  update public.alert_tokens t
     set last_seen = now(), last_error = left(nullif(error, ''), 300)
   where t.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex');
  if not found then
    raise exception 'unknown token' using errcode = '28000';
  end if;
end $$;
revoke all on function public.alert_checkin(text, text) from public;
grant execute on function public.alert_checkin(text, text) to anon, authenticated;

-- the owner can't fake check-ins from the app either: only these columns are theirs to write
revoke update on public.alert_tokens from authenticated;
grant update (user_id, token_hash) on public.alert_tokens to authenticated;
