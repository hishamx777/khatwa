# Privacy

**Short version:** Khatwa does not collect, send, or share your data. Everything you enter stays on your device, encrypted.

## What the app stores, and where

| Data | Where | Form |
|---|---|---|
| Your plan, hours, notes, habits, review cards, and settings | IndexedDB in your browser, on this device | Encrypted (AES-256-GCM) with a key derived from your password |
| Account list: your name, salt, iteration count, and encrypted check value | IndexedDB, same place | The name is plain text so the login screen can show it. Nothing else about you is in plain text. |
| App files (HTML, JS, CSS, fonts, icons) | The browser's Cache Storage (service worker) | Static app code only. No personal data. |

Nothing is stored in cookies, `localStorage`, or on any server.

## Network

- The app loads its files from the site it is hosted on (for example `username.github.io`). It has no third-party scripts, fonts, analytics, trackers, ads, or SDKs.
- The service worker checks the same site for app updates.
- The hosting provider (GitHub Pages) can see the usual web server information, such as your IP address and when you load the app, just like any website. It never sees your data, because your data never leaves the device.
- This was checked by watching every network request during automated runs of the full app flow: every request went to the app's own origin. See `SECURITY_AUDIT.md`.

## Backups

When you export a backup, the file stays **encrypted**. It is written to wherever your browser saves downloads. Where you keep it (Drive, a USB stick, etc.) is up to you.

## Deleting your data

- **One account:** Settings → "امسح الحساب" → type your name → "امسح الحساب نهائياً". This deletes the account record and its encrypted data in one step. Backup files you already downloaded are not affected; delete them yourself.
- **Everything on this device:** clear the site's data in your browser settings (for example Chrome → Site settings → the app's site → "Delete data"), and uninstall the app if you installed it.

## Children

The app has no age check and collects nothing. If a child uses it, everything stays on their device under the same terms.

## Changes

If anything here ever changes, for example an optional sync feature, this file will say so before the change ships, and the feature will be opt-in.
