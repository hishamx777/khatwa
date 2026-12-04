import React, { useState } from 'react';
import { DAY_NAMES } from '../lib/dates.js';
import { habitStreak, uid } from '../lib/model.js';
import { DayChips } from './Plan.jsx';
import { haptic, toast } from '../lib/fx.js';

const TYPES = [['check', 'خلصت ولا لأ'], ['count', 'عدد (مثلاً كوبايات ميه)'], ['minutes', 'دقايق (مثلاً قراية)']];
const ALL = [0, 1, 2, 3, 4, 5, 6];
const blank = () => ({ name: '', type: 'check', target: 1, days: [...ALL] });

export default function Habits({ data, update }) {
  const [form, setForm] = useState(blank());
  const [edit, setEdit] = useState(null);
  const [armed, setArmed] = useState(null);

  function save(e) {
    e.preventDefault();
    if (!form.name.trim()) return toast('اكتب اسم العادة');
    if (!form.days.length) return toast('اختار يوم واحد على الأقل');
    const h = { ...form, name: form.name.trim(), target: form.type === 'check' ? 1 : Math.max(1, +form.target || 1) };
    if (edit) update(d => ({ ...d, habits: d.habits.map(x => (x.id === edit ? { ...x, ...h } : x)) }));
    else update(d => ({ ...d, habits: [...d.habits, { id: uid(), ...h }] }));
    toast(edit ? 'اتعدّلت' : 'اتضافت ✓'); haptic(); setForm(blank()); setEdit(null);
  }

  return (
    <>
      <header className="head"><div><h1>العادات</h1><p className="sub">عادات صغيرة بتتعلّم عليها كل يوم من صفحة النهارده.</p></div></header>

      <section className="card" style={{ '--i': 0 }}>
        <h2>{edit ? 'عدّل العادة' : 'عادة جديدة'}</h2>
        <form onSubmit={save}>
          <label className="f" htmlFor="hn">الاسم</label>
          <input id="hn" className="in" placeholder="مثلاً: رياضة 20 دقيقة" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <p className="f">نوعها</p>
          <div className="chips">{TYPES.map(([id, l]) => <button type="button" key={id} className={form.type === id ? 'on' : ''} aria-pressed={form.type === id} onClick={() => setForm({ ...form, type: id })}>{l}</button>)}</div>
          {form.type !== 'check' && (<>
            <label className="f" htmlFor="ht">الهدف اليومي ({form.type === 'minutes' ? 'دقايق' : 'عدد'})</label>
            <input id="ht" className="in" type="number" min="1" value={form.target} onChange={e => setForm({ ...form, target: e.target.value })} />
          </>)}
          <p className="f">في أنهي أيام؟</p>
          <DayChips value={form.days} onChange={v => setForm({ ...form, days: v })} />
          <div className="row"><button className="btn">{edit ? 'احفظ' : 'ضيف العادة'}</button>{edit && <button type="button" className="sb" onClick={() => { setEdit(null); setForm(blank()); }}>إلغاء</button>}</div>
        </form>
      </section>

      <section className="card" style={{ '--i': 1 }}>
        <h2>عاداتك</h2>
        {!data.habits.length && <p className="empty">لسه مفيش عادات.</p>}
        <ul className="hlist">
          {data.habits.map(h => {
            const s = habitStreak(data, h);
            return (
              <li key={h.id}>
                <div><b>{h.name}</b><small>{TYPES.find(t => t[0] === h.type)[1].split(' (')[0]}{h.type !== 'check' ? ` · هدف ${h.target}` : ''} · {h.days.length === 7 ? 'كل يوم' : h.days.map(d => DAY_NAMES[d]).join('، ')}</small></div>
                <span className="streak">{s}{s >= 3 ? ' 🔥' : ''}<small>متتالي</small></span>
                <div className="row">
                  <button className="sb" onClick={() => { setEdit(h.id); setForm({ name: h.name, type: h.type, target: h.target, days: h.days }); scrollTo({ top: 0, behavior: 'smooth' }); }}>عدّل</button>
                  <button className="sb danger" onClick={() => { if (armed !== h.id) { setArmed(h.id); setTimeout(() => setArmed(null), 3000); return; } update(d => ({ ...d, habits: d.habits.filter(x => x.id !== h.id) })); toast('اتمسحت'); }}>{armed === h.id ? 'دوس تاني للتأكيد' : 'امسح'}</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
