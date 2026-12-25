-- Receipts for project budgets.
--
-- A receipt is a photo or PDF, locked on the person's device before it is sent,
-- like everything else. They are kept apart from public.records because every
-- device downloads all records when it opens; a receipt is only downloaded when
-- someone looks at it or exports it.
--
-- A receipt never changes once saved. Saving and deleting need the same proof of
-- the data key as records do, so a stolen login can't wipe anyone's receipts.

create table public.receipts (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null check (id ~ '^[A-Za-z0-9_-]{16,40}$'),
  data        bytea not null check (octet_length(data) between 41 and 4200000),   -- ciphertext
  size        integer not null generated always as (octet_length(data)) stored,
  created_at  timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.receipts alter column data set storage external;   -- ciphertext doesn't compress

alter table public.receipts enable row level security;
alter table public.receipts force row level security;
create policy receipts_own_select on public.receipts for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.receipts from anon, authenticated, public;
grant select on public.receipts to authenticated;   -- writing goes through the functions below

-- Save one receipt. receipt_data is URL-safe base64. Saving the same id again does nothing.
-- Free-tier guard: 100 MB for one account, and 350 MB for everyone together, because a
-- full database would stop the whole app from saving.
create function public.save_receipt(proof text, receipt_id text, receipt_data text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  bytes bytea;
begin
  perform public.check_key_proof(proof);
  if receipt_data is null or length(receipt_data) > 5700000 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  bytes := decode(rpad(translate(receipt_data, '-_', '+/'), (length(receipt_data) + 3) / 4 * 4, '='), 'base64');
  -- one at a time, so that two saves can't both squeeze in under a limit
  perform pg_advisory_xact_lock(hashtextextended('receipts', 0));
  if exists (select 1 from public.receipts r where r.user_id = uid and r.id = receipt_id) then
    return;
  end if;
  if (select coalesce(sum(r.size), 0) from public.receipts r where r.user_id = uid) + octet_length(bytes) > 104857600
     or (select coalesce(sum(r.size), 0) from public.receipts r) + octet_length(bytes) > 367001600 then
    raise exception 'RECEIPTS_FULL';
  end if;
  insert into public.receipts (user_id, id, data) values (uid, receipt_id, bytes);
end $$;
revoke all on function public.save_receipt(text, text, text) from public, anon;
grant execute on function public.save_receipt(text, text, text) to authenticated;

-- One of the logged-in user's receipts as URL-safe base64, or null.
create function public.get_receipt(receipt_id text) returns text
language sql stable security invoker set search_path = '' as $$
  select translate(encode(r.data, 'base64'), E'+/=\n', '-_')
    from public.receipts r where r.user_id = auth.uid() and r.id = receipt_id
$$;
revoke all on function public.get_receipt(text) from public, anon;
grant execute on function public.get_receipt(text) to authenticated;

create function public.delete_receipts(proof text, receipt_ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_key_proof(proof);
  delete from public.receipts r where r.user_id = auth.uid() and r.id = any (receipt_ids);
end $$;
revoke all on function public.delete_receipts(text, text[]) from public, anon;
grant execute on function public.delete_receipts(text, text[]) to authenticated;
