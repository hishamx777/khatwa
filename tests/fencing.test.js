// ملكية الحساب بين التابات (fencing): تاب فقد الحساب مستحيل يكتب، والكتابة بتتفحص جوه نفس الـ transaction
import 'fake-indexeddb/auto';
import './no-broadcast.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, get, keys, clear } from 'idb-keyval';
import * as db from '../src/lib/db.js';
import * as session from '../src/lib/session.js';

const store = createStore('khatwa-fence-test', 'kv');
db._useStoreForTests(store);
const PW = 'alpha password 1';
const fresh = async () => { await clear(store); };
const guardOf = (id, token, owner = () => true) => ({ id, token, isOwner: owner });
const read = async a => (await db.login(a.user, PW)).data;

test('owner token: the current owner writes; a tab whose token was replaced cannot (LockLost), data unchanged', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 0 });
  const tA = await db.claimOwner(a.user.id);
  await db.saveData(a.user, a.key, { n: 1 }, guardOf(a.user.id, tA));
  assert.deepEqual(await read(a), { n: 1 });
  const tB = await db.claimOwner(a.user.id);                       // تاب B أخد الحساب
  assert.notEqual(tA, tB);
  await assert.rejects(db.saveData(a.user, a.key, { n: 99 }, guardOf(a.user.id, tA)), e => e instanceof db.LockLost);
  assert.deepEqual(await read(a), { n: 1 }, 'stale write did not land');
  await db.saveData(a.user, a.key, { n: 2 }, guardOf(a.user.id, tB));
  assert.deepEqual(await read(a), { n: 2 });
});

test('local lock lost (isOwner false) blocks the write even if the stored token still matches', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 0 });
  const t = await db.claimOwner(a.user.id);
  await assert.rejects(db.saveData(a.user, a.key, { n: 5 }, guardOf(a.user.id, t, () => false)), e => e instanceof db.LockLost);
  assert.deepEqual(await read(a), { n: 0 });
});

test('no guard from the app (null/false) is refused before any write; before any claim a guard never matches', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 0 });
  await assert.rejects(db.saveData(a.user, a.key, { n: 1 }, null), e => e instanceof db.LockLost);
  await assert.rejects(db.saveData(a.user, a.key, { n: 1 }, false), e => e instanceof db.LockLost);
  await assert.rejects(db.saveData(a.user, a.key, { n: 1 }, guardOf(a.user.id, 'made-up-token')), e => e instanceof db.LockLost);
  assert.deepEqual(await read(a), { n: 0 });
});

test('stale save racing the new owner: only the owner lands, in either start order', async () => {
  for (const order of ['stale-first', 'owner-first']) {
    await fresh();
    const a = await db.createUser('A', PW, { n: 0 });
    const tOld = await db.claimOwner(a.user.id), tNew = await db.claimOwner(a.user.id);
    const stale = () => db.saveData(a.user, a.key, { who: 'stale' }, guardOf(a.user.id, tOld));
    const owner = () => db.saveData(a.user, a.key, { who: 'owner' }, guardOf(a.user.id, tNew));
    const [r1, r2] = await Promise.allSettled(order === 'stale-first' ? [stale(), owner()] : [owner(), stale()]);
    const res = order === 'stale-first' ? { stale: r1, owner: r2 } : { stale: r2, owner: r1 };
    assert.equal(res.stale.status, 'rejected'); assert.ok(res.stale.reason instanceof db.LockLost);
    assert.equal(res.owner.status, 'fulfilled');
    assert.deepEqual(await read(a), { who: 'owner' }, order);
  }
});

test('repeated ownership transitions: only the latest token can write', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 0 });
  const tokens = [];
  for (let i = 0; i < 5; i++) tokens.push(await db.claimOwner(a.user.id));
  assert.equal(new Set(tokens).size, 5);
  for (const t of tokens.slice(0, -1)) await assert.rejects(db.saveData(a.user, a.key, { t }, guardOf(a.user.id, t)), e => e instanceof db.LockLost);
  await db.saveData(a.user, a.key, { last: true }, guardOf(a.user.id, tokens.at(-1)));
  assert.deepEqual(await read(a), { last: true });
});

