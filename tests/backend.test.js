// The on-device budget logic (what the Google Sheet's script used to do).
import { describe, it, expect, beforeAll } from 'vitest';
import * as C from '../src/crypto.js';
import { Backend, matchRule, cleanName, isCardPayment } from '../src/budget/backend.js';

// A Store stand-in: same methods the backend uses, kept in memory.
class MemStore {
  constructor() {
    this.items = new Map();
    this.dataKey = new Uint8Array(32).fill(7);
    this.status = 'idle';
    this.clashes = [];
  }
  async batch(puts = [], removes = []) {
    puts.forEach(({ id, value }) => this.items.set(id, structuredClone(value)));
    removes.forEach((id) => this.items.delete(id));
  }
  reportClash(value, clashes) {
    this.clashes.push(...clashes);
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

beforeAll(() => C.ready());

async function fresh() {
  const b = new Backend(new MemStore());
  await b.ensureSetup();
  return b;
}
const add = (b, tx) => b.applyChanges([{ ref: null, tx: { source: 'Manual', ...tx } }]);
const txOf = (b, desc) => b.getAll().tx.find((r) => r[3] === desc);

describe('setup', () => {
  it('gives a new account starter categories, accounts and settings, once', async () => {
    const b = await fresh();
    const d = b.getAll();
    expect(d.cats.find((c) => c.name === 'Groceries')).toMatchObject({ kind: 'expense', group: 'Essentials' });
    expect(d.cats.at(-1)).toEqual({ name: 'Transfer', kind: 'transfer' });
    expect(d.accounts).toContain('Chequing');
    expect(d.window[0]).toBe(d.today.slice(0, 7));
    const n = b.store.items.size;
    expect(await b.ensureSetup()).toBe(false);
    expect(b.store.items.size).toBe(n);
  });
  it('does not add starter categories when data already exists', async () => {
    const s = new MemStore();
    await s.batch([
      { id: 'x'.repeat(22), value: { kind: 'cat', name: 'Mine', type: 'expense', group: 'G', order: 1 } },
    ]);
    const b = new Backend(s);
    await b.ensureSetup();
    expect(b.getAll().cats.map((c) => c.name)).toEqual(['Mine', 'Transfer']);
  });
  it('still adds starter categories to an older account with only transactions', async () => {
    const s = new MemStore();
    await s.batch([{ id: 'y'.repeat(22), value: { kind: 'tx', date: '2026-12-01', desc: 'Coffee', amount: 4.25 } }]);
    const b = new Backend(s);
    await b.ensureSetup();
    const d = b.getAll();
    expect(d.cats.length).toBeGreaterThan(5);
    expect(d.tx[0].slice(1, 5)).toEqual(['2026-12-01', '', 'Coffee', 4.25]);
  });
  it('settings and budget ids are derived from the key, not readable', async () => {
    const b = await fresh();
    const ids = [...b.store.items.keys()];
    expect(ids.every((id) => /^[A-Za-z0-9_-]{16,40}$/.test(id))).toBe(true);
    expect(ids.some((id) => /settings|budget/i.test(id))).toBe(false);
  });
});

describe('transactions', () => {
  it('adds, edits and deletes to the trash, then restores', async () => {
    const b = await fresh();
    await add(b, { date: '2026-12-01', cat: 'Groceries', desc: 'Loblaws', amount: 52.3, account: 'Chequing' });
    const r = txOf(b, 'Loblaws');
    expect(r.slice(1, 6)).toEqual(['2026-12-01', 'Groceries', 'Loblaws', 52.3, 'Chequing']);
    await b.applyChanges([
      {
        ref: { row: r[0] },
        tx: { date: '2026-12-01', cat: 'Eating out', desc: 'Loblaws deli', amount: 12, account: 'Chequing' },
      },
    ]);
    expect(b.getAll().tx).toHaveLength(1);
    expect(txOf(b, 'Loblaws deli')[2]).toBe('Eating out');
    const r2 = txOf(b, 'Loblaws deli');
    await b.applyChanges([{ ref: { row: r2[0] }, tx: null, tid: 'tabc' }]);
    const d = b.getAll();
    expect(d.tx).toHaveLength(0);
    expect(d.trash[0][0]).toBe('tabc');
    expect(d.trash[0][4]).toBe('Loblaws deli');
    expect(await b.restoreFromTrash(['tabc'])).toBe(1);
    expect(b.getAll().tx).toHaveLength(1);
    expect(b.getAll().trash).toHaveLength(0);
  });
  it('finds a transaction by its details when it has no id yet', async () => {
    const b = await fresh();
    await add(b, { date: '2026-12-02', cat: '', desc: 'A', amount: 5, account: 'Chequing', bank: 'X' });
    await add(b, { date: '2026-12-02', cat: '', desc: 'B', amount: 5, account: 'Chequing', bank: 'Y' });
    await b.applyChanges([
      {
        ref: { row: 0, date: '2026-12-02', amount: 5, account: 'Chequing', bank: 'Y', desc: 'B' },
        tx: { date: '2026-12-02', cat: 'Gifts', desc: 'B', amount: 5, account: 'Chequing', bank: 'Y' },
      },
    ]);
    expect(txOf(b, 'B')[2]).toBe('Gifts');
    expect(txOf(b, 'A')[2]).toBe('');
  });
  it('refuses a change to a transaction that no longer exists', async () => {
    const b = await fresh();
    await expect(
      b.applyChanges([{ ref: { row: 0, date: '2026-01-01', amount: 1, account: '' }, tx: null }]),
    ).rejects.toThrow(/NOT_FOUND/);
  });
  it('learns a rule and files matching rows with it', async () => {
    const b = await fresh();
    await add(b, {
      date: '2026-12-03',
      cat: 'Eating out',
      desc: 'Tims',
      amount: 3,
      account: 'Chequing',
      bank: 'TIM HORTONS #123',
    });
    await b.applyChanges([], { kw: 'tim hortons', cat: 'Eating out', rename: 'Tims' });
    await b.applyChanges([], { kw: 'TIM HORTONS', cat: 'Groceries' }); // duplicate keyword ignored
    expect(b.getAll().rules).toHaveLength(1);
    await add(b, {
      date: '2026-12-04',
      cat: '',
      desc: 'Tim Hortons',
      amount: 2.5,
      account: 'Chequing',
      bank: 'TIM  HORTONS* 456',
      notes: '',
    });
    expect(await b.reapplyRulesApp()).toBe(1);
    expect(b.getAll().tx.filter((r) => r[2] === 'Eating out')).toHaveLength(2);
  });
});

describe('budgets and categories', () => {
  it('saves a month budget and default budgets', async () => {
    const b = await fresh();
    await b.saveBudgetApp('2026-12', { Groceries: 400, Rent: 1200.555 });
    await b.saveBudgetApp('2026-12', { Groceries: 450 });
    await b.setDefaultBudgets({ Groceries: 380 });
    const d = b.getAll();
    expect(d.budgets['2026-12']).toEqual({ Groceries: 450, Rent: 1200.56 });
    expect(d.defaults.Groceries).toBe(380);
  });
  it('renames a category everywhere', async () => {
    const b = await fresh();
    await add(b, { date: '2026-12-01', cat: 'Groceries', desc: 'Food', amount: 10, account: '' });
    await b.applyChanges([], { kw: 'NOFRILLS', cat: 'Groceries' });
    await b.saveBudgetApp('2026-12', { Groceries: 300 });
    await b.renameCategory('Groceries', 'Food');
    const d = b.getAll();
    expect(d.cats.some((c) => c.name === 'Groceries')).toBe(false);
    expect(txOf(b, 'Food')[2]).toBe('Food');
    expect(d.rules[0].cat).toBe('Food');
    expect(d.budgets['2026-12']).toEqual({ Food: 300 });
    await expect(b.renameCategory('Food', 'Rent')).rejects.toThrow(/already exists/);
    await expect(b.renameCategory('Transfer', 'X')).rejects.toThrow(/built in/);
  });
  it('adds, regroups, merges and deletes categories', async () => {
    const b = await fresh();
    await b.addCategory('Studio gear', 'expense', 'Creative');
    await expect(b.addCategory('studio gear '.trim(), 'expense', 'x')).rejects.toThrow(/already exists/);
    await b.setCategoryGroup('Studio gear', 'Hobbies');
    expect(b.getAll().cats.find((c) => c.name === 'Studio gear').group).toBe('Hobbies');
    expect(await b.renameGroup('Hobbies', 'Fun')).toBe(1);
    await add(b, { date: '2026-12-01', cat: 'Studio gear', desc: 'Cable', amount: 9, account: '' });
    expect(await b.mergeCategory('Studio gear', 'Shopping')).toBe(1);
    expect(txOf(b, 'Cable')[2]).toBe('Shopping');
    await b.applyChanges([], { kw: 'BESTBUY', cat: 'Shopping' });
    await b.deleteCategory('Shopping');
    const d = b.getAll();
    expect(txOf(b, 'Cable')[2]).toBe('');
    expect(d.rules).toHaveLength(0);
    expect(d.cats.some((c) => c.name === 'Shopping')).toBe(false);
  });
  it('keeps goals and their savings category together', async () => {
    const b = await fresh();
    await b.saveGoal(null, { name: 'Trip', target: 2000, monthly: 150, due: '2027-06-01', start: 100 });
    let d = b.getAll();
    expect(d.cats.find((c) => c.name === 'Trip').kind).toBe('savings');
    expect(d.goals.find((g) => g.name === 'Trip')).toMatchObject({
      target: 2000,
      monthly: 150,
      due: '2027-06',
      start: 100,
    });
    await b.saveGoal('Trip', { name: 'Japan trip', target: 2500, monthly: 150, due: '', start: 100 });
    d = b.getAll();
    expect(d.goals.filter((g) => /trip/i.test(g.name)).map((g) => g.name)).toEqual(['Japan trip']);
    expect(d.cats.some((c) => c.name === 'Trip')).toBe(false);
    await b.deleteGoal('Japan trip');
    d = b.getAll();
    expect(d.goals.some((g) => g.name === 'Japan trip')).toBe(false);
    expect(d.cats.some((c) => c.name === 'Japan trip')).toBe(false);
  });
});

describe('statement import (never counted twice)', () => {
  it('skips rows already imported and matches bank alerts', async () => {
    const b = await fresh();
    await b.applyChanges([], { kw: 'LOBLAWS', cat: 'Groceries', rename: 'Loblaws' });
    // a bank alert already logged this purchase two days earlier, with no store name
    await add(b, {
      date: '2026-11-03',
      cat: '',
      desc: 'Debit purchase',
      amount: 40,
      account: 'Chequing',
      source: 'Alert',
      bank: '',
    });
    const rows = [
      { date: '2026-11-05', desc: 'LOBLAWS #1234 TORONTO', amount: 40 },
      { date: '2026-11-06', desc: 'NETFLIX.COM', amount: 16.99 },
      { date: '2026-11-07', desc: 'MB-CREDIT CARD/LOC PAY.', amount: 300 },
      { date: '2026-11-08', desc: 'E-TRANSFER FROM SAM', amount: -50 },
    ];
    let r = await b.importTransactions({ account: 'Chequing', rows });
    expect(r).toEqual({ added: 3, dupes: 1, uncat: 2 });
    const d = b.getAll();
    const alert = d.tx.find((t) => t[7] === 'Alert ✓');
    expect(alert.slice(2, 5)).toEqual(['Groceries', 'Loblaws', 40]);
    expect(d.tx.find((t) => t[8] === 'MB-CREDIT CARD/LOC PAY.').slice(2, 7)).toEqual([
      'Transfer',
      'Mb-Credit Card/Loc Pay.',
      300,
      'Chequing',
      'Card payment',
    ]);
    expect(d.tx.find((t) => t[8] === 'E-TRANSFER FROM SAM')[6]).toBe('Money in');
    // the same statement again adds nothing
    r = await b.importTransactions({ account: 'Chequing', rows: rows.slice(1) });
    expect(r).toEqual({ added: 0, dupes: 3, uncat: 0 });
  });
  it('treats something typed in by hand as already logged', async () => {
    const b = await fresh();
    await add(b, { date: '2026-11-01', cat: 'Groceries', desc: 'Loblaws', amount: 52.3, account: 'Chequing' });
    const r = await b.importTransactions({
      account: 'Chequing',
      rows: [{ date: '2026-11-02', desc: 'LOBLAWS #1', amount: 52.3 }],
    });
    expect(r).toEqual({ added: 0, dupes: 1, uncat: 0 });
    expect(txOf(b, 'Loblaws').slice(2, 9)).toEqual([
      'Groceries',
      'Loblaws',
      52.3,
      'Chequing',
      '',
      'Manual',
      'LOBLAWS #1',
    ]);
    expect(
      (
        await b.importTransactions({
          account: 'Chequing',
          rows: [{ date: '2026-11-02', desc: 'LOBLAWS #1', amount: 52.3 }],
        })
      ).added,
    ).toBe(0);
  });
  it('helpers behave like the Sheet', () => {
    expect(matchRule('UBER* EATS TORONTO', [{ kw: 'UBER EATS', cat: 'Eating out' }])?.cat).toBe('Eating out');
    expect(cleanName('LOBLAWS #1234 TORONTO')).toBe('Loblaws');
    expect(isCardPayment('PAYMENT - THANK YOU')).toBe(true);
    expect(isCardPayment('Tim Hortons')).toBe(false);
  });
});

describe('settings', () => {
  it('saves theme, accounts and budget start; renaming an account updates its transactions', async () => {
    const b = await fresh();
    await add(b, { date: '2026-12-01', cat: 'Groceries', desc: 'Food', amount: 10, account: 'Chequing' });
    await b.saveSettings({
      prefs: { theme: 'forest', mode: 'dark' },
      budgetStart: '2026-01',
      accounts: ['Chequing', ' Visa ', ''],
      junk: 1,
    });
    let d = b.getAll();
    expect(d.prefs).toMatchObject({ theme: 'forest', mode: 'dark', currency: 'CAD', lockMin: 15 });
    expect(d.budgetStart).toBe('2026-01');
    expect(d.accounts).toEqual(['Chequing', 'Visa']);
    expect(b.settings().junk).toBeUndefined();
    await b.renameAccount('Chequing', 'Main chequing');
    d = b.getAll();
    expect(d.accounts).toEqual(['Main chequing', 'Visa']);
    expect(txOf(b, 'Food')[5]).toBe('Main chequing');
    await expect(b.renameAccount('Visa', 'Main chequing')).rejects.toThrow(/already/);
  });
});

describe('call()', () => {
  it('only runs known actions', async () => {
    const b = await fresh();
    await expect(b.call('constructor', [])).rejects.toThrow(/Unknown action/);
    expect((await b.call('getAll', [])).cats.length).toBeGreaterThan(5);
  });
});

describe('dates use the device clock, not UTC', () => {
  it('a late evening in Canada is still that day, even though UTC is already tomorrow', async () => {
    const { execFileSync } = await import('node:child_process');
    const code = `import('./src/budget/dates.js').then(({ localDay, localStamp }) => {
      const evening = new Date('2026-12-02T05:30:00Z');   // 11:30 PM on Dec 1 in Saskatchewan (UTC-6 all year)
      console.log(JSON.stringify([localDay(evening), localStamp(evening), localDay(new Date(2026, 0, 5))]));
    })`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      env: { ...process.env, TZ: 'America/Regina' },
    }).toString();
    expect(JSON.parse(out)).toEqual(['2026-12-01', '2026-12-01T23:30', '2026-01-05']);
  });
});

