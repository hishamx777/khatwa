# تحديث الـ PWA: نسخة A متسطّبة، وبعدين النسخة B بتتنشر على نفس العنوان
# python tests/e2e/pwa_update_e2e.py  (بيبني ويشغّل كل حاجة بنفسه من /tmp/vA و/tmp/vB)
import asyncio, subprocess, shutil, time, sys
from playwright.async_api import async_playwright
PW = 'correct horse battery'
def publish(src):
    shutil.rmtree('/tmp/site', ignore_errors=True); shutil.copytree(src, '/tmp/site')
async def version(pg):
    await pg.click('nav >> text=الإعدادات'); await pg.wait_for_timeout(300)
    return await pg.locator('.ver').text_content()
async def main():
    publish('/tmp/vA')
    srv = subprocess.Popen(['python3', '-m', 'http.server', '8774', '-d', '/tmp/site'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(); pg = await ctx.new_page()
        await pg.goto('http://localhost:8774/'); await pg.wait_for_timeout(1500)
        await pg.fill('#nm', 'U'); await pg.fill('#p1', PW); await pg.fill('#p2', PW); await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
        await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(600)
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(800)
        va = await version(pg)
        publish('/tmp/vB')                                     # نشر نسخة جديدة
        # المستخدم بيفتح الابليكيشن تاني: الـ service worker بيلاقي النسخة الجديدة ويعمل reload لوحده
        await pg.reload(); await pg.wait_for_timeout(4000)
        await pg.reload(); await pg.wait_for_timeout(2000)
        await pg.click('.user >> nth=0'); await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        hours = await pg.locator('.step b').nth(0).text_content()
        vb = await version(pg)
        r1 = va == '9.0.0-a' and vb == '9.0.0-b'
        r2 = hours == '0.5'
        print(('PASS' if r1 else 'FAIL'), f'installed app updates itself to the new build ({va} → {vb})')
        print(('PASS' if r2 else 'FAIL'), 'data written by the old build is intact after the update')
        ok = r1 and r2
        await ctx.close()

        # ===== تحديث بيوصل وإنت بتعدّل، والحفظ شغال =====
        # بنبطّأ التشفير 3 ثواني عشان الحفظ يفضل "شغال" والتحديث يوصل في النص
        publish('/tmp/vA')
        ctx = await b.new_context(); pg = await ctx.new_page()
        await pg.add_init_script("""window.__slow = 0; const sc = crypto.subtle, oe = sc.encrypt.bind(sc);
          sc.encrypt = async (...a) => { if (window.__slow) await new Promise(r => setTimeout(r, window.__slow)); return oe(...a); };""")
        await pg.goto('http://localhost:8774/?u2'); await pg.wait_for_timeout(2000)
        await pg.fill('#nm', 'U2'); await pg.fill('#p1', PW); await pg.fill('#p2', PW); await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
        await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(600)
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(1000)          # 0.5 محفوظة
        controlled = await pg.evaluate('!!navigator.serviceWorker.controller')
        await pg.evaluate("window.__marker = 1; window.__slow = 3000; window.__swChanged = new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', () => r(true))); 0")
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(600)          # 1: الحفظ بدأ وشغال
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(100)          # 1.5: تعديل مستني ورا الحفظ الشغال
        publish('/tmp/vB')
        await pg.evaluate("navigator.serviceWorker.getRegistration().then(r => r && r.update())")
        changed = await pg.evaluate("Promise.race([window.__swChanged, new Promise(r => setTimeout(() => r(false), 8000))])")
        same_page = await pg.evaluate('window.__marker === 1')
        on_screen = await pg.locator('.step b').nth(0).text_content()
        await pg.evaluate('window.__slow = 0'); await pg.wait_for_timeout(5000)                      # نسيب الحفظات تخلص
        no_issue = await pg.locator('.issue').count() == 0
        await pg.reload(); await pg.wait_for_timeout(2500)
        await pg.click('.user >> nth=0'); await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
        after = await pg.locator('.step b').nth(0).text_content()
        v_after = await version(pg)
        r3 = controlled and changed and same_page and on_screen == '1.5'
        r4 = no_issue and after == '1.5' and v_after == '9.0.0-b'
        print(('PASS' if r3 else 'FAIL'), f'update activates during an in-flight save without reloading the page (controlled={controlled} swchange={changed} same_page={same_page} screen={on_screen})')
        print(('PASS' if r4 else 'FAIL'), f'edits made during the update are all persisted, then the new version loads (stored={after} version={v_after})')
        ok = ok and r3 and r4
        await b.close()
    srv.terminate()
    sys.exit(0 if ok else 1)
asyncio.run(main())
