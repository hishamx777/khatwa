import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeData, newData, stats } from '../src/lib/model.js';

test('normalizeData keeps valid data unchanged in substance', () => {
  const d = newData({ title: 'T', start: '2026-12-05', weeksCount: 2, template: 'blank', restDays: [5], minHours: 1, tracks: [{ id: 't', name: 'نظري', goal: 1 }] });
  d.days['2026-12-05'] = { tracks: { t: 2 }, habits: {}, learned: 'x', unclear: '' };
  const n = normalizeData(d);
  assert.equal(n.plan.title, 'T');
  assert.equal(n.plan.weeks.length, 2);
  assert.equal(n.days['2026-12-05'].tracks.t, 2);
  assert.doesNotThrow(() => stats(n));
});

test('normalizeData survives garbage and never pollutes prototypes', () => {
  for (const g of [null, 1, 'x', [], { plan: 'x', days: 5, habits: 'y' }, { plan: { start: 'bad', weeks: [] } }]) {
    const n = normalizeData(g);
    assert.ok(n === null || (typeof n === 'object' && Array.isArray(n.habits)));
  }
  const evil = JSON.parse('{"days":{"__proto__":{"polluted":1},"2026-12-05":{"tracks":{"__proto__":{"x":1}}}},"rc":{"__proto__":{"p":1}}}');
  const n = normalizeData(evil);
  assert.equal({}.polluted, undefined);
  assert.equal({}.x, undefined);
  assert.equal(n.plan, null);
});

test('normalizeData never truncates long user notes', () => {
  const long = 'ملاحظة '.repeat(50000);
  const n = normalizeData({ plan: { start: '2026-12-05', weeks: [{ theory: long }] , tracks: [], restDays: [] }, days: { '2026-12-05': { learned: long, unclear: long, tracks: {}, habits: {} } } });
  assert.equal(n.days['2026-12-05'].learned, long);
  assert.equal(n.plan.weeks[0].theory, long);
});
