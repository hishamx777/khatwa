import React, { useCallback, useEffect, useRef, useState } from 'react';
import { saveData, deleteUser, StaleApp, LockLost, backupFromMemory } from './lib/db.js';
import { decryptJSON } from './lib/crypto.js';
import { downloadBackup } from './lib/download.js';
import { applyTheme, resetTheme } from './lib/theme.js';
import { normalizeData, DEFAULT_SETTINGS, activatePlan } from './lib/model.js';
import { clearToast, toast } from './lib/fx.js';
import { acquire, release, onReleaseRequest, onLost, ownerGuard } from './lib/session.js';
import Auth from './screens/Auth.jsx';
import Setup from './screens/Setup.jsx';
import Today from './screens/Today.jsx';
import Plan from './screens/Plan.jsx';
import Habits from './screens/Habits.jsx';
import Review from './screens/Review.jsx';
import Settings from './screens/Settings.jsx';
import Journal from './screens/Journal.jsx';
import { Icon } from './components/Icon.jsx';
import SaveIssue from './components/SaveIssue.jsx';

const TABS = [
  ['today', 'النهارده', 'sun'],
  ['plan', 'الخطة', 'map'],
  ['habits', 'العادات', 'check'],
  ['review', 'المراجعة', 'cards'],
  ['settings', 'الإعدادات', 'gear']
];
const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input', 'scroll'];

