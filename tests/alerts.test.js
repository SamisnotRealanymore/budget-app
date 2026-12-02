// Bank alerts: the Gmail script (run here with stand-ins for Google's
// services), the lock it uses, the email reader, and adding to the budget.
import { describe, it, expect, beforeAll } from 'vitest';
import vm from 'node:vm';
import * as C from '../src/crypto.js';
import { buildScript, buildManifest, searchFor } from '../src/alerts/script.js';
import { parseAlert } from '../src/alerts/parse.js';
import { Backend } from '../src/budget/backend.js';

await C.ready();

import { fakeGoogle, runScript, sandboxFor } from './fake-google.js';

describe('the Gmail script', () => {
  const k = C.createKeyring('me@example.com', 'my budget is private 2026');
  const msgs = [
    { id: 'm1', at: Date.UTC(2026, 11, 2, 18, 0), from: 'Scotiabank <alerts@scotiabank.com>', subject: 'Purchase alert', body: 'A purchase of $12.34 was made at TIM HORTONS #123 on your Scotia Momentum Visa.' },
    { id: 'm2', at: Date.UTC(2026, 11, 2, 19, 0), from: 'American Express <AmericanExpress@welcome.aexp.com>', subject: 'Large Purchase Approved', html: true, body: '<p>A charge of <b>&#36;250.00</b> at <b>APPLE.COM/BILL</b> was approved.</p>' },
  ];
  const cfg = { server: 'https://example.supabase.co', appKey: 'anon-key', token: 'T'.repeat(43), publicKey: k.stored.alert_public_key, search: searchFor(['scotiabank', 'amex']) };
  const script = buildScript(cfg);

  it('locks each email so only the owner opens it, and drops it off with the token', () => {
    const g = fakeGoogle(msgs);
    runScript(script, g, 'setup');
    expect(g.triggers).toEqual([{ fn: 'checkAlerts', n: 5 }]);
    expect(g.drops).toHaveLength(2);
    expect(g.drops[0].body.token).toBe(cfg.token);
    expect(g.drops[0].opts.headers.apikey).toBe('anon-key');
    expect(g.gmailCalls[0]).toContain(encodeURIComponent('from:(scotiabank.com OR'));
    const opened = g.drops.map((d) => JSON.parse(C.openDrop(k.stored, k.dataKey, d.body.sealed)));
    expect(opened[0]).toMatchObject({ v: 1, id: 'm1', subject: 'Purchase alert' });
    expect(opened[1].body).toContain('$250.00 at APPLE.COM/BILL');   // html turned into text
    // the sealed text doesn't contain the email in the clear
    expect(g.drops[0].body.sealed).not.toContain('TIM');
    // a different key can't open it
    const other = C.createKeyring('x@example.com', 'another long password 2026');
    expect(() => C.openDrop(other.stored, other.dataKey, g.drops[0].body.sealed)).toThrow();
  });

  it('never sends the same email twice', () => {
    const g = fakeGoogle(msgs);
    const ctx = sandboxFor(g);
    vm.runInContext(script, ctx);
    vm.runInContext('checkAlerts(); checkAlerts();', ctx);
    expect(g.drops).toHaveLength(2);
  });

  it('asks Google only for read-only mail access', () => {
    const m = JSON.parse(buildManifest('America/Edmonton'));
    expect(m.oauthScopes).toContain('https://www.googleapis.com/auth/gmail.readonly');
    expect(m.oauthScopes.some((s) => /mail\.google\.com|gmail\.modify|gmail\.send/.test(s))).toBe(false);
    expect(m.timeZone).toBe('America/Edmonton');
  });
});

describe('reading alert emails', () => {
  const at = new Date(2026, 11, 2, 14, 30).getTime();
  const p = (subject, body, from = 'alerts@scotiabank.com') => parseAlert({ id: 'x', at, from, subject, body });
  it('reads a purchase', () => {
    expect(p('Purchase alert', 'A purchase of $12.34 was made at TIM HORTONS #123 on your card.')).toMatchObject({ amount: 12.34, moneyIn: false, desc: 'TIM HORTONS #123', date: '2026-12-02', source: 'Scotiabank' });
  });
  it('reads money in', () => {
    expect(p('Deposit alert', 'A deposit of $1,250.00 has been made to your account.')).toMatchObject({ amount: 1250, moneyIn: true });
    expect(p('INTERAC e-Transfer: Alex sent you money', 'Alex has sent you $40.00 and the money has been deposited.', 'notify@payments.interac.ca')).toMatchObject({ amount: 40, moneyIn: true });
  });
  it('reads a refund as money in', () => {
    expect(p('Refund', 'A refund of $19.99 from AMAZON.CA was credited to your account.')).toMatchObject({ amount: 19.99, moneyIn: true });
  });
  it('ignores emails that are not a transaction', () => {
    expect(p('Your eStatement is ready', 'Log in to view your statement. Balance $1,234.56')).toBeNull();
    expect(p('Your verification code', 'Your code is 123456')).toBeNull();
    expect(p('Hello', 'No money here')).toBeNull();
  });
});

class MemStore {
  constructor() { this.items = new Map(); this.dataKey = new Uint8Array(32).fill(7); }
  async batch(puts = [], removes = []) { puts.forEach(({ id, value }) => this.items.set(id, structuredClone(value))); removes.forEach((id) => this.items.delete(id)); }
  get(id) { const v = this.items.get(id); return v ? { id, ...v } : null; }
  all(kind) { const out = []; this.items.forEach((v, id) => { if (!kind || v.kind === kind) out.push({ id, ...v }); }); return out; }
}

describe('adding alerts to the budget', () => {
  it('adds once, files by rule, and skips a purchase already on a statement', async () => {
    const st = new MemStore(); const b = new Backend(st);
    await b.ensureSetup();
    await b.store.batch([{ id: 'rule1abcdefghijklmn', value: { kind: 'rule', kw: 'TIM HORTONS', cat: 'Eating out', rename: 'Tims' } },
      { id: 'stmt1abcdefghijklmn', value: { kind: 'tx', date: '2026-12-01', cat: 'Groceries', desc: 'Loblaws', amount: 52.3, account: '', notes: '', source: 'Import', bank: 'LOBLAWS', at: 1 } }]);
    const items = [
      { mid: 'a', date: '2026-12-02', amount: 12.34, moneyIn: false, bank: 'TIM HORTONS #123', desc: 'TIM HORTONS #123', account: '' },
      { mid: 'b', date: '2026-12-02', amount: 52.3, moneyIn: false, bank: 'LOBLAWS', desc: 'LOBLAWS', account: '' },
      { mid: 'c', date: '2026-12-02', amount: 40, moneyIn: true, bank: 'Alex', desc: 'Alex', account: '' },
    ];
    expect(await b.addAlerts(items)).toEqual({ added: 2, known: 0, matched: 1 });
    const tx = b.txs().filter((t) => t.source === 'Alert');
    expect(tx.find((t) => t.desc === 'Tims')).toMatchObject({ cat: 'Eating out', amount: 12.34 });
    expect(tx.find((t) => t.desc === 'Alex')).toMatchObject({ cat: '', notes: 'Money in', amount: 40 });
    expect(await b.addAlerts(items)).toEqual({ added: 0, known: 2, matched: 1 });
  });
});
