# Security audit and remediation · Khatwa

Date: 2026-12-04 · Baseline: git tag `pre-security-audit` (commit 9828f82) · Scope: the whole repository (React + Vite PWA, IndexedDB, client-side encryption, no backend).

Threat model: two people, each on their own device, no sync. The goals are to keep data confidential on a lost, shared, or borrowed device, and to make sure the app never loses or corrupts its own data. Out of scope: a compromised OS, a malicious browser extension, or an attacker who controls the device while the account is unlocked.

## 1. Confirmed issues (fixed)

| # | Severity | Issue | Where | Evidence (before) | Fix | Test |
|---|---|---|---|---|---|---|
| 1 | High | A malformed backup import permanently breaks the login screen (persistent local DoS; recovering means clearing site data, which deletes **all** accounts) | `db.js` `importBackup` only checked that fields existed; `Auth.jsx` calls `u.name.slice` | Imported `{"user":{"name":123,…}}`, reloaded the page: blank page, `j.name.slice is not a function` | `parseBackup()` checks types, base64 shape, IV length, iteration bounds, version, and a 5MB size limit, and writes nothing if anything fails. `listUsers()` skips corrupt records instead of crashing | `db.test.js` (16 malformed inputs, plus a corrupt stored record), e2e #7 |
| 2 | High | Saving fails once encrypted data passes about 124KB, so new edits are silently lost | `crypto.js` `toB64` used `String.fromCharCode(...buf)` | Chromium threw `RangeError` at 123,984 bytes. The regression test fails on the old code | Chunked base64 encoding. The output format is byte-for-byte identical, so existing data stays compatible | `crypto.test.js` (2MB, plus sizes around the chunk boundary), `db.test.js`, e2e #2 (about 160KB of notes) |
| 3 | High | Importing a backup whose name matches an existing account overwrites that account without asking | `db.js` `importBackup` (`existing` branch) | Code path: it replaced `data:<id>` and the salt/check silently | Import now raises `ImportConflict`. The UI offers "add as new account (نسخة)", "replace" (with a warning), or "cancel" | `db.test.js` regression #3, e2e #8 |
| 4 | Medium | Deleting an account leaves its encrypted data on disk | `Settings.jsx` called `deleteUser()` then `lock()`, and `lock()` → `flush()` → `saveData` rewrote `data:<id>` | `data:jchoxkExAiLj` was still in IndexedDB after the delete | `removeAccount()` cancels pending saves, drains the save queue, then deletes. `saveData` refuses to write for an account that no longer exists | `db.test.js` regression #4, e2e #6 |
| 5 | Medium | Multi-record writes were not atomic: being interrupted during a password change could leave data encrypted under the new key next to the old salt (account lost) | `db.js` `changePassword`, `createUser`, `deleteUser`, `importBackup` used separate `set` calls | Code path (separate transactions) | Each operation now runs in one IndexedDB `readwrite` transaction | `db.test.js` (password change, delete). Interrupting a transaction mid-write was not simulated |
| 6 | Medium | Autosaves could finish out of order, so an older snapshot could overwrite a newer one. A save queued with the old key during a password change could also write after the change | `App.jsx` `flush` (async encrypt, then write, not serialized) | Code path | A serialized save queue that reads the session key at write time. The password change runs as an exclusive step inside the queue, and edits are re-queued if it fails | e2e #9 (password change keeps data). Concurrency is not stress-tested |
| 7 | Medium (dev only) | `npm audit`: 5 vulnerabilities (1 high: vite 5.4.21 dev server; 4 moderate: esbuild, glob, minimatch, workbox-build). `--omit=dev` reported 0, so nothing shipped to users | `package.json` | `npm audit` output | vite 6.4.6. `overrides`: glob ^14, minimatch ^11.0.8. No `--force`. Tests use Node's built-in runner (adding vitest would have brought in 2 critical advisories) | `npm audit` → 0, build OK, 29 precache entries as before |
| 8 | Low | PBKDF2 at 310,000 iterations, below OWASP 2023 (600,000 for SHA-256) | `crypto.js` | Code | 600,000 for new accounts and password changes. The iteration count is stored per account, so old accounts still open. Imported and stored values are bounded to 100k–5M | `crypto.test.js`, `db.test.js` legacy test, old→new browser compat test |
| 9 | Low | Minimum password length was 6 | `Auth.jsx`, `Settings.jsx` | Code | 12 for new accounts and password changes. Existing passwords still work | e2e #1, compat test (6-char legacy password opens) |
| 10 | Low | Decrypted data was not shape-checked, so corrupt data could crash screens | `App.jsx` → screens | Code | `normalizeData()` fixes types without truncating or dropping valid content, and ignores `__proto__`/`constructor` keys | `model.test.js` (garbage input, prototype pollution, no truncation) |
| 11 | Low | No Content-Security-Policy | `index.html` | Code | Build-only CSP meta (`default-src 'self'`, no inline script, `connect-src 'self'`, `object-src 'none'`, `form-action 'none'`) plus `referrer: no-referrer`. It is not applied in dev, because Vite needs inline scripts there | e2e: 0 CSP violations across the full flow |
| 12 | Low | The last toast message (could be a habit name) stayed in the DOM after locking | `fx.js` | Code | `clearToast()` runs on lock and delete | e2e #3 |
| 13 | Low | The same account open in two tabs means last write wins | `App.jsx` | Code | A `BroadcastChannel`: when an account opens in a new tab, older tabs save and lock | e2e #5 |

