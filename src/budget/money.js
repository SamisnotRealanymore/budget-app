// Dollars and cents: rounding, and reading amounts that people and banks type.

/** Bigger than any real transaction; catches a slipped finger or an account number read as an amount. */
export const MAX_AMOUNT = 1e9;

/**
 * Round to the cent, away from zero on a half (1.005 is 1.01). Plain `Math.round(n * 100)` gets that
 * wrong because 1.005 * 100 is 100.49999999999999. Anything that isn't a number becomes 0.
 */
export function roundCents(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const cents = Math.round(Number((Math.abs(n) * 100).toPrecision(15)));
  return cents === 0 ? 0 : (Math.sign(n) * cents) / 100;
}

/** Whole thousands groups, like 1,234,567 (or 1.234.567). */
const isGrouped = (text, separator) => {
  const [first, ...rest] = text.split(separator);
  return /^\d{1,3}$/.test(first) && rest.every((part) => /^\d{3}$/.test(part));
};

/**
 * Read a typed amount: "12.50", "$1,234.56", "1.234,56", "12,50" or "−5". Returns NaN for anything
 * else, so "12abc" or "1.2.3" is refused rather than quietly read as 12 or 1.2.
 */
export function parseMoney(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : NaN;
  let text = String(input ?? '').replace(/[\s$€£¥₹]/g, '');
  const negative = /^[-−]/.test(text);
  if (negative) text = text.slice(1);
  if (!/^[\d.,]*\d[\d.,]*$/.test(text)) return NaN;

  const dot = text.lastIndexOf('.');
  const comma = text.lastIndexOf(',');
  let decimal = '';
  if (dot >= 0 && comma >= 0) decimal = dot > comma ? '.' : ',';
  else if (dot >= 0) decimal = text.indexOf('.') === dot ? '.' : '';
  else if (comma >= 0) decimal = /^\d*,\d{1,2}$/.test(text) ? ',' : '';

  const at = decimal ? text.lastIndexOf(decimal) : text.length;
  let whole = text.slice(0, at);
  const fraction = text.slice(at + 1);
  const separator = decimal === '.' ? ',' : decimal === ',' ? '.' : dot >= 0 ? '.' : ',';
  if (whole.includes(separator)) {
    if (!isGrouped(whole, separator)) return NaN;
    whole = whole.split(separator).join('');
  }
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) return NaN;
  const n = Number(`${whole || 0}.${fraction || 0}`);
  return negative ? -n : n;
}

/** The same, for optional fields where blank or unreadable means "none". Never negative. */
export const parseMoneyOr0 = (input) => Math.max(0, parseMoney(input) || 0);
