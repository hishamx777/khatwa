// شكل البيانات لكل مستخدم، والحسابات اللي عليها.
import { AI_WEEKS, AI_CARDS } from './aiTemplate.js';
import { addDays, diffDays, parseKey, todayKey } from './dates.js';

export const STATUSES = ['لسه', 'شغال', 'خلص', 'متأخر'];
export const uid = () => Math.random().toString(36).slice(2, 10);

export const emptyWeek = () => ({ phase: '', theory: '', practice: '', deliver: '', source: '', question: '', note: '', status: 'لسه' });

// القفل التلقائي: idleMinutes = بعد كام دقيقة من غير استخدام،
// hiddenSeconds = بعد كام ثانية في الخلفية (0 = فوراً، -1 = متقفلش بسبب الخلفية)
export const DEFAULT_SETTINGS = { idleMinutes: 5, hiddenSeconds: 60, theme: { palette: 'green', mode: 'light', accent: '' } };
export const IDLE_OPTIONS = [1, 2, 5, 10, 15, 30];
export const HIDDEN_OPTIONS = [0, 30, 60, 300, -1];

// الألوان: palette جاهزة (أو accent بلون حر)، وmode فاتح/غامق/زي الجهاز. القيم الفعلية في lib/theme.js
export const PALETTE_IDS = ['green', 'blue', 'purple', 'teal', 'orange', 'pink', 'indigo', 'slate'];
export const THEME_MODES = ['light', 'dark', 'auto'];
const HEX = /^#[0-9a-f]{6}$/i;

// أيقونات العادات (الرسم في components/Icon.jsx)
export const HABIT_ICONS = ['book', 'run', 'drop', 'dumbbell', 'moon', 'heart', 'pen', 'code', 'music', 'apple', 'bike', 'leaf', 'brain', 'star', 'clock', 'target', 'mosque', 'smile', 'walk', 'headphones'];

export function newData({ title, start, weeksCount, template, restDays, minHours, tracks }) {
  const weeks = template === 'ai' ? AI_WEEKS.map(w => ({ ...w })) : Array.from({ length: weeksCount }, emptyWeek);
  return {
    version: 1,
    plan: { id: 'p' + uid(), title, start, restDays, minHours, tracks, weeks },
    plans: [],              // الخطط التانية (مش الحالية)، كل واحدة بساعاتها في log: date → {trackId: hours}
    days: {},               // 'yyyy-mm-dd' → { tracks: {id: hours} للخطة الحالية, habits: {id: value}, learned, unclear, journal }
    habits: [],             // { id, name, icon, type: check|count|minutes, target, days: [0..6] }
    cards: template === 'ai' ? AI_CARDS.map(c => ({ ...c })) : [],
    rc: {},                 // مراجعة البطاقات: id → { box, next, last, grade }
    daily: {},              // date → [ids] بطاقات اليوم
    settings: { ...DEFAULT_SETTINGS, theme: { ...DEFAULT_SETTINGS.theme } }
  };
}

export const planDays = plan => plan.weeks.length * 7;
export const dayIndex = (plan, k) => diffDays(plan.start, k);
export const dayKeyAt = (plan, i) => addDays(plan.start, i);
export const isRest = (plan, k) => plan.restDays.includes(parseKey(k).getDay());
export const weekOf = (plan, k) => Math.floor(dayIndex(plan, k) / 7);   // من 0

export const dayRec = (data, k) => data.days[k] || { tracks: {}, habits: {}, learned: '', unclear: '', journal: '' };

// ===== الخطط =====
// الخطة الحالية في data.plan وساعاتها في days[].tracks (زي الأول بالظبط). الخطط التانية في data.plans،
// وكل واحدة شايلة ساعاتها في log. التبديل بيحفظ ساعات الحالية في log بتاعها ويرجّع ساعات اللي اخترتها.
// العادات والمذكرات و"اتعلمت/مفهمتش" مش تبع خطة: بيفضلوا زي ما هما.
export function archiveActive(d) {
  if (!d.plan) return d;
  const log = {}, days = {};
  for (const k of Object.keys(d.days)) {
    const r = d.days[k], t = r.tracks || {};
    if (Object.values(t).some(v => +v > 0)) log[k] = { ...t };
    days[k] = { ...r, tracks: {} };
  }
  return { ...d, plan: null, plans: [...(d.plans || []), { ...d.plan, log }], days };
}
export function activatePlan(d, id) {
  const a = archiveActive(d);
  const target = a.plans.find(p => p.id === id);
  if (!target) return d;
  const { log, ...plan } = target;
  const days = { ...a.days };
  for (const k of Object.keys(log || {})) days[k] = { ...dayRec(a, k), tracks: { ...log[k] } };
  return { ...a, plan, plans: a.plans.filter(p => p.id !== id), days };
}
export function deletePlan(d, id) {
  return { ...d, plans: (d.plans || []).filter(p => p.id !== id) };
}
export const planHours = p => Object.values(p.log || {}).reduce((s, t) => s + Object.values(t).reduce((a, v) => a + (+v || 0), 0), 0);
export const dayHours = (data, k) => Object.values(dayRec(data, k).tracks || {}).reduce((s, v) => s + (+v || 0), 0);
export const goalHours = plan => plan.tracks.reduce((s, t) => s + (+t.goal || 0), 0);

