import { describe, it, expect, beforeAll } from 'vitest';
import * as C from '../src/crypto.js';

const EMAIL = 'Friend@Example.com ';
const PW = 'correct horse battery staple';

beforeAll(async () => {
  await C.ready();
});

describe('password-derived keys', () => {
  it('is deterministic per email + password and ignores email case/spaces', () => {
    const a = C.deriveFromPassword(EMAIL, PW);
    const b = C.deriveFromPassword('friend@example.com', PW);
    expect(a.loginToken).toBe(b.loginToken);
    expect(a.loginToken).toMatch(/^[0-9a-f]{64}$/);
  });
  it('gives different results for a different password or email', () => {
    const a = C.deriveFromPassword(EMAIL, PW).loginToken;
    expect(C.deriveFromPassword(EMAIL, PW + '!').loginToken).not.toBe(a);
    expect(C.deriveFromPassword('other@example.com', PW).loginToken).not.toBe(a);
  });
  it('the login token sent to the server is not the encryption key', () => {
    const { loginToken, wrapKey } = C.deriveFromPassword(EMAIL, PW);
    expect(loginToken).not.toBe(Buffer.from(wrapKey).toString('hex'));
  });
});

describe('keyring', () => {
  it('unlocks with the password and with the recovery key, to the same data key', () => {
    const k = C.createKeyring(EMAIL, PW);
    expect(C.unlockWithPassword(k.stored, EMAIL, PW)).toEqual(k.dataKey);
    expect(C.unlockWithRecovery(k.stored, k.recoveryKey.toLowerCase().replace(/-/g, ' '))).toEqual(k.dataKey);
  });
  it('refuses a wrong password or wrong recovery key', () => {
    const k = C.createKeyring(EMAIL, PW);
    expect(() => C.unlockWithPassword(k.stored, EMAIL, 'wrong password here')).toThrow(/Could not unlock/);
    expect(() => C.unlockWithRecovery(k.stored, C.newRecoveryKey())).toThrow(/Could not unlock/);
    expect(() => C.unlockWithRecovery(k.stored, 'ABCD-EFGH')).toThrow(/52 letters/);
  });
  it('stores nothing readable: no password, token, data key or recovery key', () => {
    const k = C.createKeyring(EMAIL, PW);
    const blob = JSON.stringify(k.stored);
    expect(blob).not.toContain(PW);
    expect(blob).not.toContain(k.loginToken);
    expect(blob).not.toContain(C.toB64(k.dataKey));
    expect(blob).not.toContain(C.cleanRecoveryKey(k.recoveryKey));
  });
  it('changing the password keeps the same data key; old password stops working', () => {
    const k = C.createKeyring(EMAIL, PW);
    const r = C.rewrapForPassword(k.dataKey, EMAIL, 'a brand new long password');
    const stored = { ...k.stored, ...r };
    expect(C.unlockWithPassword(stored, EMAIL, 'a brand new long password')).toEqual(k.dataKey);
    expect(() => C.unlockWithPassword(stored, EMAIL, PW)).toThrow();
    expect(C.unlockWithRecovery(stored, k.recoveryKey)).toEqual(k.dataKey);
  });
  it('a new recovery key replaces the old one', () => {
    const k = C.createKeyring(EMAIL, PW);
    const r = C.rewrapForRecovery(k.dataKey);
    const stored = { ...k.stored, wrapped_key_recovery: r.wrapped_key_recovery };
    expect(C.unlockWithRecovery(stored, r.recoveryKey)).toEqual(k.dataKey);
    expect(() => C.unlockWithRecovery(stored, k.recoveryKey)).toThrow();
  });
  it('recovery keys are 52 symbols from the unambiguous alphabet and unique', () => {
    const a = C.newRecoveryKey(),
      b = C.newRecoveryKey();
    expect(C.cleanRecoveryKey(a)).toMatch(/^[A-HJKMNP-Z2-9]{52}$/);
    expect(a).not.toBe(b);
  });
});

