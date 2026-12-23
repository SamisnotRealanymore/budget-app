// Trash: deleted transactions wait here until restored or deleted for good.
import { amtHTML } from './activity.js';
import { catBy } from './calc.js';
import { askConfirm } from './confirm.js';
import { esc } from './dom.js';
import { dName, money } from './format.js';
import { ICONS } from './icons.js';
import { data } from './state.js';
import { purgeTrashNow, restoreTrash } from './sync.js';

export function renderTrash() {
  let h = `<div class="pagehead"><div><h2>Trash</h2><p class="sub">Deleted transactions wait here. Restore puts them back exactly as they were.</p></div>${data.trash.length ? `<div class="btnrow" style="margin:0"><button class="btn" data-a="restoreall">Restore all</button><button class="btn danger" data-a="emptytrash">Empty trash</button></div>` : ''}</div>`;
  if (!data.trash.length)
    return (
      h +
      `<div class="empty card">${ICONS.trash}<b>Trash is empty</b><span class="sub">When you delete a transaction it shows up here, so nothing is ever lost by accident.</span></div>`
    );
  const by = {};
  data.trash.forEach((t) => {
    const d = (t.at || '').slice(0, 10) || 'Earlier';
    (by[d] = by[d] || []).push(t);
  });
  Object.keys(by)
    .sort()
    .reverse()
    .forEach((d) => {
      h +=
        `<div class="dayh"><span>Deleted ${d === 'Earlier' ? 'earlier' : d === data.today ? 'today' : dName(d)}</span><span>${by[d].length}</span></div><div class="card flushcard">` +
        by[d]
          .map((t) => {
            const c = catBy(t.cat);
            return `<div class="trow"><i class="dot" style="background:${c ? c.color : 'var(--c9)'}"></i><span class="rd"><b>${esc(t.desc || t.bank || '(no description)')}</b><span>${dName(t.date)} ${t.date.slice(0, 4)} · ${esc(t.account || '')} · ${esc(t.cat || 'no category')}</span></span>${amtHTML(t)}<span class="tbtns"><button class="btn sm" data-a="restore" data-tid="${t.tid}">Restore</button><button class="minibtn" data-a="purge" data-tid="${t.tid}">Delete forever</button></span></div>`;
          })
          .join('') +
        `</div>`;
    });
  return h;
}

/** What each data-a button does. */
export const actions = {
  restore({ el }) {
    restoreTrash([el.dataset.tid]);
  },
  restoreall() {
    restoreTrash(data.trash.map((t) => t.tid));
  },
  purge({ el }) {
    const tid = el.dataset.tid;
    const t = data.trash.find((x) => x.tid === tid);
    askConfirm({
      title: 'Delete forever?',
      lines: [
        `<b>${esc(t?.desc || t?.bank || 'This transaction')}</b>${t ? ` · ${money(t.amount)}` : ''} will be gone for good. It won't be in Trash any more.`,
      ],
      button: 'Delete forever',
      run: () => purgeTrashNow([tid]),
    });
  },
  emptytrash() {
    const n = data.trash.length;
    askConfirm({
      title: 'Empty the trash?',
      lines: [`All ${n} transaction${n === 1 ? '' : 's'} in Trash will be gone for good.`],
      sure: `Yes, delete all ${n} for good`,
      button: 'Empty trash',
      run: () => purgeTrashNow(null),
    });
  },
};
