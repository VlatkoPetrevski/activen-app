"""End-to-end flow checks against the demo build (BASE, ADMIN_BASE).

Unlike a11y_sweep.py (which only visits screens), every step here asserts an
outcome: a toggle opens, a slider moves, a filter narrows the list, the compare
matrix has the right shape. Run against `vite preview` of build:demo / build:admin-demo.
Exit code 1 when any check fails.
"""

import asyncio
import json
import re
import os
import sys

from playwright.async_api import async_playwright, expect

BASE = os.environ.get("BASE", "http://localhost:4173/index.html")
ADMIN_BASE = os.environ.get("ADMIN_BASE", "http://localhost:4174/index.html")
results = []


async def step(name, fn):
    try:
        await fn()
        results.append({"check": name, "ok": True})
    except Exception as e:  # noqa: BLE001 - report every failure, keep going
        results.append({"check": name, "ok": False, "error": ((str(e) or repr(e)).splitlines() or [repr(e)])[0][:300]})


async def athlete(b, width):
    ctx = await b.new_context(viewport={"width": width, "height": 900}, locale="mk-MK", has_touch=width < 600)
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
    w = f"{width}"
    await pg.goto(BASE)
    await pg.get_by_role("button", name="Пробај како спортист").click()
    await pg.get_by_role("heading", level=1).wait_for()
    main = pg.locator("main")
    await expect(main.locator(".segment-toggle")).to_have_count(2)
    await expect(main.get_by_role("region", name="Утрински брифинг")).to_be_visible()

    # --- Today: every expandable row toggles from its whole surface -------
    async def toggles():
        rows = main.locator(".segment-headrow")
        n = await rows.count()
        assert n >= 2, f"expected >=2 expandable rows, got {n}"
        for i in range(n):
            t = rows.nth(i).locator(".segment-toggle")
            before = await t.get_attribute("aria-expanded")
            await t.click()
            after = await t.get_attribute("aria-expanded")
            assert before != after, f"row {i} did not toggle"
            await t.click()
            assert await t.get_attribute("aria-expanded") == before, f"row {i} did not toggle back"

    await step(f"{w} today: every row toggles and back", toggles)

    async def toggle_names():
        rows = main.locator(".segment-toggle")
        for i in range(await rows.count()):
            name = await rows.nth(i).evaluate(
                "el => (el.getAttribute('aria-label') || '') + ' ' + "
                "(el.getAttribute('aria-labelledby') ? document.getElementById(el.getAttribute('aria-labelledby'))?.textContent : '')"
            )
            acc = await rows.nth(i).evaluate("el => el.ariaLabel")
            label = await pg.evaluate(
                "el => el.computedName ?? ''", await rows.nth(i).element_handle()
            )
            del name, acc, label
        snap = await main.aria_snapshot()
        bad = [l for l in snap.splitlines() if "button" in l and l.count("Што е ова") and not l.strip().startswith("- 'button \"Што е ова") and not l.strip().startswith('- button "Што е ова')]
        assert not bad, f"toggle names contain the info label: {bad[:2]}"

    await step(f"{w} today: row toggles are not named after the i button", toggle_names)

    async def info_popover():
        btn = main.get_by_role("button", name="Што е ова: Спремност за тренинг", exact=True)
        await btn.click()
        tip = pg.get_by_role("dialog").or_(pg.locator("[role=tooltip], .info-pop")).first
        await expect(tip).to_be_visible()
        await pg.keyboard.press("Escape")
        await expect(tip).to_be_hidden()
        assert await btn.evaluate("el => document.activeElement === el"), "focus did not return to the i"

    await step(f"{w} today: i opens, Esc closes, focus returns", info_popover)

    async def i_next_to_value():
        # The readiness i sits right of the score (whatever today's is), on the same line.
        row = main.locator(".segment-headrow", has_text="Спремност за тренинг").first
        name = await row.locator(".segment-toggle").get_attribute("aria-label") or await row.inner_text()
        score = re.search(r"Спремност за тренинг\s+(\d+)", name or "")
        assert score, f"no readiness score in {name!r}"
        val = row.get_by_text(score.group(1), exact=True).first
        info = row.get_by_role("button", name="Што е ова: Спремност за тренинг", exact=True)
        vb, ib = await val.bounding_box(), await info.bounding_box()
        assert ib["x"] >= vb["x"] + vb["width"] - 1, "i is not right of 95"
        assert abs((ib["y"] + ib["height"] / 2) - (vb["y"] + vb["height"] / 2)) < 14, "i not on the 95 line"
        wrow = main.locator(".segment-headrow", has_text="↓").first
        temp = wrow.get_by_text("7°", exact=True).first
        winfo = wrow.get_by_role("button", name="Што е ова: Временска прогноза", exact=True)
        rng = wrow.locator(".weather-range")
        tb, wb, rb, rowb = (await temp.bounding_box(), await winfo.bounding_box(),
                            await rng.bounding_box(), await wrow.bounding_box())
        assert wb["x"] >= tb["x"] + tb["width"] - 1, "weather i not right of 7°"
        assert rb["x"] > wb["x"] + 40, "↓/↑ not pushed right"
        assert rb["x"] + rb["width"] > rowb["x"] + rowb["width"] - 80, "↓/↑ not at the right end"

    await step(f"{w} today: i right of 95 and 7°, ↓↑ at the right", i_next_to_value)

    async def weather_slider():
        wrow = main.locator(".segment-headrow", has_text="↓").first.locator(".segment-toggle")
        if await wrow.get_attribute("aria-expanded") != "true":
            await wrow.click()
            await pg.wait_for_timeout(500)  # let the expand animation finish
        s = main.get_by_role("slider", name="Денес по часови")
        await s.focus()
        # Start from the first hour, so the check works at any time of day (late evening too).
        await pg.keyboard.press("Home")
        v0 = await s.get_attribute("aria-valuenow")
        await pg.keyboard.press("ArrowRight")
        v1 = await s.get_attribute("aria-valuenow")
        assert v0 != v1, "ArrowRight did not move the hour"
        await pg.keyboard.press("End")
        vend = await s.get_attribute("aria-valuenow")
        assert vend == await s.get_attribute("aria-valuemax"), "End did not go to the last hour"
        await s.scroll_into_view_if_needed()
        bb = await s.bounding_box()
        cy = bb["y"] + bb["height"] / 2
        await pg.mouse.move(bb["x"] + 4, cy)
        vstart = await s.get_attribute("aria-valuenow")
        await pg.mouse.down()
        await pg.mouse.move(bb["x"] + bb["width"] / 2, cy, steps=6)
        await pg.mouse.up()
        vmid = await s.get_attribute("aria-valuenow")
        assert vstart == await s.get_attribute("aria-valuemin"), f"mouse at the left edge shows {vstart}"
        assert vmid not in (vstart, vend), f"mouse drag stayed at {vmid} (start {vstart}, end {vend})"
        if width >= 600:
            return
        # Touch (phone width): drag across the chart with a finger (CDP touch events).
        cdp = await pg.context.new_cdp_session(pg)
        pts = lambda x: [{"x": x, "y": cy}]
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": pts(bb["x"] + 4)})
        for k in range(1, 9):
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": pts(bb["x"] + 4 + k * (bb["width"] - 8) / 8)})
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        assert await s.get_attribute("aria-valuenow") == await s.get_attribute("aria-valuemax"), "touch drag did not reach the last hour"
        txt = await s.get_attribute("aria-valuetext")
        assert txt and ":" in txt, f"no readable hour value: {txt}"

    await step(f"{w} today: weather slider by keys and drag", weather_slider)

    async def briefing():
        reg = main.get_by_role("region", name="Утрински брифинг")
        t = reg.get_by_role("button", name="Детали: Утрински брифинг")
        await expect(reg.get_by_role("heading", name="Оди по план")).to_be_visible()
        st = await t.get_attribute("aria-expanded")
        await t.click()
        assert await t.get_attribute("aria-expanded") != st
        await expect(reg.get_by_role("heading", name="Оди по план")).to_be_visible()
        await t.click()

    await step(f"{w} today: briefing verdict visible, details toggle", briefing)

    async def week_list():
        # The count depends on the day of the week (sample data follows today's date).
        btn = main.get_by_role("button", name=re.compile(r"^\d+ активност"))
        n = int(re.match(r"\d+", await btn.inner_text()).group(0))
        await btn.click()
        assert await btn.get_attribute("aria-expanded") == "true"
        items = main.locator(".activity-line")
        await expect(items).to_have_count(n)
        if n:
            title = await items.first.locator("strong, .activity-name").first.inner_text()
            await items.first.click()
            await expect(pg.get_by_role("heading", level=1)).to_contain_text(title.strip())
            await pg.get_by_role("button", name="Назад").first.click()
            await expect(pg.get_by_role("heading", level=1)).to_contain_text("Влатко")
        else:
            await expect(main.get_by_text("Нема активности")).to_be_visible()
        await main.get_by_role("button", name="Филтрирај").click()
        dlg = pg.get_by_role("dialog", name="Филтри")
        await expect(dlg).to_be_visible()
        assert await dlg.get_by_role("textbox", name="Од").input_value() != "", "week range not passed to the filter"
        await pg.keyboard.press("Escape")
        await expect(pg.get_by_role("heading", level=1)).to_have_text("Активности")

    await step(f"{w} today: this week list → activity → back → filter", week_list)

    nav = lambda n: pg.get_by_role("link", name=n).last.click()

    # --- Plan: week total and today circle in line ------------------------
    async def plan():
        await nav("План")
        tot = pg.locator(".plan-week-bar .num").first
        await expect(tot).to_have_text(re.compile(r"План \d+/\d+"))
        assert (await tot.bounding_box())["height"] < 30, "'План n/m' wraps onto two lines"

    await step(f"{w} plan: 'План n/m' on one line", plan)

    async def today_circle():
        await pg.get_by_role("link", name="Денес").last.click()
        await pg.locator(".week-strip .is-today").wait_for()
        spread = await pg.evaluate("""() => {
          const cells = [...document.querySelectorAll('.week-strip .day-cell')];
          const ys = cells.map(c => { const r = c.querySelector('.day-mark').getBoundingClientRect(); return r.top + r.height / 2; });
          return cells.length === 7 ? Math.max(...ys) - Math.min(...ys) : -1;
        }""")
        assert spread >= 0, "week strip does not have 7 days"
        assert spread < 2, f"today circle not level with the others (spread {spread:.1f}px)"
        await nav("План")

    await step(f"{w} today: today circle level with the rest", today_circle)

    # --- Activities: filter, compare --------------------------------------
    lines = pg.locator("main .activity-line")

    async def filters():
        await nav("Активности")
        await expect(pg.get_by_role("heading", level=1)).to_have_text("Активности")
        before = await lines.count()
        await pg.get_by_role("combobox", name="Период").select_option(label="3 месеци")
        await expect(lines).not_to_have_count(before)
        n0 = await lines.count()
        await pg.get_by_role("button", name="Велосипедизам").first.click()
        await pg.wait_for_timeout(300)
        n_bike = await lines.count()
        assert n_bike < n0, f"sport filter did not narrow ({n0} → {n_bike})"
        await pg.get_by_role("button", name="Сите").first.click()
        await pg.get_by_role("searchbox", name="Пребарај име, опрема, коментар").fill("zzzz-no-match")
        await pg.wait_for_timeout(400)
        assert await lines.count() == 0, "keyword did not filter"
        await pg.get_by_role("searchbox", name="Пребарај име, опрема, коментар").fill("")
        await pg.wait_for_timeout(400)
        assert await lines.count() == n0, "clearing keyword did not restore the list"
        await pg.reload()
        await pg.get_by_role("heading", level=1).wait_for()
        await nav("Активности")
        await expect(pg.get_by_role("combobox", name="Период")).to_have_value(
            await pg.get_by_role("combobox", name="Период").locator("option", has_text="3 месеци").get_attribute("value"))

    await step(f"{w} activities: sport, keyword, period filters; period survives reload", filters)

    async def compare():
        await pg.get_by_role("button", name="Спореди", exact=True).click()
        boxes = pg.locator("main .activity-line input[type=checkbox], main [role=checkbox]")
        await expect(boxes.first).to_be_visible()
        n = await boxes.count()
        assert n >= 2, "no selectable activities"
        await boxes.first.check()
        enabled = [i for i in range(1, n) if await boxes.nth(i).is_enabled()]
        for i in enabled[:6]:
            if await boxes.nth(i).is_enabled():
                await boxes.nth(i).check()
        picked = 0
        for i in range(n):
            picked += await boxes.nth(i).is_checked()
        assert 2 <= picked <= 5, f"picked {picked}, must be 2–5"
        disabled_left = [i for i in range(n) if not await boxes.nth(i).is_checked() and await boxes.nth(i).is_enabled()]
        if picked == 5:
            assert not disabled_left, "a 6th activity is still selectable"
        await pg.get_by_role("button", name=f"Спореди ({picked})").click()
        table = pg.get_by_role("table")
        await expect(table).to_be_visible()
        rows = await table.locator("tbody tr").count()
        assert rows == picked, f"matrix rows {rows} ≠ picked {picked}"
        cols = await table.locator("thead th").count()
        assert cols >= 4, f"matrix has only {cols} columns"
        hint = pg.get_by_text("Заврти го телефонот")
        if width < 600:
            await expect(hint).to_be_visible()
        else:
            await expect(hint).to_be_hidden()
        await pg.get_by_role("button", name="Назад").first.click()

    await step(f"{w} activities: compare 2–5 of a kind → matrix", compare)

    async def sport_picker():
        await nav("План")
        await pg.get_by_role("button", name="Додај тренинг").click()
        dlg = pg.get_by_role("dialog")
        await expect(dlg).to_be_visible()
        more = dlg.get_by_role("button", name="Сите спортови")
        await expect(more).to_be_visible()
        before = await dlg.get_by_role("button").count()
        await more.click()
        assert await dlg.get_by_role("button").count() > before + 3, "all-sports list did not expand"
        await pg.keyboard.press("Escape")
        await nav("Активности")

    await step(f"{w} plan: add-workout sport picker expands to all sports", sport_picker)

    async def activity_back():
        await lines.nth(1).click()
        await expect(pg.get_by_role("tablist", name="Делови од активноста")).to_be_visible()
        for tab in ("Детали", "Оценка", "Преглед"):
            await pg.get_by_role("tab", name=tab).click()
            await expect(pg.get_by_role("tab", name=tab)).to_have_attribute("aria-selected", "true")
        await pg.get_by_role("button", name="Назад").first.click()
        await expect(pg.get_by_role("heading", level=1)).to_have_text("Активности")

    await step(f"{w} activity: tabs work, Back returns to the list", activity_back)

    # --- Profile: zones with English names, i-help ------------------------
    async def week_explorer():
        await pg.get_by_role("link", name="Напредок").last.click()
        await pg.get_by_role("button", name="Неделно растојание", exact=False).first.click()
        region = pg.get_by_role("region", name="Неделно растојание (km)")
        bars = region.get_by_role("group", name="Пет недели").get_by_role("button")
        await expect(bars).to_have_count(5)
        await expect(bars.last).to_have_attribute("aria-pressed", "true")
        details = region.get_by_role("region", name=re.compile("^Недела "))
        await expect(details).to_be_visible()
        # Early in the week the current week can be empty: open a full one for the links below.
        if not await details.get_by_role("link").count():
            await bars.nth(3).click()
        await expect(details.get_by_role("link").first).to_be_visible()
        # Keyboard: a calendar week, then the first bar.
        weeks = region.locator(".wx-week-hit:not(:disabled)")
        await weeks.nth(1).focus()
        await pg.keyboard.press("Enter")
        await expect(weeks.nth(1)).to_have_attribute("aria-pressed", "true")
        await bars.first.focus()
        await pg.keyboard.press("Enter")
        await expect(bars.first).to_have_attribute("aria-pressed", "true")
        if not await details.get_by_role("link").count():
            await bars.nth(1).click()
        # The open week's activity opens its details.
        await details.get_by_role("link").first.click()
        await expect(pg.get_by_role("tablist", name="Делови од активноста")).to_be_visible()
        await pg.get_by_role("button", name="Назад").first.click()
        await pg.add_script_tag(path=os.environ.get("AXE_JS", "/tmp/axe/node_modules/axe-core/axe.min.js"))
        bad = await pg.evaluate("""async () => (await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v => v.id)""")
        assert not bad, f"axe: {bad}"
        assert not await pg.evaluate("document.documentElement.scrollWidth > innerWidth"), "overflow"

    await step(f"{w} progress: week explorer — calendar, bars, week's activities, keyboard, axe", week_explorer)

    async def zones():
        await pg.get_by_role("link", name="Профил").last.click()
        row = pg.locator(".segment-headrow", has_text="HR зони")
        if await row.count():
            t = row.locator(".segment-toggle")
            if await t.get_attribute("aria-expanded") != "true":
                await t.click()
        region = pg.get_by_role("region", name="HR зони")
        await expect(region).to_contain_text("Z2")
        body = await region.inner_text()
        for bad in ("уд/мин", " мин ", " км"):
            assert bad not in body, f"Cyrillic unit '{bad}' on profile"
        assert "bpm" in body, "zones not shown in bpm"
        for name in ("Recovery", "Aerobic base", "Tempo", "Threshold", "VO2max"):
            assert name in body, f"zone name '{name}' not in English"

    await step(f"{w} profile: zones in bpm, no Cyrillic units", zones)

    async def lang_switch():
        await pg.evaluate("localStorage.setItem('activen.locale','en')")
        await pg.goto(BASE)
        await pg.wait_for_timeout(1200)
        body = await pg.locator("body").inner_text()
        await pg.evaluate("localStorage.removeItem('activen.locale')")
        assert "Hello" in body or "Today" in body or "Readiness" in body, "English UI not shown"

    await step(f"{w} i18n: English UI loads", lang_switch)

    await step(f"{w} athlete: no console/page errors", lambda: _no(errors))
    await ctx.close()


