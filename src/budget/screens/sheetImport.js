// Bringing over the old Google Sheet: pick the file, check the preview, import.
import { readBudgetSheet } from '../sheetImport.js';
import { curYm } from './calc.js';
import { askConfirm } from './confirm.js';
import { $, esc, toast } from './dom.js';
import { CLOSE } from './icons.js';
import { closeLayer } from './overlays.js';
import { closeSideOverlay } from './shell.js';
import { data, needsAccount, ui } from './state.js';
import { enqueue, scheduleSync } from './sync.js';

let sheet = null;
function openSheetImport() {
  sheet = null;
  ui.draft = null;
  drawSheetImport();
}

function drawSheetImport(err) {
  const p = sheet && sheet.summary;
  const fmt = (n) => n.toLocaleString();
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet" role="dialog" aria-modal="true" aria-label="Import from Google Sheet">
   <div class="sheethead"><h2>Import from Google Sheet</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   ${
     !sheet
       ? `<p class="sub" style="margin:0">In your Budget_System sheet choose <b>File → Download → Microsoft Excel (.xlsx)</b>, then pick that file here. It's read on this device only, then encrypted before it's saved.</p>
   <label class="filebtn" for="sheetfile">Choose the .xlsx file<input type="file" id="sheetfile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>`
       : `<div class="notebox"><b>Found in your sheet</b><br>${fmt(p.tx)} transactions${p.from ? ` (${esc(p.from)} to ${esc(p.to)})` : ''}<br>${p.cats} categories · ${p.months} months of budgets · ${p.rules} rules · ${p.goals} goals${p.trash ? ` · ${p.trash} in trash` : ''}<br>Accounts: ${sheet.accounts.map(esc).join(', ') || 'none'}</div>
   ${sheet.warnings.length ? `<p class="sub" style="margin:0">${sheet.warnings.map(esc).join('<br>')}</p>` : ''}
   <p style="margin:0">This <b>replaces</b> what's in the app now${data.txns.length ? ` (${fmt(data.txns.length)} transaction${data.txns.length === 1 ? '' : 's'})` : ''} with your sheet. Your theme and sign-in stay as they are.</p>
   <div class="actions"><button class="btn" data-a="sheetimp">Pick another file</button><div class="grow"><button class="btn primary" data-a="sheetgo">Replace with my sheet</button></div></div>`
   }
   ${err ? `<p class="over" role="alert" style="margin:0">${esc(err)}</p>` : ''}
  </div></div>`;
  const f = $('#sheetfile');
  if (f)
    f.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        sheet = readBudgetSheet(await file.arrayBuffer());
        drawSheetImport();
      } catch (x) {
        sheet = null;
        drawSheetImport(x.message || String(x));
      }
    });
}

/** What each data-a button does. */
export const actions = {
  sheetimp() {
    if (needsAccount('Your real transactions belong in your own budget, so importing needs an account.')) return;
    closeSideOverlay();
    openSheetImport();
  },
  sheetgo() {
    if (!sheet) return;
    const plan = sheet;
    askConfirm({
      title: 'Replace everything?',
      lines: [
        `All ${data.txns.length.toLocaleString()} transactions, your categories, budgets, rules and goals in the app are <b>deleted</b> and replaced with the ${plan.tx.length.toLocaleString()} from your sheet.`,
        'If you might want them back, download a full backup first (Settings → Your data).',
      ],
      sure: 'I understand everything in the app now will be deleted',
      button: 'Delete and replace',
      run: () => {
        closeLayer();
        sheet = null;
        toast(`Importing ${plan.tx.length.toLocaleString()} transactions…`);
        enqueue('replaceWithSheet', [plan], () => {
          ui.tab = 'overview';
          ui.month = curYm();
          toast(`Done. Your sheet is in, encrypted.`);
          scheduleSync(50);
        });
      },
    });
  },
};
