// The app's side of bank alerts: make the drop-off token for the Gmail script,
// and open whatever the script dropped off.
import * as C from '../crypto.js';
import { supabase } from '../supa.js';
import * as S from '../session.js';
import { parseAlert, worthKeeping } from './parse.js';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function status() {
  const { data, error } = await supabase.from('alert_tokens').select('*').maybeSingle();
  if (error) throw error;
  return {
    connected: !!data,
    since: data?.created_at || null,
    lastSeen: data?.last_seen || null,
    lastError: data?.last_error || null,
    checkins: data ? 'last_seen' in data : false,
  };
}

const sha = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const cfgId = (u) => C.derivedId(u.dataKey, 'alertcfg');

/**
 * The drop-off token for the Gmail script. It's kept (encrypted, like all your
 * data) so making the script again gives the same token and the script you
 * already pasted keeps working. Only "Turn off" makes a new one.
 */
export async function getToken(backend) {
  const u = S.current();
  if (!u) throw new Error('Locked');
  const saved = backend.store.get(cfgId(u));
  if (saved?.token) {
    const { data } = await supabase.from('alert_tokens').select('token_hash').maybeSingle();
    if (data?.token_hash === (await sha(saved.token)))
      return { token: saved.token, publicKey: u.keyring.alert_public_key, reused: true };
  }
  const token = C.toB64(crypto.getRandomValues(new Uint8Array(32)));
  const { error } = await supabase
    .from('alert_tokens')
    .upsert({ user_id: u.userId, token_hash: await sha(token) }, { onConflict: 'user_id' });
  if (error) throw error;
  await backend.store.batch([{ id: cfgId(u), value: { kind: 'alertcfg', token } }]);
  return { token, publicKey: u.keyring.alert_public_key, reused: false };
}

export async function disconnect(backend) {
  const u = S.current();
  if (!u) return;
  const { error } = await supabase.from('alert_tokens').delete().eq('user_id', u.userId);
  if (error) throw error;
  if (backend?.store.get(cfgId(u))) await backend.store.batch([], [cfgId(u)]);
}

let busy = false;
/** Open the waiting alerts, add them, and clear them from the server. */
export async function pull(backend) {
  const u = S.current();
  if (busy || !u || !supabase) return null;
  busy = true;
  try {
    const { data, error } = await supabase.from('alert_inbox').select('id,sealed').order('id').limit(200);
    if (error || !data?.length) return null;
    const items = [],
      ids = [],
      unread = [];
    let unreadable = 0,
      skipped = 0;
    for (const row of data) {
      ids.push(row.id);
      let mail;
      try {
        mail = JSON.parse(C.openDrop(u.keyring, u.dataKey, row.sealed));
      } catch {
        unreadable++;
        continue;
      }
      const tx = parseAlert(mail);
      if (tx) items.push(tx);
      else {
        skipped++;
        if (worthKeeping(mail)) unread.push(mail);
      }
    }
    const res = items.length ? await backend.addAlerts(items) : { added: 0, known: 0, matched: 0 };
    if (unread.length) await backend.keepUnread(unread);
    await backend.store.flush?.();
    const { error: e2 } = await supabase.from('alert_inbox').delete().in('id', ids);
    if (e2) throw e2;
    return { ...res, skipped: unread.length, ignored: skipped - unread.length, unreadable };
  } finally {
    busy = false;
  }
}
