// Bank alerts: the Gmail script (run here with stand-ins for Google's
// services), the lock it uses, the email reader, and adding to the budget.
import { describe, it, expect } from 'vitest';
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
    {
      id: 'm1',
      at: Date.UTC(2026, 11, 2, 18, 0),
      from: 'Scotiabank <alerts@scotiabank.com>',
      subject: 'Purchase alert',
      body: 'A purchase of $12.34 was made at TIM HORTONS #123 on your Scotia Momentum Visa.',
    },
    {
      id: 'm2',
      at: Date.UTC(2026, 11, 2, 19, 0),
      from: 'American Express <AmericanExpress@welcome.aexp.com>',
      subject: 'Large Purchase Approved',
      html: true,
      body: '<p>A charge of <b>&#36;250.00</b> at <b>APPLE.COM/BILL</b> was approved.</p>',
    },
  ];
  const cfg = {
    server: 'https://example.supabase.co',
    appKey: 'anon-key',
    token: 'T'.repeat(43),
    publicKey: k.stored.alert_public_key,
    search: searchFor(['scotiabank', 'amex']),
  };
  const script = buildScript(cfg);

  it('locks each email so only the owner opens it, and drops it off with the token', () => {
    const g = fakeGoogle(msgs);
    runScript(script, g, 'setup');
    expect(g.triggers).toEqual([{ fn: 'checkAlerts', n: 5 }]);
    expect(g.drops).toHaveLength(2);
    expect(g.drops[0].body.token).toBe(cfg.token);
    expect(g.drops[0].opts.headers.apikey).toBe('anon-key');
    expect(g.gmailCalls[0]).toContain('from:(scotiabank.com OR');
    const opened = g.drops.map((d) => JSON.parse(C.openDrop(k.stored, k.dataKey, d.body.sealed)));
    expect(opened[0]).toMatchObject({ v: 1, id: 'm1', subject: 'Purchase alert' });
    expect(opened[1].body).toContain('$250.00 at APPLE.COM/BILL'); // html turned into text
    // the sealed text doesn't contain the email in the clear
    expect(g.drops[0].body.sealed).not.toContain('TIM');
    // a different key can't open it
    const other = C.createKeyring('x@example.com', 'another long password 2026');
    expect(() => C.openDrop(other.stored, other.dataKey, g.drops[0].body.sealed)).toThrow();
  });

  it("skips emails that fail Gmail's sender check (spoofed)", () => {
    const g = fakeGoogle([
      ...msgs,
      {
        id: 'm3',
        at: Date.now(),
        from: 'alerts@scotiabank.com',
        subject: 'Purchase alert',
        body: 'A purchase of $999.00 at FAKE',
        spoofed: true,
      },
    ]);
    runScript(script, g, 'checkAlerts');
    expect(g.drops).toHaveLength(2);
  });

  it('never sends the same email twice', () => {
    const g = fakeGoogle(msgs);
    const ctx = sandboxFor(g);
    vm.runInContext(script, ctx);
    vm.runInContext('checkAlerts(); checkAlerts();', ctx);
    expect(g.drops).toHaveLength(2);
  });

  it('checks in after every run, and reports what went wrong', () => {
    const g = fakeGoogle(msgs);
    runScript(script, g, 'checkAlerts');
    expect(g.checkins).toEqual([{ token: cfg.token, error: '' }]);
    const bad = fakeGoogle(msgs);
    bad.sandbox.Gmail.Users.Messages.list = () => {
      throw new Error('Gmail is down');
    };
    expect(() => runScript(script, bad, 'checkAlerts')).toThrow('Gmail is down');
    expect(bad.checkins).toEqual([{ token: cfg.token, error: 'Gmail is down' }]);
  });

  it('switches itself off when its key was replaced', () => {
    const g = fakeGoogle([]);
    runScript(script, g, 'setup');
    expect(g.triggers).toHaveLength(1);
    g.setCheckin(400);
    runScript(script, g, 'checkAlerts');
    expect(g.triggers).toHaveLength(0);
  });

  it('asks Google only for read-only mail access', () => {
    const m = JSON.parse(buildManifest('America/Edmonton'));
    expect(m.oauthScopes).toContain('https://www.googleapis.com/auth/gmail.readonly');
    expect(m.oauthScopes.some((s) => /mail\.google\.com|gmail\.modify|gmail\.send/.test(s))).toBe(false);
    expect(m.timeZone).toBe('America/Edmonton');
    expect(m.dependencies.enabledAdvancedServices).toEqual([
      { userSymbol: 'Gmail', serviceId: 'gmail', version: 'v1' },
    ]);
  });
});

