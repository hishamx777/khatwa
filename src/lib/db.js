// قاعدة البيانات: IndexedDB جوه المتصفح (على الجهاز نفسه).
// "users": قايمة المستخدمين، وفيها الاسم والـ salt وقيمة للتأكد من الباسورد، ومفيهاش أي بيانات.
// "data:<id>": بيانات كل مستخدم، متشفرة بالكامل.
// أي عملية بتغيّر أكتر من record بتتعمل في transaction واحدة (atomic): يا تحصل كلها يا متحصلش خالص.
import { createStore, get } from 'idb-keyval';
import { deriveKey, encryptJSON, decryptJSON, randomB64, randomId, ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS } from './crypto.js';

const CHECK = 'khatwa-ok';
// نسخة شكل التخزين. لو نسخة أحدث من الابليكيشن كتبت رقم أكبر، النسخة القديمة (مثلاً متكاشة
// في service worker قديم) بترفض تكتب، عشان متبوّظش بيانات متخزنة بشكل مش فاهماه.
// 2 (v1.3): خطط متعددة، ومذكرات، وأيقونات، وألوان. نسخة أقدم كانت هتفتح البيانات وتحفظها من غير الحاجات دي
// (normalizeData بتاعها مبتعرفهاش)، فبقت ممنوعة تكتب (StaleApp) وتقدر تقرا بس.
export const SCHEMA = 2;
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;   // 5MB: أكبر بكتير من أي بيانات طبيعية
const MAX_NAME = 40;
let store = createStore('khatwa-db', 'kv');
export function _useStoreForTests(s) { store = s; }  // للـ tests بس

// ===== Validation =====
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const isB64 = (s, min = 1, max = Infinity) => typeof s === 'string' && s.length >= min && s.length <= max && s.length % 4 === 0 && B64.test(s);
export const isBox = b => !!b && typeof b === 'object' && !Array.isArray(b) && isB64(b.iv, 16, 16) && isB64(b.ct, 24, 8 * 1024 * 1024);
const isName = n => typeof n === 'string' && n.trim().length > 0 && n.trim().length <= MAX_NAME;
const isIter = n => Number.isInteger(n) && n >= MIN_ITERATIONS && n <= MAX_ITERATIONS;
const isId = s => typeof s === 'string' && /^[a-zA-Z0-9]{8,40}$/.test(s);
export function isUser(u) {
  return !!u && typeof u === 'object' && !Array.isArray(u) && isId(u.id) && isName(u.name) && isB64(u.salt, 16, 64) && isIter(u.iter) && isBox(u.check);
}
// ننقل الحقول اللي نعرفها بس، فأي حاجة زيادة (زي __proto__) بتتساب
const cleanUser = u => ({ id: u.id, name: u.name.trim(), salt: u.salt, iter: u.iter, check: { iv: u.check.iv, ct: u.check.ct }, created: Number.isFinite(u.created) ? u.created : Date.now() });

// ===== Errors =====
export class DataCorrupt extends Error { constructor() { super('بيانات الحساب ده تالفة ومقدرتش تتفتح. البيانات مش هتتمسح، وتقدر ترجّع نسخة احتياطية كحساب جديد.'); this.name = 'DataCorrupt'; } }
// التاب ده مبقاش صاحب الحساب (تاب تاني أخده، أو النسخة اتبدلت): ممنوع يكتب
export class LockLost extends Error { constructor() { super('الحساب اتفتح في مكان تاني، فالتعديلات دي متحفظتش هنا'); this.name = 'LockLost'; } }
export class StaleApp extends Error { constructor() { super('فيه نسخة أحدث من الابليكيشن استخدمت البيانات دي. اعمل refresh للصفحة قبل ما تكمل.'); this.name = 'StaleApp'; } }

