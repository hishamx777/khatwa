# الألوان، وأيقونات العادات، والمذكرة، والخطط المتعددة
# التشغيل: npm run build && npx vite preview --port 8772 ثم python tests/e2e/features_e2e.py
# الصور بتتحفظ في /tmp/shots عشان المراجعة بالعين
import asyncio, os, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8772/'
PW = 'correct horse battery'
SHOTS = '/tmp/shots'; os.makedirs(SHOTS, exist_ok=True)
results = []
def check(name, ok, detail=''):
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))

async def signup(pg, name='Feat'):
    await pg.fill('#nm', name); await pg.fill('#p1', PW); await pg.fill('#p2', PW)
    await pg.click('text=اعمل الحساب'); await pg.wait_for_timeout(2500)
    await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(800)
async def login(pg):
    if await pg.locator('#pw').count() == 0: await pg.click('.user >> nth=0')
    await pg.fill('#pw', PW); await pg.click('form button.btn'); await pg.wait_for_timeout(2500)
async def lock(pg):
    await pg.click('nav >> text=الإعدادات'); await pg.click('.head button.sb'); await pg.wait_for_timeout(900)
async def tab(pg, t): await pg.click(f'nav >> text={t}'); await pg.wait_for_timeout(400)
async def hours(pg): return await pg.locator('.step b').nth(0).text_content()
async def css(pg, v): return (await pg.evaluate(f"getComputedStyle(document.documentElement).getPropertyValue('{v}')")).strip()
async def shot(pg, n): await pg.screenshot(path=f'{SHOTS}/{n}.png', full_page=False)
RAW = "() => new Promise(r => { const q = indexedDB.open('khatwa-db'); q.onsuccess = () => { const s = q.result.transaction('kv').objectStore('kv'); const g = s.getAll(); g.onsuccess = () => r(JSON.stringify(g.result)); }; })"
META = "() => new Promise(r => { const q = indexedDB.open('khatwa-db'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('meta'); g.onsuccess = () => r(g.result); }; })"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await signup(pg)
        await shot(pg, '01-today-default')
        check('default look unchanged: no theme overrides on a new account', await pg.evaluate("document.documentElement.style.length === 0 && !document.documentElement.dataset.theme"))

        # ===== الألوان =====
        await tab(pg, 'الإعدادات')
        await pg.click('.chips button:has-text("بنفسجي")'); await pg.wait_for_timeout(400)
        check('palette: picking purple sets the main color', await css(pg, '--g') == '#7c3aed')
        await pg.click('.chips button:has-text("غامق")'); await pg.wait_for_timeout(400)
        bg = await pg.evaluate("getComputedStyle(document.body).backgroundColor")
        check('dark mode: page background turns dark', await pg.evaluate("document.documentElement.dataset.theme") == 'dark' and bg == 'rgb(14, 16, 20)', bg)
        await shot(pg, '02-settings-dark-purple')
        await tab(pg, 'النهارده'); await shot(pg, '03-today-dark-purple'); await tab(pg, 'الإعدادات')
        await pg.fill('#acc', '#ffd400'); await pg.wait_for_timeout(400)
        check('free color: a light yellow gets dark text on top (stays readable)', await css(pg, '--g') == '#ffd400' and await css(pg, '--on-g') == '#14181f')
        check('"back to palette" appears with a custom color', await pg.locator('button:has-text("رجّع اللون الجاهز")').count() == 1)
        await pg.click('.chips button:has-text("فاتح")'); await pg.wait_for_timeout(300)
        await shot(pg, '04-settings-light-yellow')
        raw = await pg.evaluate(RAW)
        check('color choice is stored encrypted (not readable in IndexedDB)', 'ffd400' not in raw and 'purple' not in raw)
        await lock(pg)
        check('login screen shows the default colors (no account preference leaks)', await pg.evaluate("document.documentElement.style.length === 0 && !document.documentElement.dataset.theme"))
        await login(pg)
        check('colors come back after unlock', await css(pg, '--g') == '#ffd400')
        await tab(pg, 'الإعدادات'); await pg.click('button:has-text("رجّع اللون الجاهز")'); await pg.click('.chips button:has-text("أخضر")'); await pg.wait_for_timeout(300)
        check('back to green/light restores the original look exactly', await pg.evaluate("document.documentElement.style.length === 0"))

        # ===== أيقونات العادات =====
        await tab(pg, 'العادات')
        await pg.fill('#hn', 'قراية'); await pg.click('.icons button[aria-label="book"]')
        check('icon picker marks the chosen icon', await pg.locator('.icons button[aria-checked="true"][aria-label="book"]').count() == 1)
        await pg.click('button:has-text("ضيف العادة")'); await pg.wait_for_timeout(500)
        await pg.fill('#hn', 'ميه'); await pg.click('button:has-text("ضيف العادة")'); await pg.wait_for_timeout(500)
        check('habit list shows the icon (and none for a habit without one)', await pg.locator('.hlist li').nth(0).locator('.hic svg').count() == 1 and await pg.locator('.hlist li').nth(1).locator('.hic').count() == 0)
        await shot(pg, '05-habits-icons')
        await pg.locator('.hlist li').nth(0).locator('button:has-text("عدّل")').click(); await pg.wait_for_timeout(300)
        check('editing a habit keeps its icon selected', await pg.locator('.icons button[aria-checked="true"][aria-label="book"]').count() == 1)
        await pg.click('.icons button[aria-label="run"]'); await pg.click('button:has-text("احفظ")'); await pg.wait_for_timeout(500)
        await tab(pg, 'النهارده')
        check('Today shows the habit icon', await pg.locator('.habits .hic svg').count() == 1)

        # ===== المذكرة =====
        await pg.locator('button.pm.plus').nth(0).click(); await pg.locator('button.pm.plus').nth(0).click(); await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(300)
        await pg.fill('#tJ', 'النهارده ذاكرت CNN وفهمت الـ pooling كويس'); await pg.fill('#tQ', 'لسه الـ backprop'); await pg.wait_for_timeout(800)
        await shot(pg, '06-today-journal')
        await lock(pg); await login(pg)
        check('journal saved and separate from "not clear yet"', await pg.input_value('#tJ') == 'النهارده ذاكرت CNN وفهمت الـ pooling كويس' and await pg.input_value('#tQ') == 'لسه الـ backprop')
        await pg.click('button:has-text("كل المذكرات")'); await pg.wait_for_timeout(400)
        check('journal page lists the entry', await pg.locator('.jentry').count() == 1)
        await pg.fill('.searchbox input', 'pooling'); await pg.wait_for_timeout(200)
        f1 = await pg.locator('.jentry').count()
        await pg.fill('.searchbox input', 'ترانسفورمر'); await pg.wait_for_timeout(200)
        f0 = await pg.locator('.jentry').count(); empty = 'مفيش مذكرة' in await pg.inner_text('body')
        check('journal search finds and filters', f1 == 1 and f0 == 0 and empty)
        await pg.fill('.searchbox input', 'ذاكرت'); await pg.wait_for_timeout(200)
        await pg.locator('.jentry textarea').fill('اتعدّلت من صفحة المذكرات'); await pg.wait_for_timeout(800)
        check('an entry being edited stays visible while searching', await pg.locator('.jentry').count() == 1)
        await pg.fill('#jt', 'مذكرة النهارده الحقيقي'); await pg.wait_for_timeout(800)
        await pg.fill('.searchbox input', ''); await pg.wait_for_timeout(200)
        check("today's journal is always writable on the journal page (even outside the plan dates)", await pg.input_value('#jt') == 'مذكرة النهارده الحقيقي' and '2 يوم كتبت فيه' in await pg.inner_text('.head'))
        await shot(pg, '07-journal-page')
        await pg.click('button:has-text("رجوع")'); await pg.wait_for_timeout(300)
        check('editing on the journal page updates the day', await pg.input_value('#tJ') == 'اتعدّلت من صفحة المذكرات')

        # ===== الخطط =====
        before = await hours(pg)
        await tab(pg, 'الخطة')
        await pg.click('.plans button:has-text("+ خطة جديدة")'); await pg.wait_for_timeout(500)
        check('"new plan" opens setup with a way back', await pg.locator('button:has-text("رجوع لـ")').count() == 1)
        await pg.click('button:has-text("رجوع لـ")'); await pg.wait_for_timeout(500); await tab(pg, 'النهارده')
        check('going back restores the plan with its hours', await hours(pg) == before == '1.5', before)
        await tab(pg, 'الخطة'); await pg.click('.plans button:has-text("+ خطة جديدة")'); await pg.wait_for_timeout(500)
        await pg.click('.choice button:has-text("خطة فاضية")'); await pg.fill('#tt', 'خطة الإنجليزي'); await pg.click('text=ابدأ الخطة'); await pg.wait_for_timeout(800); await tab(pg, 'النهارده')
        check('new plan starts at zero hours', await hours(pg) == '0' and 'خطة الإنجليزي' in await pg.inner_text('h1'))
        check('habits and journal are shared across plans', await pg.locator('.habits .hb').count() >= 1 and await pg.input_value('#tJ') == 'اتعدّلت من صفحة المذكرات')
        await pg.locator('button.pm.plus').nth(0).click(); await pg.wait_for_timeout(900)
        await tab(pg, 'الخطة'); await shot(pg, '08-plans')
        items = await pg.locator('.plist li').all_inner_texts()
        check('plan list: current + the archived one with its hours', len(items) == 2 and 'الحالية' in items[0] and '1.5 ساعة' in items[1], ' | '.join(i.replace('\n', ' ') for i in items))
        await pg.click('.plist li >> nth=1 >> button:has-text("فعّلها")'); await pg.wait_for_timeout(600)
        await tab(pg, 'النهارده')
        check('switching back: old plan and its 1.5 hours are back', await hours(pg) == '1.5' and 'AI' in await pg.inner_text('h1'))
        await lock(pg); await login(pg)
        await tab(pg, 'الخطة')
        items = await pg.locator('.plist li').all_inner_texts()
        check('after lock/unlock: both plans and hours persisted', await pg.locator('.plist li').count() == 2 and '0.5 ساعة' in items[1])
        await pg.click('.plist li >> nth=1 >> button:has-text("امسح")')
        still = await pg.locator('.plist li').count()
        await pg.click('.plist li >> nth=1 >> button:has-text("دوس تاني")'); await pg.wait_for_timeout(500)
        check('deleting an archived plan needs a second tap, then removes only it', still == 2 and await pg.locator('.plist li').count() == 1)
        # إعدادات → "ابدأ خطة جديدة" مبقاش بيمسح
        await tab(pg, 'الإعدادات'); await pg.click('button:has-text("ابدأ خطة جديدة")'); await pg.wait_for_timeout(500)
        await pg.click('button:has-text("رجوع لـ")'); await pg.wait_for_timeout(500); await tab(pg, 'النهارده')
        check('Settings "new plan" no longer wipes hours', await hours(pg) == '1.5')

        check('storage schema upgraded to 2', (await pg.evaluate(META)) == {'schema': 2})
        csp = [e for e in errs if 'Content Security Policy' in e or 'Refused' in e]
        check('no CSP violations', csp == [], str(csp[:2]))
        check('no page or console errors', errs == [], str(errs[:3]))
        await ctx.close(); await b.close()
    n = sum(ok for _, ok in results); print(f'{n}/{len(results)} passed'); sys.exit(0 if n == len(results) else 1)
asyncio.run(main())
