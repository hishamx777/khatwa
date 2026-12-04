// قفل الحساب بين التابات: تاب واحد بس يفتح نفس الحساب في نفس الوقت.
// بنستخدم Web Locks API: التاب اللي فاتح الحساب ماسك lock باسم الحساب.
// لو تاب تاني عايز يفتحه، بيبعت "release"، والتاب القديم بيحفظ ويقفل ويسيب الـ lock،
// وبعدين بس التاب الجديد بيقرا البيانات. كده التاب الجديد بيقرا آخر نسخة اتحفظت،
// ومفيش تابين يكتبوا فوق بعض.
import { claimOwner } from './db.js';

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('khatwa') : null;
const TAB = Math.random().toString(36).slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let held = null;               // { id, release, fence }
let releaseHandler = null;     // App بيحط هنا: احفظ واقفل

export function onReleaseRequest(fn) { releaseHandler = fn; }

channel?.addEventListener('message', e => {
  const m = e.data;
  if (m && m.type === 'release' && m.tab !== TAB && held && held.id === m.id && releaseHandler) releaseHandler();
});

export function holds(id) { return !!held && held.id === id; }

// للكتابة: الـ token بتاع التاب ده + فحص إن القفل المحلي لسه معانا (نفس الـ lock، مش واحد جديد)
export function ownerGuard(id) {
  const h = held;
  if (!h || h.id !== id || !h.fence) return null;
  return { id, token: h.fence, isOwner: () => held === h };
}

export function release() {
  if (held) { const h = held; held = null; h.release(); }
}

let lostHandler = null;      // App بيحط هنا: الـ lock اتاخد مننا بالعافية (steal) → اقفل من غير حفظ
export function onLost(fn) { lostHandler = fn; }

function request(name, id, opts) {
  return new Promise(resolve => {
    let token = null;
    navigator.locks.request(name, opts, lock => {
      if (!lock) { resolve(false); return undefined; }
      // الـ lock بيفضل ممسوك لحد ما release() تتنده
      return new Promise(rel => { token = { id, release: rel }; held = token; resolve(true); });
    }).catch(() => {
      // لو كنا ماسكينه وتاب تاني عمل steal: نقفل فوراً ومنكتبش، عشان التاب الجديد
      // بقى هو صاحب البيانات وأي حفظ مننا هيكتب فوق تعديلاته
      if (token && held === token) { held = null; if (lostHandler) lostHandler(); }
      resolve(false);
    });
  });
}

// بياخد القفل، وبعدين بيسجّل التاب ده صاحب الحساب في IndexedDB (fencing token)، وده قبل ما البيانات تتقري.
// لو التسجيل فشل بنسيب القفل ونرمي الخطأ، فالحساب مبيتفتحش من غير ما نقدر نحمي كتابته.
export async function acquire(id) {
  await take(id);
  const h = held;
  try {
    const fence = await claimOwner(id);
    if (held !== h || !h) throw new Error('lock lost while claiming');
    h.fence = fence;
  } catch (e) { if (held === h) release(); throw e; }
}

async function take(id) {
  release();
  const name = 'khatwa-account-' + id;
  if (typeof navigator === 'undefined' || !navigator.locks) {
    // من غير Web Locks: نطلب من التابات التانية تحفظ وتقفل، ونستنى شوية
    channel?.postMessage({ type: 'release', id, tab: TAB });
    await sleep(700);
    held = { id, release: () => {} };
    return;
  }
  if (await request(name, id, { ifAvailable: true })) return;
  channel?.postMessage({ type: 'release', id, tab: TAB });
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 4000);
  const ok = await request(name, id, { signal: ctl.signal });
  clearTimeout(t);
  // التاب التاني مردّش (مثلاً متجمّد في الخلفية): ناخد الـ lock بالعافية
  if (!ok) await request(name, id, { steal: true });
}
