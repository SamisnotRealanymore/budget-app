// The frame around every screen: tab bar, sidebar, menu, month picker, and refresh().
import { writeSetting } from '../../device.js';
import { screenDrawn } from '../../motion.js';
import { drawActList, renderActivity, renderBulk } from './activity.js';
import { alertStatus } from './alerts.js';
import { bdirty, renderBudget, renderSaveBar } from './budget.js';
import { agg, curYm, hasData, invalidate, needIn, stats } from './calc.js';
import { charts } from './charts.js';
import { renderDebt } from './debts.js';
import { $, KEYMOD, esc, isDesk, toast } from './dom.js';
import { MON, kfmt, mName, money, shiftMonth } from './format.js';
import { renderGoals } from './goals.js';
import { renderHelp } from './help.js';
import { CLOSE, HIDE_ICON, ICONS, PIN_ICON } from './icons.js';
import { renderInsights } from './insights.js';
import { updHist } from './nav.js';
import { closeLayer, closeOv, drawOv } from './overlays.js';
import { renderOverview } from './overview.js';
import { renderProjects } from './projects.js';
import { renderSettings } from './settings.js';
import { PAGE_SIZE, data, ui, undoStack } from './state.js';
import { resync, setStatus } from './sync.js';
import { renderTrash } from './trash.js';

function applySide() {
  const on = !!ui.pinned;
  document.body.classList.toggle('pinned', on);
  document.documentElement.classList.toggle('pinned', on);
  if (on) document.body.classList.remove('sideopen');
}

function renderNav() {
  $('#nav').innerHTML = [
    ['overview', 'Overview'],
    ['activity', 'Activity'],
    ['budget', 'Budget'],
    ['insights', 'Insights'],
    ['goals', 'Goals'],
  ]
    .map(
      ([k, l]) =>
        `<button data-a="tab" data-t="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${ICONS[k]}${l}</button>`,
    )
    .join('');
}

export function renderSide() {
  const el = $('#side');
  if (!el || !ui.loaded) return;
  el.innerHTML = `<div class="side-top"><b>Budget</b><button class="pinbtn" data-a="pin" aria-label="${ui.pinned ? 'Hide the sidebar' : 'Keep the sidebar open'}" title="${ui.pinned ? 'Hide sidebar' : 'Keep sidebar open'}">${ui.pinned ? HIDE_ICON : PIN_ICON}</button></div>
   <button class="side-find" data-a="find"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg><span>Search</span><kbd>${KEYMOD}K</kbd></button>
   <button class="side-add" data-a="add"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Add transaction</button>
   <nav class="side-nav" aria-label="Sections">${[
     ['overview', 'Overview'],
     ['activity', 'Activity'],
     ['budget', 'Budget'],
     ['insights', 'Insights'],
     ['goals', 'Goals'],
   ]
     .map(
       ([k, l]) =>
         `<button data-a="tab" data-t="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${ICONS[k]}${l}</button>`,
     )
     .join('')}</nav>
   <nav class="side-nav side-tools" aria-label="Manage">${[
     ['projects', 'Projects'],
     ['debt', 'Debt'],
     ['trash', 'Trash'],
   ]
     .map(
       ([k, l]) =>
         `<button data-a="tab" data-t="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${ICONS[k]}${l}${k === 'trash' && data.trash.length ? `<span class="cnt">${data.trash.length}</span>` : ''}</button>`,
     )
     .join(
       '',
     )}<button data-a="tab" data-t="settings" ${ui.tab === 'settings' ? 'aria-current="page"' : ''}>${ICONS.settings}Settings</button><button data-a="report">${ICONS.report}Monthly report</button><button data-a="tab" data-t="help" ${ui.tab === 'help' ? 'aria-current="page"' : ''}>${ICONS.help}Help</button></nav>
`;
}

export function closeSideOverlay() {
  document.body.classList.remove('sideopen', 'peek');
}

export function refresh() {
  if (!ui.loaded) return;
  const keepY = window.scrollY || 0;
  invalidate();
  for (const k in charts) delete charts[k];
  ui.activeChart = null;
  applySide();
  $('#mlabel').innerHTML = `<b>${mName(ui.month)}<i class="caret" aria-hidden="true"></i></b><small></small>`;
  setStatus();
  renderNav();
  {
    const tb = $('#todaybtn');
    if (tb) {
      const cm = curYm();
      tb.hidden = ui.month === cm;
      tb.dataset.m = cm;
      tb.textContent = isDesk() ? 'Back to ' + mName(cm) : 'Today';
      tb.setAttribute('aria-label', 'Back to ' + mName(cm));
    }
  }
  if (ui.tab === 'categories') {
    ui.tab = 'budget';
    ui.bview = 'cats';
  }
  const f =
    {
      overview: renderOverview,
      activity: renderActivity,
      budget: renderBudget,
      insights: renderInsights,
      goals: renderGoals,
      projects: renderProjects,
      debt: renderDebt,
      trash: renderTrash,
      settings: renderSettings,
      help: renderHelp,
    }[ui.tab] || renderOverview;
  $('#main').innerHTML = f();
  if (ui.tab === 'activity') drawActList();
  renderBulk();
  renderSaveBar();
  renderSide();
  updHist();
  if (ui.ov) drawOv();
  if (keepY && Math.abs((window.scrollY || 0) - keepY) > 1) window.scrollTo(0, keepY); /* stay where you were */
  screenDrawn({
    tab: ui.tab,
    month: ui.month,
    view: [ui.ovr, ui.ins, ui.bview, ui.range, ui.cmp, ui.act.when, ui.act.kind, ui.act.uncat].join(),
  });
}

export function showLoadError(e) {
  $('#main').innerHTML =
    `<div class="empty"><b>Couldn't load your budget.</b><br>${esc((e && e.message) || e)}<br><br><button class="btn" data-a="retry">Try again</button></div>`;
}

