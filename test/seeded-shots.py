"""Screenshots of the seeded demo data (server started WITHOUT SEED_DEMO=0, fresh DB)."""
import sys, os
from playwright.sync_api import sync_playwright, expect
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
OUT = os.path.join(os.path.dirname(__file__), "..", "screenshots")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    page = b.new_context(viewport={"width": 1200, "height": 800}).new_page()
    def login(name):
        page.goto(BASE); page.evaluate("localStorage.clear()"); page.goto(BASE); page.get_by_role("button", name=name).click()
        expect(page.get_by_test_id("current-user")).to_contain_text(name)
    login("Alice Johnson")
    expect(page.locator(".doc-row")).to_have_count(4)
    page.screenshot(path=f"{OUT}/23-demo-data-alice-owned-and-shared.png")
    page.get_by_role("link", name="Q1 Launch Plan").click(); expect(page.locator(".ProseMirror h1")).to_have_text("Q1 Launch Plan")
    page.get_by_role("button", name="History").click(); expect(page.locator(".version")).to_have_count(2)
    page.get_by_role("button", name="Close").click()
    login("Bob Martinez"); expect(page.locator(".doc-row")).to_have_count(3)
    page.screenshot(path=f"{OUT}/24-demo-data-bob-owned-and-shared.png")
    login("Carol Nguyen"); expect(page.locator(".doc-row")).to_have_count(1)
    page.screenshot(path=f"{OUT}/25-demo-data-carol-view-only-share.png")
    b.close(); print("SEEDED OK")