test('password change from a stale tab is refused and leaves the account fully usable', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 1 });
  const tOld = await db.claimOwner(a.user.id); await db.claimOwner(a.user.id);
  await assert.rejects(db.changePassword(a.user, { n: 2 }, 'a brand new password', guardOf(a.user.id, tOld)), e => e instanceof db.LockLost);
  await assert.rejects(db.changePassword(a.user, { n: 2 }, 'a brand new password', false), e => e instanceof db.LockLost);
  const users = await db.listUsers();
  assert.equal(users[0].salt, a.user.salt, 'salt unchanged');
  assert.deepEqual(await read(a), { n: 1 });
});

test('a write failure under a valid guard is a normal error (not LockLost) and changes nothing', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 1 });
  const t = await db.claimOwner(a.user.id);
  const proto = globalThis.IDBObjectStore.prototype, orig = proto.put;
  proto.put = function (v, k) { if (String(k).startsWith('data:')) throw new DOMException('simulated quota', 'QuotaExceededError'); return orig.call(this, v, k); };
  try { await assert.rejects(db.saveData(a.user, a.key, { n: 2 }, guardOf(a.user.id, t)), e => e.name === 'QuotaExceededError'); }
  finally { proto.put = orig; }
  assert.deepEqual(await read(a), { n: 1 });
  await db.saveData(a.user, a.key, { n: 2 }, guardOf(a.user.id, t));   // retry ينجح
  assert.deepEqual(await read(a), { n: 2 });
});

test('"replace" restore fences out any tab that still has the account open; "add as new" does not', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 1 });
  const t = await db.claimOwner(a.user.id);
  const backup = db.parseBackup(JSON.stringify(await db.backupFromMemory(a.user, a.key, { from: 'backup' })));
  await db.importBackup(backup, 'new');
  await db.saveData(a.user, a.key, { n: 2 }, guardOf(a.user.id, t));        // "نسخة جديدة" مأثرتش على التاب المفتوح
  await db.importBackup(backup, 'replace');
  await assert.rejects(db.saveData(a.user, a.key, { stale: true }, guardOf(a.user.id, t)), e => e instanceof db.LockLost);
  assert.deepEqual(await read(a), { from: 'backup' }, 'restored content is kept');
});

test('deleting an account removes its owner record too (nothing left behind)', async () => {
  await fresh();
  const a = await db.createUser('A', PW, {});
  await db.claimOwner(a.user.id);
  await db.deleteUser(a.user);
  assert.deepEqual((await keys(store)).sort(), ['meta', 'users']);
});

test('session.acquire claims ownership before returning; ownerGuard follows the held lock', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 0 });
  await session.acquire(a.user.id);
  const g = session.ownerGuard(a.user.id);
  assert.ok(g && g.token === await get('owner:' + a.user.id, store));
  assert.equal(session.ownerGuard('someone-else'), null);
  await db.saveData(a.user, a.key, { n: 1 }, g);
  session.release();
  assert.equal(session.ownerGuard(a.user.id), null);
  assert.equal(g.isOwner(), false, 'a guard from a released lock is dead');
  await assert.rejects(db.saveData(a.user, a.key, { n: 2 }, g), e => e instanceof db.LockLost);
  await session.acquire(a.user.id);                                 // re-acquire → new token, old guard still dead
  assert.notEqual(session.ownerGuard(a.user.id).token, g.token);
  await assert.rejects(db.saveData(a.user, a.key, { n: 3 }, g), e => e instanceof db.LockLost);
  session.release();
  assert.deepEqual(await read(a), { n: 1 });
});

test('session.acquire fails cleanly when the ownership claim cannot be written (no half-open account)', async () => {
  await fresh();
  const a = await db.createUser('A', PW, { n: 0 });
  db._useStoreForTests(() => Promise.reject(new Error('IndexedDB unavailable')));
  try { await assert.rejects(session.acquire(a.user.id), /IndexedDB unavailable/); }
  finally { db._useStoreForTests(store); }
  assert.equal(session.holds(a.user.id), false, 'lock released after failed claim');
  assert.equal(session.ownerGuard(a.user.id), null);
});
