// Page-wide listeners. Buttons, forms and fields carry a data-a name (or an id); each screen exports
// what it does with the ones it draws, and they are looked up here.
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
import * as iconPickerScreen from './iconPicker.js';
import * as insightsCutScreen from './insightsCut.js';
import * as insightsMonthScreen from './insightsMonth.js';
import * as insightsPartsScreen from './insightsParts.js';
import * as insightsScreen from './insights.js';
import * as installScreen from './install.js';
import * as navScreen from './nav.js';
import * as newsScreen from './news.js';
import * as overlaysScreen from './overlays.js';
import * as overviewScreen from './overview.js';
import * as pickerScreen from './picker.js';
import * as projectExportScreen from './projectExport.js';
import * as projectFormsScreen from './projectForms.js';
import * as projectsScreen from './projects.js';
import * as reportScreen from './report.js';
import * as settingsScreen from './settings.js';
import * as setupScreen from './setup.js';
import * as sheetImportScreen from './sheetImport.js';
import * as shellScreen from './shell.js';
import * as statementImportScreen from './statementImport.js';
import * as syncScreen from './sync.js';
import * as trashScreen from './trash.js';
import { closeConfirm, isAsking } from './confirm.js';
import { $, closest } from './dom.js';
import { saveDraft } from './editor.js';
import { backOv, closeLayer } from './overlays.js';
import { closeSideOverlay } from './shell.js';
import { ui } from './state.js';

const SCREENS = [
  activityScreen,
  alertsScreen,
  budgetScreen,
  categoriesScreen,
  chartsScreen,
  confirmScreen,
  debtsScreen,
  drillScreen,
  editorScreen,
  findScreen,
  goalsScreen,
  iconPickerScreen,
  insightsCutScreen,
  insightsMonthScreen,
  insightsPartsScreen,
  insightsScreen,
  installScreen,
  navScreen,
  newsScreen,
  overlaysScreen,
  overviewScreen,
  pickerScreen,
  projectExportScreen,
  projectFormsScreen,
  projectsScreen,
  reportScreen,
  settingsScreen,
  setupScreen,
  sheetImportScreen,
  shellScreen,
  statementImportScreen,
  syncScreen,
  trashScreen,
];

/** Everything the screens export under one name, as one lookup. Two screens claiming a name is a bug. */
function collect(kind) {
  const all = {};
  for (const screen of SCREENS)
    for (const [name, handler] of Object.entries(screen[kind] || {})) {
      if (all[name]) throw new Error(`Two screens handle "${name}" (${kind})`);
      all[name] = handler;
    }
  return all;
}

export function listen() {
  const actions = collect('actions');
  const forms = collect('forms');
  const inputs = collect('inputs');
  const changes = collect('changes');

  document.addEventListener('click', (event) => {
    const el = closest(event, '[data-a]');
    if (!el) return;
    const action = el.dataset.a;
    if (!ui.loaded && action !== 'retry') return;
    actions[action]?.({ el, id: Number(el.dataset.id), action, event });
  });
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = /** @type {HTMLFormElement} */ (event.target);
    forms[form.dataset.a]?.({ form });
  });
  const lookUp = (handlers) => (event) => {
    const el = event.target;
    (handlers[el.dataset.a] || handlers['#' + el.id])?.({ el });
  };
  document.addEventListener('input', lookUp(inputs));
  document.addEventListener('change', lookUp(changes));

  document.addEventListener('keydown', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    if (e.key === 'Escape') {
      if (isAsking()) closeConfirm();
      else if ($('#layer').innerHTML) closeLayer();
      else if (document.body.classList.contains('sideopen')) closeSideOverlay();
      else if (ui.ov) backOv();
      return;
    }
    if (e.key === 'Enter' && ui.draft && target.matches('#layer input:not([type=checkbox])')) {
      e.preventDefault();
      saveDraft();
    } else if ((e.key === 'Enter' || e.key === ' ') && target.classList?.contains('tx')) {
      // transaction rows act as buttons
      e.preventDefault();
      target.click();
    }
  });
}
