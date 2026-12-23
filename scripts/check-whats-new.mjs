// People are told about every update once, from the list in src/budget/whatsnew.js. This fails when what
// they use changed since a commit but the list didn't.
// Usage: node scripts/check-whats-new.mjs <commit>
import { execFileSync } from 'node:child_process';
import process from 'node:process';

const NOTES = 'src/budget/whatsnew.js';
const base = process.argv[2];
// a new branch has no earlier commit to compare with
if (!base || /^0+$/.test(base)) process.exit(0);

const changed = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n');
const app = changed.filter((file) => /^(src|public)\/|^index\.html$/.test(file));
if (app.length && !changed.includes(NOTES)) {
  console.error(`The app changed, but ${NOTES} has no new note about it:\n  ${app.join('\n  ')}`);
  process.exit(1);
}
