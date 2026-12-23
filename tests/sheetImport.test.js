// Reading the Budget_System Google Sheet (.xlsx export) and replacing the app's data with it.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import * as C from '../src/crypto.js';
import { readBudgetSheet } from '../src/budget/sheetImport.js';
import { Backend } from '../src/budget/backend.js';

const file = readFileSync(new URL('./fixtures/budget-sheet.xlsx', import.meta.url));
class MemStore {
  constructor() {
    this.items = new Map();
    this.dataKey = new Uint8Array(32).fill(7);
  }
  async batch(puts = [], removes = []) {
    removes.forEach((id) => this.items.delete(id));
    puts.forEach(({ id, value }) => this.items.set(id, structuredClone(value)));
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

describe('reading the sheet', () => {
  const plan = readBudgetSheet(file);
  it('categories, in order, with groups and default budgets', () => {
    expect(plan.cats.map((c) => [c.name, c.type, c.group, c.def])).toEqual([
      ['Rent', 'expense', 'Essentials', 1200],
      ['Groceries', 'expense', 'Essentials', 400],
      ['Eating out', 'expense', 'Lifestyle', 150],
      ['Tuition', 'expense', 'School', 0],
      ['Paycheque', 'income', '', 0],
      ['Side gigs', 'income', '', 0],
      ['Emergency fund', 'savings', '', 0],
      ['Trip & fun', 'savings', '', 0],
    ]);
    expect(plan.accounts).toEqual(['Chequing', 'Amex', 'Savings']);
    expect(plan.budgetStart).toBe('2026-01');
  });
  it('budgets line up with the category rows, plus past months from Budget History', () => {
    expect(plan.budgets['2026-01']).toEqual({ Rent: 1200, Groceries: 380, 'Eating out': 150 });
    expect(plan.budgets['2026-12'].Groceries).toBe(400);
    expect(plan.budgets['2025-11']).toEqual({ Groceries: 350 });
    expect(plan.budgets['2025-12']).toEqual({ Groceries: 360, Tuition: 2000 });
  });
  it('transactions keep every column; a row without a date is reported', () => {
    expect(plan.tx).toHaveLength(6);
    expect(plan.tx[0]).toEqual({
      date: '2025-12-03',
      cat: 'Groceries',
      desc: 'Loblaws',
      amount: 52.3,
      account: 'Chequing',
      notes: '',
      source: 'Import',
      bank: 'LOBLAWS #1234',
    });
    expect(plan.tx[1].desc).toBe('Pay <day> & "bonus"');
    expect(plan.tx[1].source).toBe('Alert ✓');
    expect(plan.tx[2].amount).toBe(-4.5);
    expect(plan.warnings.join(' ')).toMatch(/1 row on the Transactions tab/);
  });
  it('rules, goals and trash', () => {
    expect(plan.rules).toEqual([
      { kw: 'LOBLAWS', cat: 'Groceries', rename: 'Loblaws' },
      { kw: 'TIM HORTONS', cat: 'Eating out', rename: '' },
      { kw: 'UBER EATS', cat: 'Eating out', rename: '' },
    ]);
    expect(plan.goals).toEqual([
      { name: 'Emergency fund', target: 3000, monthly: 100, due: '', start: 500 },
      { name: 'Trip & fun', target: 1200, monthly: 150, due: '2026-08', start: 0 },
    ]);
    expect(plan.trash[0]).toMatchObject({
      tid: 'tabc123',
      at: '2026-01-08T14:30',
      date: '2026-01-04',
      desc: 'Oops',
      amount: 9.99,
    });
    expect(plan.summary).toMatchObject({ tx: 6, from: '2025-12-03', to: '2026-01-07', rules: 3, goals: 2, trash: 1 });
  });
});

describe('refusing the wrong file', () => {
  it('not a zip', () => {
    expect(() => readBudgetSheet(strToU8('hello'))).toThrow(/Excel/);
  });
  it('a spreadsheet that is not the budget sheet', () => {
    const z = zipSync({ 'xl/workbook.xml': strToU8('<workbook><sheets/></workbook>') });
    expect(() => readBudgetSheet(z)).toThrow(/category lists/);
  });
});

describe('replacing the app data', () => {
  it('swaps everything for the sheet, keeping the theme', async () => {
    const b = new Backend(new MemStore());
    await b.ensureSetup();
    await b.saveSettings({ prefs: { theme: 'forest', mode: 'auto' } });
    await b.applyChanges([
      { ref: null, tx: { date: '2026-12-01', cat: 'Groceries', desc: 'Test', amount: 1, account: '' } },
    ]);
    await b.replaceWithSheet(readBudgetSheet(file));
    const d = b.getAll();
    expect(d.tx).toHaveLength(6);
    expect(d.tx.some((t) => t[3] === 'Test')).toBe(false);
    expect(d.cats.map((c) => c.name)).toEqual([
      'Rent',
      'Groceries',
      'Eating out',
      'Tuition',
      'Emergency fund',
      'Trip & fun',
      'Paycheque',
      'Side gigs',
      'Transfer',
    ]);
    expect(d.defaults.Rent).toBe(1200);
    expect(d.budgets['2025-12']).toEqual({ Groceries: 360, Tuition: 2000 });
    expect(d.rules).toHaveLength(3);
    expect(d.goals.find((g) => g.name === 'Trip & fun').due).toBe('2026-08');
    expect(d.trash[0][0]).toBe('tabc123');
    expect(d.prefs).toMatchObject({ theme: 'forest', mode: 'auto' });
    expect(d.accounts).toEqual(['Chequing', 'Amex', 'Savings']);
    expect(d.window[0]).toBe('2026-01');
  });
});
