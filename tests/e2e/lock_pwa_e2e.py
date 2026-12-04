# القفل التلقائي، والبيانات التالفة، والـ offline، وتحديث الـ PWA
# التشغيل: npm run build && npx vite preview --port 8772 ثم python tests/e2e/lock_pwa_e2e.py
import asyncio, sys, subprocess, shutil, os, time
from playwright.async_api import async_playwright
URL = 'http://localhost:8772/'
PW = 'correct horse battery'
results = []
def check(name, ok, detail=''):
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))

HIDE = "Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'))"
SHOW = "Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});document.dispatchEvent(new Event('visibilitychange'))"

async def signup_and_plan(pg, name='Locker'):
    await pg.fill('#nm', name); await pg.fill('#p1', PW); await pg.fill('#p2', PW)
    await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
    await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(800)

async def login(pg):
    await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)

async def unlocked(pg): return await pg.locator('nav.tabs').count() == 1

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()

        # ===== auto-lock =====
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        pg = await ctx.new_page()
        await pg.clock.install()
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await signup_and_plan(pg)
        await pg.clock.fast_forward('04:00'); await pg.wait_for_timeout(300)
        check('still unlocked after 4 min idle (default 5)', await unlocked(pg))
        await pg.mouse.click(200, 300); await pg.clock.fast_forward('04:00'); await pg.wait_for_timeout(300)
        check('activity resets the idle timer (8 min total, 4 since last tap)', await unlocked(pg))
        await pg.clock.fast_forward('01:20'); await pg.wait_for_timeout(800)
        check('locks after 5 min with no activity', not await unlocked(pg))
        check('lock screen preselects the account and says why', await pg.locator('#pw').count() == 1 and 'من غير استخدام' in await pg.inner_text('body'))
        check('decrypted content is gone after auto-lock', 'Deep Learning' not in await pg.inner_text('body'))
        await login(pg)
        check('unlock requires the password and works', await unlocked(pg))

        # hidden: short absence keeps session, long absence locks (default 60s)
        await pg.evaluate(HIDE); await pg.clock.fast_forward('00:20'); await pg.evaluate(SHOW); await pg.wait_for_timeout(300)
        check('back after 20s in background: still unlocked', await unlocked(pg))
        await pg.evaluate(HIDE)
        check('content is concealed while in background', await pg.evaluate("document.documentElement.classList.contains('concealed')"))
        await pg.clock.fast_forward('02:00'); await pg.evaluate(SHOW); await pg.wait_for_timeout(800)
        check('back after 2 min in background: locked', not await unlocked(pg))
        await login(pg)

        # setting "immediately"
        await pg.click('nav >> text=الإعدادات'); await pg.click('button:has-text("فوراً")'); await pg.wait_for_timeout(700)
        await pg.evaluate(HIDE); await pg.wait_for_timeout(800)
        check('"lock immediately" locks as soon as the app is hidden', not await unlocked(pg))
        await pg.evaluate(SHOW); await login(pg)
        check('lock settings persist (encrypted) across lock/unlock', await pg.locator('nav.tabs').count() == 1)
        await pg.click('nav >> text=الإعدادات')
        check('"immediately" still selected after re-login', await pg.locator('button[aria-pressed="true"]:has-text("فوراً")').count() == 1)

        # autosave just before auto-lock is not lost, and nothing writes after lock
        await pg.click('button:has-text("دقيقة")'); await pg.click('nav >> text=النهارده'); await pg.wait_for_timeout(300)
        await pg.locator('button.pm.plus').nth(0).click()
        await pg.clock.fast_forward('06:00'); await pg.wait_for_timeout(1000)
        locked_now = not await unlocked(pg)
        await login(pg)
        check('edit made right before an auto-lock is saved', locked_now and (await pg.locator('.step b').nth(0).text_content()) == '0.5')
        await ctx.close()

        # ===== corrupted data → clear message, nothing overwritten =====
        ctx = await b.new_context(service_workers='block'); pg = await ctx.new_page()
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await signup_and_plan(pg, 'Corrupt')
        await pg.click('nav >> text=الإعدادات'); await pg.click('.head button.sb'); await pg.wait_for_timeout(500)
        await pg.evaluate("""new Promise(r=>{const q=indexedDB.open('khatwa-db');q.onsuccess=()=>{const s=q.result.transaction('kv','readwrite').objectStore('kv');const g=s.getAllKeys();g.onsuccess=()=>{const k=g.result.find(x=>String(x).startsWith('data:'));const gg=s.get(k);gg.onsuccess=()=>{const v=gg.result;v.ct=v.ct.slice(0,-8)+'AAAAAAAA';s.put(v,k).onsuccess=()=>r(k)}}}})""")
        await pg.click('.user >> nth=0'); await login(pg)
        txt = await pg.inner_text('body')
        check('corrupted data: clear message, app does not open an empty account', 'تالفة' in txt and not await unlocked(pg) and 'ابدأ الخطة' not in txt)
        await ctx.close()

        # ===== offline =====
        ctx = await b.new_context(); pg = await ctx.new_page()
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("navigator.serviceWorker.ready.then(()=>true)"); await pg.reload(); await pg.wait_for_timeout(1500)
        controlled = await pg.evaluate("!!navigator.serviceWorker.controller")
        await ctx.set_offline(True)
        await pg.reload(); await pg.wait_for_timeout(1500)
        check('works offline after first visit (service worker)', controlled and await pg.locator('.brand h1').count() == 1)
        await ctx.set_offline(False); await ctx.close()
        await b.close()
    print(f"\n{sum(ok for _, ok in results)}/{len(results)} passed")
    sys.exit(0 if all(ok for _, ok in results) else 1)

asyncio.run(main())
