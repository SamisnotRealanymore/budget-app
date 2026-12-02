// Colour theme + light/dark choice. Kept on this device (so even the sign-in
// screen uses it) and also inside the encrypted settings, so it follows you.
export const THEMES = [
  { id: 'classic', name: 'Classic', sw: ['#2440C9', '#F3F3F0'] },
  { id: 'taupe', name: 'Taupe', sw: ['#7A6A5B', '#F4F1EC'] },
  { id: 'forest', name: 'Forest', sw: ['#2F6B45', '#F1F4F0'] },
  { id: 'ocean', name: 'Ocean', sw: ['#1C6E8C', '#EFF4F6'] },
  { id: 'rose', name: 'Rose', sw: ['#A23E62', '#F7F1F2'] },
  { id: 'contrast', name: 'High contrast', sw: ['#000000', '#FFFFFF'] },
];
export const MODES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];
const KEY = 'budget.prefs';

export function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return clean({}); }
}
function clean(p) {
  return { theme: THEMES.some((t) => t.id === p?.theme) ? p.theme : 'classic', mode: MODES.some(([m]) => m === p?.mode) ? p.mode : 'auto' };
}
export function apply(p) {
  p = clean(p);
  const root = document.documentElement;
  if (p.theme === 'classic') delete root.dataset.palette; else root.dataset.palette = p.theme;
  if (p.mode === 'auto') delete root.dataset.theme; else root.dataset.theme = p.mode;
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
  // the phone's status bar follows the page background
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
  return p;
}
