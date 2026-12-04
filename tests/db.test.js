// اختبارات قاعدة البيانات: العزل، والمسح، والنسخ الاحتياطية، والملفات البايظة
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, get, set, keys, clear } from 'idb-keyval';
import * as db from '../src/lib/db.js';
import { deriveKey, encryptJSON, decryptJSON, randomB64, LEGACY_ITERATIONS } from '../src/lib/crypto.js';

const store = createStore('khatwa-test', 'kv');
db._useStoreForTests(store);
const PW_A = 'alpha password 1', PW_B = 'bravo password 2';
const fresh = async () => { await clear(store); };

test('accounts are isolated: own data, own salt, keys cannot cross-decrypt', async () => {
  await fresh();
  const a = await db.createUser('أحمد', PW_A, { who: 'A' });
  const b = await db.createUser('بسمة', PW_B, { who: 'B' });
  assert.notEqual(a.user.id, b.user.id);
  assert.notEqual(a.user.salt, b.user.salt);
  assert.deepEqual((await db.login(a.user, PW_A)).data, { who: 'A' });
  assert.deepEqual((await db.login(b.user, PW_B)).data, { who: 'B' });
  await assert.rejects(decryptJSON(a.key, await get('data:' + b.user.id, store)));
  await assert.rejects(db.login(a.user, PW_B), /الباسورد غلط/);
});

test('failed login gives one generic message (no detail leak)', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, {});
  const e1 = await db.login(a.user, 'wrong').catch(e => e.message);
  const e2 = await db.login(a.user, '').catch(e => e.message);
  assert.equal(e1, 'الباسورد غلط');
  assert.equal(e2, 'الباسورد غلط');
});

test('legacy accounts (310k iterations, old id format) still log in', async () => {
  await fresh();
  const salt = randomB64(16);
  const key = await deriveKey('legacy pw', salt, LEGACY_ITERATIONS);
  const user = { id: 'jchoxkExAiLj', name: 'قديم', salt, iter: LEGACY_ITERATIONS, check: await encryptJSON(key, 'khatwa-ok'), created: 1 };
  await set('users', [user], store);
  await set('data:' + user.id, await encryptJSON(key, { old: true }), store);
  const [u] = await db.listUsers();
  assert.deepEqual((await db.login(u, 'legacy pw')).data, { old: true });
});

test('regression #2: large data saves and loads', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, {});
  const big = { notes: 'سطر طويل من الملاحظات '.repeat(30000) };
  await db.saveData(a.user, a.key, big);
  assert.deepEqual((await db.login(a.user, PW_A)).data, big);
});

test('regression #4: delete removes every record and a late save cannot recreate it', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { x: 1 });
  const b = await db.createUser('B', PW_B, { y: 2 });
  await db.deleteUser(a.user);
  await assert.rejects(db.saveData(a.user, a.key, { x: 2 }));
  const k = await keys(store);
  assert.ok(!k.includes('data:' + a.user.id));
  assert.deepEqual((await db.listUsers()).map(u => u.id), [b.user.id]);
  assert.deepEqual((await db.login(b.user, PW_B)).data, { y: 2 });
});

test('change password re-encrypts atomically; old fails, new works, data intact', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { keep: 'me' });
  const s = await db.changePassword(a.user, { keep: 'me' }, 'a brand new password');
  await assert.rejects(db.login(s.user, PW_A));
  assert.deepEqual((await db.login(s.user, 'a brand new password')).data, { keep: 'me' });
  const [stored] = await db.listUsers();
  assert.equal(stored.salt, s.user.salt);
  assert.equal(stored.iter, 600000);
});

test('backup → delete → restore → same data, still encrypted with the same password', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { plan: [1, 2, 3] });
  const file = JSON.stringify(await db.exportBackup(a.user));
  assert.ok(!file.includes('plan'));                 // النسخة متشفرة
  await db.deleteUser(a.user);
  const u = await db.importBackup(db.parseBackup(file));
  assert.deepEqual((await db.login(u, PW_A)).data, { plan: [1, 2, 3] });
});

test('regression #3: import with an existing name never overwrites silently', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { current: true });
  const backup = db.parseBackup(JSON.stringify(await db.exportBackup(a.user)));
  await db.saveData(a.user, a.key, { current: 'newer' });
  await assert.rejects(db.importBackup(backup), e => e instanceof db.ImportConflict && e.existing === 'A');
  assert.deepEqual((await db.login(a.user, PW_A)).data, { current: 'newer' });  // اتساب زي ما هو
  const copy = await db.importBackup(backup, 'new');
  assert.equal(copy.name, 'A (نسخة)');
  assert.deepEqual((await db.login(a.user, PW_A)).data, { current: 'newer' });
  const rep = await db.importBackup(backup, 'replace');
  assert.equal(rep.id, a.user.id);
  assert.deepEqual((await db.login(rep, PW_A)).data, { current: true });
});

