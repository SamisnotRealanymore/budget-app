// The app's side of bank alerts: make the drop-off token for the Gmail script,
// and open whatever the script dropped off.
import * as C from '../crypto.js';
import { supabase } from '../supa.js';
import * as S from '../session.js';
import { parseAlert, worthKeeping } from './parse.js';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function status() {
  const { data, error } = await supabase.from('alert_tokens').select('created_at').maybeSingle();
  if (error) throw error;
  return { connected: !!data, since: data?.created_at || null };
}

/** A new drop-off token. Any script made with an older token stops working. */
export async function newToken() {
  const u = S.current(); if (!u) throw new Error('Locked');
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const token = C.toB64(raw);
  const hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const { error } = await supabase.from('alert_tokens').upsert({ user_id: u.userId, token_hash: hash }, { onConflict: 'user_id' });
  if (error) throw error;
  return { token, publicKey: u.keyring.alert_public_key };
}

export async function disconnect() {
  const u = S.current(); if (!u) return;
  const { error } = await supabase.from('alert_tokens').delete().eq('user_id', u.userId);
  if (error) throw error;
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
    const items = [], ids = [], unread = [];
    let unreadable = 0, skipped = 0;
    for (const row of data) {
      ids.push(row.id);
      let mail;
      try { mail = JSON.parse(C.openDrop(u.keyring, u.dataKey, row.sealed)); } catch { unreadable++; continue; }
      const tx = parseAlert(mail);
      if (tx) items.push(tx); else { skipped++; if (worthKeeping(mail)) unread.push(mail); }
    }
    const res = items.length ? await backend.addAlerts(items) : { added: 0, known: 0, matched: 0 };
    if (unread.length) await backend.keepUnread(unread);
    await backend.store.flush?.();
    const { error: e2 } = await supabase.from('alert_inbox').delete().in('id', ids);
    if (e2) throw e2;
    return { ...res, skipped: unread.length, ignored: skipped - unread.length, unreadable };
  } finally { busy = false; }
}
