// Runs the browser walk-throughs: builds the app against the local Supabase, serves it, and runs each
// script in its own browser, a few at a time.
//
//   npx supabase start
//   npm run test:e2e                      # all of them
//   npm run test:e2e -- screens safety    # only these
//
// JOBS=2 runs fewer at once. SHOTS=folder saves screenshots, one folder per script.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { build, preview } from 'vite';

const HERE = import.meta.dirname;
const NOT_TESTS = ['helpers.mjs', 'run.mjs'];
const all = fs
  .readdirSync(HERE)
  .filter((file) => file.endsWith('.mjs') && !NOT_TESTS.includes(file))
  .map((file) => path.basename(file, '.mjs'));
const names = process.argv.slice(2).length ? process.argv.slice(2) : all;
const unknown = names.filter((name) => !all.includes(name));
if (unknown.length) throw new Error(`No such test: ${unknown.join(', ')}. There is: ${all.join(', ')}`);

/** The address and keys of the Supabase running on this computer. */
function localSupabase() {
  const text = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const env = Object.fromEntries([...String(text).matchAll(/^(\w+)="?(.*?)"?$/gm)].map((m) => [m[1], m[2]]));
  const host = new URL(env.API_URL).hostname;
  if (!['127.0.0.1', 'localhost'].includes(host)) throw new Error('These tests only run against a local Supabase');
  return env;
}

const supabase = localSupabase();
process.env.VITE_SUPABASE_URL = supabase.API_URL;
process.env.VITE_SUPABASE_ANON_KEY = supabase.ANON_KEY;
await build({ logLevel: 'error' });
// the emails link back to this address, see supabase/config.toml
const server = await preview({ preview: { port: 4173, strictPort: true } });
const env = {
  ...process.env,
  APP_URL: 'http://localhost:4173',
  SUPABASE_TEST_URL: supabase.API_URL,
  SUPABASE_TEST_ANON_KEY: supabase.ANON_KEY,
  SUPABASE_TEST_SERVICE_KEY: supabase.SERVICE_ROLE_KEY,
  SUPABASE_TEST_DB_URL: supabase.DB_URL,
};

function runOne(name) {
  const started = Date.now();
  const args = [path.join(HERE, `${name}.mjs`)];
  if (process.env.SHOTS) {
    const folder = path.resolve(process.env.SHOTS, name);
    fs.mkdirSync(folder, { recursive: true });
    args.push(folder);
  }
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { env, timeout: 5 * 60 * 1000 });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => {
      const seconds = Math.round((Date.now() - started) / 1000);
      console.log(`${code === 0 ? 'ok    ' : 'FAILED'} ${name} (${seconds}s)`);
      if (code !== 0) console.log(output);
      done(code === 0);
    });
  });
}

const waiting = [...names];
let failed = 0;
async function worker() {
  while (waiting.length) if (!(await runOne(waiting.shift()))) failed++;
}
await Promise.all(Array.from({ length: Number(process.env.JOBS) || 3 }, worker));
await server.close();
console.log(failed ? `${failed} of ${names.length} failed` : `All ${names.length} passed`);
process.exit(failed ? 1 : 0);