test('regression #1: malformed backups are rejected and nothing is written', async () => {
  await fresh();
  await db.createUser('A', PW_A, {});
  const before = JSON.stringify(await get('users', store));
  const good = JSON.parse(JSON.stringify(await db.exportBackup((await db.listUsers())[0])));
  const mut = f => { const c = JSON.parse(JSON.stringify(good)); f(c); return JSON.stringify(c); };
  const bad = [
    'not json', '[]', 'null', '{"app":"other"}',
    mut(c => { c.user.name = 123; }), mut(c => { c.user.name = ''; }), mut(c => { c.user.name = 'x'.repeat(41); }),
    mut(c => { c.user.iter = 1e12; }), mut(c => { c.user.iter = 5; }), mut(c => { c.user.salt = '!!'; }),
    mut(c => { c.user.check = 'x'; }), mut(c => { c.data.iv = 'AAAA'; }), mut(c => { delete c.data; }),
    mut(c => { c.v = 99; }),
    '{"app":"khatwa","v":1,"__proto__":{"polluted":true},"user":{}}',
    '{"app":"khatwa","v":1,"pad":"' + 'a'.repeat(5 * 1024 * 1024) + '"}'
  ];
  for (const t of bad) assert.throws(() => db.parseBackup(t), undefined, t.slice(0, 60));
  assert.equal({}.polluted, undefined);
  assert.equal(JSON.stringify(await get('users', store)), before);
});

test('a corrupted user record in storage is skipped instead of crashing the list', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, {});
  const raw = await get('users', store);
  await set('users', [...raw, { id: 'bad', name: 123 }, null, 'junk'], store);
  const list = await db.listUsers();
  assert.deepEqual(list.map(u => u.id), [a.user.id]);
});

// ===== Final hardening regressions =====
test('lost update: concurrent account creation keeps every account', async () => {
  await fresh();
  await Promise.all([db.createUser('A', PW_A, {}), db.createUser('B', PW_B, {}), db.createUser('C', 'charlie pass 3', {})]);
  const users = await db.listUsers();
  const dataKeys = (await keys(store)).filter(k => k.startsWith('data:'));
  assert.equal(users.length, 3);
  assert.equal(dataKeys.length, 3);
});

test('concurrent create with the same name: exactly one wins, no orphan data', async () => {
  await fresh();
  const r = await Promise.allSettled([db.createUser('Same', PW_A, {}), db.createUser('Same', PW_B, {})]);
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal((await keys(store)).filter(k => k.startsWith('data:')).length, 1);
});

test('save racing a delete never resurrects the deleted record', async () => {
  for (let i = 0; i < 20; i++) {
    await fresh();
    const a = await db.createUser('A', PW_A, { v: 0 });
    await Promise.allSettled([db.saveData(a.user, a.key, { v: 1 }), db.deleteUser(a.user), db.saveData(a.user, a.key, { v: 2 })]);
    const k = await keys(store);
    const listed = (await db.listUsers()).some(u => u.id === a.user.id);
    assert.equal(k.includes('data:' + a.user.id), listed, 'data record exists only if the account exists');
  }
});

test('corrupted ciphertext with the right password → DataCorrupt, nothing overwritten', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { important: true });
  const box = await get('data:' + a.user.id, store);
  const bad = { iv: box.iv, ct: box.ct.slice(0, -8) + 'AAAAAAAA' };
  await set('data:' + a.user.id, bad, store);
  await assert.rejects(db.login(a.user, PW_A), e => e instanceof db.DataCorrupt);
  assert.deepEqual(await get('data:' + a.user.id, store), bad);       // سايبينها زي ما هي عشان ممكن تترجع
  await set('data:' + a.user.id, { junk: 1 }, store);
  await assert.rejects(db.login(a.user, PW_A), e => e instanceof db.DataCorrupt);
});

test('modified IV is rejected (GCM) and reported as corrupt, not as a wrong password', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { x: 1 });
  const box = await get('data:' + a.user.id, store);
  const iv = Buffer.from(box.iv, 'base64'); iv[0] ^= 0xff;
  await set('data:' + a.user.id, { iv: iv.toString('base64'), ct: box.ct }, store);
  await assert.rejects(db.login(a.user, PW_A), e => e instanceof db.DataCorrupt);
  await assert.rejects(db.login(a.user, 'wrong password!'), /الباسورد غلط/);
});

