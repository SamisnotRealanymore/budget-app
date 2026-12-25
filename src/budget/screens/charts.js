// Interactive line and bar charts, drawn as SVG.
import { expCats, firstYm } from './calc.js';
import { CHARTS } from './chartCards.js';
import { $, closest, esc, isPhone } from './dom.js';
import { kfmt, mName, money, shiftMonth } from './format.js';
import { EXPAND } from './icons.js';
import { closeOv, openOv } from './overlays.js';
import { refresh } from './shell.js';
import { ui } from './state.js';

export const charts = {};
let chSeq = 0;
export function hiddenSet(key) {
  return ui.hidden[key] || (ui.hidden[key] = new Set());
}

function niceStep(span, ticks) {
  const raw = span / ticks || 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

function chartW(big) {
  const vw = document.documentElement.clientWidth || window.innerWidth || 640;
  const m = $('#main');
  let base = (m && m.clientWidth) || vw;
  if (big) base = Math.min(base, 1000);
  return Math.round(Math.max(240, Math.min(1400, base - 34)));
}

function frame(o, vis) {
  const W = chartW(o.h > 260),
    H = o.h || 220,
    L = isPhone() ? 38 : 46,
    R = 10,
    T = 12,
    B = 26;
  let mx = 0,
    mn = 0;
  vis.forEach((s) =>
    s.vals.forEach((v) => {
      if (v == null) return;
      if (v > mx) mx = v;
      if (v < mn) mn = v;
    }),
  );
  if (mx <= 0 && mn >= 0) mx = 1;
  const step = niceStep(mx - mn, 4);
  const hi = Math.ceil(mx / step) * step,
    lo = Math.floor(mn / step) * step;
  const ph = H - T - B,
    pw = W - L - R;
  const y = (v) => T + ph * (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || '')}">`;
  for (let v = lo; v <= hi + step / 1000; v += step) {
    const yy = y(v).toFixed(1);
    s += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="gl"${Math.abs(v) < 1e-9 ? ' style="stroke:var(--line)"' : ''}/><text x="${L - 8}" y="${(+yy + 4).toFixed(1)}" class="ax" text-anchor="end">${(o.yfmt || kfmt)(v)}</text>`;
  }
  return { W, H, L, R, T, B, pw, ph, y, s };
}

function xLabels(o, f, xAt) {
  const n = o.labels.length;
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(f.pw / 58))));
  let s = '';
  o.labels.forEach((lb, i) => {
    if ((n - 1 - i) % every) return;
    s += `<text x="${xAt(i).toFixed(1)}" y="${f.H - 6}" class="ax" text-anchor="middle">${esc(lb)}</text>`;
  });
  return s;
}

export function lineChart(o) {
  const id = 'c' + ++chSeq;
  const hid = o.key ? hiddenSet(o.key) : new Set();
  const vis = o.series.filter((s) => !hid.has(s.of || s.k));
  const f = frame(o, vis);
  const n = o.labels.length;
  const x = (i) => f.L + (n < 2 ? f.pw / 2 : (i * f.pw) / (n - 1));
  let s = f.s + xLabels(o, f, x);
  vis.forEach((se) => {
    const segs = [];
    let pts = [];
    se.vals.forEach((v, i) => {
      if (v == null) {
        if (pts.length) segs.push(pts);
        pts = [];
      } else pts.push(`${x(i).toFixed(1)},${f.y(v).toFixed(1)}`);
    });
    if (pts.length) segs.push(pts);
    if (o.area && vis.length === 1 && segs.length === 1 && segs[0].length > 1) {
      const p = segs[0];
      s += `<polygon points="${p[0].split(',')[0]},${f.y(0).toFixed(1)} ${p.join(' ')} ${p[p.length - 1].split(',')[0]},${f.y(0).toFixed(1)}" style="fill:${se.color}" opacity=".12"/>`;
    }
    segs.forEach((p) => {
      s +=
        p.length === 1
          ? `<circle data-s="${esc(se.k)}" cx="${p[0].split(',')[0]}" cy="${p[0].split(',')[1]}" r="2.5" style="fill:${se.color}"/>`
          : `<polyline data-s="${esc(se.k)}" points="${p.join(' ')}" fill="none" style="stroke:${se.color}" stroke-width="${se.w || 2}"${se.dash ? ' stroke-dasharray="5 5"' : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
    });
  });
  const c = (charts[id] = { type: 'line', o, vis, x, f, n });
  const at = firstShown(c);
  s += `<line class="xh" x1="${at < 0 ? 0 : x(at)}" x2="${at < 0 ? 0 : x(at)}" y1="${f.T}" y2="${f.T + f.ph}" visibility="${at < 0 ? 'hidden' : 'visible'}"/><g class="dots">${at < 0 ? '' : dotsHTML(c, at)}</g></svg>`;
  return chartBox(id, s, o.drill, at);
}

