import React, { useEffect, useRef, useState } from 'react';
import { label, todayKey, fmt, short, DAY_NAMES, addDays, parseKey } from '../lib/dates.js';
import { stats, dayRec, dayHours, goalHours, planDays, dayIndex, dayKeyAt, isRest, weekOf, habitActiveOn, habitDone, STATUSES } from '../lib/model.js';
import { confetti, haptic, toast } from '../lib/fx.js';
import { Icon } from '../components/Icon.jsx';

function useCount(value, dec = 0) {
  const [v, setV] = useState(value); const from = useRef(value);
  useEffect(() => {
    const a = from.current, b = value; from.current = value;
    if (a === b || matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(b); return; }
    const t0 = performance.now(); let raf;
    const step = now => { const p = Math.min(1, (now - t0) / 600), e = 1 - (1 - p) ** 3; setV(a + (b - a) * e); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [value]);
  return dec ? fmt(v) : String(Math.round(v));
}

function Ring({ share, glow }) {
  const C = 2 * Math.PI * 52, pct = useCount(Math.round(share * 100));
  return (
    <div className={'ring' + (glow ? ' glow' : '')}>
      <svg viewBox="0 0 120 120" aria-hidden="true"><circle className="trk" cx="60" cy="60" r="52" /><circle className="val" cx="60" cy="60" r="52" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - share) }} /></svg>
      <div className="mid"><div className="pct">{pct}%</div><div className="lbl">من أيام المذاكرة</div></div>
    </div>
  );
}
function Stat({ value, dec, label: l, extra }) { const v = useCount(value, dec); return <div className="stat"><b>{v}{extra}</b><span>{l}</span></div>; }

