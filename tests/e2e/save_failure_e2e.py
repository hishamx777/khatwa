# فشل الحفظ: مفيش بيانات تضيع من غير ما المستخدم يعرف
# التشغيل: npm run build && npx vite preview --port 8772 ثم python tests/e2e/save_failure_e2e.py
#
# بنحقن أعطال حقيقية في IndexedDB جوه المتصفح:
#   quota: الـ put بيرمي QuotaExceededError (زي لما مساحة الجهاز تخلص)
#   abort: الـ put بيتقبل بس الـ transaction بتتلغي قبل ما تخلص (زي فشل وقت الـ commit)
# العطل بيأثر على كتابة "data:" بس، يعني الحفظ، مش قراية الحساب.
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8772/'
PW = 'correct horse battery'
results = []
def check(name, ok, detail=''):
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))

FAULT = """
window.__fail = null; window.__attempts = 0;
const orig = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function(v, k) {
  if (typeof k === 'string' && k.startsWith('data:')) window.__attempts++;
  if (window.__fail && typeof k === 'string' && k.startsWith('data:')) {
    if (window.__fail === 'quota') throw new DOMException('simulated quota', 'QuotaExceededError');
    const r = orig.call(this, v, k); this.transaction.abort(); return r;
  }
  return orig.call(this, v, k);
};"""

async def signup(pg, name):
    await pg.fill('#nm', name); await pg.fill('#p1', PW); await pg.fill('#p2', PW)
    await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
    await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(800)
async def plus(pg): await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(1000)
async def hours(pg): return await pg.locator('.step b').nth(0).text_content()
async def unlocked(pg): return await pg.locator('nav.tabs').count() == 1
async def banner(pg): return await pg.locator('.issue').count() == 1
async def login(pg, select=True):
    if select and await pg.locator('#pw').count() == 0: await pg.click('.user >> nth=0')
    await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
async def lock_button(pg):
    await pg.click('nav >> text=الإعدادات'); await pg.click('.head button.sb'); await pg.wait_for_timeout(900)
