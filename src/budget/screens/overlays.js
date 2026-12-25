// Full-screen pages. They stack: going back returns to the page before.
import { unreadHTML } from './alerts.js';
import { curYm } from './calc.js';
import { catDetailHTML } from './categories.js';
import { CHARTS } from './chartCards.js';
import { $, esc } from './dom.js';
import { drillHTML, drillTitle } from './drill.js';
import { mName, mShort, shiftMonth } from './format.js';
import { goalDetailHTML } from './goals.js';
import { BACK, CLOSE } from './icons.js';
import { rangeChips } from './insights.js';
import { lineHTML, lineTitle, projectHTML, projectTitle } from './projects.js';
import { reportHTML } from './report.js';
import { ui } from './state.js';
import { bindImport, importHTML } from './statementImport.js';
import { tryPending } from './sync.js';

/* full-screen pages stack: category → month's transactions → category … and ‹ goes back one step */
const overlayStack = [];
export function openOv(type, arg) {
  const box = $('#ov .ov');
  if (ui.ov) overlayStack.push({ ...ui.ov, y: box ? box.scrollTop : 0, picture: box ? [box] : undefined });
  ui.ov = { type, arg };
  $('#ov').innerHTML = '';
  drawOv();
}

/** The full-screen page under the open one, if there is one, for swiping back to it. */
export const pageBehind = () => ({ picture: overlayStack.at(-1)?.picture, y: overlayStack.at(-1)?.y });

export function backOv() {
  if (!overlayStack.length) {
    closeOv();
    return;
  }
  const p = overlayStack.pop();
  ui.ov = { type: p.type, arg: p.arg };
  $('#ov').innerHTML = '';
  drawOv();
  const box = $('#ov .ov');
  if (box) box.scrollTop = p.y || 0;
}

export function closeOv() {
  ui.ov = null;
  overlayStack.length = 0;
  $('#ov').innerHTML = '';
}

export function drawOv() {
  const o = ui.ov;
  if (!o) return;
  let title = '',
    body = '';
  if (o.type === 'cat') {
    title = o.arg;
    body = catDetailHTML(o.arg);
  }
  if (o.type === 'import') {
    title = 'Import statement';
    body = importHTML();
  }
  if (o.type === 'goal') {
    title = o.arg;
    body = goalDetailHTML(o.arg);
  }
  if (o.type === 'unread') {
    title = "Emails we couldn't read";
    body = unreadHTML();
  }
  if (o.type === 'report') {
    const ym = o.arg;
    title = mName(ym) + ' report';
    body = `<div class="crumbs"><button class="btn sm" data-a="rpmonth" data-m="${shiftMonth(ym, -1)}" aria-label="Previous month">‹ ${mShort(shiftMonth(ym, -1))}</button><span class="sp"></span>${ym < curYm() ? `<button class="btn sm" data-a="rpmonth" data-m="${shiftMonth(ym, 1)}" aria-label="Next month">${mShort(shiftMonth(ym, 1))} ›</button>` : ''}</div>${ym === curYm() ? `<p class="hint">This month isn't over yet, so the numbers are so far.</p>` : ''}${reportHTML(ym)}<div class="rdl"><button class="btn primary" data-a="rpdl" data-m="${ym}">Download report</button><button class="btn" data-a="rpcsv" data-m="${ym}">Download as spreadsheet (CSV)</button></div><p class="sub">Downloads are not encrypted: keep them somewhere private. Open the report and use Print to save it as a PDF.</p>`;
  }
  if (o.type === 'project') {
    title = projectTitle(o.arg);
    body = projectHTML(o.arg);
  }
  if (o.type === 'pjline') {
    title = lineTitle(o.arg);
    body = lineHTML(o.arg);
  }
  if (o.type === 'drill') {
    title = drillTitle(o.arg);
    body = drillHTML(o.arg);
  }
  if (o.type === 'chart') {
    const c = CHARTS[o.arg];
    title = c.title;
    body =
      (['cashflow', 'cattrend', 'dow', 'srate'].includes(o.arg) ? rangeChips() : '') +
      `<div class="card chart">${c.sub ? `<p class="sub" style="margin:0 0 10px">${c.sub()}</p>` : ''}<div class="chbody" data-ch="${o.arg}" data-big="1">${c.render(true)}</div></div>`;
  }
  const keep = $('#ov .ov')?.scrollTop || 0;
  $('#ov').innerHTML =
    `<div class="ov" data-depth="${overlayStack.length + 1}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="gut"><div class="wrap"><button class="iconbtn" data-a="closeov" aria-label="Back">${BACK}</button><h2>${esc(title)}</h2>${overlayStack.length ? `<button class="iconbtn" data-a="closeall" aria-label="Close all" title="Close">${CLOSE}</button>` : `<span style="width:42px"></span>`}</div></header><div class="body gut"><div class="wrap">${body}</div></div></div>`;
  $('#ov .ov').scrollTop = keep;
  if (o.type === 'import') bindImport();
}

export function closeLayer() {
  $('#layer').innerHTML = '';
  ui.draft = null;
  ui.onPick = null;
  tryPending();
}

/** What each data-a button does. */
export const actions = {
  closeov() {
    backOv();
  },
  closeall() {
    closeOv();
  },
  close() {
    closeLayer();
  },
};
