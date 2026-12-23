import { describe, expect, it } from 'vitest';
import { parseMoney, parseMoneyOr0, roundCents } from '../src/budget/money.js';

describe('roundCents', () => {
  it.each([
    [1.005, 1.01],
    [8.345, 8.35],
    [-1.005, -1.01],
    [10.004, 10],
    [0.1 + 0.2, 0.3],
    [1234567.895, 1234567.9],
    [-0.001, 0],
  ])('%d becomes %d', (from, to) => expect(roundCents(from)).toBe(to));

  it('turns anything that is not a number into 0', () => {
    for (const x of [NaN, Infinity, -Infinity, 'abc', undefined, null]) expect(roundCents(x)).toBe(0);
  });
});

describe('parseMoney', () => {
  it.each([
    ['12.50', 12.5],
    ['$1,234.56', 1234.56],
    ['1,234', 1234],
    ['1.234,56', 1234.56],
    ['1 234,56', 1234.56],
    ['12,50', 12.5],
    ['.5', 0.5],
    ['7.', 7],
    ['-5', -5],
    ['−5', -5],
    ['1.234.567', 1234567],
    [42, 42],
  ])('reads %s', (text, value) => expect(parseMoney(text)).toBe(value));

  it.each(['', '  ', 'abc', '12abc', '1.2.3', '1,2,3', '--5', '1e5', 'Infinity', null, undefined, NaN, Infinity])(
    'refuses %s',
    (text) => expect(parseMoney(text)).toBeNaN(),
  );

  it('treats blank, unreadable and negative as none for optional fields', () => {
    expect(['', 'x', '-5', '20'].map(parseMoneyOr0)).toEqual([0, 0, 0, 20]);
  });
});
