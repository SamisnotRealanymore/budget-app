-- Two protections for saved data.
--
-- 1. Proof of the data key. A stolen login (session token) used to be enough to
--    overwrite an account's wrapped keys or its records with garbage, locking
--    the owner out for good. Now every write also needs a proof that only an
--    unlocked device can compute: a keyed hash of the data key. The server keeps
--    just the SHA-256 of that proof, so it still learns nothing about the key.
--
-- 2. No silent overwrites. Each write says which version of the record it was
--    based on. If another device saved a newer one in the meantime, nothing is
--    written and the newer version is handed back for the app to combine.
--
-- Existing accounts have no proof on file. The app adds it the first time each
-- person unlocks after this update; until then their account works as before.

alter table public.keyrings add column key_proof_hash text
  check (key_proof_hash is null or key_proof_hash ~ '^[0-9a-f]{64}$');

create function public.sha256_hex(value text) returns text
language sql immutable strict set search_path = '' as $$
  select encode(sha256(convert_to(value, 'UTF8')), 'hex')
$$;
revoke all on function public.sha256_hex(text) from public, anon, authenticated;

-- True once the logged-in user's account requires the proof.
create function public.key_proof_required() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.keyrings k
                  where k.user_id = auth.uid() and k.key_proof_hash is not null)
$$;
revoke all on function public.key_proof_required() from public, anon;
grant execute on function public.key_proof_required() to authenticated;

-- Raises unless `proof` belongs to the logged-in user's data key.
create function public.check_key_proof(proof text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or proof is null or not exists (
    select 1 from public.keyrings k
     where k.user_id = auth.uid() and k.key_proof_hash = public.sha256_hex(proof)
  ) then
    raise exception 'key proof does not match' using errcode = '28000';
  end if;
end $$;
revoke all on function public.check_key_proof(text) from public, anon, authenticated;

-- Put a proof on file. Works once per account: it can never be replaced.
create function public.enroll_key_proof(proof_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.keyrings k set key_proof_hash = proof_hash
   where k.user_id = auth.uid() and k.key_proof_hash is null;
  return found;
end $$;
revoke all on function public.enroll_key_proof(text) from public, anon;
grant execute on function public.enroll_key_proof(text) to authenticated;

-- Change the wrapped keys (new password or new recovery key). Null keeps the old value.
create function public.update_keyring(
  proof text,
  new_kdf_version smallint default null,
  new_wrapped_key_pw text default null,
  new_wrapped_key_recovery text default null
) returns setof public.keyrings
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_key_proof(proof);
  return query
    update public.keyrings k set
      kdf_version          = coalesce(new_kdf_version, k.kdf_version),
      wrapped_key_pw       = coalesce(new_wrapped_key_pw, k.wrapped_key_pw),
      wrapped_key_recovery = coalesce(new_wrapped_key_recovery, k.wrapped_key_recovery)
    where k.user_id = auth.uid()
    returning k.*;
end $$;
revoke all on function public.update_keyring(text, smallint, text, text) from public, anon;
grant execute on function public.update_keyring(text, smallint, text, text) to authenticated;

-- Save records. items: [{ id, data, deleted, base }], where base is the rev this
-- device last saw for the record (null if it has never seen it).
-- Returns one row per item: saved = true with the new rev, or saved = false
-- with the newer version that is on the server, which was left untouched.
create function public.save_records(proof text, items jsonb)
returns table (id text, saved boolean, rev bigint, data text, deleted boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  item record;
  cur public.records%rowtype;
begin
  perform public.check_key_proof(proof);
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) > 500 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  -- One save at a time per person. Without this, a slow save could commit lower
  -- revs after a device had already read past them, and it would never see them.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  for item in
    select x.id, x.data, coalesce(x.deleted, false) as deleted, x.base
      from jsonb_to_recordset(items) as x(id text, data text, deleted boolean, base bigint)
  loop
    select r.* into cur from public.records r where r.user_id = uid and r.id = item.id;
    if not found then
      insert into public.records as r (user_id, id, data, deleted)
        values (uid, item.id, item.data, item.deleted) returning r.* into cur;
      saved := true;
    elsif cur.rev = item.base then
      update public.records r set data = item.data, deleted = item.deleted
        where r.user_id = uid and r.id = item.id returning r.* into cur;
      saved := true;
    else
      -- the same bytes are already there: an earlier try worked but its answer got lost
      saved := cur.deleted = item.deleted and (cur.deleted or cur.data is not distinct from item.data);
    end if;
    id := cur.id; rev := cur.rev; deleted := cur.deleted;
    data := case when saved then null else cur.data end;
    return next;
  end loop;
end $$;
revoke all on function public.save_records(text, jsonb) from public, anon;
grant execute on function public.save_records(text, jsonb) to authenticated;

-- Direct table writes stay open only for accounts with no proof on file yet, so
-- an app version from before this update keeps working until it is reloaded.
drop policy keyrings_own_update on public.keyrings;
create policy keyrings_own_update on public.keyrings for update to authenticated
  using (user_id = (select auth.uid()) and key_proof_hash is null)
  with check (user_id = (select auth.uid()));
revoke update on public.keyrings from authenticated;
grant update (user_id, kdf_version, wrapped_key_pw, wrapped_key_recovery, alert_public_key, alert_secret_enc)
  on public.keyrings to authenticated;   -- the key pair and owner are pinned by keyrings_touch

drop policy records_own_insert on public.records;
create policy records_own_insert on public.records for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select public.key_proof_required()));
drop policy records_own_update on public.records;
create policy records_own_update on public.records for update to authenticated
  using (user_id = (select auth.uid()) and not (select public.key_proof_required()))
  with check (user_id = (select auth.uid()));

-- The app marks records as deleted and never removes rows, so nobody needs this.
drop policy records_own_delete on public.records;
revoke delete on public.records from authenticated;
