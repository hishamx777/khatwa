# تابين على نفس الحساب: ملكية القفل، والحفظ اللي شغال وقت ما القفل يضيع، ومفيش بيانات تضيع بصمت
# التشغيل: npm run build && npx vite preview --port 8772 ثم python tests/e2e/multitab_e2e.py
#
# التابات = صفحات في نفس الـ context: نفس IndexedDB ونفس Web Locks، زي تابين في نفس المتصفح.
# "التاب المتجمّد" بنعمله بإننا نبطّأ crypto.subtle.encrypt في التاب ده بس، فالحفظ يفضل شغال
# وقت ما التاب التاني ياخد القفل بالعافية (steal) بعد 4 ثواني.
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8772/'
PW = 'correct horse battery'
results = []
def check(name, ok, detail=''):
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))

INIT = """
window.__slow = 0; window.__writes = 0; window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push(String(e.reason && e.reason.message || e.reason)));
const sc = crypto.subtle, oe = sc.encrypt.bind(sc);
sc.encrypt = async (...a) => { const ms = window.__slow; if (ms) await new Promise(r => setTimeout(r, ms)); return oe(...a); };
const op = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function (v, k) { if (typeof k === 'string' && k.startsWith('data:')) window.__writes++; return op.call(this, v, k); };
"""
STEAL = "id => { void navigator.locks.request('khatwa-account-' + id, { steal: true }, () => new Promise(() => {})); }"
ACCOUNT_ID = "() => new Promise(r => { const q = indexedDB.open('khatwa-db'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('users'); g.onsuccess = () => r(g.result[0].id); }; })"

async def new_tab(ctx):
    pg = await ctx.new_page(); await pg.add_init_script(INIT)
    await pg.goto(URL); await pg.wait_for_timeout(800); return pg
async def signup(pg, name='Multi'):
    await pg.fill('#nm', name); await pg.fill('#p1', PW); await pg.fill('#p2', PW)
    await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
    await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(800)
async def login(pg, wait=2500):
    if await pg.locator('#pw').count() == 0: await pg.click('.user >> nth=0')
    await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(wait)
async def plus(pg, wait=0): await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(wait)
async def hours(pg): return await pg.locator('.step b').nth(0).text_content()
async def unlocked(pg): return await pg.locator('nav.tabs').count() == 1
async def lock(pg):
    await pg.click('nav >> text=الإعدادات'); await pg.click('.head button.sb'); await pg.wait_for_timeout(900)
async def stored(pg):
    # القيمة المتخزنة فعلاً: نقفل ونفتح في التاب ده ونقرا
    await lock(pg); await login(pg); return await hours(pg)
async def restore(pg):
    btn = pg.locator('.issue button:has-text("رجّعها")')
    if await btn.count(): await btn.click(); await pg.wait_for_timeout(1200)