describe('records', () => {
  const user = '11111111-1111-1111-1111-111111111111';
  it('round-trips any JSON and the ciphertext reveals nothing', () => {
    const k = C.createKeyring(EMAIL, PW);
    const tx = { kind: 'tx', date: '2026-12-01', desc: 'Tim Hortons', amount: 4.25, cat: 'Coffee' };
    const ct = C.encryptRecord(k.dataKey, user, 'r1', tx);
    expect(ct).not.toMatch(/Tim|Hortons|Coffee|4\.25|2026/);
    expect(C.decryptRecord(k.dataKey, user, 'r1', ct)).toEqual(tx);
  });
  it('the same record encrypts differently each time (random nonce)', () => {
    const k = C.createKeyring(EMAIL, PW);
    expect(C.encryptRecord(k.dataKey, user, 'r1', 1)).not.toBe(C.encryptRecord(k.dataKey, user, 'r1', 1));
  });
  it('a ciphertext moved to another id or another user is rejected', () => {
    const k = C.createKeyring(EMAIL, PW);
    const ct = C.encryptRecord(k.dataKey, user, 'r1', { a: 1 });
    expect(() => C.decryptRecord(k.dataKey, user, 'r2', ct)).toThrow();
    expect(() => C.decryptRecord(k.dataKey, '22222222-2222-2222-2222-222222222222', 'r1', ct)).toThrow();
  });
  it('any tampering is detected', () => {
    const k = C.createKeyring(EMAIL, PW);
    const ct = C.encryptRecord(k.dataKey, user, 'r1', { a: 1 });
    const bytes = C.fromB64(ct);
    bytes[bytes.length - 1] ^= 1;
    expect(() => C.decryptRecord(k.dataKey, user, 'r1', C.toB64(bytes))).toThrow(/tampered/);
  });
  it("another user's key can't open it", () => {
    const a = C.createKeyring(EMAIL, PW),
      b = C.createKeyring('b@example.com', PW);
    const ct = C.encryptRecord(a.dataKey, user, 'r1', { a: 1 });
    expect(() => C.decryptRecord(b.dataKey, user, 'r1', ct)).toThrow();
  });
});

describe('bank alerts', () => {
  it('anyone with the public key can lock, only the owner can open', () => {
    const a = C.createKeyring(EMAIL, PW),
      b = C.createKeyring('b@example.com', PW);
    const sealed = C.sealAlert(a.stored.alert_public_key, 'TD: purchase of $12.50 at COSTCO');
    expect(C.openAlert(a.stored, a.dataKey, sealed)).toBe('TD: purchase of $12.50 at COSTCO');
    expect(() => C.openAlert(b.stored, b.dataKey, sealed)).toThrow();
  });
});

describe('password rules', () => {
  it('rejects weak passwords', () => {
    expect(C.passwordProblem('short', EMAIL)).toBeTruthy();
    expect(C.passwordProblem('aaaaaaaaaaaaaaa', EMAIL)).toBeTruthy();
    expect(C.passwordProblem('friend-is-my-name-ok', EMAIL)).toBeTruthy();
    expect(C.passwordProblem(PW, EMAIL)).toBeNull();
  });
});

describe('Face ID unlock (passkey PRF)', () => {
  it('only the same passkey secret unwraps the data key, and it is checked against the keyring', () => {
    const { stored, dataKey } = C.keyringFromWrapKey(new Uint8Array(32).fill(3));
    const prf = new Uint8Array(32).fill(9);
    const wrapped = C.wrapForPasskey(dataKey, prf);
    expect(C.unwrapWithPasskey(wrapped, prf)).toEqual(dataKey);
    expect(() => C.unwrapWithPasskey(wrapped, new Uint8Array(32).fill(8))).toThrow();
    expect(C.keyMatchesKeyring(dataKey, stored)).toBe(true);
    expect(C.keyMatchesKeyring(new Uint8Array(32), stored)).toBe(false);
  });
});
