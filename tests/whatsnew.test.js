// Every update tells people what changed: the list must be well formed.
import { describe, it, expect } from 'vitest';
import { WHATS_NEW, LATEST } from '../src/budget/whatsnew.js';

describe("what's new", () => {
  it('has unique versions, newest first, each with a title and items', () => {
    const vs = WHATS_NEW.map((n) => n.v);
    expect(new Set(vs).size).toBe(vs.length);
    expect([...vs].sort().reverse()).toEqual(vs);
    expect(LATEST).toBe(vs[0]);
    WHATS_NEW.forEach((n) => {
      expect(n.title).toBeTruthy();
      expect(n.items.length).toBeGreaterThan(0);
    });
  });
});
