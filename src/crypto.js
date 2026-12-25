// Encryption core. Everything a user stores is encrypted here, on their device,
// before it is sent anywhere. The server never sees the password, the keys, or
// any readable budget data.
//
// Key layout (same idea as Bitwarden):
//
//   password ──Argon2id(salt from email)──► master key (never leaves this device)
//        master key ──KDF #1──► login token   (sent to Supabase as the "password")
//        master key ──KDF #2──► wrap key      (unlocks the data key)
//   data key   random 32 bytes; encrypts every record. Stored on the server only
//              in wrapped (encrypted) form, twice: once by the wrap key, once by
//              the recovery key.
//   recovery key  random 32 bytes shown to the user once at sign-up.
//   alert key pair  X25519. The public half lets the Gmail script lock alerts;
//              only the secret half (itself encrypted by the data key) opens them.
//
// Only audited primitives from libsodium are used: Argon2id, BLAKE2b-based KDF,
// XChaCha20-Poly1305 (AEAD) and sealed boxes. No home-made cryptography.

import sodiumLib from 'libsodium-wrappers-sumo';

export const KDF_VERSION = 1;
// Argon2id cost. 64 MiB / 3 passes is above OWASP's minimum and still takes
// about a second on a phone. Changing these needs a new KDF_VERSION.
const KDF_PARAMS = { 1: { ops: 3, mem: 64 * 1024 * 1024 } };

let sodium;
export async function ready() {
  if (!sodium) {
    await sodiumLib.ready;
    sodium = sodiumLib;
  }
  return sodium;
}
function s() {
  if (!sodium) throw new Error('crypto not ready: call ready() first');
  return sodium;
}

const B64 = () => s().base64_variants.URLSAFE_NO_PADDING;
export const toB64 = (bytes) => s().to_base64(bytes, B64());
export const fromB64 = (str) => s().from_base64(str, B64());
const utf8 = (str) => s().from_string(str);

export function normalizeEmail(email) {
  return String(email || '')
    .trim()
    .toLowerCase();
}

/** Salt is derived from the email so the client can compute keys before login. */
function saltFor(email) {
  return s().crypto_generichash(s().crypto_pwhash_SALTBYTES, utf8('budget-app/v1/salt/' + normalizeEmail(email)), null);
}

/**
 * Password → { loginToken, wrapKey }. Slow on purpose (Argon2id), which makes
 * guessing passwords from a stolen database very expensive.
 */
export function deriveFromPassword(email, password, version = KDF_VERSION) {
  const p = KDF_PARAMS[version];
  if (!p) throw new Error('Unknown key version ' + version);
  if (!password) throw new Error('Password is empty');
  const master = s().crypto_pwhash(32, utf8(password), saltFor(email), p.ops, p.mem, s().crypto_pwhash_ALG_ARGON2ID13);
  const login = s().crypto_kdf_derive_from_key(32, 1, 'bdgtauth', master);
  const wrapKey = s().crypto_kdf_derive_from_key(32, 2, 'bdgtwrap', master);
  s().memzero(master);
  return { loginToken: s().to_hex(login), wrapKey };
}

// ---- recovery key: 32 random bytes shown as 13 groups of 4 letters/digits
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L to avoid misreading
export function newRecoveryKey() {
  // 256 bits of entropy: 52 symbols from a 31-letter alphabet ≈ 257.6 bits.
  const out = [];
  while (out.length < 52) {
    const b = s().randombytes_uniform(ALPHA.length);
    out.push(ALPHA[b]);
  }
  return out.join('').match(/.{4}/g).join('-');
}
export function cleanRecoveryKey(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}
function recoveryWrapKey(recoveryKey) {
  const clean = cleanRecoveryKey(recoveryKey);
  if (clean.length !== 52 || [...clean].some((c) => !ALPHA.includes(c)))
    throw new Error("That recovery key doesn't look right. It has 52 letters and numbers.");
  // The recovery key is already high-entropy, so a fast keyed hash is enough.
  return s().crypto_generichash(32, utf8(clean), utf8('budget-app/v1/recovery-wrap'));
}

