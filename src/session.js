// Account + key handling: sign up, sign in/unlock, recovery, password change,
// lock and sign out. The data key lives only in memory while unlocked.
import * as C from './crypto.js';
import { supabase } from './supa.js';

let unlocked = null; // { userId, email, dataKey, keyring, proof }

export const current = () => unlocked;

/**
 * The account is open on this device. `proof` shows the server we hold the data
 * key; it is null while the database doesn't ask for one yet (see SECURITY.md).
 */
async function setUnlocked(user, dataKey, keyring) {
  const proof = await enrollProof(dataKey, keyring);
  unlocked = { userId: user.id, email: C.normalizeEmail(user.email), dataKey, keyring, proof };
}

async function enrollProof(dataKey, keyring) {
  if (!('key_proof_hash' in keyring)) return null; // database not updated yet
  const proof = C.keyProof(dataKey);
  if (!keyring.key_proof_hash) {
    const { error } = await supabase.rpc('enroll_key_proof', { proof_hash: C.keyProofHash(proof) });
    if (error) throw friendly(error);
  }
  return proof;
}

/** Save re-wrapped keys. */
async function saveKeyring({ userId, proof }, changes) {
  const query = proof
    ? supabase.rpc('update_keyring', {
        proof,
        new_kdf_version: changes.kdf_version ?? null,
        new_wrapped_key_pw: changes.wrapped_key_pw ?? null,
        new_wrapped_key_recovery: changes.wrapped_key_recovery ?? null,
      })
    : supabase.from('keyrings').update(changes).eq('user_id', userId).select();
  const { data, error } = await query.single();
  if (error) throw friendly(error);
  return data;
}

/**
 * Switch to a new password: first the wrapped key, then the login. If the login
 * step fails, the old wrapped key goes back, so the two never disagree.
 */
async function savePassword(account, user, oldKeyring, r) {
  const keyring = await saveKeyring(account, { kdf_version: r.kdf_version, wrapped_key_pw: r.wrapped_key_pw });
  if (!hasPasswordLogin(user)) return keyring;
  const { error } = await supabase.auth.updateUser({ password: r.loginToken });
  if (!error) return keyring;
  await saveKeyring(account, { kdf_version: oldKeyring.kdf_version, wrapped_key_pw: oldKeyring.wrapped_key_pw });
  throw friendly(error);
}

/** True when the account can log in with an email + password (vs. Google only). */
export function hasPasswordLogin(user) {
  const providers = user?.app_metadata?.providers || (user?.app_metadata?.provider ? [user.app_metadata.provider] : []);
  return providers.includes('email');
}

/** Google sign-in: Google proves who you are; your unlock password still never leaves this device. */
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + '/', queryParams: { prompt: 'select_account' } },
  });
  if (error) throw friendly(error);
}

/**
 * For a signed-in account: 'unlock' if it has keys (or logs in with a password,
 * whose password is also its unlock password), 'setpass' if it's a new Google
 * account that still needs to choose an unlock password.
 */
export async function lockState(user) {
  if (hasPasswordLogin(user)) return 'unlock';
  return (await fetchKeyring(user.id)) ? 'unlock' : 'setpass';
}

/** New Google account: choose the unlock password and create the keys. */
export async function createUnlockPassword(password) {
  await C.ready();
  const user = await getUser();
  if (!user) throw new Error('Your sign-in expired. Sign in again.');
  const problem = C.passwordProblem(password, user.email);
  if (problem) throw new Error(problem);
  if (await fetchKeyring(user.id)) throw new Error('This account already has an unlock password. Use Unlock instead.');
  await tick();
  const { wrapKey } = C.deriveFromPassword(user.email, password);
  try {
    const made = C.keyringFromWrapKey(wrapKey);
    const { data, error } = await supabase.from('keyrings').insert(made.stored).select().single();
    if (error) throw friendly(error);
    await setUnlocked(user, made.dataKey, data);
    return { recoveryKey: made.recoveryKey };
  } finally {
    C.wipe(wrapKey);
  }
}

export async function getUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user || null;
}

async function fetchKeyring(userId) {
  const { data, error } = await supabase.from('keyrings').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw friendly(error);
  return data;
}

function friendly(err) {
  const m = String(err?.message || err);
  if (/Invalid login credentials/i.test(m))
    return new Error("That email and password don't match. Check both and try again.");
  if (/Email not confirmed/i.test(m)) return new Error('Please confirm your email first: open the link we sent you.');
  if (/rate limit|too many/i.test(m)) return new Error('Too many tries. Wait a few minutes and try again.');
  if (/already registered/i.test(m)) return new Error("There's already an account with that email. Try signing in.");
  if (/key proof does not match/i.test(m))
    return new Error("The server didn't accept this device's key. Lock the app, unlock it and try again.");
  if (/Failed to fetch|NetworkError/i.test(m)) return new Error("Can't reach the server. Check your connection.");
  return err instanceof Error ? err : new Error(m);
}

const tick = () => new Promise((r) => setTimeout(r, 30)); // let the "Unlocking…" text paint before heavy work

