# Security

Khatwa is a local-first app. Your data stays in your browser's IndexedDB on your own device, encrypted with a key derived from your password. There is no server, no account system in the cloud, no sync, no analytics, and no telemetry.

This document describes how the app is actually built today. It is not a certification, and it does not claim the app is "fully secure".

## How your data is protected

| What | How |
|---|---|
| Encryption | AES-256-GCM (Web Crypto). A fresh random 96-bit IV for every write, and the default 128-bit authentication tag, so tampering is detected. |
| Key derivation | PBKDF2-HMAC-SHA256 with a random 16-byte salt per account. New accounts and password changes use **600,000** iterations. Accounts created before v1.1 use 310,000 until you upgrade them (Settings → "رقّي تشفير حسابك"). |
| Key handling | The key is non-extractable and lives in memory only while the account is unlocked. It is never written to disk. The password is not stored anywhere. |
| Password check | An encrypted check value is stored per account. A wrong password and corrupted check data produce the same generic message. |
| Password policy | At least 12 characters for new accounts and password changes; passphrases are encouraged. Older accounts with shorter passwords still open. |
| Automatic lock | After 5 minutes with no interaction (configurable: 1–30 min), and after 60 seconds in the background (configurable: immediately, 30 s, 1 min, 5 min, or never). Locking saves pending edits, then clears the key and all decrypted data from the app state. Unlocking needs the password. If that save fails, the auto-lock still happens; the unsaved edits are kept **encrypted** in memory (no key, no plaintext) and offered back after unlocking. |
| One tab per account | The Web Locks API makes sure only one tab has an account open. Opening it in another tab makes the first tab save and lock. A frozen tab that loses its lock locks itself without writing. |
| Failed saves | A save counts as done only after the IndexedDB transaction completes. If it fails (for example the storage is full), the edit stays pending, a warning banner appears, and nothing is reported as saved. A manual lock will not close the account while edits are unsaved: you can retry, download an encrypted backup that includes them, or choose to lock anyway. Backup export refuses to run until everything is saved. Refreshing or closing with unsaved edits triggers the browser's "leave page?" prompt. |
| Storage integrity | Changes that touch several records (create, password change, delete, restore) run in one IndexedDB transaction. Autosaves are serialized and check, inside the same transaction, that the account still exists. Deleted accounts cannot be brought back by a late save. |
| Newer data, older app | A schema marker (now 2, since v1.3) stops an older cached app version from writing over data saved by a newer version. The older version can still open and read the data. |
| Colors | The color choice is stored inside the encrypted account data. It is applied only after unlocking, through CSS variables set from JavaScript (no inline styles, so the CSP stays strict), and reset when the account locks, so the login screen never shows an account's colors. Text on the chosen color switches between white and dark automatically to keep at least 3:1 contrast. |
| Backups | A backup is exported in its encrypted form, under the password the account had at the time. Imports are strictly validated (structure, types, base64, IV length, iteration bounds, version, 5 MB limit) before anything is written, and a backup never overwrites an existing account without an explicit choice. |
| Browser hardening | Content-Security-Policy (production build): `default-src 'self'`, no inline or eval script, `connect-src 'self'`, `object-src 'none'`, `form-action 'none'`, `base-uri 'self'`. `referrer: no-referrer`. No `dangerouslySetInnerHTML`, `eval`, or HTML built from user data. No sourcemaps in production. |

## Limits you should know about

- **A forgotten password means lost data.** Nobody can recover it, including the developer. There is no reset.
- **Local encryption protects data at rest**, for example on a lost, shared, or borrowed device while the app is locked. It does **not** protect against malware, a malicious browser extension, or someone using your device while the app is unlocked.
- **The strength of your password matters.** Anyone who copies your browser's storage can try to guess your password offline. PBKDF2 makes each guess slow, but it cannot save a weak password.
- **Browser limits on auto-lock:** browsers slow down or pause timers in background tabs. The app re-checks the time when you come back and locks then if the limit has passed. While the tab is hidden, the decrypted data is still in memory until that check runs. Setting the background lock to "immediately" closes that gap.
- **Memory:** JavaScript cannot reliably wipe strings. After locking, the app drops every reference to the key and the decrypted data, but the browser frees that memory on its own schedule.
- **Account names are visible** on the login screen. Only the names are; nothing else about the account is.
- **Clickjacking:** GitHub Pages cannot send HTTP headers, and `frame-ancestors` does not work in a `<meta>` CSP. If you host the app elsewhere, add the headers below.
- **Unsaved edits held after a failed save live only in memory.** If you close the page before unlocking again, they are lost. iOS Safari often skips the "leave page?" prompt.
- **Browser storage can be cleared** by you, by "clear site data", or by the browser under storage pressure. The app asks for persistent storage, but keep encrypted backups anyway.

## Recommended headers (only if you host somewhere that supports them)

GitHub Pages ignores this. On Cloudflare Pages or Netlify, a `_headers` file like this adds protection the meta tag cannot give:

```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Cross-Origin-Opener-Policy: same-origin
```

## Dependencies and build

- Runtime dependencies: `react`, `react-dom`, `idb-keyval`. Everything else is a dev or build tool.
- CI (`.github/workflows/ci.yml`) runs `npm ci --ignore-scripts`, `npm audit --audit-level=moderate`, the tests, lint (if a script exists), and the production build on every push and pull request. Deployment (`.github/workflows/deploy.yml`) runs on `main` only, repeats the audit, tests and build, and publishes only if all of them pass.
- Actions are pinned to full commit SHAs. Workflow permissions are read-only by default, and only the deploy job gets `pages: write` and `id-token: write`. No secrets are used.
- Dependabot opens weekly update PRs for npm and monthly PRs for Actions. **Update policy:** merge patch and minor updates once CI is green. Read the changelog for major updates and run the full manual checklist (`RELEASE-CHECKLIST.md`) first. Never run `npm audit fix --force` blindly.

## Reporting a vulnerability

Please report it privately. Do not open a public issue.

1. On the GitHub repository, go to **Security → Report a vulnerability** (GitHub private vulnerability reporting). The repository owner needs to enable it once under **Settings → Security → Private vulnerability reporting**.
2. Describe the issue, the affected version (Settings screen → "الإصدار"), and the steps to reproduce it. Never include real passwords or personal data.

There is no bug bounty. Reports will be acknowledged as soon as practical, and fixes will be released through the normal update channel. The installed app updates itself.
