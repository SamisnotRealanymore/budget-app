// The budget math behind every screen: totals, budgets, goals and projections.
import { beforeEach, describe, expect, it } from 'vitest';
import * as calc from '../src/budget/screens/calc.js';
import { data, ui } from '../src/budget/screens/state.js';

const expense = (name, group = 'Essentials', more = {}) => ({ name, group, color: '', ...more });
let nextId = 1;
const tx = (date, cat, amount, more = {}) => ({
  id: nextId++,
  date,
  cat,
  amount,
  desc: '',
  bank: '',
  account: 'Chequing',
  notes: '',
  ...more,
});

beforeEach(() => {
  Object.assign(data, {
    today: '2026-12-10',
    accounts: ['Chequing', 'My savings'],
    months: ['2026-10', '2026-11', '2026-12'],
    groups: [
      { g: 'Essentials', k: 'expense' },
      { g: 'Non-essentials', k: 'expense' },
      { g: 'Income', k: 'income' },
      { g: 'Savings', k: 'savings' },
      { g: 'Transfers', k: 'transfer' },
    ],
    cats: [
      expense('Groceries'),
      expense('Rent', 'Essentials', { fixed: true }),
      expense('Eating out', 'Non-essentials'),
      expense('Paycheque', 'Income'),
      expense('Trip', 'Savings'),
      expense('Transfer', 'Transfers'),
    ],
    txns: [],
    budgets: {},
    defaults: { Groceries: 400, Rent: 1000 },
    goals: [{ name: 'Trip', start: 100, target: 1000, monthly: 0, due: '' }],
    rules: [],
  });
  ui.month = '2026-12';
  calc.invalidate();
});

describe('a month', () => {
  it('counts spending, income and savings apart, and leaves transfers out', () => {
    data.txns = [
      tx('2026-12-01', 'Groceries', 50.25),
      tx('2026-12-02', 'Eating out', 20),
      tx('2026-12-03', 'Paycheque', 2000),
      tx('2026-12-04', 'Trip', 100),
      tx('2026-12-05', 'Transfer', 500),
      tx('2026-12-06', '', 9),
      tx('2026-11-30', 'Groceries', 999),
    ];
    expect(calc.stats('2026-12')).toMatchObject({ spent: 70.25, income: 2000, saved: 100, need: 1, dim: 31 });
  });

  it('takes a refund off the spending', () => {
    data.txns = [tx('2026-12-01', 'Groceries', 50), tx('2026-12-02', 'Groceries', -20)];
    expect(calc.stats('2026-12').spent).toBe(30);
  });

  it('adds up cents exactly', () => {
    data.txns = Array.from({ length: 10 }, () => tx('2026-12-01', 'Groceries', 0.1));
    expect(calc.catSpent('2026-12', 'Groceries')).toBe(1);
    expect(calc.stats('2026-12').spent).toBe(1);
  });

  it('counts today as a day that is left', () => {
    expect(calc.stats('2026-12').daysLeft).toBe(22);
    expect(calc.stats('2026-11').daysLeft).toBe(0);
  });

  it('knows how long February is', () => {
    expect(calc.stats('2027-02').dim).toBe(28);
    expect(calc.stats('2028-02').dim).toBe(29);
  });

  it('is counted again after a change', () => {
    expect(calc.stats('2026-12').spent).toBe(0);
    data.txns = [tx('2026-12-01', 'Groceries', 5)];
    calc.invalidate();
    expect(calc.stats('2026-12').spent).toBe(5);
  });
});

describe('budgetFor', () => {
  it('uses the month, then the default', () => {
    data.budgets = { '2026-12': { Groceries: 0 } };
    expect(calc.budgetFor('2026-12', 'Groceries')).toBe(0);
    expect(calc.budgetFor('2026-12', 'Rent')).toBe(1000);
    expect(calc.budgetFor('2026-12', 'Eating out')).toBe(0);
  });
  it('is zero before the budget started', () => expect(calc.budgetFor('2026-09', 'Rent')).toBe(0));
  it('stops when a category is archived, and keeps its history', () => {
    data.cats[0].archived = '2026-12';
    expect(calc.budgetFor('2026-11', 'Groceries')).toBe(400);
    expect(calc.budgetFor('2026-12', 'Groceries')).toBe(0);
  });
});

