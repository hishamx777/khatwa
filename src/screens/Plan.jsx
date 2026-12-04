import React, { useState } from 'react';
import { DAY_NAMES, short, addDays, todayKey } from '../lib/dates.js';
import { emptyWeek, STATUSES, uid, dayIndex } from '../lib/model.js';
import { Icon } from '../components/Icon.jsx';
import { haptic, toast } from '../lib/fx.js';

const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]; // السبت الأول

export function DayChips({ value, onChange }) {
  return (
    <div className="chips" role="group">
      {WEEK_ORDER.map(d => {
        const on = value.includes(d);
        return <button type="button" key={d} className={on ? 'on' : ''} aria-pressed={on} onClick={() => onChange(on ? value.filter(x => x !== d) : [...value, d])}>{DAY_NAMES[d]}</button>;
      })}
    </div>
  );
}

export function TracksEditor({ value, onChange }) {
  const set = (i, patch) => onChange(value.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <div className="tracks">
      {value.map((t, i) => (
        <div className="trk" key={t.id}>
          <input className="in" aria-label="اسم النوع" value={t.name} onChange={e => set(i, { name: e.target.value })} />
          <input className="in num" aria-label="الهدف بالساعات" type="number" min="0" step="0.5" value={t.goal} onChange={e => set(i, { goal: Math.max(0, +e.target.value || 0) })} />
          <span className="small">ساعة</span>
          <button type="button" className="ib" aria-label={`امسح ${t.name}`} disabled={value.length <= 1} onClick={() => onChange(value.filter((_, j) => j !== i))}><Icon name="trash" size={18} /></button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => onChange([...value, { id: uid(), name: 'نوع جديد', goal: 1 }])}>+ نوع وقت جديد</button>
    </div>
  );
}

function WeekEditor({ w, i, start, onChange, onDelete, open }) {
  const [armed, setArmed] = useState(false);
  const f = (key, lbl, multi = true) => (
    <label className="fld" key={key}><span>{lbl}</span>
      {multi ? <textarea rows={2} value={w[key]} onChange={e => onChange({ [key]: e.target.value })} /> : <input className="in" value={w[key]} onChange={e => onChange({ [key]: e.target.value })} />}
    </label>
  );
  const k = STATUSES.indexOf(w.status);
  return (
    <details open={open}>
      <summary><span className={'n s' + k}>{i + 1}</span><span className="ti">{w.phase || w.theory?.slice(0, 40) || 'أسبوع فاضي'}<small>من {short(addDays(start, i * 7))}</small></span><span className={'pill s' + k}>{w.status}</span></summary>
      <div className="body">
        {f('phase', 'المرحلة / العنوان', false)}
        {f('theory', 'المذاكرة النظري')}
        {f('practice', 'التطبيق العملي')}
        {f('deliver', 'التسليم آخر الأسبوع')}
        {f('source', 'المصدر')}
        {f('question', 'سؤال تجاوبه من دماغك')}
        {f('note', 'ملاحظة')}
        <div className="seg">{STATUSES.map((st, j) => <button key={st} className={'s' + j} aria-pressed={w.status === st} onClick={() => onChange({ status: st })}>{st}</button>)}</div>
        <button className="sb danger" onClick={() => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; } onDelete(); }}>{armed ? 'دوس تاني للتأكيد' : 'امسح الأسبوع ده'}</button>
      </div>
    </details>
  );
}

export default function Plan({ data, update }) {
  const { plan } = data;
  const curW = Math.floor(dayIndex(plan, todayKey()) / 7);
  const setPlan = patch => update(d => ({ ...d, plan: { ...d.plan, ...(typeof patch === 'function' ? patch(d.plan) : patch) } }));
  const setWeek = (i, patch) => setPlan(p => ({ weeks: p.weeks.map((w, j) => (j === i ? { ...w, ...patch } : w)) }));

  return (
    <>
      <header className="head"><div><h1>الخطة</h1><p className="sub">{plan.weeks.length} أسبوع · من {short(plan.start)} لحد {short(addDays(plan.start, plan.weeks.length * 7 - 1))}</p></div></header>

      <section className="card" style={{ '--i': 0 }}>
        <details>
          <summary className="sumh"><h2>إعدادات الخطة</h2></summary>
          <label className="f" htmlFor="pt">اسم الخطة</label>
          <input id="pt" className="in" value={plan.title} onChange={e => setPlan({ title: e.target.value })} />
          <label className="f" htmlFor="ps">تبدأ يوم</label>
          <input id="ps" className="in" type="date" value={plan.start} onChange={e => e.target.value && setPlan({ start: e.target.value })} />
          <p className="small">لو غيّرت تاريخ البداية، الساعات اللي سجلتها بتفضل على تواريخها.</p>
          <p className="f">أيام الراحة</p>
          <DayChips value={plan.restDays} onChange={v => setPlan({ restDays: v })} />
          <p className="f">أنواع الوقت وأهدافها</p>
          <TracksEditor value={plan.tracks} onChange={v => setPlan({ tracks: v })} />
          <label className="f" htmlFor="pm">الحد الأدنى اليومي (ساعات)</label>
          <input id="pm" className="in" type="number" min="0.5" step="0.5" value={plan.minHours} onChange={e => setPlan({ minHours: Math.max(0.5, +e.target.value || 0.5) })} />
        </details>
      </section>

      <section className="card weeks" style={{ '--i': 1 }}>
        <h2>الأسابيع</h2>
        {plan.weeks.map((w, i) => (
          <WeekEditor key={i} w={w} i={i} start={plan.start} open={i === curW} onChange={p => setWeek(i, p)}
            onDelete={() => { setPlan(p => ({ weeks: p.weeks.filter((_, j) => j !== i) })); toast('اتمسح الأسبوع'); haptic(); }} />
        ))}
        <button className="btn" onClick={() => { setPlan(p => ({ weeks: [...p.weeks, emptyWeek()] })); haptic(); toast('اتضاف أسبوع في الآخر'); }}>+ ضيف أسبوع</button>
      </section>
    </>
  );
}
