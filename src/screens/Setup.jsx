import React, { useState } from 'react';
import { DAY_NAMES, todayKey, addDays, parseKey } from '../lib/dates.js';
import { newData, uid } from '../lib/model.js';
import { TracksEditor, DayChips } from './Plan.jsx';

// أقرب سبت جاي (أو النهارده لو سبت)
const nextSaturday = () => { const k = todayKey(), d = parseKey(k).getDay(); return addDays(k, (6 - d + 7) % 7); };

export default function Setup({ name, onDone, onLock, onCancel, cancelTitle }) {
  const [template, setTemplate] = useState('ai');
  const [title, setTitle] = useState('خطة الـ AI · 16 أسبوع');
  const [start, setStart] = useState(nextSaturday());
  const [weeksCount, setWeeksCount] = useState(8);
  const [restDays, setRestDays] = useState([5]);   // الجمعة
  const [minHours, setMinHours] = useState(1);
  const [tracks, setTracks] = useState([{ id: uid(), name: 'نظري', goal: 1 }, { id: uid(), name: 'عملي', goal: 2 }]);

  const pick = t => { setTemplate(t); setTitle(t === 'ai' ? 'خطة الـ AI · 16 أسبوع' : 'خطتي'); };

  return (
    <div className="wrap setup">
      <header className="head"><div><h1>أهلاً {name}</h1><p className="sub">{onCancel ? 'خطة جديدة. خطتك اللي فاتت متشالة بساعاتها.' : 'يلا نعمل خطتك. كل حاجة هنا تقدر تغيّرها بعدين.'}</p></div>{onCancel ? <button className="sb" onClick={onCancel}>رجوع لـ «{cancelTitle}»</button> : <button className="sb" onClick={onLock}>خروج</button>}</header>

      <section className="card">
        <h2>تبدأ بإيه؟</h2>
        <div className="choice">
          <button className={template === 'ai' ? 'on' : ''} onClick={() => pick('ai')}><b>خطة الـ AI (16 أسبوع)</b><span>Deep Learning وClassical ML وTransformers وACUhire، ومعاها مصادر و30 بطاقة مراجعة</span></button>
          <button className={template === 'blank' ? 'on' : ''} onClick={() => pick('blank')}><b>خطة فاضية</b><span>تحدد عدد الأسابيع وتكتب كل أسبوع بنفسك</span></button>
        </div>
      </section>

      <section className="card">
        <h2>تفاصيل الخطة</h2>
        <label className="f" htmlFor="tt">اسم الخطة</label>
        <input id="tt" className="in" value={title} onChange={e => setTitle(e.target.value)} />
        <label className="f" htmlFor="st">تبدأ يوم</label>
        <input id="st" className="in" type="date" value={start} onChange={e => e.target.value && setStart(e.target.value)} />
        {template === 'blank' && (<>
          <label className="f" htmlFor="wc">عدد الأسابيع</label>
          <input id="wc" className="in" type="number" min="1" max="52" value={weeksCount} onChange={e => setWeeksCount(Math.max(1, Math.min(52, +e.target.value || 1)))} />
        </>)}
        <p className="f">أيام الراحة</p>
        <DayChips value={restDays} onChange={setRestDays} />
        <p className="small">{restDays.length ? `الراحة: ${restDays.map(d => DAY_NAMES[d]).join('، ')}` : 'مفيش يوم راحة'}</p>
      </section>

      <section className="card">
        <h2>هدفك اليومي</h2>
        <p className="small">قسّم وقت المذاكرة لأنواع (نظري، عملي، قراية…)، ولكل نوع هدف بالساعات.</p>
        <TracksEditor value={tracks} onChange={setTracks} />
        <label className="f" htmlFor="mh">الحد الأدنى اللي اليوم بيتحسب بيه (ساعات)</label>
        <input id="mh" className="in" type="number" min="0.5" step="0.5" value={minHours} onChange={e => setMinHours(Math.max(0.5, +e.target.value || 0.5))} />
        <p className="small">الحد الأدنى ده اللي بيتحسب في الدايرة والأيام المتتالية. خليه صغير عشان تقدر تحققه حتى في الأيام الصعبة.</p>
      </section>

      <button className="btn wide" onClick={() => tracks.length && onDone(newData({ title: title.trim() || 'خطتي', start, weeksCount, template, restDays, minHours, tracks }))} disabled={!tracks.length}>ابدأ الخطة</button>
    </div>
  );
}