describe('reading alert emails', () => {
  const at = new Date(2026, 11, 2, 14, 30).getTime();
  const p = (subject, body, from = 'alerts@scotiabank.com') => parseAlert({ id: 'x', at, from, subject, body });
  it('reads a purchase', () => {
    expect(p('Purchase alert', 'A purchase of $12.34 was made at TIM HORTONS #123 on your card.')).toMatchObject({
      amount: 12.34,
      moneyIn: false,
      desc: 'TIM HORTONS #123',
      date: '2026-12-02',
      source: 'Scotiabank',
    });
  });
  it('reads money in', () => {
    expect(p('Deposit alert', 'A deposit of $1,250.00 has been made to your account.')).toMatchObject({
      amount: 1250,
      moneyIn: true,
    });
    expect(
      p(
        'INTERAC e-Transfer: Alex sent you money',
        'Alex has sent you $40.00 and the money has been deposited.',
        'notify@payments.interac.ca',
      ),
    ).toMatchObject({ amount: 40, moneyIn: true });
  });
  it('reads a refund as money in', () => {
    expect(p('Refund', 'A refund of $19.99 from AMAZON.CA was credited to your account.')).toMatchObject({
      amount: 19.99,
      moneyIn: true,
    });
  });
  it('ignores emails that are not a transaction', () => {
    expect(p('Your eStatement is ready', 'Log in to view your statement. Balance $1,234.56')).toBeNull();
    expect(p('Your verification code', 'Your code is 123456')).toBeNull();
    expect(p('Hello', 'No money here')).toBeNull();
  });
});

class MemStore {
  constructor() {
    this.items = new Map();
    this.dataKey = new Uint8Array(32).fill(7);
  }
  async batch(puts = [], removes = []) {
    puts.forEach(({ id, value }) => this.items.set(id, structuredClone(value)));
    removes.forEach((id) => this.items.delete(id));
  }
  get(id) {
    const v = this.items.get(id);
    return v ? { id, ...v } : null;
  }
  all(kind) {
    const out = [];
    this.items.forEach((v, id) => {
      if (!kind || v.kind === kind) out.push({ id, ...v });
    });
    return out;
  }
}