// ===== Transactions =====
// write(): transaction واحدة بتقرا "users" و"meta" جوّاها وتكتب على أساسهم.
// كده مفيش عمليتين (تابين مثلاً) يقروا نفس القايمة ويكتبوا فوق بعض (lost update)،
// ومفيش حفظ يعدّي فحص "الحساب موجود" وبعدين الحساب يتمسح قبل ما يكتب.
// fn بتاخد (users, put, del) وبترجع قايمة users الجديدة أو undefined لو مفيش تغيير فيها.
// guard (اختياري) = { id, token, isOwner }: fencing. كل تاب بياخد القفل بيكتب token جديد في "owner:<id>"،
// والكتابة بتترفض جوه نفس الـ transaction لو الـ token المتخزن مش بتاعنا أو القفل المحلي ضاع.
// كده تاب قديم (متجمّد مثلاً) مستحيل يكتب فوق تعديلات التاب اللي أخد الحساب، مهما كان ترتيب الأحداث.
function write(fn, guard) {
  return store('readwrite', s => new Promise((resolve, reject) => {
    let result, failure;
    const rq = s.get('users'), rm = s.get('meta'), ro = guard ? s.get('owner:' + guard.id) : null;
    let n = 0;
    const next = () => {
      if (++n < (guard ? 3 : 2)) return;
      try {
        if (guard && (ro.result !== guard.token || !guard.isOwner())) throw new LockLost();
        const meta = rm.result;
        if (meta && Number.isInteger(meta.schema) && meta.schema > SCHEMA) throw new StaleApp();
        const users = Array.isArray(rq.result) ? rq.result : [];
        result = fn(users, (k, v) => s.put(v, k), k => s.delete(k));
        if (result && result.users) s.put(result.users, 'users');
        if (!meta || !Number.isInteger(meta.schema) || meta.schema < SCHEMA) s.put({ schema: SCHEMA }, 'meta');
      } catch (e) { failure = e; s.transaction.abort(); }
    };
    rq.onsuccess = next; rm.onsuccess = next; if (ro) ro.onsuccess = next;
    s.transaction.oncomplete = () => resolve(result && result.value);
    s.transaction.onabort = () => reject(failure || s.transaction.error || new Error('transaction aborted'));
    s.transaction.onerror = () => {};
  }));
}
const readUsers = async () => { const u = await get('users', store); return Array.isArray(u) ? u : []; };

// أي record بايظ بيتجاهل بدل ما يوقّع شاشة الدخول
export async function listUsers() {
  return (await readUsers()).filter(isUser).map(cleanUser);
}

export async function createUser(name, password, initialData) {
  if (!isName(name)) throw new Error('الاسم لازم يبقى من 1 لـ 40 حرف');
  const taken = users => users.some(u => typeof u?.name === 'string' && u.name.trim() === name.trim());
  if (taken(await readUsers())) throw new Error('الاسم ده موجود على الجهاز ده');
  const salt = randomB64(16);
  const key = await deriveKey(password, salt, ITERATIONS);
  const user = { id: randomId(), name: name.trim(), salt, iter: ITERATIONS, check: await encryptJSON(key, CHECK), created: Date.now() };
  const box = await encryptJSON(key, initialData);
  await write((users, put) => {
    if (taken(users)) throw new Error('الاسم ده موجود على الجهاز ده');   // فحص تاني جوه الـ transaction
    if (users.some(u => u?.id === user.id)) throw new Error('حصلت مشكلة، جرّب تاني');
    put('data:' + user.id, box);
    return { users: [...users, user] };
  });
  return { user, key, data: initialData };
}

// beforeLoad: بتتنده بعد ما الباسورد يتأكد وقبل ما البيانات تتقري (بنستخدمها نمسك قفل الحساب بين التابات)
export async function login(user, password, beforeLoad) {
  if (!isUser(user)) throw new Error('الحساب ده بياناته بايظة');
  let key;
  try {
    key = await deriveKey(password, user.salt, user.iter);
    if ((await decryptJSON(key, user.check)) !== CHECK) throw new Error();
  } catch {
    throw new Error('الباسورد غلط');   // رسالة واحدة لأي فشل، من غير تفاصيل
  }
  if (beforeLoad) await beforeLoad();
  const box = await get('data:' + user.id, store);
  if (box === undefined) return { user, key, data: null };          // حساب جديد لسه مفيهوش بيانات
  // الباسورد صح بس البيانات مش بتتفك: تالفة. مبنرجّعش null، عشان الابليكيشن
  // ميفتكرهاش حساب فاضي ويكتب فوقها
  if (!isBox(box)) throw new DataCorrupt();
  try { return { user, key, data: await decryptJSON(key, box) }; }
  catch { throw new DataCorrupt(); }
}

// الحفظ بيرفض لو الحساب اتمسح، عشان حفظ متأخر ميرجّعش بيانات حساب ممسوح
export async function saveData(user, key, data, guard) {
  if (guard === false || guard === null) throw new LockLost();   // الابليكيشن بيبعت guard دايماً؛ undefined للـ tests بس
  const box = await encryptJSON(key, data);
  // الفحص والكتابة في نفس الـ transaction: مفيش فرصة الحساب يتمسح أو يتاخد بينهم
  await write((users, put) => {
    if (!users.some(u => u?.id === user.id)) throw new Error('الحساب ده مش موجود');
    put('data:' + user.id, box);
  }, guard);
}

// التاب اللي أخد قفل الحساب بيسجّل نفسه صاحبه (token جديد). أي token قديم بيبطل فوراً
export async function claimOwner(userId) {
  const token = randomId();
  await write((users, put) => { put('owner:' + userId, token); return { value: token }; });
  return token;
}

