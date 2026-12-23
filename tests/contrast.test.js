// Text has to be readable in every theme, light and dark: at least 4.5:1 against what's behind it
// (WCAG AA). Reads the real stylesheets, so a colour change that breaks this fails here.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file) => fs.readFileSync(new URL(`../src/styles/${file}`, import.meta.url), 'utf8');

/** The colours one selector sets, as { name: [light, dark] }. */
function coloursOf(css, selector) {
  const start = css.indexOf(selector + ' {');
  const body = css.slice(start, css.indexOf('\n}', start));
  const colours = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+): ([^;]+);/g)) {
    const pair = /^light-dark\((#\w+), (#\w+)\)$/.exec(value);
    if (pair) colours[name] = [pair[1], pair[2]];
    else if (/^#\w+$/.test(value)) colours[name] = [value, value];
  }
  return colours;
}

function luminance(hex) {
  const full = hex.length === 4 ? hex.replace(/\w/g, '$&$&') : hex;
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT_ON = [
  ...['fg', 'muted', 'income', 'danger', 'warn'].flatMap((text) =>
    ['bg', 'surface', 'surface-2'].map((back) => [text, back]),
  ),
  ['accent', 'bg'],
  ['accent', 'surface'],
  ['accent', 'accent-soft'],
  ['accent-ink', 'accent'],
  ['danger-ink', 'danger'],
  ['danger', 'danger-soft'],
  ['warn', 'warn-soft'],
  ['hero-fg', 'hero-bg'],
  ['hero-muted', 'hero-bg'],
  ['hero-accent', 'hero-bg'],
];

const base = coloursOf(read('app.css'), ':root');
const themes = read('themes.css');
const palettes = [...new Set([...themes.matchAll(/data-palette='(\w+)'\] \{/g)].map((m) => m[1]))];

describe('text contrast', () => {
  it('finds every theme', () => expect(palettes).toHaveLength(5));

  for (const palette of ['classic', ...palettes])
    ['light', 'dark'].forEach((mode, i) =>
      it(`${palette}, ${mode}`, () => {
        const colours = {
          ...base,
          ...(palette === 'classic' ? {} : coloursOf(themes, `:root[data-palette='${palette}']`)),
        };
        const tooFaint = TEXT_ON.map(([text, back]) => [text, back, contrast(colours[text][i], colours[back][i])])
          .filter(([, , ratio]) => ratio < 4.5)
          .map(([text, back, ratio]) => `${text} on ${back} is ${ratio.toFixed(2)}`);
        expect(tooFaint).toEqual([]);
      }),
    );
});
