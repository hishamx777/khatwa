import React, { useMemo, useState } from 'react';
import { label, todayKey } from '../lib/dates.js';
import { dayRec } from '../lib/model.js';
import { Icon } from '../components/Icon.jsx';

// كل المذكرات، الأحدث الأول، مع بحث. كل مذكرة تقدر تعدّلها هنا على طول (بتتحفظ متشفرة زي أي حاجة)
const norm = t => t.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ً-ْ]/g, '');

export default function Journal({ data, update, go }) {
  const [q, setQ] = useState('');
  const today = todayKey();
  const all = Object.keys(data.days).filter(k => k !== today && (data.days[k].journal || '').trim()).sort().reverse();
  const nq = norm(q.trim());
  // نتيجة البحث بتتحسب لما كلمة البحث تتغير بس، مش وإنت بتكتب جوه مذكرة (وإلا المذكرة تختفي في نص التعديل)
  const matched = useMemo(() => (nq ? new Set(all.filter(k => norm(data.days[k].journal).includes(nq))) : null), [nq, all.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = matched ? all.filter(k => matched.has(k)) : all;
  const written = all.length + ((dayRec(data, today).journal || '').trim() ? 1 : 0);
  const setJ = (k, v) => update(d => ({ ...d, days: { ...d.days, [k]: { ...dayRec(d, k), journal: v } } }));

  return (
    <>
      <header className="head"><div><h1>المذكرات</h1><p className="sub">{written ? `${written} يوم كتبت فيه` : 'لسه مكتبتش مذكرات'}</p></div><button className="sb" onClick={() => go('today')}>رجوع</button></header>

      <section className="card" style={{ '--i': 0 }}>
        <h2>النهارده · {label(today)}</h2>
        <label className="sr" htmlFor="jt">مذكرة النهارده</label>
        <textarea id="jt" className="jtext" defaultValue={dayRec(data, today).journal} placeholder="اكتب اللي حصل النهارده…" onChange={e => setJ(today, e.target.value)} />
      </section>

      <section className="card" style={{ '--i': 1 }}>
        <h2>اللي فات</h2>
        <div className="searchbox"><Icon name="search" size={18} /><input className="in" type="search" aria-label="دوّر في المذكرات" placeholder="دوّر في المذكرات…" value={q} onChange={e => setQ(e.target.value)} /></div>
        {!all.length && <p className="empty">المذكرات اللي فاتت هتظهر هنا.</p>}
        {all.length > 0 && !shown.length && <p className="empty">مفيش مذكرة فيها «{q}».</p>}
        <div className="jlist">
          {shown.map(k => (
            <article key={k} className="jentry">
              <h3>{label(k)}</h3>
              <textarea aria-label={`مذكرة ${label(k)}`} defaultValue={data.days[k].journal} onChange={e => setJ(k, e.target.value)} />
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
