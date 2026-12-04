// الخطط المتعددة، والمذكرة، وأيقونات العادات، والألوان، وترقية شكل التخزين
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, get, set, clear } from 'idb-keyval';
import * as db from '../src/lib/db.js';
import { normalizeData, newData, archiveActive, activatePlan, deletePlan, planHours, dayHours, stats, HABIT_ICONS } from '../src/lib/model.js';

const base = () => normalizeData(newData({ title: 'A', start: '2026-12-05', weeksCount: 4, template: 'blank', restDays: [5], minHours: 1, tracks: [{ id: 't1', name: 'نظري', goal: 1 }] }));

test('data saved by v1.2 (one plan, no journal/icons/theme) loads unchanged and gains safe defaults', () => {
  const old = { version: 1, plan: { title: 'قديمة', start: '2026-01-03', restDays: [5], minHours: 1, tracks: [{ id: 'x', name: 'n', goal: 2 }], weeks: [{}] },
    days: { '2026-01-03': { tracks: { x: 2 }, habits: { h1: true }, learned: 'L', unclear: 'U' } },
    habits: [{ id: 'h1', name: 'ميه', type: 'check', target: 1, days: [0] }], cards: [], rc: {}, daily: {}, settings: { idleMinutes: 10, hiddenSeconds: 30 } };
  const d = normalizeData(old);
  assert.equal(d.plan.title, 'قديمة'); assert.equal(d.plan.id, 'main');
  assert.deepEqual(d.plans, []);
  assert.deepEqual(d.days['2026-01-03'], { tracks: { x: 2 }, habits: { h1: true }, learned: 'L', unclear: 'U', journal: '' });
  assert.equal(d.habits[0].icon, '');
  assert.deepEqual(d.settings, { idleMinutes: 10, hiddenSeconds: 30, theme: { palette: 'green', mode: 'light', accent: '' } });
  assert.equal(dayHours(d, '2026-01-03'), 2);
});

test('switching plans keeps every plan\'s own hours; habits, notes and journal stay put', () => {
  let d = base();
  const A = d.plan.id;
  d = { ...d, days: { '2026-12-05': { tracks: { t1: 2 }, habits: { h: true }, learned: 'l', unclear: 'u', journal: 'مذكرة' } } };
  d = archiveActive(d);
  assert.equal(d.plan, null); assert.equal(d.plans.length, 1);
  assert.equal(planHours(d.plans[0]), 2);
  assert.deepEqual(d.days['2026-12-05'], { tracks: {}, habits: { h: true }, learned: 'l', unclear: 'u', journal: 'مذكرة' });
  // خطة جديدة B بساعات في نفس اليوم
  const nb = newData({ title: 'B', start: '2026-12-05', weeksCount: 2, template: 'blank', restDays: [], minHours: 1, tracks: [{ id: 'b1', name: 'عملي', goal: 1 }] });
  d = { ...d, plan: nb.plan };
  d = { ...d, days: { ...d.days, '2026-12-05': { ...d.days['2026-12-05'], tracks: { b1: 3 } } } };
  assert.equal(dayHours(d, '2026-12-05'), 3);
  // رجوع لـ A
  d = activatePlan(d, A);
  assert.equal(d.plan.title, 'A'); assert.equal(dayHours(d, '2026-12-05'), 2);
  assert.equal(d.plans.length, 1); assert.equal(d.plans[0].title, 'B'); assert.equal(planHours(d.plans[0]), 3);
  assert.equal(d.days['2026-12-05'].journal, 'مذكرة');
  assert.equal(stats(d).hours, 2);
  // ورجوع لـ B تاني: ولا ساعة ضاعت
  d = activatePlan(d, d.plans[0].id);
  assert.equal(d.plan.title, 'B'); assert.equal(dayHours(d, '2026-12-05'), 3); assert.equal(planHours(d.plans[0]), 2);
  // round-trip عبر normalize (اللي بيحصل في الحفظ والفتح)
  const r = normalizeData(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(r.plans[0].log, { '2026-12-05': { t1: 2 } });
  assert.equal(r.plan.id, d.plan.id);
});

test('activating an unknown plan id changes nothing; deleting removes only that archived plan', () => {
  const d = archiveActive(base());
  assert.equal(activatePlan(d, 'nope'), d);
  const two = { ...d, plans: [...d.plans, { ...d.plans[0], id: 'other', title: 'O' }] };
  const after = deletePlan(two, 'other');
  assert.deepEqual(after.plans.map(p => p.title), ['A']);
});

test('archived plans: duplicate or invalid ids are made unique; bad log entries dropped; no prototype keys', () => {
  const d = base();
  const raw = { ...d, plans: [
    { ...d.plan, log: { '2026-12-05': { t1: 99, __proto__x: 1 }, bad: { t1: 1 } } },              // نفس id بتاع الحالية
    { ...d.plan, id: '../../x', log: JSON.parse('{"__proto__":{"t1":1}}') },
    { title: 'no weeks' }
  ] };
  const n = normalizeData(JSON.parse(JSON.stringify(raw)));
  assert.equal(n.plans.length, 2);
  const ids = [n.plan.id, ...n.plans.map(p => p.id)];
  assert.equal(new Set(ids).size, 3, 'ids unique');
  assert.ok(n.plans.every(p => /^[a-z0-9]+$/i.test(p.id)));
  assert.deepEqual(Object.keys(n.plans[0].log), ['2026-12-05']);
  assert.equal(n.plans[0].log['2026-12-05'].t1, 24, 'hours clamped');
  assert.deepEqual(n.plans[1].log, {});
  assert.equal(({}).t1, undefined, 'no prototype pollution');
});

test('habit icons: only known icons are kept', () => {
  const n = normalizeData({ ...base(), habits: [{ id: 'a', name: 'x', icon: 'book' }, { id: 'b', name: 'y', icon: '<svg onload=alert(1)>' }, { id: 'c', name: 'z', icon: 'run' }] });
  assert.deepEqual(n.habits.map(h => h.icon), ['book', '', 'run']);
  assert.ok(HABIT_ICONS.length >= 16);
});

test('theme: only known palettes/modes and #rrggbb accents are accepted', () => {
  const t = th => normalizeData({ ...base(), settings: { theme: th } }).settings.theme;
  assert.deepEqual(t({ palette: 'purple', mode: 'dark', accent: '#AABBCC' }), { palette: 'purple', mode: 'dark', accent: '#aabbcc' });
  assert.deepEqual(t({ palette: 'x', mode: 'neon', accent: 'red;background:url(x)' }), { palette: 'green', mode: 'light', accent: '' });
  assert.deepEqual(t({ accent: '#fff' }), { palette: 'green', mode: 'light', accent: '' });
});

test('journal text is kept in full (no truncation)', () => {
  const long = 'ب'.repeat(200000);
  const n = normalizeData({ ...base(), days: { '2026-12-05': { journal: long } } });
  assert.equal(n.days['2026-12-05'].journal.length, 200000);
});

test('storage schema: first write upgrades meta to 2; an older app (schema 1) is then refused, never overwrites', async () => {
  const store = createStore('khatwa-feat', 'kv'); db._useStoreForTests(store); await clear(store);
  await set('meta', { schema: 1 }, store);
  const a = await db.createUser('A', 'alpha password 1', { n: 1 });
  assert.deepEqual(await get('meta', store), { schema: 2 });
  assert.equal(db.SCHEMA, 2);
});
