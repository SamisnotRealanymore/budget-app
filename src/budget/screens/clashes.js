// Two devices changed the same thing before they could sync. This device's version was kept; show the
// other one, so nothing is replaced without the person knowing.
import { $, esc, sheetHTML } from './dom.js';
import { dName, money } from './format.js';
import { isAsking } from './confirm.js';
import { ctx, ui } from './state.js';

const FIELDS = {
  cat: 'Category',
  desc: 'Description',
  amount: 'Amount',
  account: 'Account',
  notes: 'Note',
  date: 'Date',
  name: 'Name',
  group: 'Group',
  def: 'Default budget',
  target: 'Target',
  monthly: 'Monthly plan',
  due: 'Due',
  start: 'Saved before tracking',
  balance: 'Balance',
  rate: 'Interest rate',
  min: 'Minimum payment',
  total: 'Money for the project',
  planned: 'Planned',
  approved: 'Approved amount',
  from: 'Starts',
  until: 'Ends',
};
const MONEY = new Set([
  'amount',
  'def',
  'target',
  'monthly',
  'start',
  'balance',
  'min',
  'total',
  'planned',
  'approved',
]);

const titleOf = (v) =>
  v.kind === 'tx'
    ? `${v.desc || v.bank || 'Transaction'}, ${dName(v.date)}`
    : v.kind === 'budget'
      ? `Budget for ${v.month}`
      : v.kind === 'pspend'
        ? `${v.desc || 'Project spending'}, ${dName(v.date)}`
        : v.name || 'Settings';

const show = (field, value) => {
  if (value === undefined || value === '' || value === null) return 'nothing';
  if (typeof value === 'object') return 'different settings';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  return MONEY.has(field) || field.startsWith('values.') ? money(Number(value)) : String(value);
};

const nameOf = (field) => FIELDS[field] || field.replace(/^(values|prefs)\./, '');

/** Only things the person set themselves; bookkeeping fields would just confuse. */
const visible = ({ field }) => !!FIELDS[field] || /^(values|prefs)\./.test(field);

let waiting = [];
export function showClashes() {
  waiting.push(...ctx.takeClashes().filter((c) => c.clashes.some(visible)));
  if (!waiting.length || !ui.loaded || ui.draft || isAsking() || $('#layer').innerHTML) return;
  const list = waiting;
  waiting = [];
  $('#layer').innerHTML = sheetHTML(
    'Changed on two devices',
    `<p class="sub">You changed the same thing here and on another device. What you did on this device was kept. If the other version was right, edit it again.</p>
    <div class="news">${list
      .slice(0, 20)
      .map(
        ({ value, clashes }) =>
          `<section class="newsitem"><h3>${esc(titleOf(value))}</h3><ul>${clashes
            .filter(visible)
            .map(
              (c) =>
                `<li>${esc(nameOf(c.field))}: kept <b>${esc(show(c.field, c.kept))}</b>, the other device had <b>${esc(show(c.field, c.other))}</b></li>`,
            )
            .join('')}</ul></section>`,
      )
      .join(
        '',
      )}</div><div class="btnrow"><button class="btn primary" type="button" data-a="close">Got it</button></div>`,
    'clashform',
  );
}
