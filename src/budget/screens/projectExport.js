// Downloading a project: the file is packed first, then handed over with one tap. Phones only allow
// saving or sharing a file right after a tap, and packing many receipts takes too long for that.
import { saveFile } from '../../device.js';
import { $, esc, sheetHTML, toast } from './dom.js';
import { closeLayer } from './overlays.js';
import { ctx } from './state.js';

let packed = null;

export async function exportSheet(project) {
  packed = null;
  $('#layer').innerHTML = sheetHTML(
    'Download everything',
    `<p class="sub" id="pj-pack" role="status">Getting everything ready…</p>`,
    'pjpackform',
  );
  const status = () => $('#pj-pack');
  try {
    const { exportProject } = await import('../../receipts/export.js');
    const result = await exportProject(
      project,
      (id) => ctx.backend.call('receipt', [id]),
      (done, all) => {
        if (status()) status().textContent = `Getting receipt ${done + 1} of ${all}…`;
      },
    );
    if (!status()) return; // they closed it
    const type = 'application/zip';
    packed = new File([result.bytes], `${result.name}.zip`, { type });
    const canShare = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [packed] });
    status()
      .closest('.sheet')
      .insertAdjacentHTML(
        'beforeend',
        `<ul class="pjpacked"><li>Budget, spending and changes as spreadsheets</li><li>${result.receipts} receipt${result.receipts === 1 ? '' : 's'}, in a folder for each category and budget line</li></ul>
      ${result.missing ? `<p class="pjwait">${result.missing} receipt${result.missing === 1 ? ' is' : 's are'} not included, because the device that added ${result.missing === 1 ? 'it' : 'them'} hasn't been online since. Open the app there, then download again.</p>` : ''}
      <p class="sub">The file is not encrypted: keep it somewhere private.</p>
      <div class="btnrow"><button class="btn primary" type="button" data-a="${canShare ? 'pjshare' : 'pjsavezip'}">${canShare ? 'Save or share' : 'Save the file'}</button></div>`,
      );
    status().innerHTML = `<b>${esc(packed.name)}</b> is ready (${(packed.size / 1e6).toFixed(1)} MB).`;
  } catch (e) {
    console.error('Packing the project failed', e);
    if (status()) status().textContent = e.message;
  }
}

/** What each data-a button does. */
export const actions = {
  pjsavezip() {
    saveFile(packed.name, packed, packed.type);
    closeLayer();
    toast('Downloaded');
  },
  async pjshare() {
    try {
      await navigator.share({ files: [packed] });
      closeLayer();
    } catch (e) {
      if (e.name === 'AbortError') return; // they changed their mind
      console.warn('Sharing was refused', e);
      actions.pjsavezip();
    }
  },
};
