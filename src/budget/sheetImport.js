// Reads the Budget_System Google Sheet (downloaded as .xlsx) into the app's
// own shapes. Same layout the Apps Script (Code.gs) used:
//   Setup lists (named ranges): ExpCats (name, default budget, group), IncCats, SavGoals, Accts, BudgetStart
//   Budget: row 5 = month headers in D..O; row 6+i lines up with ExpCats row i
//   Budget History: Month | Category | Budget (past months)
//   Transactions: Date, Category, Description, Amount, Account, Notes, Source, Bank description
//   Rules: from row 6, columns B..D = keyword, category, rename
//   Goals: Goal, Target, Monthly plan, Target month, Saved before tracking
//   Trash: Trash ID, Deleted at, then the 8 transaction columns
import { readWorkbook, serialToISO } from './xlsx.js';

const str = (v) => (v == null ? '' : typeof v === 'boolean' ? String(v).toUpperCase() : String(v)).trim();
const num = (v) => {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
function dateOf(v) {
  if (typeof v === 'number') return serialToISO(v);
  const s = str(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return null;
}
const monthOf = (v) => {
  const d = dateOf(v);
  if (d) return d.slice(0, 7);
  const s = str(v);
  return /^\d{4}-\d{2}$/.test(s) ? s : null;
};
function dateTimeOf(v) {
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 1440) * 6e4);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 16) : '';
  }
  return str(v).slice(0, 16);
}