export function Heatmap({ data, sel, onPick }) {
  const { plan } = data, W = plan.weeks.length, t = dayIndex(plan, todayKey());
  const startDow = parseKey(plan.start).getDay();
  const order = Array.from({ length: 7 }, (_, i) => i);   // صفوف حسب ترتيب الأيام من يوم البداية
  const lvl = h => h <= 0 ? 0 : h < 1 ? 1 : h < 2 ? 2 : h < 3 ? 3 : 4;
  return (
    <div className="gridwrap">
      <div className="grid" style={{ gridTemplateColumns: `3.4em repeat(${W}, minmax(${W > 20 ? '14px' : '0'}, 1fr))` }}>
        <span className="lb">الأسبوع</span>
        {plan.weeks.map((_, w) => <span key={w} className={'wk' + (Math.floor(t / 7) === w ? ' cur' : '')}>{W > 20 && w % 2 ? '' : w + 1}</span>)}
        {order.map(d => (
          <React.Fragment key={d}>
            <span className="lb">{DAY_NAMES[(startDow + d) % 7]}</span>
            {plan.weeks.map((_, w) => {
              const i = w * 7 + d, k = dayKeyAt(plan, i), h = dayHours(data, k), L = lvl(h), rest = isRest(plan, k);
              const cls = ['cell', L ? 'l' + L : '', rest ? 'rest' : '', i > t && !L ? 'fut' : '', i === t ? 'today' : '', i === sel ? 'sel' : ''].join(' ');
              const al = `${label(k)}: ${rest && !h ? 'راحة' : h ? fmt(h) + ' ساعة' : 'مفيش'}`;
              return <button key={w} className={cls} style={{ '--d': w + d * 3 }} aria-label={al} title={al} onClick={() => onPick(i)} />;
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export default function Today({ data, update, go }) {
  const { plan } = data, N = planDays(plan), ti = dayIndex(plan, todayKey());
  const [sel, setSel] = useState(Math.min(Math.max(ti, 0), N - 1));
  const [glow, setGlow] = useState(0);
  const metRef = useRef(null), dayRef = useRef(null);
  const k = dayKeyAt(plan, sel), rec = dayRec(data, k), h = dayHours(data, k), goal = goalHours(plan);
  const s = stats(data), wi = weekOf(plan, k), week = plan.weeks[wi];
  const habits = data.habits.filter(x => habitActiveOn(x, k));

  const setRec = patch => update(d => ({ ...d, days: { ...d.days, [k]: { ...dayRec(d, k), ...patch } } }));
  function setHours(next) {
    const before = h, after = Object.values(next).reduce((a, b) => a + (+b || 0), 0);
    setRec({ tracks: next });
    if (before < plan.minHours && after >= plan.minHours) { haptic([12, 40, 12]); confetti(metRef.current); setGlow(g => g + 1); toast('برافو! حققت الحد الأدنى'); }
    else if (before < goal && after >= goal) { haptic([12, 40, 12, 40, 12]); confetti(metRef.current); setGlow(g => g + 1); toast('عملت الهدف كامل 💪'); }
    else haptic();
  }
  const step = (id, d) => { const cur = +rec.tracks?.[id] || 0, nv = Math.min(12, Math.max(0, cur + d)); if (nv !== cur) setHours({ ...rec.tracks, [id]: nv }); };
  function setHabit(hb, v) {
    const was = habitDone(hb, rec.habits?.[hb.id]);
    setRec({ habits: { ...rec.habits, [hb.id]: v } });
    if (!was && habitDone(hb, v)) { haptic([10, 30, 10]); toast(`✓ ${hb.name}`); } else haptic();
  }
  const pickDay = i => { setSel(i); haptic(6); dayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  let line;
  if (ti < 0) line = ti === -1 ? `الخطة بتبدأ بكرة ${label(plan.start)}` : `الخطة بتبدأ ${label(plan.start)}، فاضل ${-ti} أيام`;
  else if (ti >= N) line = 'الخطة خلصت. وقت تعمل خطة جديدة أو تمدّها من صفحة الخطة';
  else line = `النهارده ${label(todayKey())} · الأسبوع ${Math.floor(ti / 7) + 1} من ${plan.weeks.length}`;

  let met, metCls = 'met';
  if (isRest(plan, k) && h < plan.minHours) { met = 'يوم راحة. ارتاح بجد، ده جزء من الخطة'; metCls += ' rest'; }
  else if (h >= goal) { met = `✓ عملت الهدف كامل (${fmt(h)} ساعة)`; metCls += ' yes'; }
  else if (h >= plan.minHours) { met = `✓ حققت الحد الأدنى. فاضل ${fmt(goal - h)} ساعة على الهدف`; metCls += ' yes'; }
  else if (sel > ti) met = 'اليوم ده لسه مجاش';
  else met = h > 0 ? `فاضل ${fmt(plan.minHours - h)} ساعة على الحد الأدنى` : `لسه مفيش مذاكرة. ${fmt(plan.minHours)} ساعة تكفي النهارده`;

  return (
    <>
      <header className="head"><div><h1>{plan.title}</h1><p className="sub">{line}</p></div></header>

      <section className="card hero" style={{ '--i': 0 }}>
        <Ring share={s.share} glow={glow} key={glow} />
        <div className="stats">
          <Stat value={s.done} label={`يوم حققت فيه الحد الأدنى من ${s.study}`} />
          <Stat value={s.streak} label="أيام متتالية من غير قطع" extra={s.streak >= 3 ? <span className="fire on"> 🔥</span> : null} />
          <Stat value={s.weeksDone} label={`أسابيع خلصت من ${plan.weeks.length}`} />
          <Stat value={s.hours} dec label="إجمالي ساعات المذاكرة" />
        </div>
      </section>

      <section className="card" style={{ '--i': 1 }} ref={dayRef}>
        <div className="dayhead">
          <div key={k} className="swap"><div className="dtitle">{sel === ti ? 'النهارده · ' : ''}{label(k)}</div><div className="dsub">الأسبوع {wi + 1}{week?.phase ? ' · ' + week.phase : ''}</div></div>
          <div className="nav"><button className="ib" aria-label="اليوم اللي قبله" disabled={sel <= 0} onClick={() => pickDay(sel - 1)}>›</button><button className="ib" aria-label="اليوم اللي بعده" disabled={sel >= N - 1} onClick={() => pickDay(sel + 1)}>‹</button></div>
        </div>
        <div className="steps">
          {plan.tracks.map(tr => {
            const v = +rec.tracks?.[tr.id] || 0;
            return (
              <div key={tr.id} className={'step' + (v >= tr.goal && tr.goal ? ' full' : '')}>
                <div className="t">{tr.name} (ساعات)</div>
                <div className="ctrl"><button className="pm" aria-label={`قلّل ${tr.name} نص ساعة`} onClick={() => step(tr.id, -0.5)}>−</button><b key={v} className="pop">{fmt(v)}</b><button className="pm plus" aria-label={`زوّد ${tr.name} نص ساعة`} onClick={() => step(tr.id, 0.5)}>+</button></div>
                <div className="bar"><i style={{ width: Math.min(100, tr.goal ? (v / tr.goal) * 100 : 0) + '%' }} /></div>
                <div className="hint">الهدف: {fmt(tr.goal)} ساعة</div>
              </div>
            );
          })}
        </div>
        <div className="quick">
          <button className="qb" onClick={() => { if (h >= plan.minHours) return toast('إنت أصلاً عدّيت الحد الأدنى'); const last = plan.tracks[plan.tracks.length - 1]; setHours({ ...rec.tracks, [last.id]: Math.max(+rec.tracks?.[last.id] || 0, plan.minHours) }); }}>الحد الأدنى</button>
          <button className="qb" onClick={() => setHours(Object.fromEntries(plan.tracks.map(t => [t.id, t.goal])))}>اليوم كامل</button>
        </div>
        <div className={metCls} ref={metRef} role="status">{met}</div>

        {habits.length > 0 && (<>
          <h3 className="h3">عادات اليوم</h3>
          <div className="habits">
            {habits.map(hb => {
              const v = rec.habits?.[hb.id], done = habitDone(hb, v);
              if (hb.type === 'check') return <button key={hb.id} className={'hb' + (done ? ' done' : '')} aria-pressed={done} onClick={() => setHabit(hb, !v)}><span className="box">{done ? '✓' : ''}</span>{hb.icon && <span className="hic"><Icon name={hb.icon} size={18} /></span>}{hb.name}</button>;
              const stepBy = hb.type === 'minutes' ? 5 : 1, n = +v || 0;
              return (
                <div key={hb.id} className={'hb row2' + (done ? ' done' : '')}>
                  <span className="nm"><span>{hb.icon && <span className="hic"><Icon name={hb.icon} size={18} /></span>}{hb.name}</span><small>{n} من {hb.target}{hb.type === 'minutes' ? ' دقيقة' : ''}</small></span>
                  <span className="mini"><button aria-label="قلّل" onClick={() => setHabit(hb, Math.max(0, n - stepBy))}>−</button><button aria-label="زوّد" className="plus" onClick={() => setHabit(hb, n + stepBy)}>+</button></span>
                </div>
              );
            })}
          </div>
        </>)}
        {!data.habits.length && <button className="link" onClick={() => go('habits')}>+ ضيف عادات يومية (رياضة، قراية…)</button>}

        <label className="f" htmlFor="tL">اتعلمت إيه؟</label>
        <textarea id="tL" key={'l' + k} defaultValue={rec.learned} placeholder="سطرين بكلامك من غير ما تبص" onChange={e => setRec({ learned: e.target.value })} />
        <label className="f" htmlFor="tQ">لسه مش فاهم إيه؟</label>
        <textarea id="tQ" key={'q' + k} defaultValue={rec.unclear} placeholder="دي هتبقى مراجعتك" onChange={e => setRec({ unclear: e.target.value })} />
      </section>

      <section className="card journal" style={{ '--i': 2 }}>
        <div className="jhead"><h2>مذكرة {sel === ti ? 'النهارده' : 'اليوم ده'}</h2><button className="link" onClick={() => go('journal')}><Icon name="journal" size={18} /> كل المذكرات</button></div>
        <label className="sr" htmlFor="tJ">مذكرة {label(k)}</label>
        <textarea id="tJ" className="jtext" key={'j' + k} defaultValue={rec.journal} placeholder="اكتب اللي حصل النهارده، اللي حسيته، أي حاجة عايز تفتكرها…" onChange={e => setRec({ journal: e.target.value })} />
      </section>

      <section className="card" style={{ '--i': 3 }}>
        <h2>إنجازك يوم بيوم</h2>
        <Heatmap data={data} sel={sel} onPick={pickDay} />
        <div className="legend">
          <span className="sw">أقل <i style={{ background: 'var(--g1)' }} /><i style={{ background: 'var(--g2)' }} /><i style={{ background: 'var(--g3)' }} /><i style={{ background: 'var(--g)' }} /> أكتر</span>
          <span><i className="dot" /> راحة</span>
          <span><i style={{ background: 'var(--card)', boxShadow: '0 0 0 2px var(--b)' }} /> النهارده</span>
        </div>
      </section>

      {week && (
        <section className="card plan" style={{ '--i': 4 }}>
          <h2>الأسبوع {wi + 1} · من {short(addDays(plan.start, wi * 7))}</h2>
          {week.phase && <span className="phase">{week.phase}</span>}
          <dl>
            {[['المذاكرة النظري', week.theory], ['التطبيق العملي', week.practice], ['التسليم', week.deliver], ['المصدر', week.source], ['سؤال تجاوبه من دماغك', week.question]].filter(x => x[1]).map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}
          </dl>
          {week.note && <div className="note">{week.note}</div>}
          {!week.theory && !week.practice && <button className="link" onClick={() => go('plan')}>الأسبوع ده فاضي. اكتبه من صفحة الخطة</button>}
          <div className="seg">
            {STATUSES.map((st, i) => <button key={st} className={'s' + i} aria-pressed={week.status === st} onClick={e => {
              const was = week.status; const el = e.currentTarget;
              update(d => ({ ...d, plan: { ...d.plan, weeks: d.plan.weeks.map((w, j) => j === wi ? { ...w, status: st } : w) } }));
              haptic(); if (st === 'خلص' && was !== 'خلص') { confetti(el); toast(`الأسبوع ${wi + 1} خلص. عاش!`); }
            }}>{st}</button>)}
          </div>
        </section>
      )}
    </>
  );
}
