// Face ID / fingerprint unlock with a passkey (WebAuthn + its PRF extension).
//
// Setting it up makes a passkey for this site on this device. Each unlock asks
// the device for a secret that only that passkey can produce, after Face ID or
// a fingerprint. That secret unlocks a copy of the data key kept on this device.
// Nothing new goes to the server, and the password and recovery key keep working.
import * as C from './crypto.js';
import { readSetting, removeSetting } from './device.js';

const KEY = (email) => 'budget.passkey.v1.' + C.normalizeEmail(email);
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function saved(email) {
  try {
    return JSON.parse(readSetting(KEY(email), 'null'));
  } catch {
    return null;
  }
}
export const isOn = (email) => !!saved(email);
export const forget = (email) => removeSetting(KEY(email));

/** Can this device do it? (a built-in authenticator; PRF support is only known after trying) */
export async function available() {
  try {
    if (!window.PublicKeyCredential || !window.isSecureContext) return false;
    if (PublicKeyCredential.getClientCapabilities) {
      const caps = await PublicKeyCredential.getClientCapabilities();
      if (caps && caps['extension:prf'] === false) return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** @param {BufferSource} source an ArrayBuffer, or a view on one */
const bytesOf = (source) =>
  source instanceof ArrayBuffer
    ? new Uint8Array(source)
    : new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice();

async function prfFrom(credentialId, salt) {
  const cred = /** @type {PublicKeyCredential | null} */ (
    await navigator.credentials.get({
      publicKey: {
        challenge: rand(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: credentialId }],
        userVerification: 'required',
        timeout: 60000,
        extensions: { prf: { eval: { first: salt } } },
      },
    })
  );
  const out = cred?.getClientExtensionResults?.().prf?.results?.first;
  if (!out) throw new Error("This device's passkeys can't unlock the app yet. Keep using your password.");
  return bytesOf(out);
}

const friendly = (e) => {
  if (e?.name === 'NotAllowedError')
    return new Error("Face ID was cancelled or didn't match. Try again, or use your password.");
  if (e?.name === 'InvalidStateError')
    return new Error('This device already has a passkey for this account. Try again.');
  return e instanceof Error ? e : new Error(String(e));
};

/** Set up on this device, while unlocked. */
export async function setUp(email, dataKey) {
  await C.ready();
  const salt = rand(32);
  try {
    const cred = /** @type {PublicKeyCredential} */ (
      await navigator.credentials.create({
        publicKey: {
          challenge: rand(32),
          rp: { name: 'Budget', id: location.hostname },
          user: { id: rand(16), name: C.normalizeEmail(email), displayName: C.normalizeEmail(email) },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'preferred',
            userVerification: 'required',
          },
          timeout: 60000,
          extensions: { prf: { eval: { first: salt } } },
        },
      })
    );
    const ext = cred.getClientExtensionResults?.().prf;
    if (ext && ext.enabled === false)
      throw new Error("This device's passkeys can't unlock the app yet. Keep using your password.");
    const id = new Uint8Array(cred.rawId);
    // some devices only return the secret on a sign-in, not when the passkey is made
    const out = ext?.results?.first ? bytesOf(ext.results.first) : await prfFrom(id, salt);
    localStorage.setItem(
      KEY(email),
      JSON.stringify({ id: b64(id), salt: b64(salt), wrapped: C.wrapForPasskey(dataKey, out) }),
    );
    out.fill(0);
  } catch (e) {
    throw friendly(e);
  }
}

/** Unlock: returns the data key. */
export async function unlock(email) {
  await C.ready();
  const s = saved(email);
  if (!s) throw new Error("Face ID isn't set up on this device.");
  let out;
  try {
    out = await prfFrom(unb64(s.id), unb64(s.salt));
  } catch (e) {
    throw friendly(e);
  }
  try {
    return C.unwrapWithPasskey(s.wrapped, out);
  } catch {
    throw new Error('Face ID unlock stopped working on this device. Use your password, then set it up again.');
  } finally {
    out.fill(0);
  }
}
