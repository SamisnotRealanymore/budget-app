// Page-wide listeners. Buttons carry data-a and forms carry data-a; each screen exports the
// `actions` and `forms` it handles, and they are looked up here.
import * as activityScreen from './activity.js';
import * as alertsScreen from './alerts.js';
import * as budgetScreen from './budget.js';
import * as categoriesScreen from './categories.js';
import * as chartsScreen from './charts.js';
import * as confirmScreen from './confirm.js';
import * as debtsScreen from './debts.js';
import * as drillScreen from './drill.js';
import * as editorScreen from './editor.js';
import * as findScreen from './find.js';
import * as goalsScreen from './goals.js';
import * as insightsScreen from './insights.js';
import * as installScreen from './install.js';
import * as navScreen from './nav.js';
import * as newsScreen from './news.js';
import * as overlaysScreen from './overlays.js';
import * as overviewScreen from './overview.js';
import * as pickerScreen from './picker.js';
import * as reportScreen from './report.js';
import * as settingsScreen from './settings.js';
import * as setupScreen from './setup.js';
import * as sheetImportScreen from './sheetImport.js';
import * as shellScreen from './shell.js';
import * as statementImportScreen from './statementImport.js';
import * as syncScreen from './sync.js';
import * as trashScreen from './trash.js';
import { drawActList } from './activity.js';
import { bval } from './budget.js';
import { catBy } from './calc.js';
import { askMerge } from './categories.js';
import { redrawCharts } from './charts.js';
import { $, esc, sheetHTML, toast } from './dom.js';
import { drawEdit, readDraft, saveDraft, setDraftCat } from './editor.js';
import { formats, money, setFormat } from './format.js';
import { backOv, closeLayer, drawOv } from './overlays.js';
import { drawSetup, setup, suFind, suList, sutot } from './setup.js';
import { closeSideOverlay, refresh } from './shell.js';
import { PAGE_SIZE, ctx, data, ui } from './state.js';
import { statement } from './statementImport.js';
import { catOp, enqueue, scheduleSync } from './sync.js';

const ACTIONS = Object.assign(
  {},
  activityScreen.actions,
  alertsScreen.actions,
  budgetScreen.actions,
  categoriesScreen.actions,
  chartsScreen.actions,
  confirmScreen.actions,
  debtsScreen.actions,
  drillScreen.actions,
  editorScreen.actions,
  findScreen.actions,
  goalsScreen.actions,
  insightsScreen.actions,
  installScreen.actions,
  navScreen.actions,
  newsScreen.actions,
  overlaysScreen.actions,
  overviewScreen.actions,
  pickerScreen.actions,
  reportScreen.actions,
  settingsScreen.actions,
  setupScreen.actions,
  sheetImportScreen.actions,
  shellScreen.actions,
  statementImportScreen.actions,
  syncScreen.actions,
  trashScreen.actions,
);
const FORMS = Object.assign(
  {},
  categoriesScreen.forms,
  debtsScreen.forms,
  goalsScreen.forms,
  settingsScreen.forms,
  setupScreen.forms,
);

