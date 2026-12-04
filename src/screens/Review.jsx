import React, { useEffect, useState } from 'react';
import { todayKey, label } from '../lib/dates.js';
import { pickCards, rateCard, GAPS, uid } from '../lib/model.js';
import { confetti, haptic, toast } from '../lib/fx.js';

export default function Review({ data, update }) {
  const k = todayKey();
  const [shown, setShown] = useState({});
  const [q, setQ] = useState(''), [a, setA] = useState('');
  const [armed, setArmed] = useState(null);

  // بطاقات النهارده بتتحدد مرة واحدة في اليوم وتتحفظ
  useEffect(() => {
    if (data.cards.length && !Array.isArray(data.daily[k])) {
      update(d => {
        const daily = { ...d.daily, [k]: pickCards(d, k, 2) };
        const keys = Object.keys(daily).sort(); while (keys.length > 60) delete daily[keys.shift()];
        return { ...d, daily };
      });
    }
  }, [k, data.cards.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const ids = (data.daily[k] || []).filter(id => data.cards.some(c => c.id === id));
  const learned = data.cards.filter(c => (data.rc[c.id]?.box || 0) >= 3).length;
  const unclear = Object.entries(data.days).filter(([, r]) => r.unclear && r.unclear.trim()).sort((x, y) => y[0].localeCompare(x[0]));

  const rate = (id, g, el) => { update(d => ({ ...d, rc: rateCard(d, id, g, k) })); haptic(g === 2 ? [10, 30, 10] : 8); if (g === 2) confetti(el); };
  const more = () => {
    const extra = pickCards(data, k, 1, ids);
    const pool = extra.length ? extra : data.cards.map(c => c.id).filter(id => !ids.includes(id)).slice(0, 1);
    if (!pool.length) return toast('مفيش بطاقات تانية');
    update(d => ({ ...d, daily: { ...d.daily, [k]: [...ids, ...pool] } })); haptic();
  };

  return (
    <>
      <header className="head"><div><h1>المراجعة</h1><p className="sub">بطاقات بتسأل نفسك فيها من غير ما تبص. اللي متعرفهوش بيرجعلك أسرع.</p></div><span className="pill">ثابتين: {learned} من {data.cards.length}</span></header>

      <section className="card" style={{ '--i': 0 }}>
        <h2>بطاقات النهارده</h2>
        {!data.cards.length && <p className="empty">لسه مفيش بطاقات. ضيف سؤال وإجابته تحت.</p>}
        {ids.map(id => {
          const c = data.cards.find(x => x.id === id), st = data.rc[id] || {}, done = st.last === k, open = done || shown[id];
          return (
            <div key={id} className={'rq' + (done ? ' r' + st.grade : '')}>
              {c.topic && <span className="tag">{c.topic}</span>}
              <div className="qq">{c.code ? <pre>{c.q}</pre> : c.q}</div>
              {open ? <div className="ans">{c.code ? <pre>{c.a}</pre> : <p>{c.a}</p>}</div> : <button className="reveal" onClick={() => { setShown({ ...shown, [id]: true }); haptic(); }}>اظهر الإجابة</button>}
              {open && !done && <div className="rate"><button className="k2" onClick={e => rate(id, 2, e.currentTarget)}>عرفتها ✓</button><button className="k1" onClick={e => rate(id, 1, e.currentTarget)}>نص نص</button><button className="k0" onClick={e => rate(id, 0, e.currentTarget)}>مكنتش عارفها</button></div>}
              {done && <div className="rdone">{st.grade === 2 ? `هترجعلك بعد ${GAPS[st.box]} يوم` : 'هترجعلك بكرة'}</div>}
            </div>
          );
        })}
        {data.cards.length > 0 && <button className="sb" onClick={more}>بطاقة كمان</button>}
      </section>

      <section className="card" style={{ '--i': 1 }}>
        <h2>ضيف بطاقة</h2>
        <form onSubmit={e => { e.preventDefault(); if (!q.trim() || !a.trim()) return toast('اكتب السؤال والإجابة'); update(d => ({ ...d, cards: [...d.cards, { id: uid(), q: q.trim(), a: a.trim(), topic: '' }] })); setQ(''); setA(''); toast('اتضافت ✓'); haptic(); }}>
          <label className="f" htmlFor="cq">السؤال</label><textarea id="cq" value={q} onChange={e => setQ(e.target.value)} />
          <label className="f" htmlFor="ca">الإجابة</label><textarea id="ca" value={a} onChange={e => setA(e.target.value)} />
          <div className="row"><button className="btn">ضيف</button></div>
        </form>
        <details className="clist"><summary>كل البطاقات ({data.cards.length})</summary>
          <ul>{data.cards.map(c => <li key={c.id}><span>{c.q.split('\n')[0]}</span><button className="sb danger" onClick={() => { if (armed !== c.id) { setArmed(c.id); setTimeout(() => setArmed(null), 3000); return; } update(d => ({ ...d, cards: d.cards.filter(x => x.id !== c.id) })); }}>{armed === c.id ? 'تأكيد' : 'امسح'}</button></li>)}</ul>
        </details>
      </section>

      <section className="card" style={{ '--i': 2 }}>
        <h2>حاجات لسه مش فاهمها</h2>
        {!unclear.length && <p className="empty">لما تكتب حاجة في "لسه مش فاهم" في صفحة النهارده هتلاقيها هنا.</p>}
        <ul className="qs">{unclear.map(([day, r]) => <li key={day}><small>{label(day)}</small>{r.unclear}</li>)}</ul>
      </section>
    </>
  );
}
