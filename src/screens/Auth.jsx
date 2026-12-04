import React, { useEffect, useRef, useState } from 'react';
import { createUser, importBackup, listUsers, login, parseBackup, ImportConflict, DataCorrupt, MAX_BACKUP_BYTES } from '../lib/db.js';
import { MIN_PASSWORD } from '../lib/crypto.js';
import { haptic, toast } from '../lib/fx.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

const REASONS = { idle: 'اتقفل لوحده بعد فترة من غير استخدام. ادخل الباسورد تاني.', hidden: 'اتقفل لما سبت الابليكيشن. ادخل الباسورد تاني.', 'other-tab': 'اتقفل هنا عشان الحساب اتفتح في مكان تاني.' };

export default function Auth({ onIn, acquire, release, locked }) {
  const [users, setUsers] = useState(null);
  const [mode, setMode] = useState('list');      // list | login | new
  const [who, setWho] = useState(null);
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(null); // { parsed, existing, suggested }
  const fails = useRef(0);
  const fileRef = useRef(null);

  const refresh = async () => {
    try {
      const u = await listUsers(); setUsers(u);
      if (!u.length) setMode('new');
      else if (locked) { const w = u.find(x => x.id === locked.userId); if (w) { setWho(w); setMode('login'); } }
    }
    catch { setUsers([]); setMode('new'); setErr('مقدرتش أقرا الحسابات من الجهاز'); }
  };
  useEffect(() => { refresh(); }, []);

  const reset = m => { setMode(m); setPw(''); setPw2(''); setErr(''); };

  async function doLogin(e) {
    e.preventDefault(); if (!pw || busy) return;
    setBusy(true); setErr('');
    try {
      // القفل بين التابات بيتمسك بعد ما الباسورد يتأكد وقبل ما البيانات تتقري
      const s = await login(who, pw, () => acquire(who.id));
      fails.current = 0; setPw(''); haptic(); onIn(s, s.data); return;
    }
    catch (x) {
      release();
      if (x instanceof DataCorrupt) { setErr(x.message); setPw(''); setBusy(false); return; }
      fails.current++;
      // تأخير بيزيد مع كل محاولة غلط (لحد 5 ثواني). ده بيبطّأ التخمين من الشاشة بس،
      // والحماية الحقيقية هي إن PBKDF2 بطيء
      await sleep(Math.min(5000, 400 * 2 ** (fails.current - 1)));
      setErr(x.message === 'الباسورد غلط' ? x.message : 'حصلت مشكلة، جرّب تاني'); setPw(''); haptic([30, 40, 30]);
    }
    setBusy(false);
  }
  async function doCreate(e) {
    e.preventDefault();
    if (!name.trim()) return setErr('اكتب اسمك');
    if (name.trim().length > 40) return setErr('الاسم طويل، خليه أقل من 40 حرف');
    if (pw.length < MIN_PASSWORD) return setErr(`الباسورد لازم يبقى ${MIN_PASSWORD} حرف أو أكتر`);
    if (pw !== pw2) return setErr('الباسوردين مش زي بعض');
    setBusy(true); setErr('');
    try { const s = await createUser(name, pw, null); await acquire(s.user.id); setPw(''); setPw2(''); onIn(s, null); return; }
    catch (x) { setErr(x.message); }
    setBusy(false);
  }
  async function finishImport(parsed, m) {
    try {
      const u = await importBackup(parsed, m);
      setConflict(null); await refresh(); setWho(u); reset('login');
      toast(m === 'replace' ? 'استبدلت الحساب بالنسخة. ادخل بباسورد النسخة' : 'رجّعت النسخة. ادخل بالباسورد بتاعها');
    } catch (x) {
      if (x instanceof ImportConflict) setConflict({ parsed, existing: x.existing, suggested: x.suggested });
      else toast(x.message || 'مقدرتش أرجّع النسخة');
    }
  }
  async function doImport(e) {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > MAX_BACKUP_BYTES) return toast('الملف أكبر من المسموح (5MB)');
    let parsed;
    try { parsed = parseBackup(await f.text()); }
    catch (x) { return toast(x.message || 'الملف ده مش نسخة صحيحة'); }
    finishImport(parsed);
  }

  if (!users) return <div className="auth"><div className="spin big" /></div>;

  return (
    <div className="auth">
      <div className="brand"><span className="logo" aria-hidden="true" /><h1>خطوة</h1><p>خطتك يوم بيوم. بياناتك متشفرة على جهازك، ومحدش يقدر يفتحها غيرك.</p></div>

      {conflict && (
        <section className="card conflict" role="alertdialog" aria-labelledby="cf-t">
          <h2 id="cf-t">فيه حساب اسمه "{conflict.existing}"</h2>
          <p className="small">النسخة اللي اخترتها بنفس الاسم. لو استبدلته، بيانات الحساب الحالي هتتمسح وتتحط مكانها بيانات النسخة، ومش هترجع.</p>
          <div className="row">
            <button className="btn" onClick={() => finishImport(conflict.parsed, 'new')}>ضيفها كحساب جديد "{conflict.suggested}"</button>
            <button className="sb danger" onClick={() => finishImport(conflict.parsed, 'replace')}>استبدل الحساب الحالي</button>
            <button className="sb" onClick={() => setConflict(null)}>إلغاء</button>
          </div>
        </section>
      )}

      {mode === 'list' && !conflict && (
        <section className="card">
          <h2>مين بيستخدم؟</h2>
          <div className="users">
            {users.map(u => (
              <button key={u.id} className="user" onClick={() => { setWho(u); reset('login'); }}>
                <span className="av">{u.name.slice(0, 1)}</span><span>{u.name}</span>
              </button>
            ))}
          </div>
          <div className="row">
            <button className="btn" onClick={() => { setName(''); reset('new'); }}>حساب جديد</button>
            <button className="sb" onClick={() => fileRef.current.click()}>رجّع من نسخة احتياطية</button>
          </div>
        </section>
      )}

      {mode === 'login' && who && !conflict && (
        <form className="card" onSubmit={doLogin}>
          <h2>أهلاً {who.name}</h2>
          {locked && locked.userId === who.id && REASONS[locked.reason] && <p className="small" role="status">{REASONS[locked.reason]}</p>}
          {locked && locked.userId === who.id && locked.lost && <p className="small" role="alert">آخر تعديلات متحفظتش، ومقدرتش أشيلها للاسترجاع.</p>}
          {locked && locked.userId === who.id && locked.unsaved && <p className="small" role="alert">آخر تعديلات متحفظتش على الجهاز (الحفظ فشل)، بس متشالة متشفرة. ادخل عشان ترجّعها أو تنزّلها. لو قفلت الصفحة قبلها هتضيع.</p>}
          <label className="f" htmlFor="pw">الباسورد</label>
          <input id="pw" className="in" type="password" autoComplete="current-password" autoFocus value={pw} onChange={e => setPw(e.target.value)} />
          {err && <p className="err" role="alert">{err}</p>}
          <div className="row">
            <button className="btn" disabled={busy}>{busy ? 'بيفتح…' : 'ادخل'}</button>
            <button type="button" className="sb" onClick={() => reset('list')}>رجوع</button>
          </div>
        </form>
      )}

      {mode === 'new' && !conflict && (
        <form className="card" onSubmit={doCreate}>
          <h2>حساب جديد على الجهاز ده</h2>
          <label className="f" htmlFor="nm">اسمك</label>
          <input id="nm" className="in" autoFocus maxLength={40} value={name} onChange={e => setName(e.target.value)} />
          <label className="f" htmlFor="p1">باسورد ({MIN_PASSWORD} حرف على الأقل)</label>
          <input id="p1" className="in" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
          <label className="f" htmlFor="p2">اكتبه تاني</label>
          <input id="p2" className="in" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
          <p className="small">نصيحة: جملة قصيرة سهل تفتكرها أقوى من كلمة معقدة، زي "بذاكر كل يوم الصبح 7".</p>
          <p className="warn">مهم: الباسورد هو مفتاح التشفير، ومش متخزن في أي مكان. لو نسيته، بياناتك مش هترجع، حتى من النسخة الاحتياطية.</p>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="row">
            <button className="btn" disabled={busy}>{busy ? 'بيجهّز…' : 'اعمل الحساب'}</button>
            {users.length > 0 && <button type="button" className="sb" onClick={() => reset('list')}>رجوع</button>}
            {users.length === 0 && <button type="button" className="sb" onClick={() => fileRef.current.click()}>رجّع من نسخة احتياطية</button>}
          </div>
        </form>
      )}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={doImport} />
    </div>
  );
}