async def stored_hours(pg):
    # بنقفل ونفتح عشان نقرا اللي متكتب على الجهاز فعلاً، مش اللي في الذاكرة
    await lock_button(pg); await login(pg); await pg.click('nav >> text=النهارده'); return await hours(pg)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        async def fresh(name, clock=False):
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', accept_downloads=True)
            pg = await ctx.new_page(); await pg.add_init_script(FAULT)
            if clock: await pg.clock.install()            # قبل التحميل، عشان تايمرز الابليكيشن تمشي على الساعة دي
            await pg.goto(URL); await pg.wait_for_timeout(800); await signup(pg, name)
            return ctx, pg

        # ===== 1) quota error: visible, data kept on screen =====
        ctx, pg = await fresh('Quota')
        await plus(pg)                                              # 0.5 محفوظة
        await pg.evaluate("window.__fail='quota'"); await plus(pg)  # 1 مش محفوظة
        check('quota error: warning banner appears on the current tab', await banner(pg) and 'متحفظتش' in await pg.inner_text('.issue'))
        check('quota error: the edit is still on screen', await hours(pg) == '1')

        # ===== 2) failed save followed by retry =====
        await pg.evaluate("window.__fail=null"); await pg.click('.issue button:has-text("جرّب تاني")'); await pg.wait_for_timeout(1000)
        check('retry after the disk recovers: banner clears', not await banner(pg))
        check('retry after the disk recovers: the edit is really stored', await stored_hours(pg) == '1')
        await ctx.close()

        # ===== 3) transaction abort + manual lock while saving keeps failing =====
        ctx, pg = await fresh('Abort')
        await plus(pg)
        await pg.evaluate("window.__fail='abort'"); await plus(pg)
        check('transaction abort: warning banner appears', await banner(pg))
        await lock_button(pg)
        check('manual lock during failed save: account stays open (nothing discarded)', await unlocked(pg))
        check('manual lock during failed save: explains why and offers recovery', 'قبل القفل' in await pg.inner_text('.issue') and await pg.locator('.issue button:has-text("اقفل برضه")').count() == 1)
        check('manual lock during failed save: data still on screen', 'العادات' in await pg.inner_text('body'))
        # المستخدم اختار يقفل برضه: التعديلات بتتشال متشفرة في الذاكرة
        await pg.click('.issue button:has-text("اقفل برضه")'); await pg.wait_for_timeout(900)
        check('"lock anyway" locks the account', not await unlocked(pg))
        body = await pg.inner_text('body')
        check('lock screen says changes are held (not silently lost)', 'متحفظتش' in body)
        plain = await pg.evaluate("document.documentElement.innerHTML.includes('\"hours\"')")
        check('decrypted data is gone from the page after lock', not plain)
        await pg.evaluate("window.__fail=null")
        await login(pg, select=False)
        check('after unlock: recovered-changes prompt appears', await banner(pg) and 'من قبل القفل' in await pg.inner_text('.issue'))
        check('stored value is still the old one before restoring', await hours(pg) == '0.5')
        await pg.click('.issue button:has-text("رجّعها")'); await pg.wait_for_timeout(1200)
        check('"restore" brings the held edit back', await hours(pg) == '1' and not await banner(pg))
        check('restored edit is persisted to storage', await stored_hours(pg) == '1')
        await ctx.close()

        # ===== 4) backup after failed save =====
        ctx, pg = await fresh('Backup')
        await plus(pg)
        await pg.evaluate("window.__fail='quota'"); await plus(pg)
        downloads = []
        pg.on('download', lambda d: downloads.append(d))
        await pg.click('nav >> text=الإعدادات'); await pg.click('button.btn:has-text("نزّل نسخة")'); await pg.wait_for_timeout(1500)
        toast = await pg.inner_text('body')
        check('backup export is refused while the save is failing (no partial backup)', len(downloads) == 0 and 'متعملتش' in toast)
        async with pg.expect_download() as dl: await pg.click('.issue button:has-text("نزّل نسخة فيها التعديلات")')
        path = '/tmp/unsaved-backup.json'; await (await dl.value).save_as(path)
        f = json.load(open(path))
        check('in-memory backup has the normal v1 format and is encrypted', f.get('app') == 'khatwa' and f.get('v') == 1 and 'hours' not in json.dumps(f))
        await ctx.close()
        # الملف ده بيترجّع عادي على جهاز تاني (context جديد) وفيه التعديل اللي متحفظش
        ctx = await b.new_context(service_workers='block'); pg = await ctx.new_page()
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.set_input_files('input[type=file]', path); await pg.wait_for_timeout(1000)
        await login(pg)
        check('in-memory backup restores elsewhere with the unsaved edit', await unlocked(pg) and await hours(pg) == '1')
        await ctx.close()

        # ===== 5) auto-lock (idle) during failed save: locks, holds changes, no endless retries =====
        ctx, pg = await fresh('Idle', clock=True)
        await plus(pg)
        await pg.evaluate("window.__fail='quota'"); await plus(pg)
        await pg.clock.fast_forward('06:00'); await pg.wait_for_timeout(1200)
        check('idle auto-lock still locks when the save fails (security first)', not await unlocked(pg))
        check('idle lock screen says changes are held', 'متحفظتش' in await pg.inner_text('body'))
        a1 = await pg.evaluate('window.__attempts')
        await pg.clock.fast_forward('10:00'); await pg.wait_for_timeout(800)
        a2 = await pg.evaluate('window.__attempts')
        check('no retry loop after the auto-lock', a1 == a2, f'{a1} → {a2}')
        await pg.evaluate("window.__fail=null"); await login(pg, select=False)
        await pg.click('.issue button:has-text("رجّعها")'); await pg.wait_for_timeout(1200)
        check('edit held across the idle lock is restored and stored', await stored_hours(pg) == '1')
        await ctx.close()

        # ===== 6) background lock ("immediately") during failed save =====
        ctx, pg = await fresh('Hidden')
        await pg.click('nav >> text=الإعدادات'); await pg.click('button:has-text("فوراً")'); await pg.wait_for_timeout(800)
        await pg.click('nav >> text=النهارده'); await pg.evaluate("window.__fail='quota'"); await plus(pg)
        await pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'))")
        await pg.wait_for_timeout(1000)
        check('background lock still locks when the save fails', not await unlocked(pg))
        await pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});document.dispatchEvent(new Event('visibilitychange'))")
        await pg.evaluate("window.__fail=null"); await login(pg, select=False)
        check('background-locked edit is offered back after unlock', await banner(pg) and await pg.locator('.issue button:has-text("رجّعها")').count() == 1)
        await ctx.close()

        # ===== 7) refresh with unsaved changes asks first =====
        ctx, pg = await fresh('Unload')
        await pg.evaluate("window.__fail='quota'"); await plus(pg)
        dialogs = []
        async def on_dialog(d): dialogs.append(d.type); await d.dismiss()
        pg.on('dialog', lambda d: asyncio.ensure_future(on_dialog(d)))
        await pg.evaluate("window.__marker = 1")
        try: await pg.reload(timeout=3000)
        except Exception: pass
        await pg.wait_for_timeout(500)
        check('refresh with unsaved changes triggers the browser "leave page?" prompt', 'beforeunload' in dialogs, str(dialogs))
        mk = await pg.evaluate('window.__marker'); hv = await hours(pg) if await unlocked(pg) else None
        check('cancelling it keeps the page and the edit', mk == 1 and hv == '0.5', f'marker={mk} hours={hv}')
        await ctx.close()

        await b.close()
    n = sum(ok for _, ok in results); print(f'{n}/{len(results)} passed'); sys.exit(0 if n == len(results) else 1)
asyncio.run(main())
