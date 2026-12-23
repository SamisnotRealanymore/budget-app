// A stand-in for the Google services the Gmail script uses (Gmail, UrlFetchApp,
// triggers, properties), so the real script can run in tests.
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';

const signed = (u8) => Array.from(u8, (b) => (b > 127 ? b - 256 : b));
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

/** a fake Google: Gmail with some messages, and a drop-off that records what arrives */
export function fakeGoogle(messages) {
  const drops = [],
    props = {},
    triggers = [],
    logs = [],
    gmailCalls = [];
  const checkins = [];
  let checkinCode = 204;
  const enc = (s) => b64url(Buffer.from(s, 'utf8')).replace(/=+$/, '');
  const sandbox = {
    Utilities: {
      newBlob: (x) => ({
        getBytes: () => signed(Buffer.from(String(x), 'utf8')),
        getDataAsString: () => Buffer.from(Array.from(x, (b) => b & 255)).toString('utf8'),
      }),
      base64EncodeWebSafe: (bytes) => b64url(Buffer.from(bytes.map((b) => b & 255))),
      base64DecodeWebSafe: (s) => signed(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      getUuid: () => randomUUID(),
      computeDigest: (alg, s) => signed(createHash('sha256').update(String(s)).digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
    },
    // Google's built-in Gmail service (Advanced Gmail service), read-only calls
    Gmail: {
      Users: {
        Messages: {
          list(user, opts) {
            gmailCalls.push(opts.q);
            return {
              messages: messages
                .slice()
                .reverse()
                .map((m) => ({ id: m.id })),
            };
          }, // newest first, like Gmail
          get(user, id) {
            const m = messages.find((x) => x.id === id);
            // the built-in service hands back bytes (signed, like Java); test the text form too
            const data = m.html ? enc(m.body) : signed(Buffer.from(m.body, 'utf8'));
            return {
              internalDate: String(m.at),
              payload: {
                headers: [
                  { name: 'From', value: m.from },
                  { name: 'Subject', value: m.subject },
                  {
                    name: 'Authentication-Results',
                    value: m.spoofed ? 'mx.google.com; dmarc=fail' : 'mx.google.com; spf=pass; dmarc=pass (p=REJECT)',
                  },
                ],
                mimeType: 'multipart/alternative',
                parts: [{ mimeType: m.html ? 'text/html' : 'text/plain', body: { data } }],
              },
            };
          },
        },
      },
    },
    UrlFetchApp: {
      fetch(url, opts = {}) {
        const res = (code, body) => ({
          getResponseCode: () => code,
          getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)),
        });
        if (url.endsWith('/rest/v1/rpc/drop_alert')) {
          drops.push({ url, opts, body: JSON.parse(opts.payload) });
          return res(204, '');
        }
        if (url.endsWith('/rest/v1/rpc/alert_checkin')) {
          checkins.push(JSON.parse(opts.payload));
          return res(checkinCode, checkinCode === 204 ? '' : { message: 'unknown token' });
        }
        throw new Error('unexpected fetch ' + url);
      },
    },
    ScriptApp: {
      getOAuthToken: () => 'oauth',
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (fn) => ({
        timeBased: () => ({ everyMinutes: (n) => ({ create: () => triggers.push({ fn, n }) }) }),
      }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (k) => props[k] ?? null,
        setProperty: (k, v) => {
          props[k] = v;
        },
      }),
    },
    Logger: { log: (s) => logs.push(s) },
  };
  return {
    sandbox,
    drops,
    triggers,
    logs,
    gmailCalls,
    checkins,
    setCheckin: (c) => {
      checkinCode = c;
    },
  };
}

export const sandboxFor = (google) =>
  vm.createContext({
    ...google.sandbox,
    Uint8Array,
    Float64Array,
    Int32Array,
    Math,
    JSON,
    Date,
    Object,
    Array,
    String,
    Number,
    Error,
    encodeURIComponent,
  });
export function runScript(script, google, fn) {
  const ctx = sandboxFor(google);
  vm.runInContext(script + `\n;${fn}();`, ctx);
}