export function stats(data) {
  const { plan } = data;
  const n = planDays(plan), t = todayKey(), ti = dayIndex(plan, t);
  let study = 0, done = 0, hours = 0;
  for (let i = 0; i < n; i++) {
    const k = dayKeyAt(plan, i);
    hours += dayHours(data, k);
    if (isRest(plan, k)) continue;
    study++;
    if (dayHours(data, k) >= plan.minHours) done++;
  }
  let streak = 0;
  if (ti >= 0) {
    for (let i = Math.min(ti, n - 1); i >= 0; i--) {
      const k = dayKeyAt(plan, i);
      if (isRest(plan, k)) continue;
      if (dayHours(data, k) >= plan.minHours) { streak++; continue; }
      if (i === ti) continue;          // النهارده لسه مخلصش
      break;
    }
  }
  const weeksDone = plan.weeks.filter(w => w.status === 'خلص').length;
  return { study, done, hours, streak, weeksDone, share: study ? done / study : 0 };
}

export function habitActiveOn(h, k) { return !h.days || !h.days.length || h.days.includes(parseKey(k).getDay()); }
export function habitDone(h, v) { return h.type === 'check' ? !!v : (+v || 0) >= (+h.target || 1); }
export function habitStreak(data, h) {
  let s = 0, k = todayKey();
  for (let i = 0; i < 400; i++, k = addDays(k, -1)) {
    if (!habitActiveOn(h, k)) continue;
    const v = dayRec(data, k).habits?.[h.id];
    if (habitDone(h, v)) { s++; continue; }
    if (i === 0) continue;
    break;
  }
  return s;
}

// المراجعة بطريقة Leitner: كل ما تعرف البطاقة، بتبعد أكتر
export const GAPS = [1, 2, 4, 8, 16];
const cardState = (data, id) => data.rc[id] || { box: 0, next: '' };
export function pickCards(data, k, n, exclude = []) {
  return data.cards
    .filter(c => !exclude.includes(c.id) && cardState(data, c.id).next <= k)
    .map((c, i) => ({ c, i }))
    .sort((x, y) => cardState(data, x.c.id).box - cardState(data, y.c.id).box || ((x.i * 7) % 31) - ((y.i * 7) % 31))
    .slice(0, n).map(x => x.c.id);
}
export function rateCard(data, id, grade, k) {
  const c = cardState(data, id);
  const box = grade === 2 ? Math.min(c.box + 1, GAPS.length - 1) : grade === 1 ? c.box : 0;
  return { ...data.rc, [id]: { box, next: addDays(k, grade === 2 ? GAPS[box] : 1), last: k, grade } };
}

// ===== Normalization =====
// بعد فك التشفير بنتأكد إن شكل البيانات سليم، عشان بيانات بايظة (ملف قديم أو متلاعب فيه)
// متوقّعش الشاشات. بنصلّح الأنواع بس، ومبنمسحش أي حاجة سليمة.
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
// نص المستخدم مبيتقصّش (المتغير max للحقول القصيرة زي الأسماء بس)
const str = (v, max = Infinity) => (typeof v === 'string' ? (max === Infinity ? v : v.slice(0, max)) : '');
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const own = o => Object.keys(o).filter(k => k !== '__proto__' && k !== 'constructor' && k !== 'prototype');

