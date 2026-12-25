// What the Insights screens tell people: bills to come, money left for the week, odd purchases, cuts.
import { beforeEach, describe, expect, it } from 'vitest';
import * as calc from '../src/budget/screens/calc.js';
import * as math from '../src/budget/screens/insightsMath.js';
import { data, ui } from '../src/budget/screens/state.js';

let nextId = 1;
const tx = (date, cat, amount, desc = '', more = {}) => ({
  id: nextId++,
  date,
  cat,
  amount,
  desc,
  bank: '',
  account: 'Chequing',
  notes: '',
  ...more,
});
const PAST = ['2026-08', '2026-09', '2026-10', '2026-11'];
const every = (day, cat, amount, desc, months = PAST) => months.map((ym) => tx(`${ym}-${day}`, cat, amount, desc));
const load = (...txns) => {
  data.txns = txns.flat();
  calc.invalidate();
};

beforeEach(() => {
  Object.assign(data, {
    today: '2026-12-10', // a Thursday
    accounts: ['Chequing'],
    months: ['2026-12'],
    groups: [
      { g: 'Essentials', k: 'expense' },
      { g: 'Fun', k: 'expense' },
      { g: 'Savings', k: 'savings' },
    ],
    cats: [
      { name: 'Rent', group: 'Essentials', color: '', fixed: true },
      { name: 'Groceries', group: 'Essentials', color: '' },
      { name: 'Eating out', group: 'Fun', color: '' },
      { name: 'Subscriptions', group: 'Fun', color: '' },
      { name: 'Trip', group: 'Savings', color: '' },
    ],
    budgets: {},
    defaults: { Rent: 1000, Groceries: 400, 'Eating out': 200 },
    goals: [],
    rules: [],
  });
  ui.month = '2026-12';
  load();
});

describe('safe to spend', () => {
  it('sets unpaid fixed bills aside and counts the days to Sunday', () => {
    load(tx('2026-12-02', 'Groceries', 160));
    const s = math.safeToSpend();
    expect(s).toMatchObject({ pending: 1000, free: 440, daysLeft: 22, days: 4, perDay: 20, week: 80 });
  });

  it('does not set a paid bill aside again', () => {
    load(tx('2026-12-01', 'Rent', 1000));
    expect(math.safeToSpend()).toMatchObject({ pending: 0, free: 600 });
  });

  it('never suggests a negative amount, and stops at the end of the month', () => {
    data.today = '2026-12-30';
    load(tx('2026-12-02', 'Groceries', 900), tx('2026-12-01', 'Rent', 1000));
    expect(math.safeToSpend()).toMatchObject({ free: -300, week: 0, days: 2 });
  });

  it('treats Sunday as the last day of its week', () => {
    data.today = '2026-12-13';
    expect(math.safeToSpend().days).toBe(1);
  });

  it('says nothing without a budget', () => {
    data.defaults = {};
    expect(math.safeToSpend()).toBe(null);
  });
});

describe('bills', () => {
  it('finds what comes once a month and leaves out a shop visited every week', () => {
    load(
      every('05', 'Subscriptions', 16.99, 'StreamBox'),
      every('03', 'Groceries', 80, 'Green Basket'),
      PAST.map((ym, i) => tx(`${ym}-17`, 'Groceries', 60 + i * 7, 'Green Basket')),
    );
    expect(math.monthlyCharges().map((c) => c.name)).toEqual(['StreamBox']);
  });

  it('tells two subscriptions from one company apart by price', () => {
    load(every('05', 'Subscriptions', 3.99, 'Apple'), every('20', 'Subscriptions', 14.99, 'Apple'));
    expect(math.monthlyCharges().map((c) => c.monthly)).toEqual([14.99, 3.99]);
  });

  it('drops one that stopped', () => {
    load(every('05', 'Subscriptions', 10, 'Old club', ['2026-08', '2026-09', '2026-10']));
    expect(math.monthlyCharges()).toEqual([]);
  });

  it('lists the next 30 days, skips what is paid, and marks what is late', () => {
    load(
      every('01', 'Rent', 1000, 'Landlord', [...PAST, '2026-12']),
      every('08', 'Subscriptions', 12, 'CloudBox'),
      every('20', 'Subscriptions', 16.99, 'StreamBox'),
    );
    expect(math.upcomingBills().map((b) => [b.name, b.date, b.late])).toEqual([
      ['CloudBox', '2026-12-08', true],
      ['StreamBox', '2026-12-20', false],
      ['Landlord', '2027-01-01', false],
      ['CloudBox', '2027-01-08', false],
    ]);
  });

  it('keeps a bill from the 31st inside a shorter month', () => {
    data.today = '2027-02-10';
    load(every('31', 'Rent', 1000, 'Landlord', ['2026-10', '2026-12', '2027-01']));
    expect(math.upcomingBills()[0].date).toBe('2027-02-28');
  });

  it('adds a debt payment only when it is not already a monthly charge', () => {
    load(every('05', 'Subscriptions', 10, 'Club', [...PAST, '2026-12']));
    const debt = { name: 'Card', cat: 'Eating out', day: 15, amount: 60, paid: false };
    expect(math.upcomingBills([debt]).map((b) => b.name)).toEqual(['Card', 'Club']);
    expect(math.upcomingBills([{ ...debt, cat: 'Subscriptions' }]).map((b) => b.name)).toEqual(['Club']);
  });
});