export async function signUp(email, password) {
  await C.ready();
  const problem = C.passwordProblem(password, email);
  if (problem) throw new Error(problem);
  await tick();
  const { loginToken } = C.deriveFromPassword(email, password);
  const { data, error } = await supabase.auth.signUp({
    email: C.normalizeEmail(email),
    password: loginToken,
    options: { emailRedirectTo: location.origin + '/' },
  });
  if (error) throw friendly(error);
  // With email confirmation on, there's no session until the link is clicked.
  // Supabase hides whether the email already existed (no identities returned).
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error("There's already an account with that email. Try signing in.");
  }
  return { needsConfirm: !data.session };
}

/**
 * Sign in (if needed) and unlock. Returns { recoveryKey } the very first time,
 * when the account's keys are created, so the user can save it.
 */
export async function signInAndUnlock(email, password) {
  await C.ready();
  await tick();
  const { loginToken, wrapKey } = C.deriveFromPassword(email, password);
  try {
    let user = await getUser();
    if (!user || C.normalizeEmail(user.email) !== C.normalizeEmail(email)) {
      if (user) await supabase.auth.signOut({ scope: 'local' });
      const { data, error } = await supabase.auth.signInWithPassword({
        email: C.normalizeEmail(email),
        password: loginToken,
      });
      if (error) throw friendly(error);
      user = data.user;
    }
    let keyring = await fetchKeyring(user.id);
    let recoveryKey = null,
      dataKey;
    if (!keyring) {
      const made = C.keyringFromWrapKey(wrapKey);
      const { data, error } = await supabase.from('keyrings').insert(made.stored).select().single();
      if (error) throw friendly(error);
      keyring = data;
      recoveryKey = made.recoveryKey;
      dataKey = made.dataKey;
    } else {
      try {
        dataKey = C.unlockWithWrapKey(keyring, wrapKey);
      } catch {
        throw new Error(
          "That password doesn't unlock your data. If you changed it on another device, use the new one.",
        );
      }
    }
    await setUnlocked(user, dataKey, keyring);
    return { recoveryKey };
  } finally {
    C.wipe(wrapKey);
  }
}

/** Unlock with a data key that came from this device's passkey (Face ID / fingerprint). */
export async function unlockWithDataKey(dataKey) {
  await C.ready();
  const user = await getUser();
  if (!user) throw new Error('Your sign-in expired. Sign in again.');
  const keyring = await fetchKeyring(user.id);
  if (!keyring || !C.keyMatchesKeyring(dataKey, keyring)) {
    C.wipe(dataKey);
    throw new Error('Face ID unlock no longer matches this account. Use your password, then set it up again.');
  }
  await setUnlocked(user, dataKey, keyring);
}

/** After a password-reset email: unlock with the recovery key and set a new password. */
export async function resetWithRecoveryKey(recoveryKeyText, newPassword) {
  await C.ready();
  const user = await getUser();
  if (!user) throw new Error('The reset link has expired. Ask for a new one.');
  const problem = C.passwordProblem(newPassword, user.email);
  if (problem) throw new Error(problem);
  const keyring = await fetchKeyring(user.id);
  if (!keyring) throw new Error('This account has no saved data yet. Just sign in with a new password.');
  const dataKey = C.unlockWithRecovery(keyring, recoveryKeyText); // throws if wrong
  await tick();
  const r = C.rewrapForPassword(dataKey, user.email, newPassword);
  await setUnlocked(user, dataKey, keyring);
  try {
    unlocked.keyring = await savePassword(unlocked, user, keyring, r);
  } catch (e) {
    lock();
    throw e;
  }
}

/** Change password while unlocked. Data stays as is; only the key wrapping changes. */
export async function changePassword(currentPassword, newPassword) {
  if (!unlocked) throw new Error('Unlock first.');
  await C.ready();
  const problem = C.passwordProblem(newPassword, unlocked.email);
  if (problem) throw new Error(problem);
  await tick();
  C.wipe(C.unlockWithPassword(unlocked.keyring, unlocked.email, currentPassword)); // proves they know it
  const user = await getUser();
  if (hasPasswordLogin(user)) {
    // a fresh sign-in: the server only accepts a new password from a recent login
    const { loginToken, wrapKey } = C.deriveFromPassword(unlocked.email, currentPassword);
    C.wipe(wrapKey);
    const { error } = await supabase.auth.signInWithPassword({ email: unlocked.email, password: loginToken });
    if (error) throw friendly(error);
  }
  const r = C.rewrapForPassword(unlocked.dataKey, unlocked.email, newPassword);
  unlocked.keyring = await savePassword(unlocked, user, unlocked.keyring, r);
}

/** Make a new recovery key; the old one stops working. */
export async function newRecoveryKey() {
  if (!unlocked) throw new Error('Unlock first.');
  await C.ready();
  const r = C.rewrapForRecovery(unlocked.dataKey);
  unlocked.keyring = await saveKeyring(unlocked, { wrapped_key_recovery: r.wrapped_key_recovery });
  return r.recoveryKey;
}

export async function requestPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(C.normalizeEmail(email), {
    redirectTo: location.origin + '/#reset',
  });
  if (error) throw friendly(error);
}

/** Forget the key; the account stays signed in so unlocking needs only the password. */
export function lock() {
  if (unlocked) C.wipe(unlocked.dataKey);
  unlocked = null;
}

export async function signOut() {
  lock();
  await supabase.auth.signOut({ scope: 'local' });
}