export function barChart(o) {
  const id = 'c' + ++chSeq;
  const hid = o.key ? hiddenSet(o.key) : new Set();
  const vis = o.series.filter((s) => !hid.has(s.of || s.k));
  const f = frame(o, vis);
  const n = o.labels.length;
  const bw = f.pw / n;
  const x = (i) => f.L + (i + 0.5) * bw;
  const c = (charts[id] = { type: 'bar', o, vis, x, f, n, bw });
  const at = firstShown(c);
  let s =
    f.s +
    `<rect class="band" x="${at < 0 ? 0 : (f.L + at * bw).toFixed(1)}" y="${f.T}" width="${at < 0 ? 0 : bw.toFixed(1)}" height="${f.ph}" visibility="${at < 0 ? 'hidden' : 'visible'}"/>` +
    xLabels(o, f, x);
  const gw = Math.min(bw * 0.74, 46),
    w = gw / Math.max(1, vis.length);
  vis.forEach((se, j) =>
    se.vals.forEach((v, i) => {
      if (v == null) return;
      const y0 = f.y(0),
        y1 = f.y(v);
      const sel = o.sel === i || at >= 0;
      s += `<rect data-s="${esc(se.k)}" x="${(x(i) - gw / 2 + j * w + 0.5).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${Math.max(1, w - 1).toFixed(1)}" height="${Math.max(0, Math.abs(y1 - y0)).toFixed(1)}" rx="2" style="fill:${se.color}" opacity="${se.op != null ? se.op : o.sel == null || sel ? 1 : 0.5}"/>`;
    }),
  );
  s += `</svg>`;
  return chartBox(id, s, o.pick || o.drill, at);
}

// On a phone a finger covers the chart and a floating box covers the rest, so the numbers have their own
// place underneath. They start on the latest month, follow a finger sliding sideways, and stay put.

/** Where a chart on a phone starts: the last point that has a value. -1 anywhere else. */
function firstShown(c) {
  if (!isPhone()) return -1;
  const start = c.o.start ?? c.o.sel ?? -1;
  if (start >= 0) return (c.lastI = start);
  for (let i = c.n - 1; i > 0; i--) if (c.vis[0]?.vals[i] != null) return (c.lastI = i);
  return (c.lastI = 0);
}

function chartBox(id, svg, opens, at) {
  const phone = at >= 0;
  const press = opens && !phone; // on a phone the button under the chart opens the point instead
  return (
    `<div class="ichart${press ? ' pickable' : ''}" data-id="${id}"${press ? ' data-a="chartpick"' : ''}>${svg}<div class="tip" hidden></div></div>` +
    (phone ? `<div class="read">${readHTML(charts[id], id, at)}</div>` : '')
  );
}

const readOf = (w) => /** @type {HTMLElement} */ (w.nextElementSibling?.matches('.read') ? w.nextElementSibling : null);

function dotsHTML(c, i, hl = null) {
  return c.vis
    .map((s) => {
      const v = s.vals[i];
      return v == null
        ? ''
        : `<circle cx="${c.x(i).toFixed(1)}" cy="${c.f.y(v).toFixed(1)}" r="${s.k === hl ? 5 : 3.5}" style="fill:${s.color};stroke:var(--surface);stroke-width:2"/>`;
    })
    .join('');
}

