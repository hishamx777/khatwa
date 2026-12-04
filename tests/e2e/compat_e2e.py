# التوافق: حساب وبيانات اتعملوا بنسخة قديمة لازم يفتحوا في النسخة الجديدة
# يحتاج builds قديمة في /tmp/build-<tag> (شوف RELEASE-CHECKLIST.md)
import asyncio, subprocess, time, sys
from playwright.async_api import async_playwright
def serve(d): return subprocess.Popen(['python3', '-m', 'http.server', '8773', '-d', d], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def one(p, old, pw):
    b = await p.chromium.launch(); ctx = await b.new_context(service_workers='block'); pg = await ctx.new_page()
    s = serve(old); time.sleep(1)
    await pg.goto('http://localhost:8773/'); await pg.wait_for_timeout(1000)
    await pg.fill('#nm', 'قديم'); await pg.fill('#p1', pw); await pg.fill('#p2', pw); await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
    await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(600)
    await pg.locator('button.pm.plus').nth(1).click(); await pg.fill('#tL', 'ملاحظة قديمة'); await pg.wait_for_timeout(1500)
    s.terminate(); s.wait()
    s = serve('dist'); time.sleep(1)
    await pg.goto('http://localhost:8773/'); await pg.wait_for_timeout(1200)
    await pg.click('.user >> nth=0'); await pg.fill('#pw', pw); await pg.click('form button.btn'); await pg.wait_for_timeout(3000)
    ok = await pg.locator('nav.tabs').count() == 1 and (await pg.input_value('#tL')) == 'ملاحظة قديمة' and (await pg.locator('.step b').nth(1).text_content()) == '0.5'
    s.terminate(); await b.close()
    return ok
async def main():
    async with async_playwright() as p:
        r = []
        for old, pw, label in [('/tmp/build-pre-security-audit', 'oldpass', 'v1.0.0 original (6-char password, 310k iterations)'),
                               ('/tmp/build-pre-final-hardening', 'twelve chars pw', 'v1.0.0 hardened (600k iterations)')]:
            ok = await one(p, old, pw); r.append(ok)
            print(('PASS ' if ok else 'FAIL ') + f'account + data from {label} opens in the new build intact')
    sys.exit(0 if all(r) else 1)
asyncio.run(main())
