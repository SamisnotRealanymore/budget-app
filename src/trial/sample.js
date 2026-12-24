// The made-up budget people see when they try the app without an account: one person with a regular
// paycheque, half a year of spending, two goals and a credit card. Dates follow today, so it always
// looks current. No real person, shop or bank.
import { monthsBack } from '../budget/screens/format.js';
import { newId } from '../store.js';

const MONTHS = 6;
const ACCOUNTS = ['Chequing', 'Credit card', 'Savings'];

/** @type {[name: string, group: string, budget: number, fixed: boolean][]} */
const SPENDING = [
  ['Rent', 'Housing', 1200, true],
  ['Utilities', 'Bills', 95, true],
  ['Phone & internet', 'Bills', 85, true],
  ['Groceries', 'Essentials', 380, false],
  ['Transportation', 'Essentials', 120, false],
  ['Eating out', 'Non-essentials', 150, false],
  ['Coffee', 'Non-essentials', 40, false],
  ['Shopping', 'Non-essentials', 120, false],
  ['Entertainment', 'Non-essentials', 50, false],
  ['Subscriptions', 'Non-essentials', 28, true],
  ['Health', 'Other', 40, false],
  ['Gifts', 'Other', 40, false],
  ['Card payment', 'Debt', 150, true],
];
const INCOME = ['Paycheque', 'Other income'];
const GOALS = [
  { name: 'Emergency fund', target: 5000, monthly: 150, start: 1400 },
  { name: 'Summer trip', target: 1500, monthly: 75, start: 200 },
];

/**
 * What happens each month: day, category, description, account, and the amount in each of the
 * MONTHS months, oldest first (0 = not that month). The last amount is this month's.
 * @type {[day: number, cat: string, desc: string, account: number, amounts: number | number[]][]}
 */
const MONTHLY = [
  [1, 'Paycheque', 'Paycheque', 0, 1480],
  [1, 'Rent', 'Rent', 0, 1200],
  [1, 'Coffee', 'Corner Cafe', 1, [4.75, 5.25, 4.75, 6.1, 4.75, 5.25]],
  [2, 'Groceries', 'Green Basket', 1, [82.14, 91.3, 76.42, 88.05, 95.61, 79.88]],
  [3, 'Subscriptions', 'StreamBox', 1, 16.99],
  [4, 'Eating out', 'Noodle House', 1, [28.4, 34.15, 22.8, 41.6, 30.25, 26.9]],
  [5, 'Transportation', 'Transit pass', 1, 98],
  [6, 'Emergency fund', 'Saved to Emergency fund', 2, [150, 150, 100, 150, 150, 150]],
  [7, 'Coffee', 'Corner Cafe', 1, [5.25, 4.75, 9.5, 4.75, 5.25, 4.75]],
  [8, 'Phone & internet', 'Northline Mobile', 1, 85],
  [9, 'Groceries', 'Green Basket', 1, [74.2, 68.9, 102.37, 71.15, 84.6, 90.42]],
  [10, 'Shopping', 'Maple Outfitters', 1, [64.99, 0, 118.5, 42, 0, 58.75]],
  [11, 'Utilities', 'City Power & Water', 0, [81.2, 84.75, 92.1, 97.4, 103.85, 99.3]],
  [12, 'Entertainment', 'Riverside Cinema', 1, [27.5, 0, 31, 27.5, 0, 27.5]],
  [13, 'Eating out', 'Taco Corner', 1, [18.6, 24.35, 19.9, 0, 37.45, 21.8]],
  [14, 'Health', 'Main Street Pharmacy', 1, [22.4, 0, 36.15, 14.8, 0, 19.65]],
  [15, 'Paycheque', 'Paycheque', 0, 1480],
  [16, 'Groceries', 'Farmers market', 1, [58.75, 72.1, 64.3, 80.25, 66.9, 70.15]],
  [16, 'Summer trip', 'Saved to Summer trip', 2, [75, 75, 0, 75, 100, 75]],
  [17, 'Subscriptions', 'CloudBox storage', 1, 10.99],
  [18, 'Eating out', 'Pizza Night', 1, [32.75, 44.2, 29.5, 38.1, 52.4, 35.6]],
  [19, 'Coffee', 'Corner Cafe', 1, [9.5, 5.25, 4.75, 10.35, 5.25, 6.1]],
  [20, 'Card payment', 'Credit card payment', 0, 150],
  [21, 'Transportation', 'Ride home', 1, [14.3, 0, 21.75, 17.2, 0, 12.9]],
  [22, 'Gifts', 'Paper & Ribbon', 1, [0, 45, 0, 28.5, 62, 35]],
  [23, 'Groceries', 'Green Basket', 1, [93.4, 81.55, 89.7, 99.2, 77.85, 86.3]],
  [24, 'Shopping', 'Home & Hearth', 1, [0, 76.2, 34.9, 0, 141.3, 0]],
  [25, 'Other income', 'Sold an old bike', 0, [0, 0, 120, 0, 0, 0]],
  [26, 'Eating out', 'Noodle House', 1, [36.8, 27.95, 48.2, 33.4, 29.1, 31.75]],
  [27, 'Groceries', 'Corner store', 1, [21.35, 18.4, 26.75, 15.9, 32.2, 19.95]],
];
/** Fresh from the bank and not filed yet, so there is something to try: days ago, bank text, amount. */
const TO_FILE = [
  [0, 'GREEN BASKET #204', 23.6],
  [1, 'LUNA BOOKS 0117', 31.45],
];

