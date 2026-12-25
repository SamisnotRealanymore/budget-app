// The icon library: well formed, and picks a sensible icon from a category's name.
import { describe, it, expect } from 'vitest';
import { LIBRARY, iconFor, iconSVG, isIcon, searchIcons } from '../src/budget/iconLibrary.js';

const icons = LIBRARY.flatMap(([, list]) => list);

describe('icon library', () => {
  it('has unique ids, and every icon draws something', () => {
    const ids = icons.map(([id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    icons.forEach(([id, name, , body, detail]) => {
      expect(name).toBeTruthy();
      expect(body || detail, id).toBeTruthy();
      expect(`${body}${detail || ''}`, id).toMatch(/^[MmLlHhVvCcSsAaZz0-9 .,-]+$/);
    });
  });

  it('gives each word to one icon only', () => {
    const owner = new Map();
    icons.forEach(([id, name, words]) =>
      new Set([name.toLowerCase(), ...words.split(', ')]).forEach((word) => {
        expect(owner.get(word), `"${word}" is in ${owner.get(word)} and ${id}`).toBeUndefined();
        owner.set(word, id);
      }),
    );
  });

  it('fits names people use', () => {
    const fits = {
      'Rent / housing': 'home',
      'Home insurance': 'shield',
      'Car payment': 'car',
      'Card payment': 'card',
      'Phone & internet': 'phone',
      'Personal care': 'bottle',
      'Pet food': 'paw',
      'Emergency fund': 'umbrella',
      'Summer trip': 'plane',
      'Eating out': 'utensils',
      Transfer: 'swap',
      Theatre: 'film',
      Paycheque: 'cash',
      Zorp: '',
      '': '',
    };
    Object.entries(fits).forEach(([name, id]) => expect(iconFor(name), name).toBe(id));
  });

  it('finds icons from the start of a word, best match first', () => {
    expect(searchIcons('coffee')[0]).toBe('coffee');
    expect(searchIcons('vet')).toContain('paw');
    expect(searchIcons('zzz')).toEqual([]);
  });

  it('draws nothing for an icon it does not know', () => {
    expect(isIcon('nope')).toBe(false);
    expect(iconSVG('nope')).toBe('');
  });
});
