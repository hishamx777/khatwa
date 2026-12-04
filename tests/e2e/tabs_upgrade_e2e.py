# (1) تاب متجمّد واتاخد منه الحساب بالعافية (steal): لازم يقفل ومايكتبش فوق التاب الجديد
# (2) ترقية تشفير حساب قديم (310k → 600k) من الإعدادات، بنفس الباسورد
# التشغيل: npm run build && npx vite preview --port 8772  +  build قديم في /tmp/build-pre-security-audit
import asyncio, subprocess, time, sys
from playwright.async_api import async_playwright
PW = 'correct horse battery'
results = []
def check(name, ok, detail=''):
    results.append(ok); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))
USERS = """new Promise(r=>{const q=indexedDB.open('khatwa-db');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').get('users');t.onsuccess=()=>r(t.result)}})"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # ===== (1) steal =====
        ctx = await b.new_context(service_workers='block'); a = await ctx.new_page()
        await a.goto('http://localhost:8772/'); await a.wait_for_timeout(800)
        await a.fill('#nm', 'Tab'); await a.fill('#p1', PW); await a.fill('#p2', PW); await a.click('text=اعمل الحساب'); await a.wait_for_timeout(2500)
        await a.click('text=ابدأ الخطة'); await a.wait_for_timeout(800)
        uid = (await a.evaluate(USERS))[0]['id']
        c = await ctx.new_page(); await c.goto('http://localhost:8772/'); await c.wait_for_timeout(800)
        # تاب تاني بياخد الـ lock بالعافية (زي ما acquire بيعمل لما التاب القديم ميردّش)
        await c.evaluate(f"void navigator.locks.request('khatwa-account-{uid}', {{steal:true}}, () => new Promise(()=>{{}}))")
        await a.wait_for_timeout(800)
        check('tab whose lock was stolen locks itself immediately', await a.locator('nav.tabs').count() == 0 and await a.locator('#pw').count() == 1)
        await ctx.close()

        # ===== (2) legacy KDF upgrade =====
        ctx = await b.new_context(service_workers='block'); pg = await ctx.new_page()
        srv = subprocess.Popen(['python3', '-m', 'http.server', '8775', '-d', '/tmp/build-pre-security-audit'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
        await pg.goto('http://localhost:8775/'); await pg.wait_for_timeout(1000)
        await pg.fill('#nm', 'Old'); await pg.fill('#p1', 'oldpass'); await pg.fill('#p2', 'oldpass'); await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2000)
        await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(600)
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(1500)
        srv.terminate(); srv.wait()
        srv = subprocess.Popen(['python3', '-m', 'http.server', '8775', '-d', 'dist'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
        await pg.goto('http://localhost:8775/?new'); await pg.wait_for_timeout(1200)   # query string: يتجنب كاش الـ HTTP للنسخة القديمة
        await pg.click('.user >> nth=0'); await pg.fill('#pw', 'oldpass'); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        await pg.click('nav >> text=الإعدادات'); await pg.wait_for_timeout(300)
        check('legacy account sees the opt-in upgrade card', await pg.locator('text=رقّي تشفير حسابك').count() == 1)
        await pg.fill('#up', 'oldpass'); await pg.click('button:has-text("رقّي")'); await pg.wait_for_timeout(5000)
        it = (await pg.evaluate(USERS))[0]['iter']
        check('upgrade re-keys to 600,000 iterations', it == 600000, str(it))
        await pg.click('.head button.sb'); await pg.wait_for_timeout(500)
        await pg.click('.user >> nth=0'); await pg.fill('#pw', 'oldpass'); await pg.click('form button.btn'); await pg.wait_for_timeout(3000)
        check('same password still opens, data intact after upgrade', (await pg.locator('.step b').nth(0).text_content()) == '0.5')
        await pg.click('nav >> text=الإعدادات'); await pg.wait_for_timeout(300)
        check('upgrade card disappears after upgrade', await pg.locator('text=رقّي تشفير حسابك').count() == 0)
        srv.terminate(); await b.close()
    print(f"\n{sum(results)}/{len(results)} passed"); sys.exit(0 if all(results) else 1)
asyncio.run(main())