describe('adding alerts to the budget', () => {
  it('adds once, files by rule, and skips a purchase already on a statement', async () => {
    const st = new MemStore();
    const b = new Backend(st);
    await b.ensureSetup();
    await b.store.batch([
      { id: 'rule1abcdefghijklmn', value: { kind: 'rule', kw: 'TIM HORTONS', cat: 'Eating out', rename: 'Tims' } },
      {
        id: 'stmt1abcdefghijklmn',
        value: {
          kind: 'tx',
          date: '2026-12-01',
          cat: 'Groceries',
          desc: 'Loblaws',
          amount: 52.3,
          account: '',
          notes: '',
          source: 'Import',
          bank: 'LOBLAWS',
          at: 1,
        },
      },
    ]);
    const items = [
      {
        mid: 'a',
        date: '2026-12-02',
        amount: 12.34,
        moneyIn: false,
        bank: 'TIM HORTONS #123',
        desc: 'TIM HORTONS #123',
        account: '',
      },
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

describe('Scotiabank InfoAlerts (same rules as BankAlerts.gs v3)', () => {
  const at = new Date(2026, 11, 2, 9, 15).getTime();
  const sc = (subject, body) =>
    parseAlert({
      id: 's',
      at,
      from: 'Scotiabank InfoAlerts <infoalerts@scotiabank.com>',
      subject,
      body: body + '\n\nPlease do not reply to this email. Scotiabank credit cards and Visa offers… unsubscribe',
    });
  it('credit card purchase: store between "at" and "on account"', () => {
    expect(
      sc(
        'Scotiabank InfoAlerts',
        'There was an authorization for $9.67 at UBER CANADA/UBERTRIP on account 4537*****1234.',
      ),
    ).toMatchObject({ amount: 9.67, moneyIn: false, desc: 'UBER CANADA/UBERTRIP', kind: 'Credit' });
  });
  it('Interac debit has no store name and goes to the bank account, not the Visa in the footer', () => {
    expect(
      sc('Scotiabank InfoAlerts', 'A purchase of $23.10 was made with your ScotiaCard debit card. From InfoAlerts.'),
    ).toMatchObject({ amount: 23.1, moneyIn: false, desc: '', bank: 'Interac debit', kind: 'Debit' });
  });
  it('e-Transfers in and out', () => {
    expect(
      sc(
        'Scotiabank InfoAlerts',
        'An Interac e-Transfer of $40.00 from ALEX SMITH has been deposited to your chequing account.',
      ),
    ).toMatchObject({ amount: 40, moneyIn: true, kind: 'Debit' });
    expect(
      sc('Scotiabank InfoAlerts', 'An Interac e-Transfer of $60.00 was sent to JORDAN from your chequing account.'),
    ).toMatchObject({ amount: 60, moneyIn: false });
  });
  it('deposits and refunds are money in', () => {
    expect(sc('Scotiabank InfoAlerts', 'A deposit of $1,250.00 was made to your chequing account.')).toMatchObject({
      amount: 1250,
      moneyIn: true,
      bank: 'Deposit',
    });
    expect(
      sc('Scotiabank InfoAlerts', 'A refund of $15.00 from AMAZON.CA was credited to your account 4537*****1234.'),
    ).toMatchObject({ amount: 15, moneyIn: true });
  });
  it('skips low-balance warnings and never uses InfoAlerts as a store', () => {
    expect(
      sc(
        'Scotiabank InfoAlerts',
        'Your balance has fallen below $100.00. Add funds to prevent incurring applicable fees.',
      ),
    ).toBeNull();
    expect(sc('Scotiabank InfoAlerts', 'Your statement is ready. Sign in to view.')).toBeNull();
    // the e-Statement notice: "Minimum payment due" is what's owed, not a purchase
    expect(
      sc(
        'Your Scotiabank e-Statement is ready',
        'A new e-Statement has been issued for your Scotia Momentum Visa account. To view your e-Statement, sign in to Scotia OnLine or the Scotiabank mobile banking app.\n\nMinimum payment due: $45.00\nPayment due date: January 12, 2027',
      ),
    ).toBeNull();
    expect(
      sc('Scotiabank', 'A new e-Statement has been issued for your account.\nMinimum payment due: $45.00'),
    ).toBeNull();
    expect(
      sc(
        'Scotiabank InfoAlerts',
        'A withdrawal of $80.00 was made from your chequing account at ABM. Sent from InfoAlerts.',
      ).desc,
    ).not.toMatch(/info/i);
  });
  it('picks the matching account', async () => {
    const { alertAccount } = await import('../src/budget/backend.js');
    const accts = ['Scotia Chequing', 'Scotia Visa', 'Amex', 'Savings'];
    expect(alertAccount('Credit', 'Scotiabank', accts)).toBe('Scotia Visa');
    expect(alertAccount('Debit', 'Scotiabank', accts)).toBe('Scotia Chequing');
    expect(alertAccount('Credit', 'Amex', ['Chequing', 'Amex', 'Visa'])).toBe('Amex');
    expect(alertAccount(undefined, 'Scotiabank', accts)).toBe('');
  });
});

describe('other banks', () => {
  it('a typed-in sender joins the Gmail search; junk is dropped', async () => {
    const { cleanDomains } = await import('../src/alerts/script.js');
    expect(cleanDomains('Alerts@MyBank.ca, www.otherbank.com; not a domain, x@@')).toEqual([
      'mybank.ca',
      'otherbank.com',
    ]);
    expect(searchFor(['td'], ['mybank.ca'])).toBe('from:(td.com OR tdbank.com OR notifications.td.com OR mybank.ca)');
  });
  it('unknown-bank alerts are read by the general reader', () => {
    const p = (subject, body) => parseAlert({ id: 'o', at: Date.now(), from: 'alerts@mybank.ca', subject, body });
    expect(p('Transaction alert', 'Your card was charged $45.20 at SHOPPERS DRUG MART on Dec 2.')).toMatchObject({
      amount: 45.2,
      moneyIn: false,
      desc: 'SHOPPERS DRUG MART',
    });
    expect(p('Direct deposit', 'A direct deposit of $2,100.00 was received in your account.')).toMatchObject({
      amount: 2100,
      moneyIn: true,
    });
  });
  it('keeps unreadable emails that have an amount, not newsletters', async () => {
    const { worthKeeping } = await import('../src/alerts/parse.js');
    expect(worthKeeping({ subject: 'Account activity', body: 'Activity of $45.00 on your account ending 1234.' })).toBe(
      true,
    );
    expect(worthKeeping({ subject: 'Your eStatement is ready', body: 'Balance $1,234.56' })).toBe(true);
    expect(worthKeeping({ subject: 'Hello', body: 'No money here' })).toBe(false);
  });
});
