// A project as one ZIP file: its budget, spending and history as spreadsheets, and every receipt in a
// folder for its category and budget line.
import { strToU8, zipSync } from 'fflate';
import { toCSV } from '../budget/screens/csv.js';

const EXTENSIONS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/svg+xml': 'svg' };
/** A name every computer accepts for a file or folder. */
const safe = (name, fallback = 'Other') =>
  String(name || '')
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 60)
    .trim() || fallback;

const spentOn = (project, lineId) =>
  project.spends.filter((s) => s.line === lineId).reduce((sum, s) => sum + Math.round(s.amount * 100), 0) / 100;

/**
 * @param {any} project as Projects.all() gives it
 * @param {(id: string) => Promise<Uint8Array | null>} getReceipt
 * @param {(done: number, all: number) => void} [progress]
 * @returns {Promise<{ name: string, bytes: Uint8Array<ArrayBuffer>, receipts: number, missing: number }>}
 */
export async function exportProject(project, getReceipt, progress = () => {}) {
  const lines = new Map(project.lines.map((l) => [l.id, l]));
  const files = {};
  const all = project.spends.flatMap((s) => s.receipts).length;
  let receipts = 0;
  let missing = 0;

  /** @type {(string | number)[][]} */
  const spending = [['Date', 'Category', 'Budget line', 'Description', 'Amount', 'Note', 'Receipts']];
  for (const s of [...project.spends].reverse()) {
    const line = lines.get(s.line);
    const folder = line ? `${safe(line.cat)}/${safe(line.name)}` : 'Not in the budget';
    const paths = [];
    for (const r of s.receipts) {
      progress(receipts + missing, all);
      const bytes = await getReceipt(r.id);
      if (!bytes) {
        missing++;
        paths.push('(not saved online yet)');
        continue;
      }
      const base = `Receipts/${folder}/${s.date} ${safe(s.desc, 'Receipt')} ${s.amount.toFixed(2)}`;
      const extension = EXTENSIONS[r.type] || 'bin';
      let path = `${base}.${extension}`;
      for (let n = 2; files[path]; n++) path = `${base} (${n}).${extension}`;
      files[path] = [bytes, { level: 0 }]; // photos and PDFs are already compressed
      paths.push(path);
      receipts++;
    }
    spending.push([
      s.date,
      line?.cat || 'Not in the budget',
      line?.name || '',
      s.desc,
      s.amount,
      s.notes,
      paths.join('; '),
    ]);
  }

  /** @type {(string | number)[][]} */
  const budget = [['Category', 'Budget line', 'Approved', 'Planned', 'Spent', 'Left', 'Quote', 'Buffer', 'Note']];
  const yes = (on) => (on ? 'Yes' : '');
  const difference = (a, b) => Math.round((a - b) * 100) / 100;
  for (const l of project.lines) {
    const spent = spentOn(project, l.id);
    const row = [l.cat, l.name, l.approved ?? '', l.planned, spent, difference(l.planned, spent)];
    budget.push([...row, yes(l.quote), yes(l.buffer), l.notes]);
  }
  const loose = spentOn(project, '');
  if (loose) budget.push(['Not in the budget', '', '', 0, loose, -loose, '', '', '']);
  const planned = project.lines.reduce((sum, l) => sum + l.planned, 0);
  const spent = project.spends.reduce((sum, s) => sum + s.amount, 0);
  budget.push([]);
  budget.push([
    'Total planned and spent',
    '',
    '',
    difference(planned, 0),
    difference(spent, 0),
    difference(planned, spent),
  ]);
  budget.push(['Money for the project', '', '', project.total, difference(spent, 0), difference(project.total, spent)]);

  const history = [['When', 'Change', 'What', 'Before', 'After']];
  for (const c of [...project.log].reverse())
    history.push([c.at.replace('T', ' '), c.action, c.what, c.before ?? '', c.after ?? '']);

  // the mark at the start tells Excel that accents and symbols are UTF-8
  const sheet = (rows) => strToU8('\uFEFF' + toCSV(rows));
  files['Budget.csv'] = sheet(budget);
  files['Spending.csv'] = sheet(spending);
  files['Changes.csv'] = sheet(history);
  return { name: safe(project.name, 'Project'), bytes: zipSync(files), receipts, missing };
}