export async function changePassword(user, data, newPassword, guard) {
  if (guard === false || guard === null) throw new LockLost();
  const salt = randomB64(16);
  const key = await deriveKey(newPassword, salt, ITERATIONS);
  const updated = { ...user, salt, iter: ITERATIONS, check: await encryptJSON(key, CHECK) };
  const box = await encryptJSON(key, data);
  // البيانات والـ salt الجديد بيتكتبوا مع بعض: يا الاتنين يا ولا واحد
  await write((users, put) => {
    if (!users.some(u => u?.id === user.id)) throw new Error('الحساب ده مش موجود');
    put('data:' + user.id, box);
    return { users: users.map(u => (u?.id === user.id ? updated : u)) };
  }, guard);
  return { user: updated, key };
}

export async function deleteUser(user) {
  await write((users, put, del) => {
    del('data:' + user.id); del('owner:' + user.id);
    return { users: users.filter(u => u?.id !== user.id) };
  });
}

// ===== Backup =====
// النسخة الاحتياطية متشفرة زي ما هي، فآمن تحطها في أي مكان (Drive، WhatsApp لنفسك…).
export async function exportBackup(user) {
  const box = await get('data:' + user.id, store);
  return { app: 'khatwa', v: 1, user: { name: user.name, salt: user.salt, iter: user.iter, check: user.check }, data: box };
}

// نسخة احتياطية من البيانات اللي في الذاكرة، من غير ما نقرا أو نكتب في التخزين.
// بتتستخدم لما الحفظ يفشل (مثلاً المساحة خلصت): نفس شكل exportBackup بالظبط ومتشفرة بنفس المفتاح،
// فتترجّع من "رجّع من نسخة احتياطية" عادي.
export async function backupFromMemory(user, key, data) {
  return { app: 'khatwa', v: 1, user: { name: user.name, salt: user.salt, iter: user.iter, check: user.check }, data: await encryptJSON(key, data) };
}

// بيقرا ويتأكد من الملف من غير ما يكتب أي حاجة
export function parseBackup(text) {
  if (typeof text !== 'string' || text.length > MAX_BACKUP_BYTES) throw new Error('الملف أكبر من المسموح (5MB)');
  let f;
  try { f = JSON.parse(text); } catch { throw new Error('الملف ده مش JSON سليم'); }
  if (!f || typeof f !== 'object' || Array.isArray(f) || f.app !== 'khatwa') throw new Error('الملف ده مش نسخة من خطوة');
  if (f.v !== 1) throw new Error('نسخة الملف ده مش مدعومة');
  const u = f.user;
  if (!u || typeof u !== 'object' || !isName(u.name) || !isB64(u.salt, 16, 64) || !isBox(u.check)) throw new Error('بيانات الحساب في الملف بايظة');
  const iter = u.iter === undefined ? 310000 : u.iter;        // النسخ القديمة
  if (!isIter(iter)) throw new Error('إعدادات التشفير في الملف مش سليمة');
  if (!isBox(f.data)) throw new Error('البيانات في الملف بايظة');
  return { name: u.name.trim(), salt: u.salt, iter, check: { iv: u.check.iv, ct: u.check.ct }, data: { iv: f.data.iv, ct: f.data.ct } };
}

// mode: undefined → لو الاسم موجود بيرمي conflict ومبيكتبش
//       'replace' → يستبدل الحساب اللي بنفس الاسم (بعد تأكيد صريح من المستخدم)
//       'new'     → يضيفه كحساب جديد باسم مختلف
export class ImportConflict extends Error {
  constructor(name, suggested) { super('فيه حساب بنفس الاسم'); this.name = 'ImportConflict'; this.existing = name; this.suggested = suggested; }
}
export async function importBackup(parsed, mode) {
  const copyName = valid => {
    let s = `${parsed.name} (نسخة)`, n = 2;
    while (valid.some(u => u.name.trim() === s)) s = `${parsed.name} (نسخة ${n++})`;
    return s.slice(0, MAX_NAME);
  };
  const id = randomId();
  return write((users, put, del) => {
    const valid = users.filter(isUser);
    const existing = valid.find(u => u.name.trim() === parsed.name);
    if (existing && !mode) throw new ImportConflict(parsed.name, copyName(valid));
    const replace = existing && mode === 'replace';
    const user = { id: replace ? existing.id : id, name: existing && mode === 'new' ? copyName(valid) : parsed.name, salt: parsed.salt, iter: parsed.iter, check: parsed.check, created: Date.now() };
    put('data:' + user.id, parsed.data);
    if (replace) del('owner:' + user.id);   // أي تاب لسه فاتح الحساب القديم ميقدرش يكتب فوق النسخة
    return { users: replace ? users.map(u => (u?.id === user.id ? user : u)) : [...users, user], value: user };
  });
}
