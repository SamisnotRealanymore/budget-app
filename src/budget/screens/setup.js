// First time: a short tour, then picking categories step by step.
import { iconSVG } from '../iconLibrary.js';
import { openAlertSetup } from './alerts.js';
import { catBy, groupOf, isLive } from './calc.js';
import { parseMoneyOr0 } from '../money.js';
import { askConfirm } from './confirm.js';
import { $, esc, focusField, miniIcon, toast } from './dom.js';
import { money } from './format.js';
import { installHTML } from './install.js';
import { closeLayer } from './overlays.js';
import { refresh } from './shell.js';
import { clearUndo, data, ui } from './state.js';
import { enqueue, scheduleSync } from './sync.js';

/** @type {[group: string, about: string, list: [name: string, picked: 0 | 1, fixed: 0 | 1][]][]} */
const CATALOG = [
  [
    'Housing',
    'Where you live.',
    [
      ['Rent / housing', 1, 1],
      ['Home insurance', 0, 1],
      ['Repairs & upkeep', 0, 0],
    ],
  ],
  [
    'Bills',
    'Paid separately from rent, about the same each month.',
    [
      ['Utilities', 1, 1],
      ['Phone & internet', 1, 1],
      ['Insurance', 0, 1],
      ['Car payment', 0, 1],
      ['Childcare', 0, 1],
    ],
  ],
  [
    'Essentials',
    'Other things you need every month.',
    [
      ['Groceries', 1, 0],
      ['Transportation', 1, 0],
      ['Health', 1, 0],
    ],
  ],
  [
    'Non-essentials',
    'Nice to have. Where most savings come from.',
    [
      ['Eating out', 1, 0],
      ['Coffee', 0, 0],
      ['Shopping', 1, 0],
      ['Entertainment', 1, 0],
      ['Subscriptions', 1, 1],
      ['Personal care', 0, 0],
      ['Travel', 0, 0],
      ['Hobbies', 0, 0],
      ['Alcohol & going out', 0, 0],
    ],
  ],
  [
    'Other',
    'Everything else.',
    [
      ['Gifts', 1, 0],
      ['Pets', 0, 0],
      ['Kids', 0, 0],
      ['Donations', 0, 0],
      ['Household', 0, 0],
      ['Miscellaneous', 1, 0],
    ],
  ],
];
/** @type {[name: string, picked: 0 | 1, fixed: 0 | 1, onTheSide: 0 | 1][]} */
const SCHOOL = [
  ['Tuition', 1, 1, 1],
  ['Books & supplies', 1, 0, 0],
  ['School fees', 0, 1, 0],
];
const SIDE_IDEAS = [
  ['Work expenses (paid back)', 'Things your job pays you back for'],
  ['Money lent to others', 'So you remember who owes you'],
  ["Shared bills I'm paid back for", "Your share counts, the rest doesn't"],
];
export let setup = null;
function setupState() {
  const picks = {};
  const have = new Set(
    data.cats
      .filter((c) => (isLive(c) && groupOf(c.group).k === 'expense') || groupOf(c.group).k === 'side')
      .map((c) => c.name.toLowerCase()),
  );
  const fresh = !data.txns.length;
  CATALOG.forEach(([g, , list]) =>
    list.forEach(([n, on, fx]) => {
      const nm = n === 'Rent / housing' && have.has('rent') ? 'Rent' : n;
      picks[nm] = {
        name: nm,
        group: g,
        on: fresh ? have.has(nm.toLowerCase()) || !!on : have.has(nm.toLowerCase()),
        fixed: !!fx,
        side: false,
        def: data.defaults[nm] || 0,
      };
    }),
  );
  // keep anything the person already has that isn't in the list
  data.cats
    .filter((c) => isLive(c) && (groupOf(c.group).k === 'expense' || groupOf(c.group).k === 'side'))
    .forEach((c) => {
      if (!picks[c.name] && !SCHOOL.some((x) => x[0] === c.name))
        picks[c.name] = {
          name: c.name,
          group: c.realGroup || c.group,
          on: true,
          fixed: !!c.fixed,
          side: groupOf(c.group).k === 'side',
          def: data.defaults[c.name] || 0,
        };
    });
  if (picks.Rent) picks.Rent.group = 'Housing';
  const school = {};
  SCHOOL.forEach(([n, on, fx, side]) => {
    const had = have.has(n.toLowerCase());
    school[n] = { name: n, group: 'School', on: had || !!on, fixed: !!fx, side: !!side, def: data.defaults[n] || 0 };
  });
  const schoolOn = SCHOOL.some(([n]) => have.has(n.toLowerCase()));
  SIDE_IDEAS.forEach(([n]) => {
    if (!picks[n]) picks[n] = { name: n, group: 'Other', on: false, fixed: false, side: true, def: 0, idea: true };
  });
  return {
    step: 0,
    picks,
    school,
    schoolOn,
    income: data.cats.filter((c) => c.group === 'Income').map((c) => c.name),
    extra: '',
  };
}