Also: a failed login now waits longer each time (up to 5s) and clears the password field. Password fields in Settings are cleared on both success and failure. Decrypted plaintext buffers are zero-filled after use.

> Sections 1–7 describe **round 1** (v1.1.0) as it was written then. Where a later round changed something, a note in *italics* says so. The current state is in SECURITY.md.

## 2. Potential risks and limitations (not fully fixable here)

- **A forgotten password means lost data.** This is by design: there is no server and no escrow.
- **JavaScript strings cannot be wiped.** The password and decrypted data live in JS memory until garbage collection. Locking drops every reference the app holds.
- **The login delay is cosmetic.** Someone with the device can read the ciphertext from IndexedDB and attack it offline. The real cost is PBKDF2 (600k iterations), plus password length.
- **Account names are visible** on the login screen (that's the profile picker).
- ~~**No auto-lock.**~~ *Superseded in v1.2.0: auto-lock after 5 min idle and 60 s in the background (configurable).*
- **Clickjacking:** `frame-ancestors` cannot be set from a meta tag, and GitHub Pages cannot send headers.
- **The hosting provider** (GitHub Pages) sees normal access logs, such as IP and time. The service worker checks the same origin for updates.
- **Browser storage eviction:** `navigator.storage.persist()` is requested, but the browser can still clear data. Encrypted backups are the safety net.
- **No migration of existing accounts:** older accounts keep 310k iterations until their password is changed. The user has to choose this; it is not forced. *v1.2.0 added an opt-in "upgrade" in Settings with the same password.*

## 3. Checked and found OK (false positives / no issue)

- **XSS:** no `dangerouslySetInnerHTML`, `innerHTML` on user data, `eval`, or `new Function` anywhere in `src`. React escapes text, and `fx.js` uses `textContent`.
- **Network:** a runtime test of the whole flow saw only same-origin requests. There are no third-party scripts, analytics, or CDNs, and fonts are self-hosted. URL strings in the bundle (the React error decoder, Workbox docs) are text, not requests.
- **Crypto:** AES-GCM 256 with a random 96-bit IV per encryption (50/50 unique in the test) and a 128-bit tag. Tampering and the wrong key are rejected. Keys are non-extractable. Every account has its own random 16-byte salt.
- **Prototype pollution:** `JSON.parse` plus object spread only creates own properties, and there is no deep merge. Tested anyway.
- **Service worker:** it precaches only static build assets. No user data goes to Cache Storage, `cleanupOutdatedCaches` is on, and there are no sourcemaps in `dist`.
- **Login errors:** one generic message for every failure.

## 4. Tests run (actual results)

| Command | Result |
|---|---|
| `npm audit` | `found 0 vulnerabilities` (was 5: 1 high, 4 moderate) |
| `npm audit --omit=dev` | `found 0 vulnerabilities` |
| `npm test` (node:test, 18 tests) | 18 pass, 0 fail |
| Regression test #2 against the **old** `crypto.js` | fails with `RangeError` (confirms the test catches the bug) |
| `npm run build` | OK (vite 6.4.6), 29 precache entries |
| `tests/e2e/security_e2e.py` (Playwright, Chromium, production build) | 14/14 pass |
| Old build → new build on the same origin (account with a 6-char password, 310k iterations, plus data) | opens, data intact |

Not run: Safari/iOS or Firefox. Concurrency stress testing. Interrupting a transaction mid-write. *v1.2.1 simulates write failures (QuotaExceededError, transaction abort at commit) in unit and e2e tests; a real power loss mid-write is still not tested.*

## 5. Files changed

`src/lib/crypto.js`, `src/lib/db.js`, `src/lib/model.js`, `src/lib/fx.js`, `src/App.jsx`, `src/screens/Auth.jsx`, `src/screens/Settings.jsx`, `src/styles.css`, `vite.config.js`, `package.json`, `package-lock.json`, `.github/workflows/deploy.yml` (runs `npm audit --omit=dev` and `npm test` before building). New: `tests/crypto.test.js`, `tests/db.test.js`, `tests/model.test.js`, `tests/e2e/security_e2e.py`, `SECURITY_AUDIT.md`.

## 6. Manual checks to do on your phone

1. On iPhone/Safari: add more than 100KB of notes (paste a long text a few times), lock, then open again. The notes must still be there.
2. Install the PWA, push an update, reopen. The update should arrive on its own.
3. Download a backup, then restore it on the same device. You should be asked "add as new / replace".
4. Open the app in two browser tabs with the same account. The first tab should lock.

## 7. Rollback

- Code: `git checkout pre-security-audit` (or `git revert` the remediation commit). No data migration was done, so the old build reads everything the new build writes. The storage format is unchanged; only accounts created or re-keyed by the new build use 600k iterations, and the old code reads the stored `iter` too.
- Full source backup from before the changes: `khatwa-backup-pre-audit.tgz`.

---

## Round 3 — final hardening & independent verification (v1.2.0)

Unreviewed working-tree changes (commit b87ded3, author unknown) were reviewed line by line and kept after verification. Added on top: tab-lock loss handling (`onLost`/`holds`), a drain-until-empty lock (*correction: it drained edits made during a save, but a **failed** save was still dropped. Fixed in round 4*), an opt-in KDF upgrade (310k → 600k) for legacy accounts, `img-src 'self'`, `npm ci --ignore-scripts` in CI, and the docs SECURITY.md, PRIVACY.md, BACKUP-RECOVERY.md, RELEASE-CHECKLIST.md.

Results (2026-12-04): npm audit 0/0 · unit 26/26 · security_e2e 15/15 · lock_pwa_e2e 15/15 · tabs_upgrade_e2e 5/5 · compat_e2e 2/2 · pwa_update_e2e 2/2.
NOT VERIFIED: Safari/iOS, Firefox, real Android install, an interrupted IndexedDB transaction mid-write, production headers on hosts other than GitHub Pages.

---

## Round 4 — data-integrity patch (v1.2.1)

### Confirmed issue (HIGH: silent data loss)
`App.jsx` `flush()` cleared the pending snapshot **before** the write, and a rejected `saveData()` only set a status flag. The snapshot was never put back, so:
- `lock()` saw nothing pending and cleared the session. The edit was gone, with no warning.
- Backup export ran right after a failed save and produced a file without the latest edits.
- A save that was skipped because the session or tab lock was gone was still counted as done.

**Reproduced before the fix** (Playwright, production build): save 0.5 → inject `QuotaExceededError` → edit to 1 → storage recovers → press Lock → unlock: value **0.5**. After the fix, the same script gives **1**.

Round 3 missed this because every test had storage that always succeeded.

### Fix
- `flush()` returns `Promise<boolean>`: `true` only if the write really happened. On failure the snapshot goes back to pending (unless a newer edit already supersedes it, since each snapshot is the whole state). The status shows the failure, and a banner appears on every tab of the app.
- `saveAll()` saves until nothing is pending. It is bounded (20 rounds) and stops at the first failure: no retry loops.
- **Manual lock** with a failed save does **not** lock. The banner offers *retry*, *download a backup that includes the unsaved changes* (encrypted, normal v1 format, built from memory), and *lock anyway*.
- **Auto-lock** (idle, background, another tab) still locks, because security comes first. Unsaved changes are encrypted with the account key and kept in memory only, with no key and no plaintext. After unlocking, the user can *restore*, *download as backup*, or *ignore* them. One save attempt, no retries. They are lost if the page is closed first, and the lock screen says so.
- **Lost tab lock** (frozen tab): no write, as before, but pending edits are held encrypted the same way.
- **Backup export** waits for `saveAll()`. If it fails, no file is made and the user is told.
- **Refresh or close** with an unsaved edit or a save in progress: the browser's "leave page?" prompt (`beforeunload`).
- **PWA updates:** `registerSW.js` only registers the service worker. `skipWaiting` and `clientsClaim` swap the worker, but nothing reloads the page, and the app is a single JS bundle, so the running page is unaffected. The new version loads on the next open. Tested during an in-flight save.

### Results (2026-12-04)
See the final report and RELEASE-CHECKLIST.md. New: `tests/e2e/save_failure_e2e.py` (26 checks), 2 checks added to `pwa_update_e2e.py`, and 4 unit tests (write failure, abort, retry, in-memory backup).
NOT VERIFIED: real disk-full or storage eviction on a device. `beforeunload` on iOS Safari (it often ignores it, so data could be lost if you close the tab while a save is failing; the banner warns about this). Firefox and Safari in general.