async def errors(*pgs):
    out = []
    for p in pgs:
        if not p.is_closed(): out += await p.evaluate('window.__errors')
    return out

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()

        # ===== 1) A متجمّد وسط حفظ، B بياخد الحساب بالعافية ويعدّل =====
        ctx = await b.new_context(service_workers='block')
        A = await new_tab(ctx); await signup(A)
        await plus(A, 1000)                                            # 0.5 محفوظة
        await A.evaluate('window.__slow = 9000'); await plus(A, 600)   # 1: الحفظ بدأ ومتعلق في التشفير
        B = await new_tab(ctx); await login(B, 6000)                   # handshake → مفيش رد في 4 ث → steal
        check('B gets the account after A stops answering (steal)', await unlocked(B) and not await unlocked(A))
        check('B reads the last value that was really stored', await hours(B) == '0.5')
        w_after_steal = await A.evaluate('window.__writes')
        await plus(B, 300); await plus(B, 1200)                        # B: 1.5 محفوظة
        await A.wait_for_timeout(5000)                                 # التشفير في A بيخلص دلوقتي
        w_late = await A.evaluate('window.__writes')
        check('stale tab A does not write after losing ownership', w_late == w_after_steal, f'{w_after_steal} → {w_late}')
        check("B's newer edits are not overwritten by A's late save", await stored(B) == '1.5')
        check("A's lock screen says its unsaved edit was kept", 'متحفظتش' in await A.inner_text('body'))
        await lock(B)
        await A.evaluate('window.__slow = 0'); await login(A)
        check("A's in-flight edit is offered back after unlock (not silently lost)", await A.locator('.issue button:has-text("رجّعها")').count() == 1)
        await restore(A)
        check("restoring A's edit persists it", await stored(A) == '1')
        check('no page errors in scenario 1', await errors(A, B) == [], str(await errors(A, B)))
        await ctx.close()

        # ===== 2) القفل بيضيع وفيه حفظ شغال + حفظ تاني مستني وراه =====
        ctx = await b.new_context(service_workers='block')
        A = await new_tab(ctx); await signup(A)
        uid = await A.evaluate(ACCOUNT_ID)
        await A.evaluate('window.__slow = 3000'); await plus(A, 600)  # 0.5 حفظ شغال
        await plus(A, 700)                                             # 1: اتاخد من pending ومستني في الطابور
        S = await ctx.new_page(); await S.goto(URL); await S.wait_for_timeout(500)
        w0 = await A.evaluate('window.__writes')
        await S.evaluate(STEAL, uid); await A.wait_for_timeout(300)
        check('lock loss during an in-flight save locks tab A immediately', not await unlocked(A))
        await A.wait_for_timeout(4500)
        w1 = await A.evaluate('window.__writes')
        check('neither the in-flight nor the queued save writes after the loss', w1 == w0, f'{w0} → {w1}')
        check('lock screen reports held edits', 'متحفظتش' in await A.inner_text('body'))
        await S.close(); await A.evaluate('window.__slow = 0'); await login(A)
        await restore(A)
        check('the newest edit (queued, not the in-flight one) is what comes back', await hours(A) == '1')
        check('restored edit is persisted', await stored(A) == '1')

        # ===== 3) فقد القفل ومفيش تعديلات: قفل نضيف، من غير رسايل =====
        S = await ctx.new_page(); await S.goto(URL); await S.wait_for_timeout(500)
        await S.evaluate(STEAL, uid); await A.wait_for_timeout(800)
        check('idle lock loss: locked, no "unsaved" notice', not await unlocked(A) and 'متحفظتش' not in await A.inner_text('body'))
        await S.close(); await login(A)
        check('idle lock loss: no recovery prompt after unlock, data intact', await A.locator('.issue').count() == 0 and await hours(A) == '1')

        # ===== 4) فقد القفل كذا مرة ورا بعض + تعديل قبله على طول =====
        for i in range(3):
            await plus(A)                                              # تعديل لسه في الـ debounce
            S = await ctx.new_page(); await S.goto(URL); await S.wait_for_timeout(300)
            await S.evaluate(STEAL, uid); await A.wait_for_timeout(700)
            await S.close(); await login(A)
            await restore(A)
        check('repeated lock losses with an edit just before each: every edit survives', await stored(A) == '2.5')
        check('no page errors in scenarios 2–4', await errors(A) == [], str(await errors(A)))
        await ctx.close()

        # ===== 5) ملكية بتتنقل كذا مرة بين A وB بالطريقة العادية (handshake) =====
        ctx = await b.new_context(service_workers='block')
        A = await new_tab(ctx); await signup(A); B = await new_tab(ctx)
        for i in range(3):
            await plus(A, 100); await login(B, 3000)                   # A بيحفظ ويقفل ويسيب
            ab = await unlocked(B) and not await unlocked(A)
            await plus(B, 100); await login(A, 3000)
            ok = ab and await unlocked(A) and not await unlocked(B)
            if not ok: break
        check('3 normal handovers A↔B: ownership is never shared', ok)
        check('3 normal handovers: all 6 edits stored (3.0)', await stored(A) == '3')
        check('no page errors in scenario 5', await errors(A, B) == [], str(await errors(A, B)))
        await ctx.close()

        # ===== 6) قفل بالزرار وحفظ شغال (من غير فقد ملكية) =====
        ctx = await b.new_context(service_workers='block')
        A = await new_tab(ctx); await signup(A)
        await A.evaluate('window.__slow = 2000'); await plus(A, 500)
        await A.click('nav >> text=الإعدادات'); await A.click('.head button.sb'); await A.wait_for_timeout(300)
        mid = await unlocked(A)
        await A.wait_for_timeout(2500)
        check('manual lock waits for the in-flight save, then locks', mid and not await unlocked(A) and 'متحفظتش' not in await A.inner_text('body'))
        await A.evaluate('window.__slow = 0'); await login(A)
        check('value from the in-flight save is stored', await hours(A) == '0.5' and await A.locator('.issue').count() == 0)

        # ===== 7) استرجاع نسخة "استبدال" والحساب مفتوح في تاب تاني =====
        await A.click('nav >> text=الإعدادات')
        async with A.expect_download() as dl: await A.click('button.btn:has-text("نزّل نسخة")')
        path = '/tmp/mt-backup.json'; await (await dl.value).save_as(path)
        await A.click('nav >> text=النهارده'); await plus(A, 1000)     # A: 1 محفوظة، والنسخة فيها 0.5
        C = await new_tab(ctx)
        await C.set_input_files('input[type=file]', path); await C.wait_for_timeout(800)
        await C.click('button:has-text("استبدل الحساب الحالي")'); await C.wait_for_timeout(400)   # الحساب اتبدّل بالنسخة (0.5)
        check('replace restore actually ran in tab C', 'استبدلت الحساب' in await C.inner_text('body'))
        await C.wait_for_timeout(800)
        await plus(A, 1200)                                             # A لسه فاتح بالمفتاح القديم ويحاول يحفظ 1.5
        await C.close()
        await lock(A)
        if await unlocked(A) and await A.locator('.issue button:has-text("اقفل برضه")').count(): await A.click('.issue button:has-text("اقفل برضه")'); await A.wait_for_timeout(900)
        await login(A)
        txt = await A.inner_text('body')
        check('after a "replace" restore, the account still opens (not corrupted by the stale tab)', 'تالفة' not in txt and await unlocked(A), txt[:80] if 'تالفة' in txt else '')
        check('restored backup content is what is stored', await unlocked(A) and await hours(A) == '0.5')
        check("the stale tab's edit is offered back, not silently dropped", await A.locator('.issue button:has-text("رجّعها")').count() == 1)
        check('no page errors in scenarios 6–7', await errors(A) == [], str(await errors(A)))
        await ctx.close()

        await b.close()
    n = sum(ok for _, ok in results); print(f'{n}/{len(results)} passed'); sys.exit(0 if n == len(results) else 1)
asyncio.run(main())