async def _no(errors):
    assert not errors, f"{len(errors)} errors: {errors[:3]}"


async def coach_and_admin(b, width):
    w = f"{width}"
    pg = await b.new_page(viewport={"width": width, "height": 900}, locale="mk-MK")
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
    await pg.goto(BASE)
    await pg.get_by_role("button", name="Пробај како тренер").click()
    await pg.wait_for_timeout(1200)

    async def no_admin_in_app():
        body = await pg.locator("body").inner_text()
        assert "админ" not in body.lower() and "admin" not in body.lower(), "admin entry visible in the app"

    await step(f"{w} app: no admin sign-in or link", no_admin_in_app)

    async def coach_athlete():
        link = pg.locator("main a[href*='/coach/athletes/']").first
        await link.click()
        await expect(pg.get_by_role("heading", level=1)).to_have_text("Влатко Петревски")

    await step(f"{w} coach: open an athlete", coach_athlete)

    async def admin():
        await pg.evaluate("sessionStorage.clear()")
        await pg.goto(ADMIN_BASE)
        await pg.get_by_role("button", name="Најави се со passkey").click()
        for tab in ("Корисници", "Региони", "Тренери", "Активности и извори"):
            await pg.get_by_role("tab", name=tab).click()
            assert await pg.get_by_role("tab", name=tab).get_attribute("aria-selected") == "true"

    await step(f"{w} admin: separate instance, passkey sign-in, all tabs", admin)

    async def heat_contrast():
        # Every heat step's text reaches 4.5:1, in light and in dark (all five steps, not only
        # the ones today's data happens to use).
        await pg.get_by_role("tab", name="Корисници").click()
        await pg.locator(".cohort-table").wait_for()
        for theme in ("light", "dark"):
            await pg.emulate_media(color_scheme=theme)
            worst = await pg.evaluate("""() => {
              const lum = c => { const [r,g,b] = c.match(/\\d+/g).slice(0,3).map(v => { v/=255; return v <= 0.03928 ? v/12.92 : ((v+0.055)/1.055)**2.4; }); return 0.2126*r + 0.7152*g + 0.0722*b; };
              const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
              const td = document.createElement('td'); const table = document.querySelector('.cohort-table');
              table.querySelector('tbody tr').appendChild(td); td.textContent = '50%';
              let min = 99;
              for (let n = 1; n <= 5; n++) { td.className = 'heat-' + n; const cs = getComputedStyle(td); min = Math.min(min, ratio(cs.color, cs.backgroundColor)); }
              td.remove(); return min;
            }""")
            assert worst >= 4.5, f"{theme}: weakest heat-cell contrast {worst:.2f}"
        await pg.emulate_media(color_scheme="light")

    await step(f"{w} admin: heat-cell text contrast ≥ 4.5 in light and dark", heat_contrast)
    await step(f"{w} coach/admin: no console/page errors", lambda: _no(errors))
    await pg.close()


