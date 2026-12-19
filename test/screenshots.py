"""Regenerates the full numbered screenshot set. Run against a FRESH server started with VERSION_INTERVAL_MS=0.
Usage: python3 test/screenshots.py http://localhost:3000"""
import sys, os, tempfile
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
OUT = os.path.join(os.path.dirname(__file__), "..", "screenshots")
os.makedirs(OUT, exist_ok=True)
n = [0]
def shot(page, name):
    n[0] += 1; page.screenshot(path=f"{OUT}/{n[0]:02d}-{name}.png")

def login(page, name):
    page.goto(BASE); page.evaluate("localStorage.clear()"); page.goto(BASE)
    if name: page.get_by_role("button", name=name).click(); expect(page.get_by_test_id("current-user")).to_contain_text(name)

def settle(page):
    page.wait_for_timeout(900); expect(page.get_by_test_id("save-status")).to_have_text("All changes saved", timeout=5000)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    page = b.new_context(viewport={"width": 1200, "height": 800}, accept_downloads=True).new_page()

    login(page, None); shot(page, "login-screen")
    login(page, "Alice Johnson"); expect(page.get_by_text("You haven't created any documents yet.")).to_be_visible(); shot(page, "empty-document-list")

    # create, rename, format
    page.get_by_role("button", name="+ New document").click()
    page.get_by_label("Document title").fill("Q1 Launch Plan"); page.get_by_label("Document title").press("Enter")
    ed = page.locator(".ProseMirror"); ed.click()
    shot(page, "new-document-blank-editor")
    page.get_by_label("Text style").select_option("h1"); page.keyboard.type("Q1 Launch Plan\n")
    page.get_by_label("Text style").select_option("h2"); page.keyboard.type("Goals\n")
    page.get_by_label("Text style").select_option("p")
    page.get_by_role("button", name="Bold (Ctrl+B)").click(); page.keyboard.type("Ship"); page.get_by_role("button", name="Bold (Ctrl+B)").click()
    page.keyboard.type(" the beta, "); page.keyboard.press("Control+i"); page.keyboard.type("learn fast"); page.keyboard.press("Control+i")
    page.keyboard.type(" and "); page.keyboard.press("Control+u"); page.keyboard.type("hit the date"); page.keyboard.press("Control+u")
    page.keyboard.press("Enter"); page.get_by_role("button", name="Bulleted list").click(); page.keyboard.type("Finish onboarding\nPublish docs\n\n")
    page.get_by_role("button", name="Numbered list").click(); page.keyboard.type("Kickoff\nBeta\nLaunch")
    shot(page, "editing-unsaved-changes-status")
    settle(page); shot(page, "formatted-document-autosaved")

    page.reload(); expect(page.locator(".ProseMirror h1")).to_have_text("Q1 Launch Plan"); shot(page, "after-refresh-formatting-persisted")
    expect(page.locator(".ProseMirror")).to_have_attribute("contenteditable", "true")
    page.locator(".ProseMirror").click(); page.keyboard.press("Control+End"); page.keyboard.press("Enter"); page.keyboard.type("Owner: Alice. Review on Friday."); settle(page)

    # import: md and docx
    page.get_by_role("link", name="← All documents").click()
    with tempfile.TemporaryDirectory() as d:
        md = os.path.join(d, "meeting-notes.md"); open(md, "w").write("# Meeting notes\n\n- decide **scope**\n- assign *owners*\n\n1. draft\n2. review\n")
        page.get_by_test_id("import-input").set_input_files(md)
        expect(page.locator(".ProseMirror h1")).to_have_text("Meeting notes"); shot(page, "imported-markdown-as-new-document")
        page.get_by_role("link", name="← All documents").click()
        try:
            import docx
            dx = os.path.join(d, "project-spec.docx"); doc = docx.Document(); doc.add_heading("Project spec", 1)
            para = doc.add_paragraph("Requirements are "); para.add_run("mandatory").bold = True
            doc.add_paragraph("Auth", style="List Bullet"); doc.add_paragraph("Sharing", style="List Bullet"); doc.save(dx)
            page.get_by_test_id("import-input").set_input_files(dx)
            expect(page.locator(".ProseMirror h1")).to_have_text("Project spec"); shot(page, "imported-docx-as-new-document")
            page.get_by_role("link", name="← All documents").click()
        except ImportError:
            print("python-docx missing: skipped docx screenshot")
        bad = os.path.join(d, "slides.pdf"); open(bad, "wb").write(b"%PDF")
        page.get_by_test_id("import-input").set_input_files(bad)
        expect(page.get_by_role("alert")).to_contain_text("Unsupported file type"); shot(page, "import-error-unsupported-type")
    page.get_by_role("button", name="dismiss").click()
    shot(page, "document-list-owned-by-you")

    # share
    page.get_by_role("link", name="Q1 Launch Plan").click()
    page.get_by_role("button", name="Share", exact=True).click()
    dlg = page.get_by_role("dialog", name="Share document"); shot(page, "share-dialog-empty")
    dlg.get_by_label("Email").fill("bob@ajaia.test"); dlg.get_by_label("Permission", exact=True).select_option("viewer"); dlg.get_by_role("button", name="Share", exact=True).click()
    dlg.get_by_label("Email").fill("nobody@ajaia.test"); dlg.get_by_role("button", name="Share", exact=True).click()
    expect(dlg.get_by_role("alert")).to_contain_text("No user with email"); shot(page, "share-dialog-viewer-added-and-error")
    dlg.get_by_label("Email").fill("")
    dlg.get_by_role("button", name="Done").click()

    # Bob: view only
    login(page, "Bob Martinez")
    expect(page.get_by_text("Nothing has been shared").first).to_be_hidden()
    shot(page, "bob-shared-with-me-view-only-badge")
    page.get_by_role("link", name="Q1 Launch Plan").click(); expect(page.get_by_text("You have view-only access")).to_be_visible()
    shot(page, "bob-view-only-editor-no-toolbar")

    # Carol: nothing
    login(page, "Carol Nguyen"); expect(page.get_by_text("Nothing has been shared with you yet.")).to_be_visible(); shot(page, "carol-no-access-empty-shared-list")

    # Alice upgrades Bob to editor; Bob edits
    login(page, "Alice Johnson"); page.get_by_role("link", name="Q1 Launch Plan").click()
    page.get_by_role("button", name="Share", exact=True).click()
    page.get_by_role("dialog").get_by_label("Permission for Bob Martinez").select_option("editor")
    expect(page.get_by_role("dialog").get_by_label("Permission for Bob Martinez")).to_have_value("editor")
    shot(page, "share-dialog-bob-upgraded-to-editor"); page.get_by_role("button", name="Done").click()
    login(page, "Bob Martinez"); expect(page.get_by_text("Shared by Alice Johnson · can edit")).to_be_visible(); shot(page, "bob-shared-with-me-can-edit-badge")
    page.get_by_role("link", name="Q1 Launch Plan").click(); expect(page.locator(".ProseMirror")).to_have_attribute("contenteditable", "true")
    page.locator(".ProseMirror").click(); page.keyboard.press("Control+End"); page.keyboard.type(" (edited by Bob)"); settle(page)
    shot(page, "bob-editing-shared-document")

    # history
    page.get_by_role("button", name="History").click(); dlg = page.get_by_role("dialog", name="Version history")
    dlg.locator(".version").first.click(); expect(dlg.locator(".preview")).not_to_be_empty(); shot(page, "version-history-preview-and-restore")
    dlg.get_by_role("button", name="Close").click()

    # export
    page.get_by_text("Export ▾").click(); shot(page, "export-menu-markdown-and-pdf")
    page.get_by_text("Export ▾").click()
    page.emulate_media(media="print"); shot(page, "pdf-print-view-clean-page"); page.emulate_media(media="screen")

    # owner view of document list with owned + shared
    login(page, "Alice Johnson"); shot(page, "alice-document-list-owned-documents")
    b.close()
    print("saved", n[0], "screenshots")
