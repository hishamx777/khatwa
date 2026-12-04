import React, { useState } from 'react';
import { changePassword, exportBackup, login } from '../lib/db.js';
import { MIN_PASSWORD, ITERATIONS } from '../lib/crypto.js';
import { downloadBackup } from '../lib/download.js';
import { IDLE_OPTIONS, HIDDEN_OPTIONS, DEFAULT_SETTINGS, archiveActive } from '../lib/model.js';
import { PALETTES } from '../lib/theme.js';
import { haptic, toast } from '../lib/fx.js';
import { ownerGuard } from '../lib/session.js';
import { Icon } from '../components/Icon.jsx';

export default function Settings({ data, update, session, setSession, lock, saveAll, exclusive, removeAccount, saving }) {
  const [oldPw, setOld] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const HIDDEN_LABEL = { 0: 'فوراً', 30: '30 ث', 60: 'دقيقة', 300: '5 د', '-1': 'متقفلش' };
  const [del, setDel] = useState('');
  const [upPw, setUpPw] = useState(''), [upBusy, setUpBusy] = useState(false);

  // ترقية تشفير الحسابات القديمة (310k → 600k): بنفس الباسورد، وبموافقة صريحة منك.
  // بتتعمل في transaction واحدة، فلو فشلت الحساب بيفضل زي ما هو. والنسخ الاحتياطية القديمة بتفضل شغالة.
  async function upgrade(e) {
    e.preventDefault(); if (!upPw || upBusy) return;
    setUpBusy(true);
    try {
      await login(session.user, upPw);
      await exclusive(async latest => { setSession(await changePassword(session.user, latest, upPw, ownerGuard(session.user.id) || false)); });
      toast('اترقّى التشفير ✓'); haptic();
    } catch (x) { toast(x.message || 'حصلت مشكلة'); }
    setUpPw(''); setUpBusy(false);
  }

  const st = data?.settings || DEFAULT_SETTINGS;
  const setSt = patch => update(d => ({ ...d, settings: { ...(d.settings || DEFAULT_SETTINGS), ...patch } }));
  const th = st.theme || DEFAULT_SETTINGS.theme;
  const setTh = patch => update(d => { const s0 = d.settings || DEFAULT_SETTINGS; return { ...d, settings: { ...s0, theme: { ...(s0.theme || DEFAULT_SETTINGS.theme), ...patch } } }; });
  const MODES = [['light', 'فاتح'], ['dark', 'غامق'], ['auto', 'زي الموبايل']];

  // النسخة بتتعمل من اللي متكتب على الجهاز، فلازم كل التعديلات تتحفظ الأول.
  // لو الحفظ فشل، مبنطلّعش نسخة ناقصة: بنقول، والشريط اللي فوق فيه "نزّل نسخة فيها التعديلات".
  async function backup() {
    if (!await saveAll()) { toast('مقدرتش أحفظ آخر تعديلات، فالنسخة متعملتش عشان متطلعش ناقصة'); return; }
    downloadBackup(await exportBackup(session.user), session.user.name);
    toast('النسخة نزلت، ومتشفرة بالباسورد بتاعك');
  }
  async function change(e) {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD) return toast(`الباسورد الجديد لازم ${MIN_PASSWORD} حرف أو أكتر`);
    if (pw !== pw2) return toast('الباسوردين الجداد مش زي بعض');
    setBusy(true);
    try {
      await login(session.user, oldPw);                     // نتأكد من القديم الأول
      // جوه طابور الحفظ: مفيش حفظ تاني يتعمل بالمفتاح القديم في النص
      await exclusive(async latest => {
        const s = await changePassword(session.user, latest, pw, ownerGuard(session.user.id) || false);
        setSession(s);
      });
      toast('الباسورد اتغيّر ✓'); haptic();
    } catch (x) { toast(x.message || 'حصلت مشكلة'); }
    setOld(''); setPw(''); setPw2('');                      // نمسح الحقول في كل الأحوال
    setBusy(false);
  }

  return (
    <>
      <header className="head"><div><h1>الإعدادات</h1><p className="sub">{session.user.name} · {saving === 'error' ? 'آخر حفظ فشل' : 'كل حاجة محفوظة ومتشفرة'}</p></div><button className="sb" onClick={lock}><Icon name="lock" size={18} /> قفل</button></header>

      {session.user.iter < ITERATIONS && (
        <section className="card" style={{ '--i': 0 }}>
          <h2>رقّي تشفير حسابك</h2>
          <p className="small">حسابك معمول بإعدادات تشفير أقدم ({session.user.iter.toLocaleString('en')} iteration). الترقية لـ {ITERATIONS.toLocaleString('en')} بتخلّي تخمين الباسورد أصعب، بنفس الباسورد وبنفس البيانات. خد نسخة احتياطية الأول.</p>
          <form onSubmit={upgrade}>
            <label className="f" htmlFor="up">الباسورد الحالي</label><input id="up" className="in" type="password" autoComplete="current-password" value={upPw} onChange={e => setUpPw(e.target.value)} />
            <div className="row"><button className="btn" disabled={upBusy}>{upBusy ? 'بيشفّر…' : 'رقّي'}</button></div>
          </form>
        </section>
      )}

      <section className="card" style={{ '--i': 0 }}>
        <h2>الألوان</h2>
        <p className="f">اللون الأساسي</p>
        <div className="chips">{Object.entries(PALETTES).map(([id, p]) => {
          const on = !th.accent && th.palette === id;
          return <button key={id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setTh({ palette: id, accent: '' })}><span className="swatch" style={{ background: p.g }} />{p.name}</button>;
        })}</div>
        <div className="colorpick">
          <label className="f" htmlFor="acc">أو اختار لون بنفسك</label>
          <input id="acc" type="color" value={th.accent || PALETTES[th.palette].g} onChange={e => setTh({ accent: e.target.value.toLowerCase() })} />
          {th.accent && <button className="sb" onClick={() => setTh({ accent: '' })}>رجّع اللون الجاهز</button>}
        </div>
        <p className="f">الوضع</p>
        <div className="chips">{MODES.map(([id, l]) => <button key={id} className={th.mode === id ? 'on' : ''} aria-pressed={th.mode === id} onClick={() => setTh({ mode: id })}>{l}</button>)}</div>
        <p className="small">النص فوق اللون بيتظبط لوحده (أبيض أو غامق) عشان يفضل مقروء مهما اخترت.</p>
      </section>

      <section className="card" style={{ '--i': 0 }}>
        <h2>القفل التلقائي</h2>
        <p className="f">يتقفل بعد كام دقيقة من غير استخدام</p>
        <div className="chips">{IDLE_OPTIONS.map(m => <button key={m} className={st.idleMinutes === m ? 'on' : ''} aria-pressed={st.idleMinutes === m} onClick={() => setSt({ idleMinutes: m })}>{m} د</button>)}</div>
        <p className="f">لما تسيب الابليكيشن (تروح ابليكيشن تاني أو تقفل الشاشة)</p>
        <div className="chips">{HIDDEN_OPTIONS.map(v => <button key={v} className={st.hiddenSeconds === v ? 'on' : ''} aria-pressed={st.hiddenSeconds === v} onClick={() => setSt({ hiddenSeconds: v })}>{HIDDEN_LABEL[v]}</button>)}</div>
        <p className="small">القفل بيمسح المفتاح والبيانات المفكوكة من الذاكرة، والفتح محتاج الباسورد. المتصفح ممكن يأخّر التايمرز في الخلفية، فالقفل بيتأكد أول ما ترجع.</p>
      </section>

      <section className="card" style={{ '--i': 1 }}>
        <h2>نسخة احتياطية</h2>
        <p className="small">بياناتك على الجهاز ده بس. النسخة اللي بتنزل متشفرة بالباسورد، فآمن تحطها على Drive أو تبعتها لنفسك. نزّل نسخة كل أسبوع.</p>
        <div className="row"><button className="btn" onClick={backup}>نزّل نسخة</button></div>
        <p className="small">عشان ترجّع نسخة: اقفل الابليكيشن، ومن شاشة الدخول دوس "رجّع من نسخة احتياطية".</p>
      </section>

      <section className="card" style={{ '--i': 1 }}>
        <h2>غيّر الباسورد</h2>
        <form onSubmit={change}>
          <label className="f" htmlFor="o">الباسورد الحالي</label><input id="o" className="in" type="password" autoComplete="current-password" value={oldPw} onChange={e => setOld(e.target.value)} />
          <label className="f" htmlFor="n1">الجديد</label><input id="n1" className="in" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
          <label className="f" htmlFor="n2">الجديد تاني</label><input id="n2" className="in" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
          <p className="small">{MIN_PASSWORD} حرف على الأقل. النسخ الاحتياطية القديمة بتفضل بالباسورد القديم.</p>
          <div className="row"><button className="btn" disabled={busy}>{busy ? 'بيشفّر…' : 'غيّر'}</button></div>
        </form>
      </section>

      <section className="card" style={{ '--i': 2 }}>
        <h2>خطة جديدة</h2>
        <p className="small">الخطة الحالية مش بتتمسح: بتتشال بساعاتها في «خططك» في صفحة الخطة، وترجعلها وقت ما تحب.</p>
        <div className="row"><button className="sb" onClick={() => update(d => archiveActive(d))}>ابدأ خطة جديدة</button></div>
      </section>

      <section className="card" style={{ '--i': 3 }}>
        <h2>امسح الحساب</h2>
        <p className="small">بيمسح الحساب وكل بياناته من الجهاز ده. اكتب اسمك عشان تأكد.</p>
        <input className="in" aria-label="اكتب اسمك للتأكيد" placeholder={session.user.name} value={del} onChange={e => setDel(e.target.value)} />
        <div className="row"><button className="sb danger" disabled={del !== session.user.name} onClick={removeAccount}>امسح الحساب نهائياً</button></div>
      </section>

      <p className="small" style={{ marginTop: 24 }}>خطوة · بياناتك مشفرة بـ AES-GCM 256 بمفتاح طالع من الباسورد (PBKDF2-SHA256)، ومتخزنة في IndexedDB على الجهاز ده بس. مفيش سيرفر. · الإصدار <span className="ver">{__APP_VERSION__}</span></p>
    </>
  );
}
