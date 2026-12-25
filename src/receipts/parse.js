// Finds the shop, the date and the total in the text of a receipt. The text comes from a photo, so
// letters can be wrong and columns can be out of order: this is a guess for the person to check.
import { roundCents } from '../budget/money.js';

/** "33.45", "1,234.50", "33,45", and the gaps a photo adds: "33. 45". */
const AMOUNT = /(-?)\s?(?:CA|US|C)?\$?\s?(\d{1,3}(?:[ ,]\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})(?![\d%])(?!\s?%)/g;
function amountsIn(line) {
  return [...line.matchAll(AMOUNT)]
    .filter((m) => !/[\d./-]/.test(line[m.index - 1] || '') && !/^[./-]\d/.test(line.slice(m.index + m[0].length)))
    .map((m) => roundCents(Number(`${m[1]}${m[2].replace(/[ ,]/g, '')}.${m[3]}`)));
}

// what the final amount is called, best first
const TOTALS = [
  /\b(grand total|total (?:due|paid|charged|amount|cad|usd)|amount (?:due|paid|charged)|order total|balance due)\b/i,
  /\bt[o0]ta[l1i]\b/i,
  /\b(balance|amount|visa|mastercard|debit|interac|amex)\b/i,
];
const NOT_TOTAL =
  /sub\s?-?t[o0]ta[l1i]|total (?:savings?|saved|discount|items?|tax|hst|gst|pst|qty|points)|you saved|savings|points|change|tender/i;
const NOT_PRICE = /change|tender|cash|points|saved|savings|balance forward/i;

function findTotal(lines) {
  for (const name of TOTALS) {
    const found = [];
    lines.forEach((line, i) => {
      if (!name.test(line) || NOT_TOTAL.test(line)) return;
      // the amount can end up on its own line under the word
      const here = amountsIn(line);
      const next = here.length ? [] : amountsIn(lines[i + 1] || '').slice(0, 1);
      found.push(...here.slice(-1), ...next);
    });
    const good = found.filter((n) => n > 0);
    if (good.length) return Math.max(...good);
  }
  const prices = lines.filter((line) => !NOT_PRICE.test(line)).flatMap(amountsIn);
  return prices.length ? Math.max(...prices) : 0;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const asDay = (y, m, d) => {
  y = +y < 100 ? 2000 + +y : +y;
  const date = new Date(Date.UTC(y, m - 1, +d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === +d ? date.toISOString().slice(0, 10) : '';
};
const WORD = `(${MONTHS.join('|')})[a-z]*`;
/** Each way a date is written, and the days it could mean. */
/** @type {[RegExp, (m: RegExpMatchArray) => string[]][]} */
const DATES = [
  [/\b(20\d\d)[-/. ](\d{1,2})[-/. ](\d{1,2})\b/g, (m) => [asDay(m[1], +m[2], m[3])]],
  [
    new RegExp(`\\b${WORD}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?[,\\s]+(20\\d\\d|\\d\\d\\b(?!:))`, 'gi'),
    (m) => [asDay(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2])],
  ],
  [
    new RegExp(`\\b(\\d{1,2})[ -]?${WORD}\\.?,?[ -]*(20\\d\\d|\\d\\d\\b(?!:))`, 'gi'),
    (m) => [asDay(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1])],
  ],
  // 03/04/26 is a different day in different shops, so every reading is kept
  [
    /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d|\d\d)\b/g,
    (m) => [asDay(m[3], +m[1], m[2]), asDay(m[3], +m[2], m[1]), asDay(m[1], +m[2], m[3])],
  ],
];

/** The day closest to today that isn't in the future, and not years ago. */
function findDate(text, today) {
  const oldest = Number(today.slice(0, 4)) - 3 + today.slice(4);
  for (const [pattern, read] of DATES) {
    const days = [...text.matchAll(pattern)].flatMap(read).filter((d) => d && d <= today && d >= oldest);
    if (days.length) return days.sort().at(-1);
  }
  return '';
}

const NOT_A_NAME =
  /receipt|invoice|welcome|thank|order|^tel|phone|www\.|https?:|\.com|@|^\W*\d|street|avenue|\b(st|ave|rd|blvd|dr|unit|suite)\b\.?|date|time|cashier|server|table|customer|copy|gst|hst/i;
function findShop(lines) {
  const line = lines.slice(0, 8).find((l) => !NOT_A_NAME.test(l) && (l.match(/\p{L}/gu) || []).length >= 4);
  if (!line) return '';
  const name = line
    .replace(/\s*(?:#|no\.?|store)\s*\d+.*$/i, '')
    .replace(/[^\p{L}\p{N}&'’.\- ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '')
    .slice(0, 40)
    .trim();
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s\-&])\p{L}/gu, (c) => c.toUpperCase()) : name;
}

/**
 * @param {string} text
 * @param {string} today 'YYYY-MM-DD'
 * @returns {{ total: number, date: string, shop: string }} 0 or '' for what wasn't found
 */
export function parseReceipt(text, today) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return { total: findTotal(lines), date: findDate(lines.join('\n'), today), shop: findShop(lines) };
}