const pointName = (c, i) => esc(c.o.tips ? c.o.tips[i] : c.o.labels[i]);

function readHTML(c, id, i) {
  const fm = c.o.tfmt || ((v) => money(v));
  const opens = c.o.drill ? 'Transactions' : c.o.pick ? 'Open month' : '';
  return (
    `<div class="read-h"><b>${pointName(c, i)}</b>${opens ? `<button class="btn sm" data-a="chartopen" data-id="${id}">${opens} ›</button>` : ''}</div>` +
    c.vis
      .map(
        (s) =>
          `<div class="r"><span><i class="dot" style="background:${s.color};opacity:${s.op ?? 1}"></i>${esc(s.name)}</span><span class="num">${s.vals[i] == null ? '–' : fm(s.vals[i])}</span></div>`,
      )
      .join('') +
    (c.o.extra ? c.o.extra(i) : '')
  );
}

function showTip(w, e) {
  const c = charts[w.dataset.id];
  if (!c) return;
  const svg = w.querySelector('svg');
  const r = svg.getBoundingClientRect();
  if (!r.width) return;
  const vx = ((e.clientX - r.left) / r.width) * c.f.W,
    vy = ((e.clientY - r.top) / r.height) * c.f.H;
  const i0 =
    c.type === 'line'
      ? c.n < 2
        ? 0
        : Math.round((vx - c.f.L) / (c.f.pw / (c.n - 1)))
      : Math.floor((vx - c.f.L) / c.bw);
  const i = Math.max(0, Math.min(c.n - 1, i0));
  const read = readOf(w);
  if (read && c.lastI === i) return;
  c.prevI = c.lastI;
  c.lastI = i;
  let hl = null;
  if (c.type === 'line' && !read) {
    let best = 22;
    c.vis.forEach((s) => {
      const v = s.vals[i];
      if (v == null) return;
      const d = Math.abs(c.f.y(v) - vy);
      if (d < best) {
        best = d;
        hl = s.k;
      }
    });
  }
  c.lastHl = hl;
  if (ui.activeChart && ui.activeChart !== w) hideTip(ui.activeChart);
  ui.activeChart = w;
  if (c.type === 'line') {
    const xh = svg.querySelector('.xh');
    xh.setAttribute('x1', c.x(i));
    xh.setAttribute('x2', c.x(i));
    xh.setAttribute('visibility', 'visible');
    svg.querySelector('.dots').innerHTML = dotsHTML(c, i, hl);
    svg.querySelectorAll('[data-s]').forEach((p) => {
      p.style.opacity = hl && p.dataset.s !== hl ? '.18' : '';
    });
  } else {
    const b = svg.querySelector('.band');
    b.setAttribute('x', (c.f.L + i * c.bw).toFixed(1));
    b.setAttribute('width', c.bw.toFixed(1));
    b.setAttribute('visibility', 'visible');
  }
  if (read) {
    read.innerHTML = readHTML(c, w.dataset.id, i);
    return;
  }
  const rows = c.vis.map((s) => ({ s, v: s.vals[i] })).filter((q) => q.v != null);
  if (c.type === 'line') rows.sort((a, b) => b.v - a.v);
  if (hl) {
    const k = rows.findIndex((q) => q.s.k === hl);
    if (k > 0) rows.unshift(rows.splice(k, 1)[0]);
  }
  const fm = c.o.tfmt || ((v) => money(v));
  const tip = w.querySelector('.tip');
  tip.innerHTML =
    `<div class="t">${pointName(c, i)}</div>` +
    rows
      .slice(0, 12)
      .map(
        (q) =>
          `<div class="r ${q.s.k === hl ? 'hl' : hl ? 'dim' : ''}"><span><i class="dot" style="background:${q.s.color}"></i>${esc(q.s.name)}</span><span class="num">${fm(q.v)}</span></div>`,
      )
      .join('') +
    (c.o.extra ? `<div class="tipx">${c.o.extra(i)}</div>` : '') +
    (c.o.drill || c.o.pick
      ? `<div class="tipx"><span style="opacity:.75">${lastPtr === 'touch' ? 'Tap again' : 'Click'} to ${c.o.drill ? (hl && c.type === 'line' ? 'see these ' + esc(String(hl).replace(/\|prev$/, '')) + ' transactions' : 'see the transactions') : 'open ' + esc(mName(c.o.pick[i]))}</span></div>`
      : '');
  tip.hidden = false;
  const px = (c.x(i) / c.f.W) * r.width,
    tw = tip.offsetWidth;
  let left = px + 14;
  if (left + tw > r.width) left = px - 14 - tw;
  if (left < 0) left = Math.max(0, Math.min(r.width - tw, px - tw / 2));
  tip.style.left = left + 'px';
}

