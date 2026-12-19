"""Optional E2E for history + export. Run server with VERSION_INTERVAL_MS=0. Usage: python3 test/e2e-extras.py http://localhost:3000"""
import sys, os, time
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
SHOTS = os.path.join(os.path.dirname(__file__), "..", "screenshots")
TITLE = f"History demo {int(time.time())}"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    page = b.new_context(viewport={"width": 1200, "height": 800}, accept_downloads=True).new_page()
    errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE); page.get_by_role("button", name="Alice Johnson").click()
    page.get_by_role("button", name="+ New document").click()
    t = page.get_by_label("Document title"); t.fill(TITLE); t.press("Enter")
    ed = page.locator(".paper .ProseMirror"); ed.click()

    def save():
        page.wait_for_timeout(900)
        expect(page.get_by_test_id("save-status")).to_have_text("All changes saved", timeout=5000)

    page.keyboard.type("First draft"); save()
    page.keyboard.press("Control+a"); page.keyboard.type("Second draft"); save()
    page.keyboard.press("Control+a"); page.keyboard.type("Third draft"); save()

    # history: list, preview, restore
    page.get_by_role("button", name="History").click()
    dlg = page.get_by_role("dialog", name="Version history")
    expect(dlg.locator(".version")).to_have_count(2)
    dlg.locator(".version").last.click()
    expect(dlg.locator(".preview")).to_contain_text("First draft")
    page.screenshot(path=f"{SHOTS}/7-version-history.png")
    page.once("dialog", lambda d: d.accept())
    dlg.get_by_role("button", name="Restore this version").click()
    expect(page.locator(".paper .ProseMirror")).to_have_text("First draft")
    page.reload()
    expect(page.locator(".paper .ProseMirror")).to_have_text("First draft")  # restore persisted

    # export markdown
    expect(page.locator(".paper .ProseMirror")).to_have_attribute("contenteditable", "true")
    page.locator(".paper .ProseMirror").click(); page.keyboard.press("Control+End")
    page.keyboard.press("Enter"); page.get_by_label("Text style").select_option("h2"); page.keyboard.type("Heading")
    page.keyboard.press("Enter"); page.get_by_role("button", name="Bulleted list").click(); page.keyboard.type("alpha\nbeta")
    save()
    page.get_by_text("Export ▾").click()
    with page.expect_download() as dl:
        page.get_by_role("button", name="Markdown (.md)").click()
    path = dl.value.path(); text = open(path, encoding="utf-8").read()
    assert dl.value.suggested_filename == f"{TITLE}.md", dl.value.suggested_filename
    assert f"# {TITLE}" in text and "## Heading" in text and "- alpha" in text, text
    page.get_by_text("Export ▾").click()
    page.screenshot(path=f"{SHOTS}/8-export-menu.png")

    # print stylesheet hides chrome, shows title + content (what "Save as PDF" captures)
    page.emulate_media(media="print")
    expect(page.locator(".topbar")).to_be_hidden(); expect(page.locator(".toolbar")).to_be_hidden()
    expect(page.locator(".print-title")).to_have_text(TITLE)
    pdf = page.pdf(); assert pdf[:4] == b"%PDF" and len(pdf) > 1000

    assert not errors, errors
    print("E2E EXTRAS OK"); b.close()