describe('projectMonth', () => {
  it('carries on the daily pace for flexible spending', () => {
    data.txns = [tx('2026-12-05', 'Groceries', 100)];
    data.defaults = {};
    expect(calc.projectMonth('2026-12').proj).toBeCloseTo((100 / 10) * 31);
  });
  it('counts an unpaid fixed bill at its budget', () => {
    expect(calc.projectMonth('2026-12')).toEqual({ proj: 1000, pending: 1000 });
  });
  it('counts a paid fixed bill once, at what was really paid', () => {
    data.txns = [tx('2026-12-01', 'Rent', 1050)];
    expect(calc.projectMonth('2026-12')).toEqual({ proj: 1050, pending: 0 });
  });
  it('uses the usual amount for a fixed bill without a budget', () => {
    data.defaults = {};
    data.txns = [tx('2026-10-01', 'Rent', 900), tx('2026-11-01', 'Rent', 1100)];
    expect(calc.projectMonth('2026-12').pending).toBe(1000);
  });
  it('is what was spent for a month that is over', () => {
    data.txns = [tx('2026-11-01', 'Groceries', 80)];
    expect(calc.projectMonth('2026-11')).toEqual({ proj: 80, pending: 0 });
  });
});

describe('goals', () => {
  const goal = () => data.goals[0];
  it('starts from the opening balance and follows money in and out', () => {
    data.txns = [tx('2026-12-01', 'Trip', 50), tx('2026-12-02', 'Trip', -20)];
    expect(calc.goalBal(goal())).toBe(130);
  });
  it('is done at exactly the target, whatever the cents', () => {
    Object.assign(goal(), { start: 0, target: 0.8 });
    data.txns = Array.from({ length: 8 }, () => tx('2026-12-01', 'Trip', 0.1));
    expect(calc.goalPlan(goal()).done).toBe(true);
  });
  it('says when it will be reached with a monthly plan', () => {
    goal().monthly = 300;
    expect(calc.goalPlan(goal())).toMatchObject({ rem: 900, months: 3, when: '2027-03', fromPlan: true });
  });
  it('falls back to the last three full months', () => {
    data.txns = [tx('2026-09-01', 'Trip', 90), tx('2026-10-01', 'Trip', 90), tx('2026-11-01', 'Trip', 90)];
    expect(calc.goalPlan(goal()).rate).toBe(90);
  });
  it('spreads what is left up to the due month', () => {
    goal().due = '2027-02';
    expect(calc.goalPlan(goal())).toMatchObject({ dueLeft: 3, need: 300 });
  });
  it('makes no promise without a target or a pace', () => {
    expect(calc.goalPlan(goal()).when).toBeUndefined();
    goal().target = 0;
    expect(calc.goalPlan(goal()).done).toBeUndefined();
  });
});

describe('small rules', () => {
  it('does not take Non-essentials for a need', () => {
    expect(['Essentials', 'School', 'Debt Management', 'Needs'].every(calc.isNeedGroup)).toBe(true);
    expect(['Non-essentials', 'Nonessential', 'Non essentials', 'Other'].some(calc.isNeedGroup)).toBe(false);
  });
  it('finds the middle value', () => {
    expect(calc.median([])).toBe(0);
    expect(calc.median([9, 1, 5])).toBe(5);
    expect(calc.median([4, 1, 3, 2])).toBe(2.5);
  });
  it('adds up day by day', () => {
    data.txns = [tx('2026-12-01', 'Groceries', 5), tx('2026-12-03', 'Groceries', 5), tx('2026-12-03', 'Paycheque', 99)];
    expect(calc.cumulative('2026-12', 4)).toEqual([5, 5, 10, 10]);
  });
  it('matches a rule anywhere in the bank description', () => {
    data.rules = [{ kw: 'uber eats', cat: 'Eating out' }];
    expect(calc.matchRule('SQ *UBER   EATS TORONTO')?.cat).toBe('Eating out');
    expect(calc.matchRule('UBER TRIP')).toBeUndefined();
  });
  it('spots the other half of a transfer', () => {
    const out = tx('2026-12-01', '', 250);
    const back = tx('2026-12-02', '', -250, { account: 'My savings' });
    data.txns = [out, back];
    expect(calc.transferHint(out)).toMatch(/probably a transfer/);
    back.date = '2026-12-09';
    expect(calc.transferHint(out)).toBe('');
  });
});
