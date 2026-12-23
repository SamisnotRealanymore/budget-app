// Reading bank statement files: CSV rows, and the many ways banks write dates and amounts.

import { parseMoney } from '../money.js';

export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [],
    f = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(f);
      f = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += c;
  }
  if (f !== '' || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}

const IMONTHS = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};
const imk = (y, m, d) => {
  y = +y;
  if (y < 100) y += 2000;
  m = +m;
  d = +d;
  const lastDay = new Date(y, m, 0).getDate();
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= lastDay && y > 1990)) return null;
  return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
};
export function parseDate(s) {
  s = String(s || '').trim();
  if (!s) return null;
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return imk(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) return imk(m[3], m[1], m[2]);
  if ((m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,})\.?[\s,-]+(\d{2,4})/))) {
    const mo = IMONTHS[m[2].toLowerCase().slice(0, 4)] || IMONTHS[m[2].toLowerCase().slice(0, 3)];
    return mo ? imk(m[3], mo, m[1]) : null;
  }
  if ((m = s.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/))) {
    const mo = IMONTHS[m[1].toLowerCase().slice(0, 4)] || IMONTHS[m[1].toLowerCase().slice(0, 3)];
    return mo ? imk(m[3], mo, m[2]) : null;
  }
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return imk(m[1], m[2], m[3]);
  return null;
}

export function parseAmount(s) {
  s = String(s ?? '').trim();
  if (!s) return NaN;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s) || /^\$?\s*-/.test(s) || /CR$/i.test(s);
  const n = parseMoney(s.replace(/[^0-9.,]/g, ''));
  return neg ? -n : n;
}

/** Rows as a CSV file. A leading = + - @ gets a quote mark, so a spreadsheet shows it instead of running it. */
export function toCSV(rows) {
  const cell = (value) => {
    let text = String(value ?? '');
    if (typeof value !== 'number' && /^[-=+@\t\r]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return rows.map((row) => row.map(cell).join(',')).join('\n');
}
