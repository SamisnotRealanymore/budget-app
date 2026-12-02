// A stand-in for the Google services the Gmail script uses (Gmail, UrlFetchApp,
// triggers, properties), so the real script can run in tests.
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';

const signed = (u8) => Array.from(u8, (b) => (b > 127 ? b - 256 : b));
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

/** a fake Google: Gmail with some messages, and a drop-off that records what arrives */
export function fakeGoogle(messages) {
  const drops = [], props = {}, triggers = [], logs = [], gmailCalls = [];
  const enc = (s) => b64url(Buffer.from(s, 'utf8')).replace(/=+$/, '');
  const sandbox = {
    Utilities: {
      newBlob: (x) => ({
        getBytes: () => signed(Buffer.from(String(x), 'utf8')),
        getDataAsString: () => Buffer.from(x.map((b) => b & 255)).toString('utf8'),
      }),
      base64EncodeWebSafe: (bytes) => b64url(Buffer.from(bytes.map((b) => b & 255))),
      base64DecodeWebSafe: (s) => signed(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      getUuid: () => randomUUID(),
      computeDigest: (alg, s) => signed(createHash('sha256').update(String(s)).digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
    },
    UrlFetchApp: {
      fetch(url, opts = {}) {
        const res = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
        if (url.startsWith('https://gmail.googleapis.com/')) {
          gmailCalls.push(url);
          const path = url.split('/users/me/')[1];
          if (path.startsWith('messages?')) return res(200, { messages: messages.slice().reverse().map((m) => ({ id: m.id })) });   // newest first, like Gmail
          const m = messages.find((x) => path.startsWith('messages/' + x.id));
          return res(200, { internalDate: String(m.at), payload: { headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }, { name: 'Authentication-Results', value: m.spoofed ? 'mx.google.com; dmarc=fail' : 'mx.google.com; spf=pass; dmarc=pass (p=REJECT)' }], mimeType: 'multipart/alternative',
            parts: [{ mimeType: m.html ? 'text/html' : 'text/plain', body: { data: enc(m.body) } }] } });
        }
        if (url.endsWith('/rest/v1/rpc/drop_alert')) { drops.push({ url, opts, body: JSON.parse(opts.payload) }); return res(204, ''); }
        throw new Error('unexpected fetch ' + url);
      },
    },
    ScriptApp: {
      getOAuthToken: () => 'oauth',
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (fn) => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => triggers.push({ fn, n }) }) }) }),
    },
    PropertiesService: { getUserProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    Logger: { log: (s) => logs.push(s) },
  };
  return { sandbox, drops, triggers, logs, gmailCalls };
}

export const sandboxFor = (google) => vm.createContext({ ...google.sandbox, Uint8Array, Float64Array, Int32Array, Math, JSON, Date, Object, Array, String, Number, Error, encodeURIComponent });
export function runScript(script, google, fn) {
  const ctx = sandboxFor(google);
  vm.runInContext(script + `\n;${fn}();`, ctx);
}

