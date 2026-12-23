// Reading bank statements and writing downloads.
import { describe, expect, it } from 'vitest';
import { parseAmount, parseCSV, parseDate, toCSV } from '../src/budget/screens/csv.js';

describe('parseCSV', () => {
  it('reads quotes, commas and line breaks inside a cell', () => {
    expect(parseCSV('a,"b, ""c""",d\r\n1,"two\nlines",3\n')).toEqual([
      ['a', 'b, "c"', 'd'],
      ['1', 'two\nlines', '3'],
    ]);
  });
});

describe('parseDate', () => {
  it.each([
    ['2026-12-05', '2026-12-05'],
    ['2026/1/5', '2026-01-05'],
    ['12/05/2026', '2026-12-05'],
    ['5 Dec 2026', '2026-12-05'],
    ['Dec 5, 2026', '2026-12-05'],
    ['20261205', '2026-12-05'],
  ])('%s is %s', (text, day) => expect(parseDate(text)).toBe(day));
  it.each(['', 'soon', '2026-13-01', '2026-02-31'])('refuses "%s"', (text) => expect(parseDate(text)).toBeNull());
});

describe('parseAmount', () => {
  it.each([
    ['$1,234.50', 1234.5],
    ['(20.00)', -20],
    ['20.00-', -20],
    ['-$5', -5],
    ['12.00 CR', -12],
  ])('%s is %d', (text, amount) => expect(parseAmount(text)).toBe(amount));
  it('is not a number when empty', () => expect(parseAmount('')).toBeNaN());
});

describe('toCSV', () => {
  it('quotes what needs quoting', () => expect(toCSV([['a,b', 'say "hi"', 3]])).toBe('"a,b","say ""hi""",3'));
  it('stops a spreadsheet from running a description', () => {
    expect(toCSV([['=HYPERLINK("x")', '+1', '@a', '-2+3', -5]])).toBe(`"'=HYPERLINK(""x"")",'+1,'@a,'-2+3,-5`);
  });
  it('reads back as it was written', () => {
    const rows = [['Café, Montréal', 'two\nlines', '12.5']];
    expect(parseCSV(toCSV(rows))).toEqual(rows);
  });
});
