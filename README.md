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

Tests:

```sh
npm test                                                     # encryption tests
DATABASE_URL=postgres://postgres@localhost:5432/postgres npm test   # + database security tests
npx supabase start            # then see .github/workflows/ci.yml for the API security tests
node tests/e2e/flow.mjs       # full browser walk-through against a local Supabase
node tests/e2e/screens.mjs    # every budget screen: add, budget, goals, trash, import, settings/themes, second device
node tests/e2e/faceid.mjs     # Face ID / fingerprint unlock with a virtual passkey
```

## Deploying

- **Database:** a Supabase project in the Canada (Central) region. Run the files in `supabase/migrations/` in order (SQL editor). In Authentication settings: confirm email on, minimum password length 64 (the app always sends a 64-character derived token, so this blocks anything else), Site URL = your Netlify address.
- **Website:** Cloudflare Pages (free, no badge), connected to this GitHub repo. Build command `npm run build`, output folder `dist`, environment variables `NODE_VERSION=22`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key). Security headers come from `dist/_headers`, generated at build time. Never put the `service_role`/secret key anywhere in this project. (Netlify also works via `netlify.toml`, but its free plan adds a "Powered by Netlify" badge.)

## Shipping an update

Other people use this app, so every change that goes live must add an entry at the top of
`src/budget/whatsnew.js` (a new `v`, a short title, and plain-language items). People see it
once, the next time they open the app. `tests/whatsnew.test.js` checks the list is well formed.