/** @type {[title: string, text: string, icon: string, draw?: () => string][]} */
const TOUR = [
  [
    'Your budget, private',
    "Everything you type is locked on your phone before it's saved. Nobody else can read it, not even the person who runs the app.",
    'lock',
  ],
  ['Put it on your home screen', '', 'phone', () => installHTML()],
  [
    'Overview',
    "The dark card shows what's left to spend this month and about how much a day. Below it: what needs your attention and each category.",
    'home',
  ],
  [
    'Activity, Budget and Goals',
    "Activity is every transaction. Budget is your plan for the month. Goals is what you're saving for. Debt (in the menu) tracks what you owe.",
    'pie',
  ],
  [
    'Transactions come in by themselves',
    'Connect your Gmail bank alerts and purchases show up within minutes. You can also add one by hand or import a statement.',
    'mail',
  ],
];
function openTour(thenSetup) {
  setup = setup || {};
  setup.tour = 0;
  setup.thenSetup = thenSetup;
  drawTour();
}

export function drawTour() {
  const i = setup.tour,
    [t, b, e, fn] = TOUR[i],
    last = i === TOUR.length - 1;
  $('#layer').innerHTML =
    `<div class="onb" role="dialog" aria-modal="true" aria-label="Welcome tour"><div class="onbin">
   <div class="onbtop"><span class="dots">${TOUR.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><button class="link" data-a="tourskip">${setup.thenSetup ? 'Skip tour' : 'Close'}</button></div>
   <div class="onbhero"><span class="onbemo" aria-hidden="true">${iconSVG(e)}</span><h2>${esc(t)}</h2>${fn ? `<div class="onbtext">${fn()}</div>` : `<p>${esc(b)}</p>`}</div>
   <div class="onbbtns">${i ? `<button class="btn" data-a="tourback">Back</button>` : '<span></span>'}<button class="btn primary" data-a="tournext">${last ? (setup.thenSetup ? 'Set up my budget' : 'Done') : 'Next'}</button></div></div></div>`;
}

export function openSetup() {
  setup = setupState();
  openTour(true);
}

const SETUP_STEPS = ['cats', 'school', 'side', 'fixed', 'money', 'finish'];
function suList() {
  return Object.values(setup.picks)
    .filter((p) => p.on)
    .concat(setup.schoolOn ? Object.values(setup.school).filter((p) => p.on) : []);
}