function normPlan(p, fallbackId = 'main') {
  p = obj(p);
  if (!p || !Array.isArray(p.weeks) || !DATE.test(p.start)) return null;
  const id = typeof p.id === 'string' && /^[a-z0-9]{1,24}$/i.test(p.id) ? p.id : fallbackId;
  const tracks = (Array.isArray(p.tracks) ? p.tracks : []).map(obj).filter(Boolean)
    .map(t => ({ id: str(t.id) || uid(), name: str(t.name) || 'وقت', goal: num(t.goal, 0, 24, 1) }));
  return {
    id,
    title: str(p.title) || 'خطتي',
    start: p.start,
    restDays: (Array.isArray(p.restDays) ? p.restDays : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6),
    minHours: num(p.minHours, 0.5, 24, 1),
    tracks: tracks.length ? tracks : [{ id: uid(), name: 'مذاكرة', goal: 1 }],
    weeks: p.weeks.slice(0, 104).map(w => {
      w = obj(w) || {};
      return { phase: str(w.phase), theory: str(w.theory), practice: str(w.practice), deliver: str(w.deliver), source: str(w.source), question: str(w.question), note: str(w.note), status: STATUSES.includes(w.status) ? w.status : 'لسه' };
    })
  };
}

function normTheme(t) {
  t = obj(t) || {};
  return {
    palette: PALETTE_IDS.includes(t.palette) ? t.palette : 'green',
    mode: THEME_MODES.includes(t.mode) ? t.mode : 'light',
    accent: typeof t.accent === 'string' && HEX.test(t.accent) ? t.accent.toLowerCase() : ''
  };
}

export function normalizeData(d) {
  d = obj(d);
  if (!d) return null;
  const days = {};
  for (const k of own(obj(d.days) || {})) {
    if (!DATE.test(k)) continue;
    const r = obj(d.days[k]) || {};
    const tracks = {}, habits = {};
    for (const t of own(obj(r.tracks) || {})) tracks[t] = num(r.tracks[t], 0, 24, 0);
    for (const h of own(obj(r.habits) || {})) { const v = r.habits[h]; habits[h] = typeof v === 'boolean' ? v : num(v, 0, 100000, 0); }
    days[k] = { tracks, habits, learned: str(r.learned), unclear: str(r.unclear), journal: str(r.journal) };
  }
  const habits = (Array.isArray(d.habits) ? d.habits : []).map(obj).filter(Boolean).map(h => ({
    id: str(h.id) || uid(), name: str(h.name) || 'عادة',
    icon: HABIT_ICONS.includes(h.icon) ? h.icon : '',
    type: ['check', 'count', 'minutes'].includes(h.type) ? h.type : 'check',
    target: num(h.target, 1, 100000, 1),
    days: (Array.isArray(h.days) ? h.days : [0, 1, 2, 3, 4, 5, 6]).filter(x => Number.isInteger(x) && x >= 0 && x <= 6)
  }));
  const cards = (Array.isArray(d.cards) ? d.cards : []).map(obj).filter(Boolean).map(c => ({
    id: str(c.id) || uid(), topic: str(c.topic), q: str(c.q), a: str(c.a), code: !!c.code
  }));
  const rc = {};
  for (const id of own(obj(d.rc) || {})) {
    const c = obj(d.rc[id]); if (!c) continue;
    rc[id] = { box: num(c.box, 0, GAPS.length - 1, 0), next: DATE.test(c.next) ? c.next : '', last: DATE.test(c.last) ? c.last : '', grade: [0, 1, 2].includes(c.grade) ? c.grade : 0 };
  }
  const daily = {};
  for (const k of own(obj(d.daily) || {})) if (DATE.test(k) && Array.isArray(d.daily[k])) daily[k] = d.daily[k].filter(x => typeof x === 'string').slice(0, 50);
  const st = obj(d.settings) || {};
  const settings = {
    idleMinutes: IDLE_OPTIONS.includes(st.idleMinutes) ? st.idleMinutes : DEFAULT_SETTINGS.idleMinutes,
    hiddenSeconds: HIDDEN_OPTIONS.includes(st.hiddenSeconds) ? st.hiddenSeconds : DEFAULT_SETTINGS.hiddenSeconds,
    theme: normTheme(st.theme)
  };
  const plan = normPlan(d.plan);
  // الخطط التانية: ids مش بتتكرر (ولا مع الحالية)، والـ log بنفس قواعد الساعات
  const seen = new Set(plan ? [plan.id] : []), plans = [];
  (Array.isArray(d.plans) ? d.plans : []).forEach((raw, i) => {
    let p = normPlan(raw, 'a' + i); if (!p) return;
    if (seen.has(p.id)) p = { ...p, id: 'a' + i + uid() };
    seen.add(p.id);
    const log = {}, L = obj(obj(raw).log) || {};
    for (const k of own(L)) {
      if (!DATE.test(k)) continue;
      const t = {}; for (const tid of own(obj(L[k]) || {})) t[tid] = num(L[k][tid], 0, 24, 0);
      log[k] = t;
    }
    plans.push({ ...p, log });
  });
  return { version: 1, plan, plans, days, habits, cards, rc, daily, settings };
}
