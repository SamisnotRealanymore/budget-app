# Security design

## Goal

Users should not have to trust the server, the hosting providers, or the app's administrator with their financial data. The server stores only ciphertext and the minimum metadata needed to sync.

## Keys (`src/crypto.js`)

| Key | Made from | Where it lives |
|---|---|---|
| Master key | Argon2id(password, salt = BLAKE2b(email)), 64 MiB, 3 passes | Memory only, wiped after use |
| Login token | KDF(master key, id 1) | Sent to Supabase Auth as the account password (Supabase hashes it again) |
| Wrap key | KDF(master key, id 2) | Memory only |
| Data key | 32 random bytes | Server stores it only wrapped (XChaCha20-Poly1305) by the wrap key and by the recovery key |
| Recovery key | 52 random symbols (~257 bits) | Shown once to the user; never stored |
| Alert key pair | X25519 | Public key on server; secret key encrypted by the data key |

Every item (each transaction, category, rule, goal, month budget and the settings) is its own record. Records whose id must be stable, like a month's budget, get an id derived from the data key, so the server can't tell what they are. Every record is encrypted with XChaCha20-Poly1305 using the data key, with associated data `rec/<user id>/<record id>`, so the server cannot move a ciphertext to another record or another user without detection. All primitives come from libsodium; there is no custom cryptography.

The salt comes from the email address, not from random bytes, so the app can work the key out before it has talked to the server. Two people never share a salt, but someone who knows an email address could prepare guesses for that one account in advance. Argon2id's cost and the 12-character minimum are what make that impractical.

## Proof of the data key

A signed-in session alone must not be enough to damage an account: a stolen session token would otherwise let someone replace the wrapped keys and lock the owner out of their own data for good. So the device derives a **proof** from the data key, and the server keeps only its SHA-256. Saving records and changing the keyring go through `save_records` and `update_keyring`, which refuse without the right proof, and the database turns down direct writes to an account that has one. The proof can be registered once and never replaced. The proof says nothing about the data key, and it can't decrypt anything.

Accounts made before this was added register their proof the first time they unlock after the update, so until then the first device to unlock is trusted.

## Two devices at once (`src/store.js`, `src/merge.js`)

Every save names the version it was based on. If another device saved first, the server refuses it and returns the newer record; the device decrypts it, combines the two edits field by field and saves again. If both changed the same field, this device's value is kept and the app shows what the other one was. The server only compares version numbers and never sees what changed.

## Google sign-in

Google (via Supabase Auth) only proves who the user is. A Google-only account has no login password, so the app asks for a separate **unlock password** the first time; it is turned into the wrap key on the device exactly like a normal password and is never sent to Google or Supabase. The recovery key works the same way. Consequence: Google, or anyone who takes over the Google account, can sign in to the server as the user and could delete or overwrite their ciphertext, but cannot read it without the unlock password or recovery key.

## Face ID / fingerprint unlock (`src/passkey.js`)

Optional, per device. Setting it up creates a passkey for this site on the device and asks it for a secret through the WebAuthn **PRF** extension (only released after Face ID, a fingerprint or the device PIN). That secret, hashed, wraps a copy of the data key that is kept **only on that device** (localStorage). Nothing new is sent to the server. Unlocking checks the unwrapped key against the account's keyring before using it. Signing out or turning it off deletes the device copy. Someone who copies the device's storage gets only ciphertext; they would also need the passkey and the owner's biometric. Devices whose passkeys don't support PRF just keep using the password.

## Trying it without an account (`src/trial/`)

A visitor can use the real screens on a made-up budget. `TrialStore` replaces the encrypted store: it holds the records in the page's memory and has no code that reaches the server or the device's storage, so there is nothing to encrypt and nothing to clean up. Only display choices (theme, currency) are remembered on the device, as they are on the sign-in screen. Importing statements and setting up bank alerts ask for an account first, so real financial data doesn't end up in a budget that isn't saved. Signing up reloads the page; nothing from the sample is carried into the account.

## Bank alerts from Gmail (`src/alerts/`)

Each person runs their own copy of a small Apps Script in their own Google account. Nobody else's inbox is involved, and the app never gets Gmail access.

- The script asks Google only for **read-only** mail access (`gmail.readonly`, set in its manifest), plus permission to make web requests and run on a timer. It reads only emails matching the bank senders the person picked.
- Each email is locked **inside the script** with the person's alert public key: a fresh one-time X25519 key pair and TweetNaCl `box` (X25519 + XSalsa20-Poly1305, the same construction as libsodium's `crypto_box`). Only the alert secret key opens it, and that key is stored encrypted under the data key, so only the person's unlocked devices can read alerts. Random bytes come from SHA-256 over several fresh `Utilities.getUuid()` values (Java's SecureRandom) because Apps Script has no `crypto.getRandomValues`.
- The script sends the locked alert to `drop_alert(token, sealed)`. The **drop-off token** (32 random bytes) is in the script only; the server keeps just its SHA-256. The token can only add sealed alerts for that one person: anonymous callers have no access to `alert_inbox` or `alert_tokens`, and an inbox holds at most 1000 waiting alerts. The token is kept encrypted in the person's own data, so making the script again reuses it; Turn off deletes it, which switches the old script off. After each run the script calls `alert_checkin(token, error)`, which only records when it last ran and its last error (300 characters max), so Settings can show whether pickup is working. The owner can read but not change those two fields.
- The app opens waiting alerts on the device, reads them (`src/alerts/parse.js`), adds each transaction under an id derived from its Gmail message id (so the same alert can never be added twice), and deletes the sealed copies from the server.

