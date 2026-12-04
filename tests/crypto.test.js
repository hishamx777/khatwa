// اختبارات التشفير: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { toB64, fromB64, randomB64, deriveKey, encryptJSON, decryptJSON, ITERATIONS, MIN_ITERATIONS } from '../src/lib/crypto.js';

const FAST = MIN_ITERATIONS; // أقل رقم مسموح، عشان الاختبارات تبقى سريعة

test('toB64 matches Node Buffer base64 for many sizes (incl. > chunk size)', () => {
  for (const n of [0, 1, 2, 3, 100, 0x8000 - 1, 0x8000, 0x8000 + 1, 200000]) {
    const b = crypto.getRandomValues(new Uint8Array(Math.min(n, 65536)));
    const big = new Uint8Array(n); for (let i = 0; i < n; i += b.length || 1) big.set(b.subarray(0, Math.min(b.length, n - i)), i);
    assert.equal(toB64(big), Buffer.from(big).toString('base64'));
    assert.deepEqual(Buffer.from(fromB64(toB64(big))), Buffer.from(big));
  }
});

test('regression #2: toB64 handles 2MB without RangeError', () => {
  const big = new Uint8Array(2 * 1024 * 1024).fill(7);
  assert.doesNotThrow(() => toB64(big));
});

test('encrypt/decrypt roundtrip, large payload, and fresh IV every time', async () => {
  const key = await deriveKey('correct horse battery', randomB64(16), FAST);
  const value = { notes: 'ملاحظة '.repeat(100000), n: 1 };          // ~1.3MB
  const box = await encryptJSON(key, value);
  assert.deepEqual(await decryptJSON(key, box), value);
  const ivs = new Set();
  for (let i = 0; i < 50; i++) ivs.add((await encryptJSON(key, { i })).iv);
  assert.equal(ivs.size, 50);
  assert.equal(fromB64(box.iv).length, 12);
});

test('wrong key and tampered ciphertext are rejected (GCM auth tag)', async () => {
  const salt = randomB64(16);
  const k1 = await deriveKey('password-one-123', salt, FAST);
  const k2 = await deriveKey('password-two-123', salt, FAST);
  const box = await encryptJSON(k1, { secret: 1 });
  await assert.rejects(decryptJSON(k2, box));
  const ct = fromB64(box.ct); ct[0] ^= 1;
  await assert.rejects(decryptJSON(k1, { iv: box.iv, ct: toB64(ct) }));
});

test('keys are non-extractable and iteration bounds are enforced', async () => {
  const key = await deriveKey('some password 1', randomB64(16), FAST);
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
  await assert.rejects(deriveKey('x'.repeat(12), randomB64(16), 10));
  await assert.rejects(deriveKey('x'.repeat(12), randomB64(16), 1e9));
  assert.ok(ITERATIONS >= 600000);
});