export function readBudgetSheet(bytes) {
  const wb = readWorkbook(bytes);
  const warnings = [];
  const range = (name) => {
    const r = wb.names[name];
    if (!r) return null;
    const sh = wb.sheet(r.sheet);
    return sh ? { ...r, sh } : null;
  };
  const exp = range('ExpCats');
  if (!exp)
    throw new Error(
      "This file doesn't have your category lists (the ExpCats range on the Setup tab). Make sure it's your Budget_System sheet, downloaded as Excel (.xlsx).",
    );
  const listOf = (name) => {
    const r = range(name);
    if (!r) return [];
    const out = [];
    for (let row = r.r1; row <= r.r2; row++) {
      const n = str(r.sh.get(row, r.c1));
      if (n) out.push(n);
    }
    return out;
  };

  // ---- categories (keeping their order in the Setup lists)
  const cats = [];
  const seen = new Set();
  const expRows = []; // index i -> name (blank rows kept, so the Budget grid lines up)
  for (let row = exp.r1; row <= exp.r2; row++) {
    const name = str(exp.sh.get(row, exp.c1));
    expRows.push(name);
    if (!name || seen.has(name.toLowerCase()) || name.toLowerCase() === 'transfer') continue;
    seen.add(name.toLowerCase());
    cats.push({
      name,
      type: 'expense',
      group: str(exp.sh.get(row, exp.c1 + 2)) || 'Other',
      def: money(num(exp.sh.get(row, exp.c1 + 1))),
    });
  }
  for (const [list, type] of [
    ['IncCats', 'income'],
    ['SavGoals', 'savings'],
  ]) {
    for (const name of listOf(list)) {
      if (seen.has(name.toLowerCase()) || name.toLowerCase() === 'transfer') continue;
      seen.add(name.toLowerCase());
      cats.push({ name, type, group: '', def: 0 });
    }
  }
  const accounts = [...new Set(listOf('Accts'))];

  // ---- budgets: the 12-month planner, then past months from Budget History
  const budgets = {};
  const window = [];
  const bs = wb.sheet('Budget');
  if (bs) {
    for (let k = 0; k < 12; k++) {
      const ym = monthOf(bs.get(5, 4 + k));
      if (!ym) continue;
      window.push(ym);
      const b = (budgets[ym] = {});
      expRows.forEach((name, i) => {
        if (!name) return;
        const v = bs.get(6 + i, 4 + k);
        if (typeof v === 'number') b[name] = money(v);
        else if (v != null && str(v) !== '' && Number.isFinite(num(v))) b[name] = money(num(v));
      });
    }
  } else warnings.push("No Budget tab, so monthly budgets weren't found.");
  const hist = wb.sheet('Budget History');
  if (hist) {
    for (let row = 2; row <= hist.maxRow; row++) {
      const ym = monthOf(hist.get(row, 1));
      const c = str(hist.get(row, 2));
      const v = hist.get(row, 3);
      if (!ym || !c || v == null || window.includes(ym)) continue;
      const b = (budgets[ym] = budgets[ym] || {});
      b[c] = money((b[c] || 0) + num(v));
    }
  }
  let budgetStart = null;
  const bsr = range('BudgetStart');
  if (bsr) budgetStart = monthOf(bsr.sh.get(bsr.r1, bsr.c1));
  if (!budgetStart) budgetStart = window[0] || null;

  // ---- transactions
  const tx = [];
  const txs = wb.sheet('Transactions');
  if (!txs) throw new Error('This file has no Transactions tab.');
  let skipped = 0;
  for (let row = 2; row <= txs.maxRow; row++) {
    const date = dateOf(txs.get(row, 1));
    const any = [1, 2, 3, 4].some((c) => txs.get(row, c) != null);
    if (!date) {
      if (any) skipped++;
      continue;
    }
    tx.push({
      date,
      cat: str(txs.get(row, 2)),
      desc: str(txs.get(row, 3)),
      amount: money(num(txs.get(row, 4))),
      account: str(txs.get(row, 5)),
      notes: str(txs.get(row, 6)),
      source: str(txs.get(row, 7)),
      bank: str(txs.get(row, 8)),
    });
  }
  if (skipped)
    warnings.push(
      `${skipped} row${skipped > 1 ? 's' : ''} on the Transactions tab had no readable date and were left out.`,
    );

  // ---- rules
  const rules = [];
  const rs = wb.sheet('Rules');
  if (rs) {
    const kws = new Set();
    for (let row = 6; row <= rs.maxRow; row++) {
      const kw = str(rs.get(row, 2)).toUpperCase();
      const cat = str(rs.get(row, 3));
      if (!kw || !cat || kws.has(kw)) continue;
      kws.add(kw);
      rules.push({ kw, cat, rename: str(rs.get(row, 4)) });
    }
  }

  // ---- goals
  const goals = [];
  const gs = wb.sheet('Goals');
  if (gs) {
    for (let row = 2; row <= gs.maxRow; row++) {
      const name = str(gs.get(row, 1));
      if (!name) continue;
      goals.push({
        name,
        target: Math.max(0, money(num(gs.get(row, 2)))),
        monthly: Math.max(0, money(num(gs.get(row, 3)))),
        due: monthOf(gs.get(row, 4)) || '',
        start: money(num(gs.get(row, 5))),
      });
    }
  }
  // every savings category gets a goal entry, and every goal is a savings category
  goals.forEach((g) => {
    if (!seen.has(g.name.toLowerCase())) {
      seen.add(g.name.toLowerCase());
      cats.push({ name: g.name, type: 'savings', group: '', def: 0 });
    }
  });

  // ---- trash
  const trash = [];
  const ts = wb.sheet('Trash');
  if (ts) {
    for (let row = 2; row <= ts.maxRow; row++) {
      const tid = str(ts.get(row, 1));
      const date = dateOf(ts.get(row, 3));
      if (!tid || !date) continue;
      trash.push({
        tid,
        at: dateTimeOf(ts.get(row, 2)),
        date,
        cat: str(ts.get(row, 4)),
        desc: str(ts.get(row, 5)),
        amount: money(num(ts.get(row, 6))),
        account: str(ts.get(row, 7)),
        notes: str(ts.get(row, 8)),
        source: str(ts.get(row, 9)),
        bank: str(ts.get(row, 10)),
      });
    }
  }

  const dates = tx.map((t) => t.date).sort();
  return {
    cats,
    accounts,
    budgets,
    budgetStart,
    tx,
    rules,
    goals,
    trash,
    warnings,
    summary: {
      tx: tx.length,
      from: dates[0] || '',
      to: dates[dates.length - 1] || '',
      cats: cats.length,
      rules: rules.length,
      goals: goals.length,
      months: Object.keys(budgets).length,
      trash: trash.length,
      accounts: accounts.length,
    },
  };
}