## Receipts (`src/receipts/`)

- A receipt is read **on the device**: photos with Tesseract and PDFs with pdf.js, both served from this site with everything they need. The picture is never sent to a reading service.
- Each file is encrypted with the data key on the device, tied to its owner and its own id, before it is saved or uploaded. The server sees its size and when it was saved, not its name, type or contents.
- Files can only be added or removed through `save_receipt` and `delete_receipts`, which need the proof of the data key. The owner can read only their own.
- A receipt added without a connection waits on the device, encrypted, and is sent later. Signing out says so first if one is still waiting.
- Each file, each account and the whole table have a size limit, to protect the shared free tier.
- The backup download holds records only. A project's own download holds its receipts, and those files are **not** encrypted: they are ordinary pictures and PDFs, for handing on.

## Server (`supabase/migrations/`)

- `keyrings` and `records` have row level security enabled **and forced**; policies only match `user_id = auth.uid()`.
- Anonymous users have no privileges on any table. Logged-in users can't delete keyrings or change the alert key pair.
- The server assigns revision numbers and timestamps; clients can't fake them or change a row's owner.
- Record size and per-account record count are capped to protect the shared free tier.
- Once an account has its proof on file, records and wrapped keys can only be written through functions that check it, and records also check the version being replaced.
- Supabase Auth minimum password length is 64, matching the derived token, so raw passwords can't be used.

## Browser

- Strict Content Security Policy (`security-headers.js`): scripts, stylesheets and fonts only from this site; network only to this site and the Supabase project; no framing. Inline `style=""` attributes are allowed (`style-src-attr`) because the screens use them for sizes and colours; they can't run code.
- Fonts are bundled (no third-party requests).
- The data key is held only in memory while unlocked. The app locks after 15 minutes without use or 5 minutes in the background. The on-device cache (IndexedDB) holds ciphertext only and is cleared on sign-out. If something on the device was never uploaded, signing out says so first and asks.

## Tests

- `tests/crypto.test.js`: key derivation, wrong password/recovery key rejection, tamper detection, cross-record and cross-user binding, no secrets in what's stored.
- `tests/alerts.test.js`: runs the real Gmail script with a stand-in Google; checks only the owner can open what it sends, it never resends, it asks only for read-only Gmail; the email reader; adding alerts once.
- `tests/db/security.test.js`: RLS on every table, the alert drop-off (token only adds, can't read, wrong or replaced tokens refused), anon has no access, user A can't read, change, insert into, or delete from user B's data, server-assigned revisions, cascade delete.
- `tests/api/api-security.test.js`: the same through the real Supabase API, plus "the server never receives the password or plaintext".
- `tests/receipts.test.js`, `tests/projects.test.js`: encrypted files, waiting without a connection, reading totals and dates, and the project download.
- `tests/store.test.js`, `tests/merge.test.js`: two devices editing at once, lost connections, and combining edits.
- `tests/backend.test.js`, `tests/calc.test.js`, `tests/money.test.js`, `tests/csv.test.js`: the budget logic that runs on the device (budgets, goals, trash, amounts to the cent, imports that never count a purchase twice).
- `tests/trial.test.js`: the sample budget is complete and up to date on any day of the month.
- `tests/sheetImport.test.js`: reading the Google Sheet export (.xlsx, parsed on the device; the file is never uploaded) and replacing the app's data with it.
- `tests/contrast.test.js`: text is readable on its background in every colour theme, light and dark.
- `tests/e2e/`: the built app in a real browser under the production CSP: accounts and recovery (`flow`), Google-only accounts (`google-like`), Face ID (`faceid`), every screen (`screens`, `debts`, `setup`), bank alerts (`alerts`), looking around without an account (`trial`), and conflicts, warnings and keyboard use (`safety`).

All of them run on GitHub for every pull request and every change to `main`.

## Known limits

- **Code delivery:** a malicious version of the website could capture passwords. Mitigation: public repository, deploys only from it, every change visible. This is inherent to all web-based end-to-end encryption.
- **Metadata:** the server sees each user's email, number of records, sizes and timing.
- **Email account takeover:** someone controlling a user's email could reset the login and delete or overwrite their ciphertext, but can't read it. Settings → Your data → Download a full backup reduces this risk.
- **Lost password and lost recovery key** means the data can't be recovered by anyone.

## Reporting

Found a problem? Please tell the maintainer privately rather than opening a public issue.
