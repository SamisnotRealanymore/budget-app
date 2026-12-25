# Budget

A personal budgeting app for a small group of friends, built so that **nobody but you can read your data**: not the database, not the hosting company, and not whoever runs the app.

## How your data stays private

- Your password never leaves your device. The app turns it into two things: a login token (sent to the server to prove it's you) and an encryption key (kept on your device).
- Everything you save is encrypted on your device before it's uploaded. The server only stores scrambled data.
- At sign-up you get a **recovery key**. If you forget your password, it's the only way back in. Nobody can reset it for you, because nobody else can unlock your data.
- The database also refuses to show anyone's rows to anyone else (row level security), as a second wall.
- This code is public so anyone can check what it does. Every change runs automatic security tests.

See [SECURITY.md](SECURITY.md) for the technical details.

## Running it locally (developers)

```sh
npm ci
cp .env.example .env          # fill in a Supabase URL and anon key
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | The app with live reload |
| `npm test` | Unit tests. The database and API tests are skipped unless a server is set (see below) |
| `npm run check` | Lint, formatting and type checks |
| `npm run format` | Fixes the formatting |
| `npm run build` | The production build, in `dist/` |
| `npm run test:e2e` | Every browser test, against a local Supabase (`npm run test:e2e -- screens` for one) |

The database, API and browser tests need Docker and a throwaway Supabase on your own computer. Never point them at the live project.

```sh
npx supabase start
npx playwright install chromium       # once
npm run test:e2e
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npx vitest run tests/db
```

The API tests also need the keys that `npx supabase status` prints; `.github/workflows/ci.yml` shows how. All of this runs on GitHub for every pull request and every change to `main`.

### Where things are

| Path | What is in it |
|---|---|
| `src/main.js`, `src/app/` | Signing in, unlocking, and the account window |
| `src/trial/` | Trying the app without an account: a made-up budget kept in memory only. `/?try` opens it directly |
| `src/session.js`, `src/crypto.js` | Keys and encryption |
| `src/store.js`, `src/merge.js` | The encrypted copy on the device, syncing it, and combining edits from two devices |
| `src/budget/backend.js` | The budget's rules: everything that reads or changes records. It runs on the device, not on a server |
| `src/budget/screens/` | One file per screen. `calc.js` is the budget math, `events.js` routes clicks to the screens |
| `src/budget/iconLibrary.js` | The icons people can pick, and which one fits a name |
| `src/focus.js` | Keyboard and screen reader focus for everything that opens over the page |
| `src/budget/projects.js` | Projects: a budget, its spending and its change log, kept apart from the monthly budget |
| `src/receipts/` | Receipts: reading them on the device, storing them encrypted, and the download |
| `src/alerts/` | The Gmail script for bank alerts, and reading what it sends |
| `supabase/migrations/` | The database |

## Deploying

- **Database:** a Supabase project in the Canada (Central) region. Run the files in `supabase/migrations/` in order (SQL editor). In Authentication settings: confirm email on, minimum password length 64 (the app always sends a 64-character derived token, so this blocks anything else), Site URL = the website's address, **Secure password change** on (a login that is stolen can then not be used to change the password without a fresh sign-in). When an update adds a migration, run it before the new version of the website goes live.
- **Website:** Cloudflare Pages (free, no badge), connected to this GitHub repo. Build command `npm run build`, output folder `dist`, environment variables `NODE_VERSION=22`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key). Security headers come from `dist/_headers`, generated at build time. Never put the `service_role`/secret key anywhere in this project. (Netlify also works via `netlify.toml`, but its free plan adds a "Powered by Netlify" badge.)

## Shipping an update

Other people use this app, so every change that goes live must add an entry at the top of
`src/budget/whatsnew.js` (a new `v`, a short title, and plain-language items). People see it
once, the next time they open the app. GitHub refuses a change to the app without one.