describe('your own sections', () => {
  it('has no school section unless you make one; any category can be kept on the side', async () => {
    const b = await fresh();
    expect(b.getAll().cats.some((c) => /school|tuition/i.test(c.name + (c.group || '')))).toBe(false);
    expect(b.getAll().cats.find((c) => c.name === 'Gifts').side).toBe(false);
    await b.setCategorySide('Gifts', true);
    expect(b.getAll().cats.find((c) => c.name === 'Gifts')).toMatchObject({ side: true, group: 'Other' });
    await b.setCategorySide('Gifts', false);
    expect(b.getAll().cats.find((c) => c.name === 'Gifts').side).toBe(false);
  });
  it('keeps a picked icon through renaming and moving, and goes back to automatic', async () => {
    const b = await fresh();
    const cat = (name) => b.getAll().cats.find((c) => c.name === name);
    await b.addCategory('Studio gear', 'expense', 'Creative', 'mic');
    await b.setCategoryIcon('Gifts', 'star');
    await b.setCategoryIcon('Emergency fund', 'umbrella'); // savings goals too
    await b.renameCategory('Studio gear', 'Recording');
    await b.setCategoryGroup('Recording', 'Hobbies');
    expect(cat('Recording')).toMatchObject({ icon: 'mic', group: 'Hobbies' });
    expect(cat('Gifts').icon).toBe('star');
    expect(cat('Emergency fund').icon).toBe('umbrella');
    await b.setCategoryIcon('Gifts', '');
    expect(cat('Gifts').icon).toBe('');
    await expect(b.setCategoryIcon('Gifts', '<img>')).rejects.toThrow(/Unknown icon/);
    await expect(b.setCategoryIcon('Transfer', 'star')).rejects.toThrow(/Couldn't find/);
  });
  it('keeps old tuition categories on the side until you change it', async () => {
    const b = await fresh();
    await b.addCategory('Tuition', 'expense', 'School');
    expect(b.getAll().cats.find((c) => c.name === 'Tuition').side).toBe(true);
    await b.setCategorySide('Tuition', false);
    expect(b.getAll().cats.find((c) => c.name === 'Tuition').side).toBe(false);
  });
  it('removing a group moves its categories into another one', async () => {
    const b = await fresh();
    await b.renameGroup('Other', 'Non-essentials');
    const d = b.getAll();
    expect(d.cats.filter((c) => c.group === 'Other')).toHaveLength(0);
    expect(d.cats.find((c) => c.name === 'Gifts').group).toBe('Non-essentials');
  });
});

describe('debts', () => {
  it('a new debt gets its own budget category, budgeted at the minimum', async () => {
    const b = await fresh();
    await b.saveDebt(null, { name: 'Student loan', balance: 12000, rate: 6.5, min: 140, due: 15, cat: '+' });
    const d = b.getAll();
    expect(d.debts).toHaveLength(1);
    expect(d.debts[0]).toMatchObject({
      name: 'Student loan',
      balance: 12000,
      rate: 6.5,
      min: 140,
      due: 15,
      cat: 'Student loan',
    });
    expect(d.cats.find((c) => c.name === 'Student loan')).toMatchObject({ kind: 'expense', group: 'Debt' });
    expect(d.defaults['Student loan']).toBe(140);
  });
  it('linking to a category you already budget for does not add a second one', async () => {
    const b = await fresh();
    await b.addCategory('Amex payment', 'expense', 'Debt Management');
    await b.setDefaultBudgets?.({ 'Amex payment': 300 });
    const before = b.getAll().cats.length;
    await b.saveDebt(null, { name: 'Amex', balance: 2400, rate: 20.99, min: 60, due: 3, cat: 'Amex payment' });
    const d = b.getAll();
    expect(d.cats.length).toBe(before);
    expect(d.debts[0].cat).toBe('Amex payment');
    // renaming the category keeps the link
    await b.renameCategory('Amex payment', 'Amex');
    expect(b.getAll().debts[0].cat).toBe('Amex');
    await b.deleteDebt(b.getAll().debts[0].row);
    expect(b.getAll().debts).toHaveLength(0);
    expect(b.getAll().cats.some((c) => c.name === 'Amex')).toBe(true);
  });
  it('refuses nonsense', async () => {
    const b = await fresh();
    await expect(b.saveDebt(null, { name: ' ', balance: 1 })).rejects.toThrow(/name/);
    await expect(b.saveDebt(null, { name: 'X', cat: 'Paycheque' })).rejects.toThrow(/spending category/);
  });
});

describe('first-time setup', () => {
  it('keeps what you picked, drops starters you did not, and remembers it is done', async () => {
    const b = await fresh();
    expect(b.getAll().setupDone).toBe(false);
    await b.applySetup({
      cats: [
        { name: 'Groceries', group: 'Essentials', def: 400, fixed: false },
        { name: 'Rent', group: 'Essentials', def: 900, fixed: true },
        { name: 'Tuition', group: 'School', side: true, fixed: true },
        { name: 'Gym', group: 'Non-essentials', def: 40 },
      ],
      income: ['Paycheque'],
    });
    const d = b.getAll();
    expect(d.setupDone).toBe(true);
    const exp = d.cats
      .filter((c) => c.kind === 'expense')
      .map((c) => c.name)
      .sort();
    expect(exp).toEqual(['Groceries', 'Gym', 'Rent', 'Tuition']);
    expect(d.cats.find((c) => c.name === 'Rent')).toMatchObject({ fixed: true, side: false });
    expect(d.cats.find((c) => c.name === 'Tuition')).toMatchObject({ side: true, group: 'School' });
    expect(d.defaults).toMatchObject({ Groceries: 400, Rent: 900, Gym: 40 });
    expect(d.cats.filter((c) => c.kind === 'income').map((c) => c.name)).toEqual(['Paycheque']);
  });
  it('never removes a category that already has transactions', async () => {
    const b = await fresh();
    await add(b, { date: '2026-12-01', cat: 'Gifts', desc: 'Flowers', amount: 20, account: 'Chequing' });
    await b.applySetup({ cats: [{ name: 'Groceries', group: 'Essentials' }] });
    expect(b.getAll().cats.some((c) => c.name === 'Gifts')).toBe(true);
  });
  it('skipping keeps the starter set', async () => {
    const b = await fresh();
    const n = b.getAll().cats.length;
    await b.applySetup(null);
    expect(b.getAll()).toMatchObject({ setupDone: true });
    expect(b.getAll().cats.length).toBe(n);
  });
});

describe('fixed bills by default', () => {
  it('starts with Housing and Bills groups, and the usual bills already fixed', async () => {
    const d = (await fresh()).getAll();
    const by = (n) => d.cats.find((c) => c.name === n);
    expect(by('Rent')).toMatchObject({ group: 'Housing', fixed: true });
    expect(by('Utilities')).toMatchObject({ group: 'Bills', fixed: true });
    expect(by('Phone & internet')).toMatchObject({ group: 'Bills', fixed: true });
    expect(by('Subscriptions').fixed).toBe(true);
    expect(by('Groceries').fixed).toBe(false);
    expect(by('Eating out').fixed).toBe(false);
  });
});

describe('stop using a category', () => {
  it('keeps old transactions, rules and past budgets; drops it from this month on', async () => {
    const b = await fresh();
    await b.addCategory('Nicotine', 'expense', 'Non-essentials');
    await add(b, { date: '2025-03-04', cat: 'Nicotine', desc: 'Vape shop', amount: 30, account: 'Chequing' });
    const ym = b.getAll().today.slice(0, 7);
    await b.saveBudgetApp?.('2025-03', { Nicotine: 60 });
    await b.saveBudgetApp?.(ym, { Nicotine: 60 });
    await b.archiveCategory('Nicotine', true);
    const d = b.getAll();
    expect(d.cats.find((c) => c.name === 'Nicotine').archived).toBe(ym);
    expect(txOf(b, 'Vape shop')[2]).toBe('Nicotine');
    expect(d.budgets['2025-03']?.Nicotine).toBe(60);
    expect(d.budgets[ym]?.Nicotine).toBeUndefined();
    await b.archiveCategory('Nicotine', false);
    expect(b.getAll().cats.find((c) => c.name === 'Nicotine').archived).toBe('');
  });
});

describe('amounts', () => {
  const lunch = { date: '2026-12-01', cat: '', desc: 'Lunch', account: 'Chequing' };
  it.each([NaN, Infinity, 0, 0.001, 'abc', undefined, 1e12])('refuses %s, and saves nothing', async (amount) => {
    const b = await fresh();
    await expect((async () => add(b, { ...lunch, amount }))()).rejects.toThrow(/amount/);
    expect(b.getAll().tx).toHaveLength(0);
  });
  it('keeps whole cents', async () => {
    const b = await fresh();
    await add(b, { ...lunch, amount: 1.005 });
    expect(txOf(b, 'Lunch')[4]).toBe(1.01);
  });
  it('refuses a transaction without a date', async () => {
    const b = await fresh();
    await expect((async () => add(b, { ...lunch, amount: 5, date: '' }))()).rejects.toThrow(/date/);
  });
});

describe('an edit that started before another device changed the same transaction', () => {
  async function editedElsewhere(mine) {
    const b = await fresh();
    const before = {
      date: '2026-12-01',
      cat: '',
      desc: 'Lunch',
      amount: 12,
      account: 'Chequing',
      notes: '',
      source: 'Manual',
    };
    await add(b, before);
    const row = txOf(b, 'Lunch')[0];
    await b.store.batch([{ id: row, value: { ...b.store.items.get(row), account: 'Savings', amount: 15 } }]);
    await b.applyChanges([{ ref: { row, ...before }, tx: { ...before, ...mine } }]);
    return { saved: b.store.get(row), clashes: b.store.clashes };
  }
  it('changes only what was edited here', async () => {
    const { saved, clashes } = await editedElsewhere({ desc: 'Lunch with a friend' });
    expect(saved).toMatchObject({ desc: 'Lunch with a friend', account: 'Savings', amount: 15 });
    expect(clashes).toHaveLength(0);
  });
  it('reports it when both changed the same thing', async () => {
    const { saved, clashes } = await editedElsewhere({ amount: 20 });
    expect(saved).toMatchObject({ amount: 20, account: 'Savings' });
    expect(clashes).toEqual([{ field: 'amount', kept: 20, other: 15 }]);
  });
});
