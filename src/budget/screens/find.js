// Quick search (Ctrl+K): transactions, months, categories and commands.
import { agg, curYm, expGroups, hasData, stats, txTitle } from './calc.js';
import { openCatSheet } from './categories.js';
import { $, closest, esc, focusField, KEYMOD } from './dom.js';
import { openEdit } from './editor.js';
import { dName, mName, money } from './format.js';
import { CLOSE } from './icons.js';
import { noteNav, snapNav } from './nav.js';
import { closeLayer, openOv } from './overlays.js';
import { closeSideOverlay, refresh } from './shell.js';
import { data, ui } from './state.js';

export const find = { q: '', i: 0, res: [] };
function findResults(q) {
  const out = [];
  const ql = q.trim().toLowerCase();
  const add = (group, label, hint, run, icon) => out.push({ group, label, hint, run, icon });
  const go = (fn) => () => {
    const pre = snapNav();
    fn();
    refresh();
    window.scrollTo(0, 0);
    noteNav(pre);
  };
  const pages = [
    ['overview', 'Overview'],
    ['activity', 'Activity'],
    ['budget', 'Budget'],
    ['insights', 'Insights'],
    ['goals', 'Goals'],
    ['projects', 'Projects'],
    ['trash', 'Trash' + (data.trash.length ? ` (${data.trash.length})` : '')],
  ];
  /** @type {[label: string, hint: string, run: () => void][]} */
  const acts = [
    ['New transaction', 'N', () => openEdit(null)],
    ['New category', '', () => openCatSheet(expGroups()[0]?.g || '', 'expense')],
    [
      'Categories & rules',
      '',
      go(() => {
        ui.tab = 'budget';
        ui.bview = 'cats';
      }),
    ],
    [
      'Back to ' + mName(curYm()),
      '',
      go(() => {
        ui.month = curYm();
      }),
    ],
    [
      'Import a statement',
      '',
      () => {
        openOv('import');
      },
    ],
    [
      ui.pinned ? 'Hide sidebar' : 'Keep sidebar open',
      KEYMOD + '\\',
      () => {
        $('[data-a=pin]')?.click();
      },
    ],
    [
      "What's changed in my spending?",
      '',
      go(() => {
        ui.tab = 'insights';
        ui.ins = 'save';
      }),
    ],
    [
      'Compare with another month or year',
      '',
      go(() => {
        ui.tab = 'insights';
        ui.ins = 'compare';
      }),
    ],
    [
      'Transactions that need a category',
      '',
      go(() => {
        ui.tab = 'activity';
        Object.assign(ui.act, { when: 'all', kind: 'all', uncat: true, cat: '', q: '' });
      }),
    ],
  ];
  if (!ql) {
    pages.forEach(([k, l]) =>
      add(
        'Go to',
        l,
        ui.tab === k ? 'current' : '',
        go(() => {
          ui.tab = k;
        }),
      ),
    );
    acts.forEach(([l, h, r]) => add('Actions', l, h, r));
    return out;
  }
  pages.forEach(([k, l]) => {
    if (l.toLowerCase().includes(ql))
      add(
        'Go to',
        l,
        '',
        go(() => {
          ui.tab = k;
        }),
      );
  });
  acts.forEach(([l, h, r]) => {
    if (l.toLowerCase().includes(ql)) add('Actions', l, h, r);
  });
  data.projects
    .filter((p) => p.name.toLowerCase().includes(ql))
    .forEach((p) => add('Projects', p.name, p.archived ? 'finished' : '', () => openOv('project', p.id), p.emoji));
  // months: "march 2025", "mar 25", "2025-03", "2024"
  const months = new Set(Object.keys(agg()).concat(data.months || []));
  const toks = ql.split(/[\s,/-]+/).filter(Boolean);
  [...months]
    .sort()
    .reverse()
    .forEach((ym) => {
      const full = mName(ym).toLowerCase(),
        sh = mName(ym, true).toLowerCase(),
        y = ym.slice(0, 4),
        yy = ym.slice(2, 4);
      const ok =
        ql === ym ||
        toks.every(
          (t) =>
            full.split(' ')[0].startsWith(t) || sh.startsWith(t) || y === t || yy === t || t === String(+ym.slice(5)),
        );
      if (ok && out.filter((r) => r.group === 'Months').length < 6)
        add(
          'Months',
          mName(ym),
          hasData(ym) ? money(stats(ym).spent, false) + ' spent' : '',
          go(() => {
            ui.month = ym;
            ui.ovr = 'm';
            if (ui.tab === 'goals') ui.tab = 'overview';
          }),
        );
    });
  data.cats
    .filter((c) => c.name.toLowerCase().includes(ql))
    .slice(0, 6)
    .forEach((c) => add('Categories', c.name, c.group, () => openOv('cat', c.name)));
  data.goals
    .filter((g) => g.name.toLowerCase().includes(ql))
    .slice(0, 4)
    .forEach((g) => add('Goals', g.name, '', () => openOv('goal', g.name)));
  const num = parseFloat(ql.replace(/[$,]/g, ''));
  const tx = data.txns
    .filter(
      (t) =>
        (txTitle(t) + ' ' + (t.bank || '') + ' ' + (t.cat || '') + ' ' + (t.notes || '')).toLowerCase().includes(ql) ||
        (!isNaN(num) && Math.abs(Math.abs(t.amount) - num) < 0.005),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  tx.slice(0, 8).forEach((t) =>
    add('Transactions', txTitle(t), `${dName(t.date)} · ${money(t.amount)}`, () => openEdit(t.id)),
  );
  if (tx.length > 8)
    add(
      'Transactions',
      `See all ${tx.length} matches in Activity`,
      '',
      go(() => {
        ui.tab = 'activity';
        Object.assign(ui.act, { when: 'all', kind: 'all', uncat: false, cat: '', q: q.trim() });
      }),
    );
  return out;
}

export function openFind() {
  find.q = '';
  find.i = 0;
  ui.draft = null;
  $('#layer').innerHTML =
    `<div class="scrim lite" data-a="close"></div><div class="palwrap"><div class="pal" role="dialog" aria-modal="true" aria-label="Search"><div class="palin"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg><input id="findq" placeholder="Search transactions, months, categories, or jump anywhere…" autocomplete="off" spellcheck="false"><kbd>esc</kbd><button class="x" type="button" data-a="close" aria-label="Close">${CLOSE}</button></div><div class="palres" id="palres"></div><div class="palfoot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>N</kbd> new</span><span><kbd>${KEYMOD}[</kbd> back</span><span><kbd>${KEYMOD}\\</kbd> sidebar</span></div></div></div>`;
  drawFind();
  focusField('#findq');
}

export function drawFind() {
  const box = $('#palres');
  if (!box) return;
  find.res = findResults(find.q);
  if (find.i >= find.res.length) find.i = Math.max(0, find.res.length - 1);
  let g = '',
    h = '';
  find.res.forEach((r, i) => {
    if (r.group !== g) {
      g = r.group;
      h += `<div class="palg">${esc(g)}</div>`;
    }
    h += `<button class="palr" data-a="fgo" data-i="${i}" aria-selected="${i === find.i}"><span>${esc(r.label)}</span>${r.hint ? `<span class="sub">${esc(r.hint)}</span>` : ''}</button>`;
  });
  box.innerHTML = h || `<div class="sub" style="padding:18px">Nothing matches “${esc(find.q)}”.</div>`;
  const s = box.querySelector('[aria-selected="true"]');
  if (s) s.scrollIntoView({ block: 'nearest' });
}

/** What each data-a button does. */
export const actions = {
  find() {
    closeSideOverlay();
    openFind();
  },
  fgo({ el }) {
    const r = find.res[+el.dataset.i];
    if (r) {
      closeLayer();
      r.run();
    }
  },
};

/** What each data-a field, or #id field, does while typing. */
export const inputs = {
  '#findq'({ el }) {
    find.q = el.value;
    find.i = 0;
    drawFind();
  },
};

export function listen() {
  document.addEventListener(
    'mousemove',
    (e) => {
      const r = closest(e, '.palr');
      if (r && +r.dataset.i !== find.i) {
        find.i = +r.dataset.i;
        document.querySelectorAll('.palr').forEach((x, i) => x.setAttribute('aria-selected', String(i === find.i)));
      }
    },
    { passive: true },
  );
}