export function listen() {
  document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-a]');
    if (!el) return;
    const action = el.dataset.a;
    if (!ui.loaded && action !== 'retry') return;
    ACTIONS[action]?.({ el, id: Number(el.dataset.id), action, event });
  });
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    FORMS[event.target.dataset.a]?.({ form: event.target });
  });
  document.addEventListener('input', (e) => {
    if (setup && (e.target.dataset.a === 'sudef' || e.target.dataset.a === 'suinc')) {
      const v = parseFloat(String(e.target.value).replace(/[$,\s]/g, '')) || 0;
      if (e.target.dataset.a === 'suinc') setup.inc = v;
      else {
        const p = suFind(e.target.dataset.n);
        if (p) p.def = v;
      }
      const t = $('#su-tot');
      if (t)
        t.innerHTML = sutot(
          suList()
            .filter((p) => !p.side)
            .reduce((s, p) => s + (+p.def || 0), 0),
        );
      return;
    }
    if (e.target.id === 'q') {
      ui.act.q = e.target.value;
      ui.shown = PAGE_SIZE;
      drawActList();
    }
    if (e.target.dataset.a === 'budget') {
      let t = 0;
      document.querySelectorAll('input[data-a=budget]').forEach((i) => {
        const v = parseFloat(i.value);
        t += isNaN(v) ? 0 : v;
      });
      const el = $('#btotal');
      if (el) el.textContent = money(t, false);
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    const a = el.dataset.a;
    if (el.id === 'gone-sure') {
      const b = $('[data-a=gonego]');
      if (b) b.disabled = !el.checked;
      return;
    }
    if (a === 'supick' && setup) {
      const p = (el.dataset.w === 'school' ? setup.school : setup.picks)[el.dataset.n];
      if (p) {
        p.on = el.checked;
        el.closest('.pick')?.classList.toggle('on', el.checked);
      }
      return;
    }
    if (a === 'suschool' && setup) {
      setup.schoolOn = el.checked;
      drawSetup();
      return;
    }
    if (a === 'suflag' && setup) {
      const p = suFind(el.dataset.n);
      if (p) p[el.dataset.f] = el.checked;
      return;
    }
    if (a === 'pset') {
      const k = el.dataset.k;
      const v = k === 'lockMin' ? Number(el.value) : el.value;
      data.prefs = ctx.applyPrefs(Object.assign({}, ctx.prefs(), { [k]: v }));
      setFormat(data.prefs);
      for (const x in formats) delete formats[x];
      if (k === 'lockMin') ctx.rearmLock();
      enqueue('saveSettings', [{ prefs: data.prefs }]);
      refresh();
      toast('Saved');
      return;
    }
    if (a === 'acctren') {
      const old = el.dataset.old,
        v = el.value.trim();
      if (!v || v === old) {
        el.value = old;
        return;
      }
      if (data.accounts.includes(v)) {
        toast(`${v} is already there`);
        el.value = old;
        return;
      }
      data.accounts = data.accounts.map((x) => (x === old ? v : x));
      enqueue('renameAccount', [old, v], () => scheduleSync(200));
      refresh();
      toast(`Renamed to ${v}`);
      return;
    }
    if (el.id === 'set-start') {
      if (!/^\d{4}-\d{2}$/.test(el.value)) {
        el.value = data.budgetStart;
        return;
      }
      data.budgetStart = el.value;
      enqueue('saveSettings', [{ budgetStart: el.value }], () => scheduleSync(200));
      toast('Saved');
      return;
    }
    if (el.id === 'e-cat' && ui.draft) {
      readDraft();
      setDraftCat(el.value);
      drawEdit();
      return;
    }
    if (el.id === 'fcat') {
      ui.act.cat = el.value;
      ui.shown = PAGE_SIZE;
      drawActList();
    }
    if (el.id === 'fsort') {
      ui.act.sort = el.value;
      drawActList();
    }
    if (a === 'budget') {
      const v = parseFloat(el.value.replace(/[$,\s]/g, ''));
      if (isNaN(v) || v < 0) {
        el.value = Math.round(bval(ui.month, el.dataset.c));
        toast('Budgets need a number, like 250');
        return;
      }
      (ui.bdraft[ui.month] = ui.bdraft[ui.month] || {})[el.dataset.c] = v;
      const keep = el.id;
      refresh();
      document.getElementById(keep)?.focus();
    }
    if (a === 'rename') {
      const i = Number(el.dataset.i);
      const old = data.cats[i].name;
      const nn = el.value.trim();
      if (!nn || nn === old) {
        el.value = old;
        return;
      }
      if (catBy(nn)) {
        el.value = old;
        toast(`${nn} already exists`);
        return;
      }
      catOp(
        'renameCategory',
        [old, nn],
        () => {
          data.cats[i].name = nn;
          data.txns = data.txns.map((t) => (t.cat === old ? { ...t, cat: nn } : t));
          data.rules.forEach((r) => {
            if (r.cat === old) r.cat = nn;
          });
          [...Object.values(data.budgets), data.defaults].forEach((b) => {
            if (old in b) {
              b[nn] = b[old];
              delete b[old];
            }
          });
        },
        `Renamed to ${nn}`,
      );
    }
    if (el.id === 'nc-kind') {
      const inc = el.value === 'income';
      $('#nc-gwrap').hidden = inc;
      $('#nc-bwrap').hidden = inc;
    }
    if (el.id === 'nc-group') {
      const nw = $('#nc-newgroup');
      nw.hidden = el.value !== '__new';
      if (!nw.hidden) nw.focus();
    }
    if (a === 'cdef') {
      const v = parseFloat(el.value.replace(/[$,\s]/g, ''));
      const n = el.dataset.c;
      if (el.value.trim() === '') {
        data.defaults[n] = 0;
      } else if (isNaN(v) || v < 0) {
        el.value = data.defaults[n] || '';
        toast('Budgets need a number, like 250');
        return;
      }
      const val = isNaN(v) ? 0 : v;
      if ((data.defaults[n] || 0) === val) return;
      catOp(
        'setDefaultBudgets',
        [{ [n]: val }],
        () => {
          data.defaults[n] = val;
        },
        `${n}: ${money(val, false)}/mo default`,
      );
    }
    if (a === 'overlay') {
      ui.overlay[el.dataset.ch] = +el.value || 0;
      redrawCharts();
      return;
    }
    if (el.id === 'cmpyear') {
      ui.cmpYear = +el.value;
      refresh();
      return;
    }
    if (el.id === 'cmpa' && el.value) {
      ui.cmpA = el.value;
      refresh();
      return;
    }
    if (el.id === 'cmpb' && el.value) {
      ui.cmpB = el.value;
      refresh();
      return;
    }
    if (a === 'merge') {
      const to = el.value;
      el.value = '';
      if (to) askMerge(el.dataset.c, to);
    }
    if (a === 'regroup' && el.value === '__new') {
      const i = Number(el.dataset.i);
      el.value = data.cats[i].group;
      ui.draft = null;
      $('#layer').innerHTML = sheetHTML(
        'New group',
        `<div class="field"><label for="ng-name">Group name</label><input class="in" id="ng-name" autocomplete="off" placeholder="e.g. Creative"></div><input type="hidden" id="ng-i" value="${i}"><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Move ${esc(data.cats[i].name)} there</button></div>`,
        'newgroupform',
      );
      setTimeout(() => $('#ng-name')?.focus(), 30);
      return;
    }
    if (a === 'regroup') {
      const i = Number(el.dataset.i);
      catOp(
        'setCategoryGroup',
        [data.cats[i].name, el.value],
        () => {
          data.cats[i].group = el.value;
        },
        `Moved to ${el.value}`,
      );
    }
    if (ui.ov && ui.ov.type === 'import') {
      if (el.id === 'iacct') {
        statement.acct = el.value;
        drawOv();
      }
      if (el.id === 'ihead') {
        statement.header = el.checked;
        drawOv();
      }
      if (el.id === 'id') {
        statement.d = +el.value;
        drawOv();
      }
      if (el.id === 'is') {
        statement.s = +el.value;
        drawOv();
      }
      if (el.id === 'ia') {
        statement.a = +el.value;
        drawOv();
      }
      if (el.id === 'isign') {
        statement.sign = el.value;
        drawOv();
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if ($('#layer').innerHTML) closeLayer();
      else if (document.body.classList.contains('sideopen')) closeSideOverlay();
      else if (ui.ov) backOv();
    }
    if (
      e.key === 'Enter' &&
      ui.draft &&
      $('#e-amt') &&
      e.target.tagName !== 'TEXTAREA' &&
      e.target.tagName !== 'BUTTON' &&
      e.target.tagName !== 'SELECT' &&
      e.target.type !== 'checkbox'
    ) {
      e.preventDefault();
      saveDraft();
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('tx')) {
      e.preventDefault();
      e.target.click();
    }
  });
}
