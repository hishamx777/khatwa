# اختبار end-to-end على النسخة المبنية (npm run build && npx vite preview --port 8772)
# التشغيل: pip install playwright && playwright install chromium && python tests/e2e/security_e2e.py
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8772/'
PW = 'correct horse battery'
results = []
def check(name, ok, detail=''):
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))

IDB_KEYS = """new Promise(r=>{const q=indexedDB.open('khatwa-db');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').getAllKeys();t.onsuccess=()=>r(t.result)}})"""
IDB_ALL = """new Promise(r=>{const q=indexedDB.open('khatwa-db');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').getAll();t.onsuccess=()=>r(JSON.stringify(t.result))}})"""

async def signup(pg, name, pw=PW):
    await pg.fill('#nm', name); await pg.fill('#p1', pw); await pg.fill('#p2', pw)
    await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        pg = await ctx.new_page()
        reqs, csp, errs = [], [], []
        ctx.on('request', lambda r: reqs.append(r.url))
        pg.on('console', lambda m: (csp if 'Content Security Policy' in m.text else errs).append(m.text) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1000)

        # 1) password policy for new accounts
        await pg.fill('#nm', 'Short'); await pg.fill('#p1', 'abc12345'); await pg.fill('#p2', 'abc12345'); await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(400)
        check('new account rejects password < 12 chars', '12' in (await pg.locator('.err').text_content() or ''))

        # 2) create + setup + log hours + long notes
        await signup(pg, 'هشام')
        await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(800)
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(200)
        await pg.fill('#tL', 'ملاحظة طويلة جداً ' * 9000); await pg.wait_for_timeout(1500)
        raw = await pg.evaluate(IDB_ALL)
        check('stored data is ciphertext only (no plaintext notes/plan)', 'ملاحظة' not in raw and 'Deep Learning' not in raw)
        check('large notes (~160KB) saved without error', 'آخر حفظ فشل' not in await pg.inner_text('body'))

        # 3) lock clears decrypted UI and toast
        await pg.click('nav >> text=الإعدادات'); await pg.click('.head button.sb'); await pg.wait_for_timeout(800)
        body = await pg.inner_text('body')
        check('lock removes decrypted content and toast from page', 'Deep Learning' not in body and await pg.locator('#toast').count() == 0)

        # 4) re-login: data intact
        await pg.click('.user >> nth=0'); await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        check('re-login restores data (hours + long notes)', (await pg.locator('.step b').nth(0).text_content()) == '0.5' and len(await pg.input_value('#tL')) > 100000)

        # 5) two tabs: the older tab saves and locks BEFORE the new tab reads, so the new tab sees the latest edit
        await pg.locator('button.pm.plus').nth(1).click()          # تعديل لسه في الطابور (400ms)
        pg2 = await ctx.new_page(); await pg2.goto(URL); await pg2.wait_for_timeout(1000)
        await pg2.click('.user >> nth=0'); await pg2.fill('#pw', PW); await pg2.click('form button.btn'); await pg2.wait_for_timeout(3000)
        await pg.wait_for_timeout(500)
        check('older tab locks when the same account opens in another tab', await pg.locator('nav.tabs').count() == 0 and await pg.locator('#pw').count() == 1)
        check('new tab sees the edit the older tab made just before handing over', (await pg2.locator('.step b').nth(1).text_content()) == '0.5')
        await pg2.close()

        # 6) delete race: edit then delete immediately → no record left
        await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        await pg.locator('button.pm.plus').nth(1).click()
        await pg.click('nav >> text=الإعدادات'); await pg.fill('input[aria-label="اكتب اسمك للتأكيد"]', 'هشام')
        await pg.click('text=امسح الحساب نهائياً'); await pg.wait_for_timeout(2000)
        keys = await pg.evaluate(IDB_KEYS)
        check('account deletion leaves no data record behind', [k for k in keys if k.startswith('data:')] == [], str(keys))

        # 7) malformed import does not brick the app
        await signup(pg, 'A Person'); await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(600)
        await pg.click('nav >> text=الإعدادات')
        async with pg.expect_download() as dl: await pg.click('button:has-text("نزّل نسخة")')
        backup_path = await (await dl.value).path()
        await pg.click('.head button.sb'); await pg.wait_for_timeout(600)
        bad = {"app": "khatwa", "v": 1, "user": {"name": 123, "salt": "AAAA", "iter": 1, "check": {"iv": "a", "ct": "b"}}, "data": {"iv": "a", "ct": "b"}}
        open('/tmp/bad.json', 'w').write(json.dumps(bad))
        await pg.set_input_files('input[type=file]', '/tmp/bad.json'); await pg.wait_for_timeout(600)
        await pg.reload(); await pg.wait_for_timeout(1200)
        check('malformed import is rejected and app still renders', await pg.locator('.user').count() == 1)

        # 8) importing same name asks instead of overwriting
        await pg.set_input_files('input[type=file]', backup_path); await pg.wait_for_timeout(800)
        check('same-name import shows a conflict choice', await pg.locator('.conflict').count() == 1)
        await pg.click('text=ضيفها كحساب جديد'); await pg.wait_for_timeout(800)
        names = [await x.text_content() for x in await pg.locator('.user').all()] if await pg.locator('.user').count() else []
        await pg.click('text=رجوع') if await pg.locator('text=رجوع').count() else None
        await pg.wait_for_timeout(300)
        check('"add as new" keeps both accounts', await pg.locator('.user').count() == 2)

        # 9) password change keeps data and old password stops working
        await pg.click('.user >> nth=0'); await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        await pg.click('nav >> text=الإعدادات')
        await pg.fill('#o', PW); await pg.fill('#n1', 'another strong phrase'); await pg.fill('#n2', 'another strong phrase')
        await pg.click('button:has-text("غيّر")'); await pg.wait_for_timeout(4000)
        await pg.click('.head button.sb'); await pg.wait_for_timeout(500)
        await pg.click('.user >> nth=0'); await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        old_rejected = await pg.locator('.err').count() == 1
        await pg.fill('#pw', 'another strong phrase'); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        check('password change: old rejected, new opens the account', old_rejected and await pg.locator('nav.tabs').count() == 1)

        hosts = sorted(set(u.split('/')[2] for u in reqs if u.startswith('http')))
        check('no third-party network requests during the whole run', hosts == ['localhost:8772'], str(hosts))
        check('no CSP violations', not csp, str(csp[:2]))
        check('no uncaught page errors', not [e for e in errs if 'pageerror' in e or 'Error' in e], str(errs[:2]))
        await b.close()
    print(f"\n{sum(ok for _, ok in results)}/{len(results)} passed")
    sys.exit(0 if all(ok for _, ok in results) else 1)

asyncio.run(main())
