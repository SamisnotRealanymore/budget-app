// Colour theme ("classic" is the default Stone look) + light/dark choice. Kept on this device (so even the sign-in
// screen uses it) and also inside the encrypted settings, so it follows you.
import { readSetting, writeSetting } from './device.js';

export const THEMES = [
  { id: 'classic', name: 'Stone', sw: ['#7A6A5B', '#F4F1ED'] },
  { id: 'indigo', name: 'Indigo', sw: ['#2440C9', '#F3F3F0'] },
  { id: 'forest', name: 'Forest', sw: ['#2F6B45', '#F1F4F0'] },
  { id: 'ocean', name: 'Ocean', sw: ['#1C6E8C', '#EFF4F6'] },
  { id: 'rose', name: 'Rose', sw: ['#A23E62', '#F7F1F2'] },
  { id: 'contrast', name: 'High contrast', sw: ['#000000', '#FFFFFF'] },
];
export const MODES = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];
const KEY = 'budget.prefs';

export function load() {
  try {
    return clean(JSON.parse(readSetting(KEY, '{}')));
  } catch {
    return clean({});
  } // damaged: start from the defaults
}
export const CURRENCIES = [
  ['CAD', 'Canadian dollar'],
  ['USD', 'US dollar'],
  ['EUR', 'Euro'],
  ['GBP', 'British pound'],
  ['AUD', 'Australian dollar'],
  ['INR', 'Indian rupee'],
  ['JPY', 'Japanese yen'],
  ['MXN', 'Mexican peso'],
  ['CHF', 'Swiss franc'],
];
export const LOCALES = [
  ['en-CA', 'Dec 2, 2026 · 1,234.56'],
  ['en-US', 'Dec 2, 2026 · 1,234.56 (US)'],
  ['en-GB', '2 Dec 2026 · 1,234.56'],
  ['de-DE', '2. Dez. 2026 · 1.234,56'],
  ['fr-CA', '2 déc. 2026 · 1 234,56'],
];
export const LOCK_TIMES = [
  [1, '1 minute'],
  [5, '5 minutes'],
  [15, '15 minutes'],
  [30, '30 minutes'],
  [60, '1 hour'],
];
/** Everything kept per person: look, money and date format, defaults, auto-lock. */
export function clean(p) {
  p = p || {};
  return {
    theme: THEMES.some((t) => t.id === p.theme) ? p.theme : 'classic',
    mode: MODES.some(([m]) => m === p.mode) ? p.mode : 'auto',
    currency: CURRENCIES.some(([c]) => c === p.currency) ? p.currency : 'CAD',
    locale: LOCALES.some(([l]) => l === p.locale) ? p.locale : 'en-CA',
    lockMin: LOCK_TIMES.some(([m]) => m === Number(p.lockMin)) ? Number(p.lockMin) : 15,
    defAcct: typeof p.defAcct === 'string' ? p.defAcct.slice(0, 80) : '',
  };
}
export function apply(p) {
  p = clean(p);
  const root = document.documentElement;
  if (p.theme === 'classic') delete root.dataset.palette;
  else root.dataset.palette = p.theme;
  if (p.mode === 'auto') delete root.dataset.theme;
  else root.dataset.theme = p.mode;
  writeSetting(KEY, JSON.stringify(p));
  // the phone's status bar follows the page background
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
  return p;
}
