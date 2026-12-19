"""Optional end-to-end smoke test (Playwright + Chrome). Usage: python3 test/e2e.py http://localhost:3000"""
import sys, tempfile, os, time
from playwright.sync_api import sync_playwright, expect

TITLE = f"Q1 Launch Plan {int(time.time())}"
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
SHOTS = os.path.join(os.path.dirname(__file__), "..", "screenshots")

def login(page, name):
    page.goto(BASE)
    page.evaluate("localStorage.clear()")
    page.goto(BASE)
    page.get_by_role("button", name=name).click()
    expect(page.get_by_test_id("current-user")).to_contain_text(name)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1200, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    login(page, "Alice Johnson")
    page.screenshot(path=f"{SHOTS}/1-login-then-list.png")

    # create + rename + format
    page.get_by_role("button", name="+ New document").click()
    title = page.get_by_label("Document title")
    title.fill(TITLE); title.press("Enter")
    ed = page.locator(".ProseMirror")
    ed.click()
    page.get_by_label("Text style").select_option("h1")
    page.keyboard.type("Launch Plan\n")
    page.get_by_label("Text style").select_option("p")
    page.get_by_role("button", name="Bold (Ctrl+B)").click()
    page.keyboard.type("Important")
    page.get_by_role("button", name="Bold (Ctrl+B)").click()
    page.keyboard.type(" and ")
    page.keyboard.press("Control+i"); page.keyboard.type("italic"); page.keyboard.press("Control+i")
    page.keyboard.type(" and ")
    page.keyboard.press("Control+u"); page.keyboard.type("underlined"); page.keyboard.press("Control+u")
    page.keyboard.press("Enter")
    page.get_by_role("button", name="Bulleted list").click()
    page.keyboard.type("first\nsecond\n\n")
    page.get_by_role("button", name="Numbered list").click()
    page.keyboard.type("step one\nstep two")
    expect(page.get_by_test_id("save-status")).to_have_text("All changes saved", timeout=5000)

    # reload -> persisted with formatting
    page.reload()
    expect(page.get_by_label("Document title")).to_have_value(TITLE)
    expect(page.locator(".ProseMirror h1")).to_have_text("Launch Plan")
    expect(page.locator(".ProseMirror strong")).to_have_text("Important")
    expect(page.locator(".ProseMirror em")).to_have_text("italic")
    expect(page.locator(".ProseMirror u")).to_have_text("underlined")
    expect(page.locator(".ProseMirror ul li")).to_have_count(2)
    expect(page.locator(".ProseMirror ol li")).to_have_count(2)
    page.screenshot(path=f"{SHOTS}/2-editor-formatted.png")

    # import markdown
    page.get_by_role("link", name="← All documents").click()
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "meeting-notes.md")
        open(f, "w").write("# Meeting notes\n\n- decide **scope**\n- assign owners\n")
        page.get_by_test_id("import-input").set_input_files(f)
        expect(page.locator(".ProseMirror h1")).to_have_text("Meeting notes")
        bad = os.path.join(d, "x.pdf"); open(bad, "wb").write(b"%PDF")
    page.get_by_role("link", name="← All documents").click()
    with tempfile.TemporaryDirectory() as d:
        bad = os.path.join(d, "x.pdf"); open(bad, "wb").write(b"%PDF")
        page.get_by_test_id("import-input").set_input_files(bad)
        expect(page.get_by_role("alert")).to_contain_text("Unsupported file type")
    page.screenshot(path=f"{SHOTS}/3-list-import-error.png")

    # share Q1 Launch Plan with Bob as viewer
    page.get_by_role("link", name=TITLE).click()
    page.get_by_role("button", name="Share", exact=True).click()
    page.get_by_label("Email").fill("bob@ajaia.test")
    page.get_by_label("Permission", exact=True).select_option("viewer")
    page.get_by_role("dialog").get_by_role("button", name="Share", exact=True).click()
    expect(page.get_by_role("dialog")).to_contain_text("Bob Martinez")
    page.screenshot(path=f"{SHOTS}/4-share-dialog.png")

    # Bob sees it under "Shared with me", view-only
    login(page, "Bob Martinez")
    expect(page.locator("li", has_text=TITLE).get_by_text("Shared by Alice Johnson · view only")).to_be_visible()
    page.screenshot(path=f"{SHOTS}/5-bob-shared-list.png")
    page.get_by_role("link", name=TITLE).click()
    expect(page.get_by_text("You have view-only access")).to_be_visible()
    assert page.locator(".ProseMirror").get_attribute("contenteditable") == "false"
    expect(page.get_by_role("toolbar")).to_have_count(0)
    page.screenshot(path=f"{SHOTS}/6-bob-view-only.png")

    # Carol sees nothing
    login(page, "Carol Nguyen")
    expect(page.get_by_text("Nothing has been shared with you yet.")).to_be_visible()

    assert not errors, errors
    print("E2E OK")
    b.close()