// ---- authenticated encryption with associated data (binds a ciphertext to its slot)
export function seal(key, plaintextBytes, ad) {
  const nonce = s().randombytes_buf(s().crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = s().crypto_aead_xchacha20poly1305_ietf_encrypt(plaintextBytes, utf8(ad), null, nonce, key);
  const out = new Uint8Array(1 + nonce.length + ct.length);
  out[0] = 1; // format version
  out.set(nonce, 1);
  out.set(ct, 1 + nonce.length);
  return toB64(out);
}
export function open(key, sealedB64, ad) {
  const buf = fromB64(sealedB64);
  if (buf[0] !== 1) throw new Error('Unknown encrypted format');
  const n = s().crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  const nonce = buf.slice(1, 1 + n);
  const ct = buf.slice(1 + n);
  try {
    return s().crypto_aead_xchacha20poly1305_ietf_decrypt(null, ct, utf8(ad), nonce, key);
  } catch {
    throw new Error('Could not unlock: wrong key or the data was tampered with');
  }
}

/**
 * New account: make a data key, a recovery key and an alert key pair, and
 * return what is safe to store on the server (all wrapped) plus what the
 * device keeps in memory.
 */
export function createKeyring(email, password) {
  const { loginToken, wrapKey } = deriveFromPassword(email, password);
  const out = keyringFromWrapKey(wrapKey);
  s().memzero(wrapKey);
  return { loginToken, ...out };
}

/** Same as createKeyring, when the password was already turned into a wrap key. */
export function keyringFromWrapKey(wrapKey) {
  const dataKey = s().crypto_aead_xchacha20poly1305_ietf_keygen();
  const recoveryKey = newRecoveryKey();
  const alert = s().crypto_box_keypair();
  const stored = {
    kdf_version: KDF_VERSION,
    wrapped_key_pw: seal(wrapKey, dataKey, 'keyring/pw'),
    wrapped_key_recovery: seal(recoveryWrapKey(recoveryKey), dataKey, 'keyring/recovery'),
    alert_public_key: toB64(alert.publicKey),
    alert_secret_enc: seal(dataKey, alert.privateKey, 'keyring/alert-secret'),
  };
  s().memzero(alert.privateKey);
  return { recoveryKey, stored, dataKey };
}

export function unlockWithWrapKey(stored, wrapKey) {
  return open(wrapKey, stored.wrapped_key_pw, 'keyring/pw');
}

export function unlockWithPassword(stored, email, password) {
  const { wrapKey } = deriveFromPassword(email, password, stored.kdf_version);
  try {
    return open(wrapKey, stored.wrapped_key_pw, 'keyring/pw');
  } finally {
    s().memzero(wrapKey);
  }
}

export function unlockWithRecovery(stored, recoveryKey) {
  return open(recoveryWrapKey(recoveryKey), stored.wrapped_key_recovery, 'keyring/recovery');
}

/** Re-wrap the same data key under a new password (data itself is untouched). */
export function rewrapForPassword(dataKey, email, newPassword) {
  const { loginToken, wrapKey } = deriveFromPassword(email, newPassword);
  const wrapped = seal(wrapKey, dataKey, 'keyring/pw');
  s().memzero(wrapKey);
  return { loginToken, kdf_version: KDF_VERSION, wrapped_key_pw: wrapped };
}

/** Issue a fresh recovery key (the old one stops working once saved). */
export function rewrapForRecovery(dataKey) {
  const recoveryKey = newRecoveryKey();
  return { recoveryKey, wrapped_key_recovery: seal(recoveryWrapKey(recoveryKey), dataKey, 'keyring/recovery') };
}

// ---- records: any JSON value, bound to its owner and id so the server can't
// swap one record's ciphertext into another slot or another user's account.
export function encryptRecord(dataKey, userId, id, value) {
  return seal(dataKey, utf8(JSON.stringify(value)), `rec/${userId}/${id}`);
}
export function decryptRecord(dataKey, userId, id, sealed) {
  return JSON.parse(s().to_string(open(dataKey, sealed, `rec/${userId}/${id}`)));
}

// ---- receipts: photos and PDFs, bound to their owner and id in the same way
export function encryptFile(dataKey, label, bytes) {
  return seal(dataKey, bytes, label);
}
export function decryptFile(dataKey, label, sealed) {
  return open(dataKey, sealed, label);
}

// ---- bank alerts: anyone with the public key can lock; only the owner can open.
export function sealAlert(publicKeyB64, text) {
  return toB64(s().crypto_box_seal(utf8(text), fromB64(publicKeyB64)));
}
export function openAlert(stored, dataKey, sealedB64) {
  const secret = open(dataKey, stored.alert_secret_enc, 'keyring/alert-secret');
  const pub = fromB64(stored.alert_public_key);
  try {
    return s().to_string(s().crypto_box_seal_open(fromB64(sealedB64), pub, secret));
  } finally {
    s().memzero(secret);
  }
}

// The Gmail script can't run libsodium, so it uses TweetNaCl's box (the same
// X25519 + XSalsa20-Poly1305 construction) with a fresh one-time key pair per
// alert: drop = ephemeral public key (32) | nonce (24) | box. Only the owner's
// alert secret key opens it; the drop-off token can't read anything.
export function openDrop(stored, dataKey, dropB64) {
  const bytes = fromB64(dropB64);
  if (bytes.length < 32 + 24 + 16) throw new Error('bad drop');
  const secret = open(dataKey, stored.alert_secret_enc, 'keyring/alert-secret');
  try {
    return s().to_string(
      s().crypto_box_open_easy(bytes.subarray(56), bytes.subarray(32, 56), bytes.subarray(0, 32), secret),
    );
  } finally {
    s().memzero(secret);
  }
}

/**
 * A stable record id for a singleton (e.g. one month's budget), derived from
 * the data key so the server can't tell what the record is from its id.
 */
export function derivedId(dataKey, label) {
  return toB64(s().crypto_generichash(16, utf8('budget-app/v1/id/' + label), dataKey));
}

/**
 * Proof that this device holds the data key, sent with every save. The server
 * keeps only its SHA-256, so a stolen login on its own can't change anything.
 * It is a keyed one-way hash: it says nothing about the data key itself.
 */
export function keyProof(dataKey) {
  return toB64(s().crypto_generichash(32, utf8('budget-app/v1/key-proof'), dataKey));
}
export function keyProofHash(proof) {
  return s().to_hex(s().crypto_hash_sha256(utf8(proof)));
}

// ---- device unlock (Face ID / fingerprint): a passkey's PRF output becomes a
// key that wraps the data key. The wrapped copy stays on that one device and is
// useless without the passkey, which only opens after the biometric check.
function passkeyWrapKey(prfOutput) {
  return s().crypto_generichash(32, new Uint8Array(prfOutput), utf8('budget-app/v1/passkey-wrap'));
}
export function wrapForPasskey(dataKey, prfOutput) {
  const k = passkeyWrapKey(prfOutput);
  try {
    return seal(k, dataKey, 'keyring/passkey');
  } finally {
    s().memzero(k);
  }
}
export function unwrapWithPasskey(wrapped, prfOutput) {
  const k = passkeyWrapKey(prfOutput);
  try {
    return open(k, wrapped, 'keyring/passkey');
  } finally {
    s().memzero(k);
  }
}
/** True when this data key is the account's (checked against the stored keyring). */
export function keyMatchesKeyring(dataKey, stored) {
  try {
    s().memzero(open(dataKey, stored.alert_secret_enc, 'keyring/alert-secret'));
    return true;
  } catch {
    return false;
  }
}

export function wipe(bytes) {
  if (bytes && sodium) s().memzero(bytes);
}

/** Basic strength rule; the password is the only thing protecting the data. */
export function passwordProblem(pw, email) {
  if (!pw || pw.length < 12) return 'Use at least 12 characters. A short sentence works well.';
  if (pw.length > 256) return 'That password is too long.';
  const lower = pw.toLowerCase();
  if (email && lower.includes(normalizeEmail(email).split('@')[0]))
    return "Don't use your email name in your password.";
  if (/^(.)\1+$/.test(pw) || /^(?:0123456789|1234567890|password|qwerty)/i.test(pw))
    return 'That password is too easy to guess.';
  if (new Set(pw).size < 6) return 'Use more different characters.';
  return null;
}