function hideTip(w) {
  if (readOf(w)) return;
  const svg = w.querySelector('svg');
  if (!svg) return;
  const t = w.querySelector('.tip');
  if (t) t.hidden = true;
  const xh = svg.querySelector('.xh');
  if (xh) xh.setAttribute('visibility', 'hidden');
  const d = svg.querySelector('.dots');
  if (d) d.innerHTML = '';
  const b = svg.querySelector('.band');
  if (b) b.setAttribute('visibility', 'hidden');
  svg.querySelectorAll('[data-s]').forEach((p) => (p.style.opacity = ''));
}

let lastPtr = 'mouse';
export function legendHTML(key, series, extra) {
  return `<div class="lg">${series.map((s) => `<button data-a="lg" data-key="${key}" data-s="${esc(s.k)}" aria-pressed="${!hiddenSet(key).has(s.k)}"><i class="dot" style="background:${s.color}"></i>${esc(s.name)}</button>`).join('')}${extra || ''}</div>`;
}

export function chartCard(name) {
  const c = CHARTS[name];
  return `<div class="card chart"><div class="ch-head"><div><h4>${esc(c.title)}</h4>${c.sub ? `<span class="sub">${c.sub()}</span>` : ''}</div><button class="xbtn" data-a="expand" data-chart="${name}" aria-label="Open ${esc(c.title)} full screen">${EXPAND}</button></div><div class="chbody" data-ch="${name}" data-big="0">${c.render(false)}</div></div>`;
}

export function redrawCharts() {
  /** @type {NodeListOf<HTMLElement>} */
  const bodies = document.querySelectorAll('.chbody[data-ch]');
  if (!bodies.length) {
    refresh();
    return;
  }
  ui.activeChart = null;
  bodies.forEach((b) => {
    /** @type {NodeListOf<HTMLElement>} */ (b.querySelectorAll('.ichart[data-id]')).forEach(
      (w) => delete charts[w.dataset.id],
    );
    b.innerHTML = CHARTS[b.dataset.ch].render(b.dataset.big === '1');
  });
}

export const tickLabel = (ms) => {
  const multi = ms[0].slice(0, 4) !== ms[ms.length - 1].slice(0, 4);
  return ms.map((ym) => mName(ym, true) + (multi ? ' ’' + ym.slice(2, 4) : ''));
};
/* optional "Compare" overlay on the trend charts: draw the same months N years earlier. Off by default. */
export const chgPct = (a, b) => {
  if (!b) return '';
  const d = ((a - b) / Math.abs(b)) * 100;
  return `<span class="${d > 0.5 ? 'up' : d < -0.5 ? 'down' : ''}">${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d))}%</span>`;
};
export const ovYears = (ms, k) => {
  const a = shiftMonth(ms[0], -12 * k).slice(0, 4),
    b = shiftMonth(ms[ms.length - 1], -12 * k).slice(0, 4);
  return a === b ? a : a + '–' + b;
};
function ovMax(ms) {
  const f = firstYm();
  let k = 0;
  while (k < 15 && shiftMonth(ms[ms.length - 1], -12 * (k + 1)) >= f) k++;
  return k;
}

export function ovK(ch, ms) {
  const k = ui.overlay[ch] || 0;
  return k && k <= ovMax(ms) ? k : 0;
}

