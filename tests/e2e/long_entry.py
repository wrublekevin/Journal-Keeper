"""Types a long entry and checks the page never jumps back up while typing."""
import re, sys
from playwright.sync_api import sync_playwright, expect
APP = "http://127.0.0.1:3100"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for vw, vh in [(1280, 800), (390, 844)]:
        pg = b.new_page(viewport={"width": vw, "height": vh})
        pg.goto(APP)
        pg.get_by_role("button", name="Create account").click()
        email = f"long{vw}@example.com"
        pg.get_by_label("Email").fill(email)
        pg.get_by_label("Password", exact=True).fill("a long secret password")
        pg.get_by_label("Confirm password").fill("a long secret password")
        pg.get_by_role("button", name="Create account").click()
        pg.get_by_label("I've saved my recovery key somewhere safe").check(timeout=20000)
        pg.get_by_role("button", name="Start writing").click()
        box = pg.get_by_label(re.compile("Entry for"))
        expect(box).to_be_focused(timeout=15000)
        pg.evaluate("""() => { window.__drops = 0; let last = window.scrollY;
          addEventListener('scroll', () => { if (window.scrollY < last - 2) window.__drops++; last = window.scrollY; }, {passive: true}); }""")
        ys, drops, hidden = [], 0, 0
        for i in range(45):
            box.press_sequentially(f"Line {i} of a long entry that keeps going past the first page. ", delay=0)
            box.press("Enter")
            pg.wait_for_timeout(30)
            y = pg.evaluate("window.scrollY")
            if ys and y < ys[-1] - 2: drops += 1
            ys.append(y)
            # the caret line (end of the box) must stay above the bottom bar
            bottom = pg.evaluate("document.getElementById('entry').getBoundingClientRect().bottom")
            if i > 20 and bottom > vh - 60: hidden += 1
        flicker = pg.evaluate("window.__drops")
        print(f"{vw}x{vh}: final scrollY={ys[-1]}, jumps up={drops}, mid-keystroke jumps={flicker}, caret hidden={hidden}")
        pg.screenshot(path=f"/tmp/long-{vw}.png")
        pg.close()
    b.close()
