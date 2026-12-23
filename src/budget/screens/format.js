// Money and dates as text, in the person's currency and locale.
import { localDay } from '../dates.js';

export let locale = 'en-CA';
let currency = 'CAD';
export const formats = {};
export const money = (n, dec = true) => {
  const neg = n < 0;
  const k = locale + currency + dec;
  const f =
    formats[k] ||
    (formats[k] = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: dec ? 2 : 0,
      maximumFractionDigits: dec ? 2 : 0,
    }));
  return (neg ? '−' : '') + f.format(Math.abs(n));
};
export function setFormat(p) {
  if (!p) return;
  locale = p.locale || 'en-CA';
  currency = p.currency || 'CAD';
}

export const kfmt = (v) => {
  const a = Math.abs(v);
  return (
    (v < 0 ? '−' : '') +
    '$' +
    (a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : Math.round(a))
  );
};
export const pct = (v) => Math.round(v) + '%';
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const mName = (ym, short) => {
  const [y, m] = ym.split('-').map(Number);
  return short ? MON[m - 1] : new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
};
export const mShort = (ym) => MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
export const shiftMonth = (ym, d) => {
  let [y, m] = ym.split('-').map(Number);
  m += d;
  while (m < 1) {
    m += 12;
    y--;
  }
  while (m > 12) {
    m -= 12;
    y++;
  }
  return y + '-' + String(m).padStart(2, '0');
};
export const monthsBack = (ym, n) => Array.from({ length: n }, (_, i) => shiftMonth(ym, i - n + 1));
export const monthDiff = (a, b) => {
  const [y1, m1] = a.split('-').map(Number),
    [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};
export const dName = (d) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
};
export const dayNum = (s) => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
export const localDayOf = (ms) => localDay(new Date(Number(ms) || Date.now()));
