// The made-up budget for people who look around without an account.
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import * as C from '../src/crypto.js';
import { openSample } from '../src/trial/index.js';

beforeAll(() => C.ready());
afterEach(() => vi.useRealTimers());

describe('the sample budget', () => {
  // the first and last days of a month, a leap day and the turn of the year
  it.each(['2026-12-24', '2027-01-01', '2028-02-29', '2027-03-31'])('is complete and up to date on %s', async (day) => {
    vi.useFakeTimers({ now: new Date(day + 'T12:00:00'), toFake: ['Date'] });
    const { backend } = await openSample();
    const d = backend.getAll();
    expect(d.setupDone).toBe(true);
    const names = new Set(d.cats.map((c) => c.name));
    const dates = d.tx.map((t) => t[1]);
    expect(dates.every((x) => x <= day && !Number.isNaN(Date.parse(x)))).toBe(true);
    expect(dates.at(-1)).toBe(day);
    expect(new Set(dates.map((x) => x.slice(0, 7))).size).toBe(6);
    expect(d.tx.filter((t) => !t[2])).toHaveLength(2); // something to file
    expect(d.tx.every((t) => !t[2] || names.has(t[2]))).toBe(true);
    expect(d.goals.every((g) => names.has(g.name))).toBe(true);
    expect(d.debts.every((x) => names.has(x.cat))).toBe(true);
    expect(d.accounts).toContain(d.tx[0][5]);
  });

  it('can be edited, and knows when it was', async () => {
    const { backend, changed } = await openSample();
    expect(changed()).toBe(false);
    const before = backend.getAll().tx.length;
    await backend.call('applyChanges', [
      [{ ref: null, tx: { date: '2026-12-01', cat: 'Groceries', desc: 'Bread', amount: 4, account: 'Chequing' } }],
      null,
    ]);
    expect(backend.getAll().tx).toHaveLength(before + 1);
    expect(changed()).toBe(true);
  });
});
