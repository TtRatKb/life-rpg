"""Navigation/Today browser regression, using the existing app and Life Hub."""
import functools
import os
import http.server
from pathlib import Path
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
html = re.sub(r"<script\b[^>]*>.*?</script>", "", (ROOT / "index.html").read_text(), flags=re.S)
html = re.sub(r"<link\b[^>]*>", "", html)
HTML = html.replace("</body>", """
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/life-hub-v314dk.css">
<link rel="stylesheet" href="/dashboard-v2.css"><link rel="stylesheet" href="/ui-chrome.css">
<link rel="stylesheet" href="/refocus-navigation.css">
<style>#mobileCloudGate,.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>
<script src="/data/quests.js"></script><script src="/pako.min.js"></script><script src="/app.js"></script>
<script src="/life-hub-v314dk.js"></script>
<script>
window.refocusCalls=[];
window.LifeRPGSoundGarden={open:()=>refocusCalls.push('song')};
window.LifeRPGNonogram={open:()=>refocusCalls.push('nonogram')};
document.getElementById('heroDailyBriefingButton').addEventListener('click',()=>refocusCalls.push('checkin'));
</script><script src="/refocus-navigation.js"></script></body>""")

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == "/":
            body = HTML.encode()
            self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(body)
            return
        super().do_GET()

class RefocusNavigationTest(unittest.TestCase):
    def test_routes_actions_and_persisted_favorites(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1",0), functools.partial(Handler,directory=ROOT))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        origin = f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
            p = browser.new_page(viewport={"width":1280,"height":850})
            errors = []; p.on("pageerror",lambda e: errors.append(str(e)))
            p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) or r.request.url.startswith("about:") else r.abort())
            p.goto(origin)
            p.wait_for_function("window.LifeRPGRefocusNavigation")
            nav = p.locator(".p2a-nav-button")
            self.assertEqual(nav.count(),8)
            self.assertFalse(p.locator(".nav-button[data-view=meals]").is_visible())
            self.assertTrue(p.locator(".dashboard-habits-preview").is_visible())
            self.assertTrue(p.locator("#dailyPicksPanel").is_visible())
            self.assertTrue(p.locator(".dashboard-player-card-v3").is_visible())
            self.assertEqual(p.locator("#greeting").count(),1)
            # Navigation never touches existing state; use a synthetic sentinel.
            p.evaluate("""() => {LifeRPGApp.getState().refocusRegression={existingId:'keep-me',unlocks:['one','two']};LifeRPGApp.saveState();}""")
            p.get_by_role("button",name="Continue your story",exact=False).click()
            self.assertTrue(p.locator("#view-story").is_visible())
            p.locator(".p2a-subnav").get_by_role("button",name="People",exact=True).click()
            self.assertTrue(p.locator("#view-people").is_visible())
            nav.filter(has_text="Today").click()
            p.get_by_role("button",name="Daily Check-in Take a moment",exact=False).click()
            p.get_by_role("button",name="Discover a Song",exact=False).click()
            p.get_by_role("button",name="Nonogram A small puzzle",exact=False).click()
            self.assertEqual(p.evaluate("refocusCalls"),["checkin","song","nonogram"])
            self.assertTrue(p.locator("#dailyPicksPanel").is_visible())
            p.get_by_role("button",name="Quick Log",exact=False).first.click()
            self.assertTrue(p.locator("#view-quick").is_visible())
            nav.filter(has_text="Today").click()
            p.get_by_role("button",name="Focus",exact=False).first.click()
            self.assertTrue(p.locator("#view-rhythm").is_visible())
            p.evaluate("LifeRPGApp.showView('meals')")
            self.assertTrue(p.locator("#view-meals.active #mealPlannerPageV314dz7").count() == 1)
            nav.filter(has_text="Today").click()
            p.set_viewport_size({"width":390,"height":844})
            p.wait_for_function("document.querySelectorAll('.p2a-nav-button').length===5")
            self.assertEqual(nav.count(),5)
            self.assertTrue(p.evaluate("""() => [...document.querySelectorAll('.p2a-nav-button')].every(b=>{const r=b.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.width>0})"""))
            nav.filter(has_text="More").click()
            menu = p.locator("#p2aMoreDialog")
            self.assertTrue(menu.is_visible())
            self.assertEqual(menu.get_by_role("button",name="Meal Planner").count(),0)
            menu.get_by_text("Customize mobile favorites").click()
            menu.get_by_label("Library",exact=True).uncheck()
            menu.get_by_label("My Week",exact=True).check()
            self.assertEqual(nav.count(),5)
            self.assertEqual(p.evaluate("LifeRPGRefocusNavigation.getFavorites()"),["today","story","journal","week"])
            menu.get_by_role("button",name="Games",exact=True).click()
            self.assertTrue(p.locator("#view-games").is_visible())
            self.assertTrue(nav.filter(has_text="More").get_attribute("aria-current"))
            p.reload(); p.wait_for_function("window.LifeRPGRefocusNavigation")
            self.assertEqual(p.evaluate("LifeRPGRefocusNavigation.getFavorites()"),["today","story","journal","week"])
            self.assertEqual(p.evaluate("LifeRPGApp.getState().refocusRegression"),{"existingId":"keep-me","unlocks":["one","two"]})
            nav.filter(has_text="More").click(); p.keyboard.press("Escape")
            self.assertFalse(menu.is_visible())
            self.assertEqual(errors,[])
            browser.close()

if __name__ == "__main__": unittest.main()