export function overlaySel(ch, ms) {
  const mx = ovMax(ms);
  if (!mx) return '';
  const k = ovK(ch, ms);
  return `<label class="ovsel"><span>Compare</span><select data-a="overlay" data-ch="${ch}" aria-label="Compare with the same months in an earlier year"><option value="0">Off</option>${Array.from(
    { length: mx },
    (_, j) => j + 1,
  )
    .map((n) => `<option value="${n}" ${n === k ? 'selected' : ''}>Same months in ${ovYears(ms, n)}</option>`)
    .join('')}</select></label>`;
}

/** Open what is behind the chosen point: its transactions, or that month. */
function openPoint(c) {
  if (c.o.drill) {
    c.o.drill(c.lastI, c.lastHl, c.vis);
    return;
  }
  ui.month = c.o.pick[c.lastI];
  ui.tab = 'overview';
  ui.ovr = 'm';
  closeOv();
  refresh();
  window.scrollTo(0, 0);
}

/** What each data-a button does. */
export const actions = {
  chartpick({ el }) {
    const c = charts[el.dataset.id];
    if (!c || !(c.o.pick || c.o.drill) || c.lastI == null) return;
    if (lastPtr === 'touch' && c.prevI !== c.lastI) {
      c.prevI = c.lastI;
      return;
    }
    openPoint(c);
  },
  chartopen({ el }) {
    const c = charts[el.dataset.id];
    if (c) openPoint(c);
  },
  /** One category at a time, on a phone. */
  chartfocus({ el }) {
    ui.focusCat = el.dataset.c;
    const row = el.parentElement.scrollLeft;
    redrawCharts();
    const again = $('.chbody .lg.one');
    if (again) again.scrollLeft = row;
  },
  expand({ el }) {
    openOv('chart', el.dataset.chart);
  },
  lg({ el }) {
    const s = hiddenSet(el.dataset.key);
    s.has(el.dataset.s) ? s.delete(el.dataset.s) : s.add(el.dataset.s);
    redrawCharts();
  },
  lgall({ el }) {
    hiddenSet(el.dataset.key).clear();
    redrawCharts();
  },
  lgnone({ el }) {
    const s = hiddenSet(el.dataset.key);
    expCats().forEach((c) => s.add(c.name));
    redrawCharts();
  },
};

export function listen() {
  // sliding along a chart picks a point; starting to scroll the page over one doesn't
  let press = null;
  document.addEventListener(
    'pointermove',
    (e) => {
      const w = closest(e, '.ichart');
      if (w && e.pointerType === 'touch' && readOf(w)) {
        if (press && !press.sliding) press.sliding = Math.abs(e.clientX - press.x) > 6;
        if (press?.sliding) showTip(w, e);
        return;
      }
      if (w) showTip(w, e);
      else if (ui.activeChart) {
        hideTip(ui.activeChart);
        ui.activeChart = null;
      }
    },
    { passive: true },
  );
  document.addEventListener('pointerdown', (e) => {
    lastPtr = e.pointerType || 'mouse';
    const w = closest(e, '.ichart');
    press = { x: e.clientX, sliding: false };
    if (w && readOf(w) && lastPtr === 'touch') return;
    if (w) showTip(w, e);
    else if (ui.activeChart) {
      hideTip(ui.activeChart);
      ui.activeChart = null;
    }
  });
  document.addEventListener('pointerup', (e) => {
    const w = closest(e, '.ichart');
    if (w && readOf(w)) showTip(w, e);
    press = null;
  });
  document.addEventListener('pointercancel', () => (press = null));
  /** Pointing at a name in the legend fades the other lines. */
  const highlight = (e, on) => {
    const button = closest(e, '.lg button[data-s]');
    const chart = button?.closest('.chart');
    /** @type {NodeListOf<SVGElement> | undefined} */
    const lines = chart?.querySelectorAll('.ichart svg [data-s]');
    lines?.forEach((line) => {
      line.style.opacity = on && line.dataset.s !== button.dataset.s ? '.18' : '';
    });
  };
  document.addEventListener('pointerover', (e) => highlight(e, true));
  document.addEventListener('pointerout', (e) => highlight(e, false));
}

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  overlay({ el }) {
    ui.overlay[el.dataset.ch] = +el.value || 0;
    redrawCharts();
  },
};
