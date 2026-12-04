// التشفير: كل مستخدم بياناته بتتشفر بمفتاح طالع من الباسورد بتاعه.
// PBKDF2 بيحوّل الباسورد لمفتاح (وبطيء عمداً عشان التخمين يبقى مكلف)،
// وAES-GCM بيشفّر البيانات وبيكتشف لو حد عدّل فيها.
// الباسورد نفسه مش بيتخزن في أي مكان.

const enc = new TextEncoder();
const dec = new TextDecoder();

// OWASP (2023) بيوصي بـ 600,000 لـ PBKDF2-HMAC-SHA256.
// الحسابات القديمة متسجل معاها رقمها (iter)، فبتفضل تفتح عادي، وبتترقّى لما تغيّر الباسورد.
export const ITERATIONS = 600000;
export const LEGACY_ITERATIONS = 310000;
export const MIN_ITERATIONS = 100000;      // أقل رقم نقبله من ملف أو record (حماية من ملف متلاعب فيه)
export const MAX_ITERATIONS = 5000000;     // أكبر رقم، عشان ملف متلاعب فيه ميعلّقش الجهاز
export const MIN_PASSWORD = 12;            // للحسابات الجديدة وتغيير الباسورد بس

// base64 على أجزاء: الطريقة القديمة (String.fromCharCode(...buf)) كانت بتوقع
// لما البيانات تعدّي ~124KB في Chromium (حد عدد الـ arguments). الناتج هو هو بالظبط.
const CHUNK = 0x8000;
export function toB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(s);
}
export const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const randomB64 = n => toB64(crypto.getRandomValues(new Uint8Array(n)));
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

export async function deriveKey(password, saltB64, iterations = ITERATIONS) {
  if (typeof password !== 'string' || !password) throw new Error('الباسورد فاضي');
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new Error('إعدادات التشفير مش سليمة');
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,               // المفتاح مينفعش يتطلّع من المتصفح
    ['encrypt', 'decrypt']
  );
}

export async function encryptJSON(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));   // IV جديد عشوائي (96-bit) مع كل تشفير
  const pt = enc.encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt);
  pt.fill(0);                                               // نمسح نسخة البيانات المفتوحة من الـ buffer
  return { iv: toB64(iv), ct: toB64(ct) };
}

export async function decryptJSON(key, box) {
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.ct)));
  try { return JSON.parse(dec.decode(pt)); }
  finally { pt.fill(0); }
}