export default function App() {
  const [session, setSession] = useState(null);   // { user, key } المفتاح في الذاكرة بس
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('today');
  const [saving, setSaving] = useState('');
  const [locked, setLocked] = useState(null);     // { userId, reason } بعد قفل تلقائي، عشان شاشة الدخول تختار الحساب
  const pending = useRef(null), timer = useRef(0), sessRef = useRef(null), dataRef = useRef(null);
  const chain = useRef(Promise.resolve(true));    // طابور الحفظ: كل حفظ بيستنى اللي قبله، وبيرجع true لو اتحفظ
  const inflight = useRef(0);                      // حفظات شغالة دلوقتي
  const locking = useRef(null);                    // قفل شغال (عشان الـ idle والخلفية ميقفلوش مرتين في نفس الوقت)
  const held = useRef(null);                       // { userId, file }: تعديلات متحفظتش وقت القفل، متشفرة، في الذاكرة بس
  const orphan = useRef(null);                     // { userId, d }: نسخة متكتبتش والجلسة كانت اتقفلت خلاص (onLost بيلمها)
  const [issue, setIssue] = useState(null);        // { lockBlocked } أو { recovered, file, data }
  sessRef.current = session;
  dataRef.current = data;

  // بياخد آخر نسخة مستنية ويحطها في الطابور. الحفظات بتخلص بنفس ترتيبها،
  // والجلسة بتتقري وقت التنفيذ: لو الحساب اتقفل في النص، الحفظ مبيتعملش بمفتاح قديم.
  // بيرجع Promise<boolean>: true بس لو التعديلات اتكتبت فعلاً.
  // لو الكتابة فشلت (المساحة خلصت، المتصفح رفض…) النسخة بترجع "مستنية" تاني بدل ما تضيع،
  // إلا لو فيه تعديل أحدث منها (التعديل الأحدث فيه كل اللي فيها، لأن كل نسخة هي البيانات كلها).
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const d = pending.current, s0 = sessRef.current;
    if (!s0 || !d) return chain.current;
    pending.current = null;
    inflight.current++;
    // نسخة متكتبتش: لو الجلسة لسه مفتوحة ترجع pending (إلا لو فيه أحدث منها)،
    // ولو الجلسة اتقفلت (القفل ضاع) تتشال لـ onLost. في الحالتين مبتضيعش بصمت
    const keep = () => {
      const cur = sessRef.current;
      if (cur && cur.user.id === s0.user.id) { if (!pending.current) pending.current = d; }
      else orphan.current = { userId: s0.user.id, d };     // الطابور بالترتيب، فالأحدث بيكتب فوق الأقدم
    };
    chain.current = chain.current.then(async () => {
      const s = sessRef.current;
      // الملكية بتتفحص تاني جوه الـ transaction نفسها (token في IndexedDB)، مش هنا بس
      const guard = s && s.user.id === s0.user.id ? ownerGuard(s.user.id) : null;
      if (!guard) { keep(); return false; }
      try {
        await saveData(s.user, s.key, d, guard);
        if (!pending.current) setSaving('saved');
        return true;
      } catch (e) {
        keep();
        if (sessRef.current) setSaving('error');
        if (e instanceof StaleApp) toast(e.message);
        return false;
      }
    }).finally(() => { inflight.current--; });
    return chain.current;
  }, []);

  // يحفظ لحد ما مفيش ولا تعديل مستني (تعديل ممكن يحصل وإحنا بنحفظ). محدود بعدد مرات، ومبيعيدش بعد فشل
  const saveAll = useCallback(async () => {
    for (let i = 0; i < 20; i++) {
      if (!await flush()) return false;
      if (!pending.current) return true;
    }
    return !pending.current;
  }, [flush]);

  // عملية لازم تحصل لوحدها جوه طابور الحفظ (زي تغيير الباسورد)
  const exclusive = useCallback(fn => {
    clearTimeout(timer.current);
    const run = chain.current.then(() => {
      const latest = pending.current || dataRef.current;
      pending.current = null;
      // لو العملية فشلت، التعديلات اللي كانت مستنية ترجع للطابور ومتضيعش
      return Promise.resolve(fn(latest)).catch(e => {
        if (!pending.current && latest && sessRef.current) { pending.current = latest; timer.current = setTimeout(flush, 400); }
        throw e;
      });
    });
    chain.current = run.then(() => true, () => false);
    return run;
  }, [flush]);

  // كل تعديل بيتحفظ متشفر بعد 400ms من آخر تغيير. ولو الحساب مقفول، التعديل بيتجاهل
  // (مثلاً حاجة async خلصت بعد القفل)، عشان مفيش بيانات ترجع للذاكرة بعد الخروج
  const update = useCallback(fn => {
    if (!sessRef.current) return;
    setData(prev => {
      if (!sessRef.current) return prev;
      const next = typeof fn === 'function' ? fn(prev) : fn;
      pending.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 400);
      return next;
    });
  }, [flush]);

  // القفل: يحفظ، وبعدين يمسح المفتاح والبيانات المفكوكة من الذاكرة، ويسيب قفل الحساب بين التابات
  const clearSession = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = null;
    sessRef.current = null; dataRef.current = null;
    setSession(null); setData(null); setTab('today'); setSaving(''); setIssue(null);
    clearToast(); resetTheme();
    release();
  }, []);

  // تعديلات متحفظتش وقت القفل: بنشفرها بمفتاح الحساب ونسيبها في الذاكرة (من غير المفتاح ومن غير نص مفكوك)،
  // ولما الحساب يتفتح تاني بنسأل: ترجعها؟ تنزّلها كنسخة احتياطية؟ ولا تتجاهلها؟
  // بتضيع لو الصفحة اتقفلت، وده مكتوب في BACKUP-RECOVERY.md
  const holdUnsaved = async (s, d) => {
    if (!s || !d) return false;
    try { held.current = { userId: s.user.id, file: await backupFromMemory(s.user, s.key, d) }; return true; }
    catch { return false; }
  };

  // reason: 'idle' | 'hidden' | 'other-tab' للقفل التلقائي، وundefined للقفل بالزرار.
  // لو الحفظ فشل:
  //   - بالزرار: الحساب بيفضل مفتوح، وبيظهر اختيار (جرّب تاني / نزّل نسخة / اقفل برضه). مفيش مسح بصمت.
  //   - تلقائي: الأمان أهم من إن الشاشة تفضل مفتوحة، فبيقفل، بس التعديلات بتتحفظ متشفرة في الذاكرة.
  //     محاولة حفظ واحدة بس، من غير إعادة لا نهائية.
  const lock = useCallback(reason => {
    if (locking.current) return locking.current;
    const run = (async () => {
      const s = sessRef.current; if (!s) return true;
      const ok = await saveAll();
      if (!sessRef.current || sessRef.current.user.id !== s.user.id) return true;   // اتقفل من مكان تاني
      let unsaved = false;
      if (!ok) {
        if (!reason) { setIssue({ lockBlocked: true }); return false; }
        unsaved = await holdUnsaved(sessRef.current, pending.current || dataRef.current);
      }
      clearSession();
      setLocked(reason || unsaved || !ok ? { userId: s.user.id, reason: reason || null, unsaved, lost: !ok && !unsaved } : null);
      return true;
    })();
    locking.current = run.finally(() => { locking.current = null; });
    return locking.current;
  }, [saveAll, clearSession]);

  // اختيار صريح من المستخدم بعد ما الحفظ فشل: يقفل، والتعديلات بتتحفظ متشفرة في الذاكرة
  const lockAnyway = useCallback(async () => {
    const s = sessRef.current; if (!s) return;
    await chain.current;
    const unsaved = await holdUnsaved(s, pending.current || dataRef.current);
    clearSession();
    setLocked({ userId: s.user.id, reason: null, unsaved, lost: !unsaved });
  }, [clearSession]);

  // نسخة احتياطية من اللي على الشاشة دلوقتي (فيها التعديلات اللي متحفظتش)، متشفرة بنفس الباسورد
  const downloadUnsaved = useCallback(async () => {
    const s = sessRef.current; if (!s || !dataRef.current) return;
    downloadBackup(await backupFromMemory(s.user, s.key, dataRef.current), s.user.name, '-unsaved');
    toast('النسخة نزلت، ومتشفرة بالباسورد بتاعك');
  }, []);

  // مسح الحساب: نلغي أي حفظ مستني، ونستنى الطابور يخلص، وبعدين نمسح،
  // عشان مفيش حفظ متأخر يرجّع بيانات الحساب بعد ما اتمسح
  const removeAccount = useCallback(async () => {
    const s = sessRef.current; if (!s) return;
    clearTimeout(timer.current); pending.current = null;
    await chain.current;
    sessRef.current = null;
    if (held.current && held.current.userId === s.user.id) held.current = null;
    orphan.current = null;
    await deleteUser(s.user);
    clearSession();
  }, [clearSession]);

  // تاب تاني عايز يفتح نفس الحساب: نحفظ ونقفل ونسيبله الحساب
  useEffect(() => { onReleaseRequest(() => lock('other-tab').then(() => toast('اتقفل هنا عشان الحساب اتفتح في مكان تاني'))); }, [lock]);
  // التاب ده كان متجمّد والتاب الجديد أخد الحساب بالعافية: نقفل من غير ما نحفظ
  // مبنكتبش (التاب التاني بقى صاحب الحساب). بنقفل فوراً، وبعدين نستنى أي حفظ كان شغال يخلص
  // (يا اتكتب قبل ما التاب التاني ياخد الحساب، يا اترفض بالـ fencing ويتشال في orphan).
  // أحدث تعديل متكتبش (pending، وإلا آخر واحد اترفض) بيتحفظ متشفر في الذاكرة بدل ما يضيع
  useEffect(() => { onLost(async () => {
    const s = sessRef.current, d0 = pending.current;
    clearSession();
    // شاشة الدخول بتختار الحساب وقت ما تظهر، فالسبب لازم يتحط دلوقتي، والتفاصيل بتتحدّث بعد الحفظ
    if (s) setLocked({ userId: s.user.id, reason: 'other-tab' });
    await chain.current;
    const o = orphan.current; orphan.current = null;
    const d = d0 || (s && o && o.userId === s.user.id ? o.d : null);
    const unsaved = await holdUnsaved(s, d);
    setLocked(s ? { userId: s.user.id, reason: 'other-tab', unsaved, lost: !!d && !unsaved } : null);
    toast('اتقفل هنا عشان الحساب اتفتح في مكان تاني');
  }); }, [clearSession]);

  // ===== الألوان =====
  // بتتطبق بعد الفتح بس، وبترجع للافتراضي مع القفل (شاشة الدخول مبتبيّنش ألوان أي حساب)
  const theme = data?.settings?.theme;
  const themeKey = session && theme ? `${theme.palette}|${theme.mode}|${theme.accent}` : '';
  useEffect(() => {
    if (!themeKey) return undefined;
    applyTheme(theme);
    if (theme.mode !== 'auto' || typeof matchMedia !== 'function') return undefined;
    const mq = matchMedia('(prefers-color-scheme: dark)'), on = () => applyTheme(theme);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ===== القفل التلقائي =====
  const settings = data?.settings || DEFAULT_SETTINGS;
  useEffect(() => {
    if (!session) return undefined;
    const idleMs = settings.idleMinutes * 60000, hiddenMs = settings.hiddenSeconds * 1000;
    let last = Date.now(), hiddenAt = 0, hiddenTimer = 0;
    const bump = () => { last = Date.now(); };
    const checkIdle = () => { if (Date.now() - last >= idleMs) lock('idle'); };
    const iv = setInterval(checkIdle, 10000);
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        flush();                                                   // نحفظ أول ما نروح الخلفية
        document.documentElement.classList.add('concealed');       // نخبّي المحتوى من صورة الـ app switcher لو المتصفح لحقها
        if (settings.hiddenSeconds === 0) lock('hidden');
        else if (settings.hiddenSeconds > 0) hiddenTimer = setTimeout(() => lock('hidden'), hiddenMs);
      } else {
        document.documentElement.classList.remove('concealed');
        clearTimeout(hiddenTimer);
        // التايمرز بتتبطّأ أو بتقف في الخلفية، فبنحسب الوقت تاني لما نرجع
        if (settings.hiddenSeconds >= 0 && hiddenAt && Date.now() - hiddenAt >= hiddenMs) lock('hidden');
        else checkIdle();
        hiddenAt = 0;
      }
    };
    const onPageHide = () => flush();
    // قبل refresh أو قفل الصفحة: لو فيه تعديل لسه متحفظش أو حفظ شغال، المتصفح بيسأل الأول.
    // (تحديث الـ service worker نفسه مبيعملش reload للصفحة، فده للـ refresh اليدوي)
    const onBeforeUnload = e => {
      if (!pending.current && !inflight.current) return undefined;
      flush(); e.preventDefault(); e.returnValue = ''; return '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    ACTIVITY.forEach(ev => window.addEventListener(ev, bump, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      clearInterval(iv); clearTimeout(hiddenTimer);
      ACTIVITY.forEach(ev => window.removeEventListener(ev, bump, { capture: true }));
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.documentElement.classList.remove('concealed');
    };
  }, [session, settings.idleMinutes, settings.hiddenSeconds, flush, lock]);

  const onIn = (s, d) => {
    sessRef.current = { user: s.user, key: s.key };
    setSession(sessRef.current);
    setData(normalizeData(d));
    setLocked(null);
    // فيه تعديلات من قبل القفل متحفظتش؟ نفكها بنفس المفتاح (لو الباسورد متغيرش) ونسأل
    const h = held.current;
    if (h && h.userId === s.user.id) {
      const same = h.file.user.salt === s.user.salt && h.file.user.iter === s.user.iter;
      (same ? decryptJSON(s.key, h.file.data).catch(() => null) : Promise.resolve(null))
        .then(rd => { if (sessRef.current && sessRef.current.user.id === s.user.id) setIssue({ recovered: true, file: h.file, data: rd }); });
    }
  };

  const issueActions = {
    retry: async () => {
      if (issue && issue.lockBlocked) { setIssue(null); await lock(); return; }
      if (await saveAll()) toast('اتحفظ ✓'); else toast('لسه مقدرتش أحفظ');
    },
    download: downloadUnsaved,
    lockAnyway,
    restore: () => {
      const rd = issue && issue.data; if (!rd) return;
      held.current = null; setIssue(null);
      update(() => normalizeData(rd));
      toast('التعديلات رجعت');
    },
    downloadHeld: () => { if (issue && issue.file) { downloadBackup(issue.file, session.user.name, '-unsaved'); toast('النسخة نزلت، ومتشفرة بالباسورد اللي كان وقتها'); } },
    dismiss: () => { held.current = null; setIssue(null); }
  };

  if (!session) return <Auth onIn={onIn} acquire={acquire} release={release} locked={locked} />;

  // بيتجاهل جلسة جديدة لو الحساب اتقفل في النص (مثلاً تغيير باسورد خلص بعد القفل التلقائي)
  const applySession = s => { if (!sessRef.current || sessRef.current.user.id !== s.user.id) return; sessRef.current = s; setSession(s); };
  const lastPlan = data?.plans?.length ? data.plans[data.plans.length - 1] : null;   // لو بتعمل خطة جديدة: ترجع للي فاتت
  if (!data || !data.plan) return <><SaveIssue failed={saving === 'error'} issue={issue} actions={issueActions} /><Setup name={session.user.name} onLock={() => lock()}
    onCancel={lastPlan ? () => update(d => activatePlan(d, lastPlan.id)) : null} cancelTitle={lastPlan?.title}
    onDone={d => update(prev => prev ? { ...prev, plan: d.plan, plans: prev.plans || [], cards: prev.cards?.length ? prev.cards : d.cards } : d)} /></>;

  const props = { data, update, session, setSession: applySession, lock: () => lock(), flush, saveAll, exclusive, removeAccount, go: setTab };
  return (
    <div className="shell">
      <SaveIssue failed={saving === 'error'} issue={issue} actions={issueActions} />
      <main className="wrap" key={tab}>
        {tab === 'today' && <Today {...props} />}
        {tab === 'plan' && <Plan {...props} />}
        {tab === 'habits' && <Habits {...props} />}
        {tab === 'review' && <Review {...props} />}
        {tab === 'settings' && <Settings {...props} saving={saving} />}
        {tab === 'journal' && <Journal {...props} />}
      </main>
      <nav className="tabs" aria-label="الأقسام">
        {TABS.map(([id, name, ic]) => (
          <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); scrollTo({ top: 0 }); }}>
            <Icon name={ic} /><span>{name}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