function drawSetup() {
  const st = SETUP_STEPS[setup.step];
  let body = '',
    title = '',
    sub = '';
  const chk = (p, key, where) =>
    `<label class="pick ${p.on ? 'on' : ''}"><input type="checkbox" data-a="supick" data-w="${where}" data-n="${esc(p.name)}" ${p.on ? 'checked' : ''}><span>${miniIcon(p.name, 'var(--accent)')}${esc(p.name)}</span></label>`;
  if (st === 'cats') {
    title = 'Pick your categories';
    sub = 'Tick what you spend on. You can rename, add or remove any of these later.';
    body =
      CATALOG.map(([g, note]) => {
        const ps = Object.values(setup.picks).filter((p) => p.group === g && !p.idea);
        return `<section class="sugrp"><h3>${esc(g)}</h3><p class="sub">${esc(note)}</p><div class="picks">${ps.map((p) => chk(p, 'on', 'picks')).join('')}</div></section>`;
      }).join('') +
      (() => {
        const own = Object.values(setup.picks).filter((p) => !CATALOG.some(([g]) => g === p.group) && !p.idea);
        return own.length
          ? `<section class="sugrp"><h3>Yours</h3><div class="picks">${own.map((p) => chk(p, 'on', 'picks')).join('')}</div></section>`
          : '';
      })() +
      `<form class="suadd" data-a="suadd"><input class="in" id="su-new" placeholder="Add your own, e.g. Gym" autocomplete="off"><select class="in" id="su-newg">${CATALOG.map(([g]) => `<option>${g}</option>`).join('')}</select><button class="btn" type="submit">Add</button></form>`;
  }
  if (st === 'school') {
    title = 'Are you in school?';
    sub = 'Off unless you need it. Turn it on to track tuition and school costs.';
    body =
      `<label class="bigtoggle"><input type="checkbox" data-a="suschool" ${setup.schoolOn ? 'checked' : ''}><span><b>I'm a student</b><small>Adds a School group</small></span></label>` +
      (setup.schoolOn
        ? `<div class="picks">${Object.values(setup.school)
            .map((p) => chk(p, 'on', 'school'))
            .join(
              '',
            )}</div><p class="sub">Tuition is kept <b>on the side</b> by default: it's tracked, but not counted in your monthly spending, since it's usually paid from loans or savings. You can change that on the next step.</p>`
        : '');
  }
  if (st === 'side') {
    title = "Track it, but don't count it";
    sub =
      'Some money you want to see, but not inside your monthly budget. Those are kept on the side: they get their own summary and stay out of your spending totals.';
    const list = suList().filter((p) => !p.idea);
    body = `<div class="rows">${list.map((p) => `<label class="trow"><span>${esc(p.name)}</span><input type="checkbox" class="sw" data-a="suflag" data-f="side" data-n="${esc(p.name)}" ${p.side ? 'checked' : ''} aria-label="Keep ${esc(p.name)} on the side"></label>`).join('')}</div>
      <h3 class="suh">Ideas</h3><div class="rows">${SIDE_IDEAS.map(([n, why]) => {
        const p = setup.picks[n];
        return `<label class="trow"><span>${esc(n)}<small>${esc(why)}</small></span><input type="checkbox" class="sw" data-a="supick" data-w="picks" data-n="${esc(n)}" ${p.on ? 'checked' : ''} aria-label="Track ${esc(n)}"></label>`;
      }).join('')}</div>`;
  }
  if (st === 'fixed') {
    title = 'Which are fixed bills?';
    sub =
      'The usual ones are already switched on, so just check them. A fixed bill costs about the same every month, like rent, insurance or a loan payment. The app counts those in full when it guesses where your month will land, and never tells you to cut them. Everything else is spread across the month.';
    body = `<div class="rows">${suList()
      .filter((p) => !p.side)
      .map(
        (p) =>
          `<label class="trow"><span>${esc(p.name)}</span><input type="checkbox" class="sw" data-a="suflag" data-f="fixed" data-n="${esc(p.name)}" ${p.fixed ? 'checked' : ''} aria-label="${esc(p.name)} is a fixed bill"></label>`,
      )
      .join('')}</div>`;
  }
  if (st === 'money') {
    title = 'Your monthly budget';
    sub = 'Roughly how much for each, per month. Leave any blank and fill it in later from Budget → Edit budgets.';
    const list = suList().filter((p) => !p.side);
    const tot = list.reduce((s, p) => s + (+p.def || 0), 0);
    body = `<div class="field"><label for="su-inc">Usual monthly income (optional)</label><input class="in num" id="su-inc" inputmode="decimal" value="${setup.inc || ''}" placeholder="e.g. 2000" data-a="suinc"></div>
      <div class="rows">${list.map((p) => `<label class="trow"><span>${esc(p.name)}${p.fixed ? '<small>fixed bill</small>' : ''}</span><span class="suamt"><span>$</span><input class="num" inputmode="decimal" data-a="sudef" data-n="${esc(p.name)}" value="${p.def || ''}" placeholder="0" aria-label="${esc(p.name)} budget"></span></label>`).join('')}</div>
      <p class="sutot" id="su-tot">${sutot(tot)}</p>`;
  }
  if (st === 'finish') {
    title = 'Almost done';
    sub = 'Two optional extras. You can do both later from the menu and Settings.';
    body = `<div class="rows"><button class="trow linkrow" data-a="sudone" data-then="debt"><span>Add your debts<small>Credit cards, student loans, car loans. See what's due and when you'll be debt-free.</small></span><span>›</span></button>
      <button class="trow linkrow" data-a="sudone" data-then="alerts"><span>Connect bank alerts from Gmail<small>Purchases show up by themselves. Best done on a computer, about 5 minutes.</small></span><span>›</span></button></div>`;
  }
  const n = SETUP_STEPS.length,
    last = st === 'finish';
  $('#layer').innerHTML =
    `<div class="onb" role="dialog" aria-modal="true" aria-label="Set up your budget"><div class="onbin wide">
   <div class="onbtop"><span class="sustep">Step ${setup.step + 1} of ${n}</span><button class="link" data-a="suskip">Skip setup</button></div>
   <div class="meter suprog"><i style="width:${((setup.step + 1) / n) * 100}%"></i></div>
   <h2>${esc(title)}</h2><p class="sub">${sub}</p><div class="subody">${body}</div>
   <div class="onbbtns">${setup.step ? `<button class="btn" data-a="suback">Back</button>` : '<span></span>'}<button class="btn primary" data-a="${last ? 'sudone' : 'sunext'}">${last ? 'Start using the app' : 'Next'}</button></div></div></div>`;
}