const daysBefore = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
};

/**
 * Every record of the sample budget.
 * @param {string} today 'YYYY-MM-DD'
 * @param {string} settingsId the id the backend looks for its settings under
 */
export function sampleRecords(today, settingsId) {
  const months = monthsBack(today.slice(0, 7), MONTHS);
  const values = [];
  let order = 1;
  let at = 1;
  const category = (name, type, more = {}) =>
    values.push({ kind: 'cat', name, type, group: '', def: 0, order: order++, ...more });
  const transaction = (date, cat, desc, amount, account, more = {}) =>
    values.push({
      kind: 'tx',
      date,
      cat,
      desc,
      amount,
      account,
      notes: '',
      source: 'Manual',
      bank: '',
      at: at++,
      ...more,
    });

  SPENDING.forEach(([name, group, def, fixed]) => category(name, 'expense', { group, def, fixed, side: false }));
  INCOME.forEach((name) => category(name, 'income'));
  GOALS.forEach((goal) => {
    category(goal.name, 'savings');
    values.push({ kind: 'goal', due: '', ...goal });
  });
  values.push({ kind: 'rule', kw: 'NORTHLINE', cat: 'Phone & internet', rename: 'Northline Mobile', order: 1 });
  values.push({
    kind: 'debt',
    name: 'Credit card',
    balance: 2400,
    asOf: months[0] + '-01',
    rate: 19.99,
    min: 60,
    due: 20,
    cat: 'Card payment',
  });

  months.forEach((month, i) =>
    MONTHLY.forEach(([day, cat, desc, account, amounts]) => {
      const date = `${month}-${String(day).padStart(2, '0')}`;
      const amount = typeof amounts === 'number' ? amounts : amounts[i];
      if (amount && date <= today) transaction(date, cat, desc, amount, ACCOUNTS[account]);
    }),
  );
  TO_FILE.forEach(([ago, bank, amount]) =>
    transaction(daysBefore(today, ago), '', bank, amount, 'Credit card', { source: 'Alert', bank }),
  );

  return [
    {
      id: settingsId,
      value: { kind: 'settings', accounts: ACCOUNTS, budgetStart: months[0], setupDone: true },
    },
    ...values.map((value) => ({ id: newId(), value })),
  ];
}
