"""Opens every screen of screens.html (and admin-screens.html) the way a tester does.

For each entry: the page opens without errors, the asked-for section is open / tab selected,
there is a heading, axe finds nothing, nothing overflows sideways. Desktop and phone width;
a second pass in the dark and "Sun" themes. Needs the demo previews:
  npx vite preview --mode demo --port 4173
  npx vite preview --mode admin-demo --outDir dist-admin --port 4174
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

AXE = os.environ.get("AXE_JS", "/tmp/axe/node_modules/axe-core/axe.min.js")
NOISE = ("open-meteo", "ERR_TUNNEL", "net::ERR")

async def entries(pg, base, page):
    await pg.goto(f"{base}/{page}")
    await pg.wait_for_selector("li.screen")
    return await pg.evaluate("""() => [...document.querySelectorAll('li.screen')].map(li => ({
        name: li.querySelector('strong').textContent,
        href: li.querySelector('a.btn:not(.ghost)').getAttribute('href'),
        phone: li.querySelector('a.btn.ghost').getAttribute('href')}))""")

async def check(browser, base, e, width, theme=None):
    ctx = await browser.new_context(viewport={"width": width, "height": 900}, locale="mk-MK")
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda x: errors.append(str(x)))
    pg.on("console", lambda m: m.type == "error" and not any(n in m.text for n in NOISE) and errors.append(m.text))
    href = e["href"] + (f"&theme={theme}" if theme else "")
    await pg.goto(f"{base}/{href.lstrip('./')}")
    await pg.wait_for_timeout(2200)
    q = dict(x.split("=", 1) for x in href.split("?", 1)[1].split("&"))
    from urllib.parse import unquote_plus
    problems = []
    if not await pg.locator("h1").count():
        problems.append("no h1")
    if "open" in q:
        title = unquote_plus(q["open"]).split(",")[0]
        state = await pg.evaluate("""(t) => { const vis=(n)=>{const c=n.cloneNode(true); c.querySelectorAll('[aria-hidden=true]').forEach(x=>x.remove()); return c.textContent.replace(/\\s+/g,' ').trim().toLowerCase();}; const r=[...document.querySelectorAll('.segment-headrow')].find(r=>vis(r).startsWith(t.toLowerCase())); if (r) return r.querySelector('.segment-toggle')?.getAttribute('aria-expanded'); const tab=[...document.querySelectorAll('[role=tab]')].find(x=>x.textContent.trim().toLowerCase()===t.toLowerCase()); return tab ? tab.getAttribute('aria-selected') : 'missing'; }""", title)
        # On a phone some lists are cards with nothing to expand (the coach board): not a failure.
        cards = width < 600 and not await pg.locator(".segment-headrow").count()
        if state != "true" and not (state == "missing" and cards):
            problems.append(f"section '{title}' {state}")
    if "tab" in q:
        t = unquote_plus(q["tab"])
        sel = await pg.evaluate("(t) => [...document.querySelectorAll('[role=tab]')].find(x=>x.textContent.trim()===t)?.getAttribute('aria-selected') ?? 'missing'", t)
        if sel != "true": problems.append(f"tab '{t}' {sel}")
    if theme:
        cur = await pg.evaluate("document.documentElement.dataset.theme")
        if cur != theme: problems.append(f"theme {cur}")
    await pg.add_script_tag(path=AXE)
    axe = await pg.evaluate("async () => (await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id+':'+v.nodes.length)")
    if axe: problems.append("axe " + ",".join(axe))
    over = await pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    if over > 1: problems.append(f"overflow {over}px")
    if errors: problems.append("errors " + "; ".join(errors[:2])[:200])
    await ctx.close()
    return problems

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page()
        todo = [("http://localhost:4173", e) for e in await entries(pg, "http://localhost:4173", "screens.html")]
        todo += [("http://localhost:4174", e) for e in await entries(pg, "http://localhost:4174", "admin-screens.html")]
        # The phone links open phone.html with the same screen.
        ph = todo[0][1]["phone"]
        await pg.goto(f"http://localhost:4173/{ph.lstrip('./')}")
        src = await pg.locator("iframe").first.get_attribute("src")
        assert src.startswith("./index.html?as="), f"phone frame src {src}"
        await pg.close()
        failed, n = [], 0
        for base, e in todo:
            for width, theme in ((1280, None), (390, None)):
                n += 1
                pr = await check(b, base, e, width, theme)
                if pr: failed.append((e["name"], width, theme, pr))
        # Themes: every screen once more in dark and sun (desktop).
        for theme in ("dark", "sun"):
            for base, e in todo:
                n += 1
                pr = await check(b, base, e, 1280, theme)
                if pr: failed.append((e["name"], 1280, theme, pr))
        await b.close()
        print(f"{n - len(failed)}/{n} screen checks passed ({len(todo)} screens × desktop, phone, dark, sun)")
        for f in failed: print("FAIL", json.dumps(f, ensure_ascii=False))
        sys.exit(1 if failed else 0)

asyncio.run(main())