function openDrawer() {
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><nav class="drawer" aria-label="Menu"><div class="sheethead"><h2>Menu</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div><div class="dlinks">
   <button data-a="add">${ICONS.add}<span>Add a transaction</span></button>
   ${undoStack.length ? `<button data-a="undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg><span>Undo: ${esc(undoStack[undoStack.length - 1].msg || 'last change')}</span></button>` : ''}
   <button data-a="find">${ICONS.search}<span>Search</span></button>
   <button data-a="tab" data-t="projects">${ICONS.projects}<span>Projects</span></button>
   <button data-a="tab" data-t="debt">${ICONS.debt}<span>Debt</span></button>
   <button data-a="report">${ICONS.report}<span>Monthly report</span></button>
   <button data-a="tab" data-t="trash">${ICONS.trash}<span>Trash</span>${data.trash.length ? `<span class="cnt">${data.trash.length}</span>` : ''}</button>
   <button data-a="tab" data-t="settings">${ICONS.settings}<span>Settings</span></button>
   <button data-a="tab" data-t="help">${ICONS.help}<span>Help</span></button></div></nav>`;
}

/* month picker: tap the month name, then a month (same two taps as before); ‹ › step one month */
let pickerYear = null;
function openMonthPicker(y) {
  pickerYear = y || ui.month.slice(0, 4);
  const keys = Object.keys(agg());
  const minY = String(Math.min(...keys.map((k) => +k.slice(0, 4)), +data.today.slice(0, 4)));
  const maxY = String(
    Math.max(+data.today.slice(0, 4), +ui.month.slice(0, 4), ...data.months.map((k) => +k.slice(0, 4))),
  );
  const yt = MON.reduce((s, _, i) => s + stats(pickerYear + '-' + String(i + 1).padStart(2, '0')).spent, 0);
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet mpsheet" role="dialog" aria-modal="true" aria-label="Choose a month">
   <div class="mphead"><button class="mstep" data-a="mpyear" data-y="${+pickerYear - 1}" ${pickerYear <= minY ? 'disabled' : ''} aria-label="Previous year">‹</button><div><b>${pickerYear}</b><small>${yt ? money(yt, false) + ' spent' : '&nbsp;'}</small></div><button class="mstep" data-a="mpyear" data-y="${+pickerYear + 1}" ${pickerYear >= maxY ? 'disabled' : ''} aria-label="Next year">›</button></div>
   <div class="mpgrid">${MON.map((m, i) => {
     const ym = pickerYear + '-' + String(i + 1).padStart(2, '0');
     const sp = stats(ym).spent;
     const need = needIn(ym) > 0;
     return `<button class="${ym === ui.month ? 'on' : ''} ${ym === curYm() ? 'now' : ''} ${hasData(ym) ? '' : 'empty'}" data-a="gomonth" data-m="${ym}" aria-label="${mName(ym)}${need ? ', needs categories' : ''}"><b>${m}</b><small>${sp ? kfmt(sp) : '–'}</small>${need ? '<i class="flag"></i>' : ''}</button>`;
   }).join('')}</div>
   ${ui.month !== curYm() ? `<button class="btn wide" data-a="gomonth" data-m="${curYm()}">Back to ${esc(mName(curYm()))}</button>` : ''}
   <p class="drawernote">Amber dot = some transactions still need a category.</p></div></div>`;
}

/** What each data-a button does. */
export const actions = {
  retry() {
    $('#main').innerHTML = `<div class="empty">Loading…</div>`;
    resync(true);
  },
  drawer() {
    if (isDesk()) {
      const b = document.body;
      if (b.classList.contains('peek')) b.classList.remove('peek');
      else b.classList.toggle('sideopen');
    } else openDrawer();
  },
  sideclose() {
    closeSideOverlay();
  },
  mpick() {
    openMonthPicker();
  },
  mpyear({ el }) {
    openMonthPicker(el.dataset.y);
  },
  mstep({ el }) {
    ui.month = shiftMonth(ui.month, +el.dataset.d);
    if (ui.tab === 'activity') ui.act.when = 'month';
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
  },
  pin() {
    ui.pinned = !ui.pinned;
    writeSetting('budget-side', ui.pinned ? 'pinned' : 'hidden');
    closeSideOverlay();
    applySide();
    renderSide();
    setTimeout(() => {
      for (const k in charts) delete charts[k];
      refresh();
    }, 30);
  },
  gomonth({ el }) {
    ui.month = el.dataset.m;
    if (el.dataset.ovr) ui.ovr = el.dataset.ovr;
    if (ui.tab === 'activity') ui.act.when = 'month';
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    closeLayer();
    if (!ui.pinned) closeSideOverlay();
    refresh();
    window.scrollTo(0, 0);
  },
  tab({ el }) {
    if (el.dataset.t === 'settings') alertStatus();
    if (el.dataset.t === 'budget' && ui.tab !== 'budget') ui.bview = 'budget';
    closeLayer();
    if (!ui.pinned) closeSideOverlay();
    if (ui.tab === 'budget' && el.dataset.t !== 'budget' && bdirty(ui.month))
      toast("Budget changes aren't saved yet. They'll wait for you on the Budget tab.");
    ui.tab = el.dataset.t;
    ui.selecting = false;
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    closeOv();
    refresh();
    window.scrollTo(0, 0);
  },
};