describe('against a usual month', () => {
  it('compares up to the same day', () => {
    load(
      every('05', 'Groceries', 100, 'Shop'),
      every('25', 'Groceries', 300, 'Shop'),
      tx('2026-12-05', 'Groceries', 150),
    );
    const u = math.againstUsual('2026-12');
    expect(u).toMatchObject({ spent: 150, usual: 100, months: 4 });
    expect(u.cats[0]).toMatchObject({ spent: 150, usual: 100, diff: 50 });
    expect(math.againstUsual('2026-11')).toMatchObject({ spent: 400, usual: 400 });
  });

  it('has nothing to say in the first month', () => {
    load(tx('2026-12-05', 'Groceries', 150));
    expect(math.againstUsual('2026-12')).toBe(null);
  });
});

describe('worth checking', () => {
  it('points out the same charge twice on one day, but not on two', () => {
    load(
      tx('2026-12-05', 'Eating out', 30, 'Noodles'),
      tx('2026-12-05', 'Eating out', 30, 'Noodles'),
      tx('2026-12-06', 'Eating out', 30, 'Noodles'),
    );
    expect(math.worthChecking('2026-12').map((x) => x.type)).toEqual(['twice']);
  });

  it('points out a purchase far above the usual one', () => {
    load(
      every('05', 'Eating out', 20, 'Noodles'),
      every('15', 'Eating out', 24, 'Tacos'),
      tx('2026-12-05', 'Eating out', 95, 'Steak house'),
      tx('2026-12-06', 'Eating out', 40, 'Pizza'),
    );
    expect(math.worthChecking('2026-12')).toMatchObject([{ type: 'big', typical: 22, t: { desc: 'Steak house' } }]);
  });
});

describe('the spending calendar', () => {
  it('counts days without spending up to today, and ignores fixed bills', () => {
    load(
      tx('2026-12-01', 'Rent', 1000),
      tx('2026-12-03', 'Groceries', 50),
      tx('2026-12-07', 'Eating out', 10),
      tx('2026-12-07', 'Eating out', 15),
    );
    const cal = math.dailySpending('2026-12');
    expect(cal).toMatchObject({ free: 8, longest: 3, lastDay: 10, offset: 1 });
    expect(cal.days).toHaveLength(31);
    expect(cal.days[6]).toEqual({ day: 7, amount: 25, level: 2, ahead: false });
    expect(cal.days[2].level).toBe(4);
    expect(cal.days[10].ahead).toBe(true);
  });
});

describe('trying a cut', () => {
  const essential = (name) => ['Rent', 'Groceries'].includes(name);

  it('offers what is not essential, at its recent monthly cost', () => {
    load(every('05', 'Eating out', 100, 'Noodles'), every('06', 'Groceries', 300, 'Shop'));
    expect(math.cuttable(essential)).toMatchObject([{ c: { name: 'Eating out' }, monthly: 100, times: 1 }]);
  });

  it('says what it is worth and how much sooner a goal is done', () => {
    data.goals = [{ name: 'Trip', start: 0, target: 1200, monthly: 100, due: '' }];
    const item = { monthly: 200, times: 8 };
    expect(math.cutResult(item, 25)).toEqual({
      month: 50,
      year: 600,
      fewer: 2,
      goal: { name: 'Trip', when: '2027-08', sooner: 4 },
    });
    expect(math.cutResult(item, 0).goal).toBe(null);
  });

  it('gives a date to a goal nothing is going into yet', () => {
    data.goals = [{ name: 'Trip', start: 0, target: 100, monthly: 0, due: '' }];
    expect(math.cutResult({ monthly: 200, times: 8 }, 25).goal).toEqual({
      name: 'Trip',
      when: '2027-02',
      sooner: null,
    });
  });
});
