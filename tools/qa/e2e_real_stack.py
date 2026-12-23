import os
import asyncio, json, re, time
from playwright.async_api import async_playwright, expect
BASE="http://localhost:5173"
problems=[]
PASSWORD="planinski trk vo maj"
seen=[]  # expected noise, listed so it can be checked: 401 before sign-in, blocked outside hosts
def link_for(email, path="#token="):
    for _ in range(40):
        for line in reversed(open(os.environ.get("API_LOG", "api.log")).read().splitlines()):
            if '"Mailer"' in line or "email (log transport)" in line:
                d=json.loads(line)
                if d.get("to")==email and "text" in d:
                    m=re.search(r"https?://\S+", d["text"])
                    if m and path in m.group(0): return m.group(0)
        time.sleep(0.25)
    raise RuntimeError("no link for "+email)
async def sign_in(b, email, name=None, coach=False):
    ctx = await b.new_context(viewport={"width":1280,"height":900}, locale="mk-MK", accept_downloads=True)
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: problems.append((email,"pageerror",str(e))))
    pg.on("console", lambda m: m.type=="error" and problems.append((email,"console",m.text)))
    pg.on("response", lambda r: r.status>=500 and problems.append((email,"http",r.status,r.url)))
    pg.on("response", lambda r: r.status in (401, 403) and seen.append((email, r.status, r.request.method, r.url)))
    pg.on("requestfailed", lambda r: seen.append((email, "failed", r.url[:90], r.failure)))
    # Sign up with email and password (ADR-0010 addendum); coaches through "Are you a coach?".
    await pg.goto(BASE+("/sign-in?coach" if coach else "/sign-in"))
    open(os.environ.get("API_LOG", "api.log"),"a").close()
    await pg.get_by_role("tab", name="Нова сметка").click()
    if name: await pg.get_by_role("textbox", name="Име (по избор)").fill(name)
    await pg.get_by_role("textbox", name="Е-пошта").fill(email)
    await pg.get_by_role("textbox", name="Лозинка").fill(PASSWORD)
    await pg.get_by_role("button", name="Отвори сметка").click()
    await expect(pg.get_by_role("status")).to_contain_text(email)
    link = link_for(email).replace("http://localhost:5173", BASE)
    await pg.goto(link)
    if "/auth/reset" in link:
        # The address already had an account (the seeded athlete): the email offers to set a
        # password instead of opening a second account.
        await pg.get_by_role("textbox", name="Нова лозинка").fill(PASSWORD)
        await pg.get_by_role("button", name="Зачувај и најави се").click()
        await expect(pg.get_by_role("heading", level=1)).to_contain_text("athlete.e2e", timeout=15000)
        return ctx, pg
    await expect(pg.get_by_role("heading", name="Добредојде во ActiveN")).to_be_visible(timeout=15000)
    if coach:
        await expect(pg.get_by_role("checkbox", name="Тренирам и спортисти (тренер)")).to_be_checked()
    await pg.get_by_role("button", name="Почни").click(); await pg.wait_for_timeout(1500)
    return ctx, pg
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        actx, a = await sign_in(b, "athlete.e2e@example.com", "Влатко Е2Е")
        cctx, c = await sign_in(b, "coach.e2e@example.com", "Ана Тренер", coach=True)
        step=lambda s: print("✓", s)
        # Coach invites the athlete.
        await c.goto(BASE+"/coach"); await c.wait_for_timeout(1500)
        await c.get_by_role("button", name=re.compile("Покани спортист")).click()
        dlg=c.get_by_role("dialog", name="Покани спортист")
        await dlg.get_by_label("Е-пошта").fill("athlete.e2e@example.com")
        await dlg.get_by_role("button", name="Покани спортист").click()
        await expect(dlg.get_by_text("Поканата е пратена.")).to_be_visible(); step("coach invites")
        # Athlete accepts (default scopes: activities + comments).
        await a.goto(BASE+"/my-coach")
        await a.get_by_role("button", name="Прифати").click(timeout=60000)
        await expect(a.get_by_text(re.compile("^Споделуваш:"))).to_be_visible(); step("athlete accepts")
        # Coach analytics with real data.
        await c.goto(BASE+"/coach/analytics")
        await expect(c.get_by_role("tab", name="Тим")).to_have_attribute("aria-selected", "true")
        await expect(c.get_by_text("Препораки").first).to_be_visible()
        await c.get_by_role("tab", name="По спортист").click()
        await expect(c.get_by_text("Активни спортисти")).to_be_visible()
        await c.get_by_role("button", name=re.compile("^athlete.e2e")).click()
        await c.get_by_role("link", name="Анализа: athlete.e2e").click()
        await expect(c.get_by_role("tablist", name="Анализи")).to_have_count(0)
        await expect(c.locator(".an-activity").first).to_be_visible()
        await expect(c.get_by_text("Исполнет план (28 д.)")).to_be_visible()
        n = await c.locator(".an-activity").count(); assert n>0, "no activities"; step(f"coach analytics ({n} activities)")
        await c.locator(".an-activity").first.click(); await c.wait_for_timeout(1500)
        await expect(c.get_by_text("Извор и сензори")).to_be_visible()
        locked = await c.get_by_text("Спортистот не ја споделува GPS мапата.").count()
        step(f"coach activity page (GPS locked shown: {bool(locked)})")
        # Coach writes a structured workout; the suggestion appears by itself.
        await c.goto(BASE+"/coach/planner"); await c.wait_for_timeout(1500)
        await c.get_by_role("button", name="Додај тренинг").click()
        dlg=c.get_by_role("dialog", name="Додај тренинг")
        await dlg.get_by_label("Опис").fill("Загревање 2 km, 5 × 1000 m на 4:00/km, одмор 2 мин, смирување 2 km")
        summary = dlg.get_by_role("region", name="Резиме на тренингот")
        await expect(summary).to_be_visible(timeout=5000)
        await expect(summary.get_by_role("textbox", name="Интервал: Вредност (km)")).to_have_value("1")
        await expect(summary.get_by_text("≈ 10,3 km · 52 min")).to_be_visible()
        await dlg.get_by_role("button", name="Зачувај").click(); await c.wait_for_timeout(1500)
        await expect(c.get_by_text(re.compile("5 × 1 km @ 4:00 /km"))).to_be_visible(); step("coach saves structured workout")
        # Athlete sees it on the plan.
        await a.goto(BASE+"/plan"); await a.wait_for_timeout(1500)
        await expect(a.get_by_text(re.compile("5 × 1 km @ 4:00 /km")).first).to_be_visible(); step("athlete sees steps")
        # Athlete shares an activity: the canvas really draws, and downloads a PNG.
        await a.goto(BASE+"/activities")
        await a.locator(".activity-line").first.click()
        await expect(a.get_by_role("tablist", name="Делови од активноста")).to_be_visible()
        await a.get_by_role("link", name="Сподели").click()
        await a.locator(".share-frame canvas").wait_for(); await a.wait_for_timeout(1500)
        size = await a.evaluate("document.querySelector('.share-frame canvas').toDataURL('image/png').length")
        assert size > 50_000, f"canvas too small: {size}"
        async with a.expect_download() as d:
            await a.get_by_role("button", name=re.compile("Преземи слика")).click()
        dl = await d.value; step(f"share download {dl.suggested_filename} (canvas {size//1024} KB)")
        # Setting persists across reloads.
        await a.goto(BASE+"/profile"); await a.wait_for_timeout(1200)
        await a.get_by_role("button", name=re.compile("^Планирање")).click()
        await a.get_by_role("checkbox", name=re.compile("Автоматски предлог")).uncheck(); await a.wait_for_timeout(1000)
        await a.reload(); await a.wait_for_timeout(2000)
        await expect(a.get_by_text("Автоматски предлог: исклучен")).to_be_visible(); step("setting persisted")
        # My profile: personal data, a photo (cropped in the browser, stored without metadata) and
        # the color scheme survive a reload.
        await a.get_by_role("button", name=re.compile("^Лични податоци")).click()
        await a.get_by_role("textbox", name=re.compile("^Тежина")).fill("71.5")
        await a.get_by_role("button", name="Зачувај", exact=True).click()
        await expect(a.get_by_text("Зачувано.")).to_be_visible()
        import io
        from PIL import Image as _Img
        buf = io.BytesIO(); _Img.new("RGB", (640, 480), (40, 120, 200)).save(buf, "PNG")
        await a.locator(".profile-photo input[type=file]").set_input_files(
            {"name": "me.png", "mimeType": "image/png", "buffer": buf.getvalue()})
        await a.get_by_role("button", name="Зачувај слика").click()
        await expect(a.get_by_text("Сликата е зачувана.")).to_be_visible()
        await a.get_by_role("button", name=re.compile("^Изглед и јазик")).click()
        await a.locator("input[name=appearance][value=sun]").dispatch_event("click")
        await a.wait_for_timeout(1000)
        await a.reload(); await a.wait_for_timeout(2500)
        assert await a.evaluate("document.documentElement.dataset.theme") == "sun", "theme not kept"
        await expect(a.locator(".profile-photo img.avatar")).to_be_visible()
        await expect(a.get_by_text(re.compile("71,5 kg"))).to_be_visible()
        await a.get_by_role("button", name=re.compile("^Изглед и јазик")).click()
        await a.locator("input[name=appearance][value=auto]").dispatch_event("click")
        await a.wait_for_timeout(800)
        step("profile: personal data, photo and theme persisted")
        # The AI tip is part of Plan: without a subscription the switch stays closed.
        await a.get_by_role("button", name=re.compile("^Известувања")).click()
        ai_box = a.get_by_role("checkbox", name=re.compile("AI совет во утринскиот брифинг"))
        await expect(ai_box).to_be_disabled()
        await expect(a.get_by_text(re.compile("Anthropic"))).to_be_visible()
        step("AI tip: closed without Plan (real API entitlements)")
        # Sign out, then back in with the password; a wrong one gets the one plain message.
        await a.get_by_role("button", name=re.compile("Одјави се")).first.click()
        await expect(a.get_by_role("heading", name="Добредојде")).to_be_visible()
        await a.get_by_role("textbox", name="Е-пошта").fill("Coach.E2E@example.com")
        await a.get_by_role("textbox", name="Лозинка").fill("pogreshna lozinka")
        await a.get_by_role("button", name="Најави се", exact=True).click()
        await expect(a.get_by_role("alert")).to_contain_text("не се точни")
        await a.get_by_role("textbox", name="Лозинка").fill(PASSWORD)
        await a.get_by_role("button", name="Најави се", exact=True).click()
        # Back where the person was (the profile they signed out from).
        await expect(a.get_by_role("heading", level=1)).to_have_text("Профил", timeout=15000)
        await expect(a.get_by_text("coach.e2e@example.com").first).to_be_visible()
        step("password sign-out / sign-in (wrong, then right)")
        print("PROBLEMS", problems)
        print("SEEN", *seen, sep="\n  ")
        await b.close()
asyncio.run(main())
