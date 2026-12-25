// "Try a cut": pick something, slide to how much less, and see what that is worth.
import { $, esc } from './dom.js';
import { mShort, money } from './format.js';
import { isEssential } from './insights.js';
import { cutResult, cuttable } from './insightsMath.js';
import { refresh } from './shell.js';
import { ui } from './state.js';

const chosen = (items) => items.find((x) => x.c.name === ui.cutCat) || items[0];

function resultHTML(item) {
  const r = cutResult(item, ui.cutPct);
  const lines = [];
  if (item.times >= 1.5 && r.fewer >= 1)
    lines.push(`That's about ${r.fewer} fewer of your usual ${Math.round(item.times)} purchases a month.`);
  if (r.goal) {
    const sooner = r.goal.sooner ? `, ${r.goal.sooner} month${r.goal.sooner === 1 ? '' : 's'} sooner` : '';
    lines.push(`Put towards ${esc(r.goal.name)}, you'd get there in ${mShort(r.goal.when)}${sooner}.`);
  }
  return `<div class="cutnum"><b class="num">${money(r.year, false)}</b><span>a year · ${money(r.month, false)} a month</span></div>${lines.map((l) => `<p>${l}</p>`).join('')}`;
}

export function cutHTML() {
  const items = cuttable(isEssential);
  if (!items.length) return '';
  const item = chosen(items);
  return `<div class="h4"><h3>Try a cut</h3><span class="note">just a what-if, nothing changes</span></div>
   <div class="card cut"><div class="lg one" role="group" aria-label="What to spend less on">${items.map((x) => `<button data-a="cutcat" data-c="${esc(x.c.name)}" aria-pressed="${x === item}"><i class="dot" style="background:${x.c.color}"></i>${esc(x.c.name)}</button>`).join('')}</div>
   <label class="cutslide"><span>Spend <b class="num" id="cutpct">${ui.cutPct}%</b> less than your usual ${money(item.monthly, false)}</span><input type="range" min="5" max="100" step="5" value="${ui.cutPct}" data-a="cutpct" aria-label="How much less, in percent"></label>
   <div id="cutout" aria-live="polite">${resultHTML(item)}</div></div>`;
}

/** What each data-a button does. */
export const actions = {
  cutcat({ el }) {
    ui.cutCat = el.dataset.c;
    const row = el.parentElement.scrollLeft;
    refresh();
    const again = $('.cut .lg.one');
    if (again) again.scrollLeft = row;
  },
};

/** What each data-a field does while typing or sliding. Only the answer is redrawn, so the slider stays in hand. */
export const inputs = {
  cutpct({ el }) {
    ui.cutPct = +el.value;
    const item = chosen(cuttable(isEssential));
    if (!item) return;
    $('#cutpct').textContent = ui.cutPct + '%';
    $('#cutout').innerHTML = resultHTML(item);
  },
};
