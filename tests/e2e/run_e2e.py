"""End-to-end walk-through against the mock backend. Saves screenshots to tests/e2e/shots/."""
import json, os, re, sys, urllib.request
from playwright.sync_api import sync_playwright, expect

APP = "http://127.0.0.1:3100"
MOCK = "http://127.0.0.1:54321"
SHOTS = os.path.join(os.path.dirname(__file__), "shots")
os.makedirs(SHOTS, exist_ok=True)
EMAIL, PW, PW2 = "me@example.com", "a long secret password", "another long password"
SECRET_LINE = "Tonight I finally called Dad about the house"

def mock(path): return json.loads(urllib.request.urlopen(MOCK + path).read())
def shot(page, name): page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=False)

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1280, "height": 860})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))

    # 1. sign up
    page.goto(APP)
    page.get_by_role("button", name="Create account").click()
    page.get_by_label("Email").fill(EMAIL)
    page.get_by_label("Password", exact=True).fill(PW)
    page.get_by_label("Confirm password").fill(PW)
    shot(page, "01-signup")
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_text("Save your recovery key")).to_be_visible(timeout=20000)
    key = page.locator(".keygrid").get_attribute("aria-label").replace("Recovery key ", "")
    assert re.match(r"^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}$", key), key
    shot(page, "02-recovery")
    expect(page.get_by_role("button", name="Start writing")).to_be_disabled()
    page.get_by_label("I've saved my recovery key somewhere safe").check()
    page.get_by_role("button", name="Start writing").click()

    # 2. write, autosave, check only ciphertext reached the server
    box = page.get_by_label(re.compile("Entry for"))
    expect(box).to_be_focused(timeout=15000)
    assert box.get_attribute("placeholder").endswith("?"), "tonight's prompt should fill the empty box"
    box.type(SECRET_LINE + ". It went better than I thought.", delay=5)
    page.wait_for_timeout(2500)
    expect(page.get_by_text(re.compile("Autosaved · Encrypted"))).to_be_visible()
    shot(page, "03-writing-faded")
    tables = mock("/__tables")
    assert len(tables["entries"]) == 1, tables["entries"]
    blob = json.dumps(mock("/__log"))
    assert SECRET_LINE not in blob, "plaintext reached the server!"
    assert PW not in blob, "raw password reached the server!"
    assert key.replace("-", "") not in blob.replace("-", ""), "recovery key reached the server!"

    # 3. scroll up brings the chrome back; prompt sticks
    page.mouse.wheel(0, -300)
    page.wait_for_timeout(900)
    page.get_by_role("button", name="Prompt").click()
    expect(page.locator(".prompt")).to_be_visible()
    shot(page, "04-writing-prompt")

    # 4. reload: device stays unlocked, text decrypts
    page.reload()
    expect(page.get_by_label(re.compile("Entry for"))).to_have_value(re.compile("finally called Dad"), timeout=15000)

    # 5. previous days via the arrow
    for i, t in enumerate(["Long run with Sam this morning. Nine slow miles.", "Couldn't sleep, kept replaying the meeting at work. Read Seneca on the present moment before bed."]):
        page.get_by_role("button", name="Previous day").click()
        b = page.get_by_label(re.compile("Entry for"))
        b.click(); b.type(t, delay=2)
        page.wait_for_timeout(1800)
    assert len(mock("/__tables")["entries"]) == 3

    # 6. calendar + reader
    page.get_by_role("button", name="Open menu").click()
    shot(page, "05-menu")
    page.get_by_role("button", name="calendar").click()
    expect(page.get_by_text(re.compile("3 of \\d+ days written"))).to_be_visible()
    shot(page, "06-calendar")
    page.get_by_role("button", name=re.compile(", today")).click()
    expect(page.get_by_role("dialog")).to_contain_text("finally called Dad")
    page.get_by_role("button", name=re.compile("‹ ")).click()
    expect(page.get_by_role("dialog")).to_contain_text("Long run with Sam")
    shot(page, "07-reader")
    page.get_by_role("dialog").get_by_role("button", name="Close entry").click()

    # 7. search
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="search").click()
    page.get_by_label("Search your entries").fill("meeting")
    expect(page.get_by_text("1 result")).to_be_visible()
    shot(page, "08-search")

    # 7b. ask your journal
    page.get_by_role("button", name="Ask", exact=True).first.click()
    page.get_by_label("Ask your journal").fill("Are there connections between Seneca, Vonnegut and my creative work?")
    page.locator("form").get_by_role("button", name="Ask").click()
    expect(page.get_by_text("Seneca and making things")).to_be_visible(timeout=20000)
    expect(page.get_by_text("invented line")).to_have_count(0)
    expect(page.get_by_text("Read all 3 entries.", exact=False)).to_be_visible()
    page.get_by_role("button", name="Save to explorations").click()
    expect(page.get_by_role("button", name="Saved")).to_be_visible()
    assert len(mock("/__tables")["explorations"]) == 1
    assert "Seneca and making things" not in json.dumps(mock("/__tables")["explorations"]), "exploration stored in plaintext!"
    shot(page, "08b-ask")

    # 8. themes (mock model) — the invented quote must be filtered out
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="themes").click()
    expect(page.get_by_role("heading", name="Settling in")).to_be_visible(timeout=20000)
    expect(page.get_by_role("heading", name="What shifted")).to_be_visible()
    expect(page.get_by_text("Sam (1)")).to_be_visible()  # counted on the server, invented name dropped
    expect(page.get_by_text("Nobody Real")).to_have_count(0)
    expect(page.get_by_text("a line that was never written")).to_have_count(0)
    assert len(mock("/__tables")["summaries"]) == 1
    assert "Settling in" not in json.dumps(mock("/__tables")["summaries"]), "summary stored in plaintext!"
    shot(page, "09-themes")

    # 9. settings: night mode, then change password
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="Settings").click()
    page.get_by_role("group", name="Night mode").get_by_role("button", name="on").click()
    expect(page.locator("html.night")).to_have_count(1)
    shot(page, "10-settings-night")
    page.get_by_role("group", name="Night mode").get_by_role("button", name="auto").click()
    expect(page.locator("html.night")).to_have_count(0)
    page.emulate_media(color_scheme="dark")
    expect(page.locator("html.night")).to_have_count(1)
    page.emulate_media(color_scheme="light")
    expect(page.locator("html.night")).to_have_count(0)
    # AI off: Ask must not call the server
    page.get_by_role("switch", name="AI features").click()
    calls_before = sum(1 for x in mock("/__log") if "<question>" in x)
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="search").click()
    page.get_by_role("button", name="Ask", exact=True).first.click()
    expect(page.get_by_text("AI features are off")).to_be_visible()
    assert sum(1 for x in mock("/__log") if "<question>" in x) == calls_before
    page.get_by_role("button", name="Open settings").click()
    page.get_by_role("switch", name="AI features").click()
    page.get_by_role("button", name="Change").click()
    page.get_by_label("Current password").fill(PW)
    page.get_by_label("New password", exact=True).fill(PW2)
    page.get_by_label("Confirm new password").fill(PW2)
    page.get_by_role("button", name="Save new password").click()
    expect(page.get_by_text("Password changed.")).to_be_visible(timeout=20000)

    # 10. lock, wrong password, right (new) password
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="Lock now").click()
    expect(page.get_by_text("Unlock your journal")).to_be_visible()
    page.get_by_label("Password").fill(PW)
    page.get_by_role("button", name="Unlock").click()
    expect(page.locator(".error")).to_contain_text("unlock this journal", timeout=20000)
    shot(page, "11-unlock-wrong")
    page.get_by_label("Password").fill(PW2)
    page.get_by_role("button", name="Unlock").click()
    expect(page.get_by_label(re.compile("Entry for"))).to_have_value(re.compile("finally called Dad"), timeout=20000)

    # 10b. put the entry away with the arrow; it stays closed after a reload
    page.get_by_role("button", name="Finish and put away this entry").click()
    expect(page.get_by_text("Tonight’s entry is saved and encrypted.")).to_be_visible(timeout=5000)
    expect(page.get_by_label(re.compile("Entry for"))).to_have_count(0)
    shot(page, "13-kept")
    page.reload()
    expect(page.get_by_role("button", name="Open entry")).to_be_visible(timeout=15000)
    expect(page.get_by_text("finally called Dad")).to_have_count(0)
    page.get_by_role("button", name="Open entry").click()
    expect(page.get_by_label(re.compile("Entry for"))).to_have_value(re.compile("finally called Dad"))
    page.get_by_role("button", name="Previous day").click()
    expect(page.get_by_role("button", name="Open entry")).to_be_visible()  # past entries start closed too
    page.get_by_role("button", name="Next day").click()

    # 10c. putting away also wrote a gist + tomorrow's follow-up (encrypted)
    page.wait_for_timeout(1500)
    keys = [r["period_key"] for r in mock("/__tables")["summaries"]]
    assert any(k.startswith("gist:") for k in keys), keys
    assert any(k.startswith("followup:") for k in keys), keys
    assert "Mock gist" not in json.dumps(mock("/__tables")["summaries"]), "gist stored in plaintext!"
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="calendar").click()
    expect(page.locator('button.dotbtn[title*="Mock gist"]')).to_have_count(1)
    shot(page, "14-calendar-gist")

    # 10d. the quote in that entry landed in the quotes library; add and remove one by hand
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="quotes").click()
    expect(page.get_by_text("— Test Source")).to_be_visible(timeout=10000)
    expect(page.get_by_text("A quote that is not in the entry")).to_have_count(0)
    page.get_by_role("button", name="Add a quote").click()
    page.get_by_label("Quote", exact=True).fill("We suffer more often in imagination than in reality.")
    page.get_by_label("From (optional)").fill("Seneca")
    page.get_by_role("button", name="Save quote").click()
    expect(page.get_by_text("— Seneca")).to_be_visible()
    expect(page.get_by_text("2 quotes")).to_be_visible()
    assert "imagination than in reality" not in json.dumps(mock("/__tables")), "quote stored in plaintext!"
    shot(page, "15-quotes")
    page.get_by_role("button", name=re.compile("Remove quote: We suffer")).click()
    expect(page.get_by_text("— Seneca")).to_have_count(0)
    expect(page.get_by_text("1 quote", exact=True)).to_be_visible()
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="Today", exact=True).click()

    # 11. sign out and back in from a fresh browser
    page.get_by_role("button", name="Open menu").click()
    page.get_by_role("button", name="Settings").click()
    page.get_by_role("button", name="Sign out").click()
    expect(page.get_by_role("heading", name="Log in")).to_be_visible()
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844})
    m = ctx2.new_page()
    m.goto(APP)
    m.get_by_label("Email").fill(EMAIL)
    m.get_by_label("Password").fill(PW2)
    m.get_by_role("button", name="Unlock").click()
    expect(m.get_by_label(re.compile("Entry for"))).to_have_value(re.compile("finally called Dad"), timeout=20000)
    m.screenshot(path=os.path.join(SHOTS, "12-phone.png"))

    # 12. privacy page, then delete the account
    m.goto(APP + "/privacy")
    expect(m.get_by_text("What the site owner can see")).to_be_visible()
    m.goto(APP)
    m.get_by_role("button", name="Open menu").click()
    m.get_by_role("button", name="Settings").click()
    m.get_by_role("button", name="Delete", exact=True).click()
    m.get_by_label("Password").fill(PW2)
    m.get_by_label("Type DELETE to confirm").fill("delete")
    m.get_by_role("button", name="Delete everything").click()
    expect(m.get_by_role("heading", name="Create your account")).to_be_visible(timeout=20000)
    t = mock("/__tables")
    assert all(len(v) == 0 for v in t.values()), t
    browser.close()

real = [e for e in errors if "favicon" not in e and "Download the React DevTools" not in e]
print("console errors:", real if real else "none")
print("E2E PASSED")