function drawSetupTotal() {
  const total = suList()
    .filter((p) => !p.side)
    .reduce((sum, p) => sum + (+p.def || 0), 0);
  $('#su-tot').innerHTML = sutot(total);
}

function sutot(tot) {
  const inc = +setup.inc || 0;
  return `Total ${money(tot, false)} a month${inc ? ` · ${tot <= inc ? `${money(inc - tot, false)} left over from your income` : `<span class="over">${money(tot - inc, false)} more than your income</span>`}` : ''}`;
}

function suFind(n) {
  return setup.picks[n] || setup.school[n];
}

function finishSetup(then) {
  const list = suList().map((p) => ({
    name: p.name,
    group: p.group,
    def: +p.def || 0,
    side: !!p.side,
    fixed: !!p.fixed,
  }));
  closeLayer();
  data.setupDone = true;
  clearUndo();
  enqueue(
    'applySetup',
    [{ cats: list, income: setup.income.length ? setup.income : ['Paycheque', 'Other income'] }],
    () => {
      scheduleSync(100);
      toast('Your budget is set up');
    },
  );
  if (then === 'debt') {
    ui.tab = 'debt';
    refresh();
  } else if (then === 'alerts') {
    ui.tab = 'settings';
    refresh();
    setTimeout(() => openAlertSetup(), 400);
  }
  setup = null;
}

/** What each data-a button does. */
export const actions = {
  tour() {
    openTour(false);
  },
  tournext() {
    if (setup.tour < TOUR.length - 1) {
      setup.tour++;
      drawTour();
    } else if (setup.thenSetup) {
      setup.step = 0;
      drawSetup();
    } else {
      closeLayer();
      setup = null;
    }
  },
  tourback() {
    setup.tour = Math.max(0, setup.tour - 1);
    drawTour();
  },
  tourskip() {
    if (setup.thenSetup) {
      setup.step = 0;
      drawSetup();
    } else {
      closeLayer();
      setup = null;
    }
  },
  sunext() {
    if (SETUP_STEPS[setup.step] === 'cats' && !suList().length) {
      toast('Pick at least one category');
      return;
    }
    setup.step++;
    drawSetup();
    $('.onb')?.scrollTo(0, 0);
  },
  suback() {
    setup.step = Math.max(0, setup.step - 1);
    drawSetup();
  },
  suskip() {
    askConfirm({
      title: 'Skip setup?',
      lines: [
        'You start with a simple set of categories, and what you picked here is not saved. You can run setup again from Help.',
      ],
      keep: 'Keep going',
      button: 'Skip setup',
      canUndo: true,
      run() {
        closeLayer();
        data.setupDone = true;
        enqueue('applySetup', [null]);
        setup = null;
      },
    });
  },
  sudone({ el }) {
    finishSetup(el.dataset.then || '');
  },
  setup() {
    openSetup();
  },
};

/** What each data-a form does when submitted. */
export const forms = {
  suadd() {
    if (!setup) return;
    const n = $('#su-new').value.trim();
    if (!n) return;
    if (suFind(n) || (catBy(n) && !setup.picks[n])) {
      toast(`${n} is already there`);
      return;
    }
    setup.picks[n] = { name: n, group: $('#su-newg').value, on: true, fixed: false, side: false, def: 0 };
    drawSetup();
    focusField('#su-new');
  },
};

/** What each data-a field, or #id field, does while typing. */
export const inputs = {
  suinc({ el }) {
    setup.inc = parseMoneyOr0(el.value);
    drawSetupTotal();
  },
  sudef({ el }) {
    const p = suFind(el.dataset.n);
    if (p) p.def = parseMoneyOr0(el.value);
    drawSetupTotal();
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  supick({ el }) {
    const p = (el.dataset.w === 'school' ? setup.school : setup.picks)[el.dataset.n];
    if (!p) return;
    p.on = el.checked;
    el.closest('.pick')?.classList.toggle('on', el.checked);
  },
  suschool({ el }) {
    setup.schoolOn = el.checked;
    drawSetup();
  },
  suflag({ el }) {
    const p = suFind(el.dataset.n);
    if (p) p[el.dataset.f] = el.checked;
  },
};
