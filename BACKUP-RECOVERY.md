# Backup and recovery

Your data lives **only** on your device. A backup file is the only way to recover it after you clear your browser, reset your phone, or move to a new phone.

## Make a backup (do it weekly)

1. Open the app and unlock your account.
2. Go to Settings (الإعدادات) → "نسخة احتياطية" → "نزّل نسخة".
3. A file named like `khatwa-<name>-<date>.json` is downloaded.
4. Keep it somewhere outside the phone: Google Drive, email it to yourself, or a USB stick.

The file is **encrypted with the password your account had when you exported it**. Without that password the file is useless, to you and to anyone else.

## Restore a backup

1. Open the app. If an account is open, lock it (Settings → "قفل").
2. On the login screen, tap "رجّع من نسخة احتياطية" and choose the `.json` file.
3. The file is checked before anything is written. If it is damaged, too big (over 5 MB), from another app, or from an unsupported version, nothing changes and you get a message.
4. If an account with the same name already exists on this device, you choose:
   - **"ضيفها كحساب جديد"**: restores it as a separate account named "<name> (نسخة)". Your current account is untouched. This is the safe choice.
   - **"استبدل الحساب الحالي"**: replaces that account's data with the backup. The current data on this device is lost. Only do this if you are sure.
   - **"إلغاء"**: nothing happens.
5. Unlock the restored account with **the password the account had when the backup was made**.

The restore runs in a single database transaction: either it is fully written or nothing is.

## Common situations

| Situation | What to do |
|---|---|
| New phone | Install or open the app on the new phone, then restore the latest backup. |
| Cleared browser data by mistake | Restore the latest backup. Changes made after that backup are lost. |
| "بيانات الحساب ده تالفة" (data corrupted) | The password was right but the stored data could not be decrypted. The app does not delete or overwrite it. Restore your latest backup as a new account, check it, and once you are sure, delete the damaged account. |
| "فيه نسخة أحدث من الابليكيشن…" | An older cached version of the app is open. Reload the page so the latest version loads. No data was changed. |
| Yellow banner "آخر تعديلات متحفظتش" | Saving to the device failed (usually full storage). Your edits are still on screen. Free up space, then tap "جرّب تاني". If that keeps failing, tap "نزّل نسخة فيها التعديلات": you get a normal encrypted backup that **includes** the unsaved edits. Don't close the page until one of these works. |
| "مقدرتش أحفظ قبل القفل" when locking | Same cause. The account stays open on purpose so nothing is lost. Retry, download the backup, or tap "اقفل برضه" (the edits are kept encrypted in memory until you unlock again in the same page). |
| "فيه تعديلات من قبل القفل متحفظتش" after unlocking | The app locked while a save was failing. "رجّعها" puts them back and saves them (this replaces anything changed since in another tab). "نزّلها كنسخة احتياطية" gives you a file you can restore as a new account to compare. "تجاهلها" drops them. |
| "Settings → نزّل نسخة" says the backup wasn't made | It refuses to create a backup that would be missing your latest edits. Use the banner's "نزّل نسخة فيها التعديلات" instead. |
| Forgot the password | There is no recovery. The data and every backup made with that password cannot be opened. If you remember an **older** password, a backup made while that password was in use opens with it. |
| Changed the password | Old backups still need the **old** password. Make a new backup after changing it. |
| Upgraded encryption (Settings → "رقّي تشفير حسابك") | Your password stays the same. Old backups still work with that password. |

## For developers

- Backup format (v1): `{ app: "khatwa", v: 1, user: { name, salt, iter, check: {iv, ct} }, data: {iv, ct} }`. `data` is the AES-GCM-encrypted JSON of the whole account.
- Validation rules and limits are in `src/lib/db.js` (`parseBackup`). The tests are in `tests/db.test.js`.