test('a newer schema written by a newer app version blocks writes from this version', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { v: 1 });
  await set('meta', { schema: db.SCHEMA + 1 }, store);
  await assert.rejects(db.saveData(a.user, a.key, { v: 2 }), e => e instanceof db.StaleApp);
  await assert.rejects(db.createUser('B', PW_B, {}), e => e instanceof db.StaleApp);
  await set('meta', { schema: db.SCHEMA }, store);
  assert.deepEqual((await db.login(a.user, PW_A)).data, { v: 1 });   // متكتبش حاجة
});

test('oversized backup text is rejected before parsing', () => {
  const big = '{"app":"khatwa","v":1,"x":"' + 'a'.repeat(db.MAX_BACKUP_BYTES) + '"}';
  assert.throws(() => db.parseBackup(big), /5MB/);
});

test('opt-in KDF upgrade for a legacy account: same password, 600k, data intact, old backup still restorable', async () => {
  await fresh();
  const salt = randomB64(16);
  const key = await deriveKey('legacy password', salt, LEGACY_ITERATIONS);
  const legacy = { id: 'legacyAcct01', name: 'Legacy', salt, iter: LEGACY_ITERATIONS, check: await encryptJSON(key, 'khatwa-ok'), created: 1 };
  await set('users', [legacy], store);
  await set('data:' + legacy.id, await encryptJSON(key, { notes: 'old' }), store);
  const oldBackup = JSON.stringify(await db.exportBackup(legacy));
  const s = await db.login(legacy, 'legacy password');
  const up = await db.changePassword(s.user, s.data, 'legacy password');
  assert.equal(up.user.iter, 600000);
  assert.notEqual(up.user.salt, legacy.salt);
  const [stored] = await db.listUsers();
  assert.equal(stored.iter, 600000);
  assert.deepEqual((await db.login(stored, 'legacy password')).data, { notes: 'old' });
  const restored = await db.importBackup(db.parseBackup(oldBackup), 'new');
  assert.equal(restored.iter, LEGACY_ITERATIONS);
  assert.deepEqual((await db.login(restored, 'legacy password')).data, { notes: 'old' });
});

// ===== فشل الكتابة =====
// بنحقن عطل في IDBObjectStore.put (زي fake-indexeddb ما بيعرّفه) للمفاتيح "data:" بس
async function withFailingPut(mode, fn) {
  const proto = globalThis.IDBObjectStore.prototype, orig = proto.put;
  proto.put = function (v, k) {
    if (typeof k === 'string' && k.startsWith('data:')) {
      if (mode === 'quota') throw new DOMException('simulated quota', 'QuotaExceededError');
      const r = orig.call(this, v, k); this.transaction.abort(); return r;
    }
    return orig.call(this, v, k);
  };
  try { return await fn(); } finally { proto.put = orig; }
}

test('quota error on save rejects (never reports success) and keeps the previous data', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { n: 1 });
  await assert.rejects(withFailingPut('quota', () => db.saveData(a.user, a.key, { n: 2 })), e => e.name === 'QuotaExceededError');
  assert.deepEqual((await db.login(a.user, PW_A)).data, { n: 1 });
});

test('transaction aborted at commit rejects and leaves nothing half-written', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { n: 1 });
  await assert.rejects(withFailingPut('abort', () => db.saveData(a.user, a.key, { n: 2 })));
  assert.deepEqual((await db.login(a.user, PW_A)).data, { n: 1 });
  await assert.rejects(withFailingPut('abort', () => db.changePassword(a.user, { n: 3 }, 'another long password')));
  assert.deepEqual((await db.login(a.user, PW_A)).data, { n: 1 }, 'password change is all-or-nothing');
});

test('failed save followed by retry stores the latest data', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { n: 1 });
  await assert.rejects(withFailingPut('quota', () => db.saveData(a.user, a.key, { n: 2 })));
  await db.saveData(a.user, a.key, { n: 2 });
  assert.deepEqual((await db.login(a.user, PW_A)).data, { n: 2 });
});

test('in-memory backup (used when saving fails) is a normal encrypted v1 backup that restores the unsaved data', async () => {
  await fresh();
  const a = await db.createUser('A', PW_A, { n: 1 });
  const file = await db.backupFromMemory(a.user, a.key, { n: 2, note: 'unsaved' });
  const text = JSON.stringify(file);
  assert.ok(!text.includes('unsaved'), 'no plaintext in the file');
  const parsed = db.parseBackup(text);
  await assert.rejects(db.importBackup(parsed), e => e instanceof db.ImportConflict);   // same name: asks, never overwrites
  const copy = await db.importBackup(parsed, 'new');
  assert.deepEqual((await db.login(copy, PW_A)).data, { n: 2, note: 'unsaved' });
  assert.deepEqual((await db.login(a.user, PW_A)).data, { n: 1 }, 'original account untouched');
});
