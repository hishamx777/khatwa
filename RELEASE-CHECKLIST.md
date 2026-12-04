# Release checklist

Run through this before tagging a release or merging a major dependency update. CI covers steps 1–4 on every push. Steps 5 onwards are manual or local.

## 1. Install and audit
```bash
npm ci --ignore-scripts
npm audit                 # expect: found 0 vulnerabilities
npm audit --omit=dev      # expect: found 0 vulnerabilities
```

## 2. Unit and integration tests
```bash
npm test                  # node:test: crypto, IndexedDB (fake-indexeddb), backup, normalization
```

## 3. Production build
```bash
npm run build
grep -c "Content-Security-Policy" dist/index.html   # expect 1
ls dist/assets/*.map 2>/dev/null | wc -l             # expect 0 (no sourcemaps)
```

## 4. Bump the version
Update `version` in `package.json`. It is shown in Settings ("الإصدار").

## 5. End-to-end tests (Playwright, local)
```bash
pip install playwright && playwright install chromium
npm run build && npx vite preview --port 8772 &
python tests/e2e/security_e2e.py        # accounts, encryption at rest, tabs, delete, import, CSP, network
python tests/e2e/lock_pwa_e2e.py        # auto-lock, background lock, corrupted data, offline
python tests/e2e/tabs_upgrade_e2e.py    # stolen tab lock, legacy encryption upgrade (needs old build below)
python tests/e2e/save_failure_e2e.py    # quota/abort on save, retry, lock & auto-lock during failure, backup, refresh
python tests/e2e/multitab_e2e.py        # two tabs: stolen lock during a save, fencing, handovers, replace restore
python tests/e2e/features_e2e.py        # colors (palettes, dark, free color), habit icons, journal + search, multiple plans
```

Old builds for the compatibility tests:
```bash
for t in pre-security-audit pre-hardening-2; do
  git worktree add /tmp/wt $t && ln -s $PWD/node_modules /tmp/wt/node_modules
  (cd /tmp/wt && npx vite build --outDir /tmp/build-$t --emptyOutDir)
  git worktree remove --force /tmp/wt
done
mv /tmp/build-pre-hardening-2 /tmp/build-pre-final-hardening
python tests/e2e/compat_e2e.py          # accounts from older versions open with data intact

KHATWA_VERSION=9.0.0-a npx vite build --outDir /tmp/vA --emptyOutDir
KHATWA_VERSION=9.0.0-b npx vite build --outDir /tmp/vB --emptyOutDir
python tests/e2e/pwa_update_e2e.py      # installed app updates itself, data intact, update during an in-flight save
npm run build                           # rebuild the real dist afterwards
```

## 6. Manual checks on real devices (not automated)
- [ ] **Android Chrome:** install the PWA, create an account, log hours, lock and unlock, reopen offline.
- [ ] **iPhone Safari:** the same, plus paste more than 100 KB of notes, then lock and unlock: the notes must still be there.
- [ ] Switch to another app for longer than the background limit, come back: the app is locked.
- [ ] Export a backup → restore it on the same device: you are asked "add as new / replace".
- [ ] Open the same account in two tabs: the first tab locks.
- [ ] Fill the phone's storage (or use DevTools → Application → Storage → "Simulate custom storage quota"), make an edit: the yellow banner appears; lock is refused; the backup from the banner restores the edit.
- [ ] After deploying: the installed app picks up the new version (Settings → version) with no data loss.

## 7. Data safety rules for any change
- Never change the stored format without bumping `SCHEMA` in `src/lib/db.js` **and** adding a backward-compatible migration with a test.
- Never lower `ITERATIONS` or remove the stored per-account `iter`.
- Any write that touches more than one record goes through `write()` (a single transaction).
- Add a regression test for every security fix.
- Never clear pending data before the write has succeeded; `flush()` must return `false` on any failure, and nothing may report "saved" without a completed transaction.

## Rollback
- Every hardening round has a git tag: `pre-security-audit` (v1.0 original), `pre-hardening-2` (after round 1), and the release tags `v1.2.0` and `v1.2.1` (data-integrity patch). `git revert` the release commit, or redeploy an earlier tag.
- **v1.3 raised the storage schema to 2** (multiple plans, journal, habit icons, colors). After v1.3 has written once, an older build (v1.2.x) can still open and read the data but refuses to save ("refresh" message), so it can never drop the new fields. To go back for real, restore a backup made before v1.3 into the older build. Accounts upgraded to 600k iterations stay readable, because every version reads the stored `iter`.