async def sign_in_page(b, width):
    """The sign-in page (design approved 29.11.2026): tabs, password rules, coach mode, forgot."""
    w = f"{width}"
    pg = await b.new_page(viewport={"width": width, "height": 900}, locale="mk-MK")
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
    await pg.goto(BASE)
    await pg.get_by_role("heading", name="Добредојде").wait_for()

    async def layout():
        wide = width >= 900
        pill = pg.locator(".coach-pill")
        entry = pg.locator(".coach-entry")
        assert await pill.is_visible() == wide, "coach pill visibility"
        assert await entry.is_visible() == (not wide), "coach entry visibility"
        assert await pg.locator(".auth-side").is_visible() == wide, "side panel visibility"
        # One coach entry is reachable for screen readers at any width.
        n = await pg.get_by_role("link", name="Тренер си?", exact=True).count() + await pg.get_by_role(
            "link", name="Тренер си? Влез за тренери", exact=True
        ).count()
        assert n == 1, f"{n} coach entries exposed"
        assert not await pg.get_by_role("button", name="Продолжи со Apple").count(), "Apple shown"

    await step(f"{w} sign-in: layout, one coach entry, Apple hidden", layout)

    async def password_toggle():
        pw = pg.get_by_role("textbox", name="Лозинка")
        await pw.fill("tajna")
        assert await pw.get_attribute("type") == "password"
        await pg.get_by_role("button", name="Прикажи ја лозинката").click()
        assert await pw.get_attribute("type") == "text"
        await pg.get_by_role("button", name="Скриј ја лозинката").click()
        assert await pw.get_attribute("type") == "password"
        assert await pw.get_attribute("autocomplete") == "current-password"

    await step(f"{w} sign-in: show/hide password", password_toggle)

    async def register():
        tab = pg.get_by_role("tab", name="Нова сметка")
        await pg.get_by_role("tab", name="Најава").focus()
        await tab.click()
        assert await tab.get_attribute("aria-selected") == "true"
        await pg.get_by_role("textbox", name="Е-пошта").fill("ana@example.com")
        pw = pg.get_by_role("textbox", name="Лозинка")
        assert await pw.get_attribute("autocomplete") == "new-password"
        await pw.fill("lozinka1")
        await expect(pg.get_by_text("Уште 2 знаци")).to_be_visible()
        await pg.get_by_role("button", name="Отвори сметка").click()
        assert await pw.evaluate("el => document.activeElement === el"), "focus not on password"
        await pw.fill("planinski trk vo maj")
        await expect(pg.get_by_text("Добра лозинка")).to_be_visible()
        await pg.get_by_role("button", name="Отвори сметка").click()
        await expect(pg.get_by_role("status")).to_contain_text("ana@example.com")

    await step(f"{w} sign-in: create account, live rules, confirmation note", register)

    async def coach_mode():
        await pg.locator(".coach-pill:visible, .coach-entry:visible").first.click()
        await expect(pg.get_by_role("heading", name="Најава за тренери")).to_be_visible()
        await pg.get_by_role("button", name="Продолжи со Google").click()
        await expect(pg.get_by_role("heading", level=1)).to_contain_text("Спортисти")
        await pg.get_by_role("button", name=r"Одјави се").last.click() if await pg.get_by_role(
            "button", name="Одјави се"
        ).count() else None

    await step(f"{w} sign-in: coach mode opens the coach panel", coach_mode)

    async def forgot():
        await pg.evaluate("sessionStorage.clear(); localStorage.removeItem('activen.demo')")
        await pg.goto(BASE)
        await pg.get_by_role("heading", name="Добредојде").wait_for()
        await pg.get_by_role("textbox", name="Е-пошта").fill("vlatko@example.com")
        await pg.get_by_role("link", name="Заборавена лозинка").click()
        await expect(pg.get_by_role("heading", name="Заборавена лозинка")).to_be_visible()
        await expect(pg.get_by_role("textbox", name="Е-пошта")).to_have_value("vlatko@example.com")
        await pg.get_by_role("button", name="Прати линк").click()
        await expect(pg.get_by_role("status")).to_contain_text("Ако постои сметка")
        await pg.get_by_role("link", name="Назад кон најава").click()
        await expect(pg.get_by_role("heading", name="Добредојде")).to_be_visible()

    await step(f"{w} sign-in: forgot password", forgot)
    await step(f"{w} sign-in: no console/page errors", lambda: _no(errors))
    await pg.close()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        for width in (390, 1280):
            await sign_in_page(b, width)
            await athlete(b, width)
            await coach_and_admin(b, width)
        await b.close()
    json.dump(results, open(os.environ.get("OUT", "flows-report.json"), "w"), ensure_ascii=False, indent=1)
    failed = [r for r in results if not r["ok"]]
    for r in results:
        print(("PASS " if r["ok"] else "FAIL ") + r["check"] + ("" if r["ok"] else "  — " + r["error"]))
    print(f"\n{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)


asyncio.run(main())
