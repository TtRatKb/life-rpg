"""U1/U2 focused browser checks with synthetic save and deterministic asset errors."""
import functools
import http.server
from pathlib import Path
import re
import threading
import unittest
import os
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
html=re.sub(r"<script\b[^>]*>.*?</script>", "", (ROOT/"index.html").read_text(),flags=re.S)
html=re.sub(r"<link\b[^>]*>", "",html)
HTML=html.replace("</body>", """
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/ui-chrome.css">
<link rel="stylesheet" href="/refocus-navigation.css"><link rel="stylesheet" href="/dashboard-v2.css">
<style>#mobileCloudGate{display:none!important}</style>
<script src="/data/quests.js"></script><script src="/pako.min.js"></script><script src="/economy.js"></script>
<script src="/app.js"></script><script src="/ui-chrome.js"></script><script src="/visual-performance.js"></script>
<script src="/training-focus.js"></script><script src="/data/nonogram-levels.js"></script>
<script src="/data/nonogram-levels-chapter2.js"></script><script src="/data/nonogram-levels-chapter3.js"></script><script src="/nonogram.js"></script>
<script src="/refocus-navigation.js"></script></body>""")

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_GET(self):
        if self.path=="/":
            self.send_response(200);self.send_header("Content-Type","text/html");self.end_headers();self.wfile.write(HTML.encode());return
        super().do_GET()

class UI12(unittest.TestCase):
    def test_scale_and_puzzle_persistence(self):
        server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=ROOT))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close);self.addCleanup(server.shutdown)
        origin=f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
            p=browser.new_page(viewport={"width":2560,"height":1080})
            errors=[];p.on("pageerror",lambda e: errors.append(str(e)))
            p.route("**/*",lambda route:route.continue_() if route.request.url.startswith(origin) else route.abort())
            p.goto(origin);p.wait_for_function("window.LifeRPGRefocusNavigation")
            p.evaluate("LifeRPGApp.showView('settings')")
            select=p.locator("#lifeRpgUiScale")
            select.select_option("100")
            original=p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)")
            select.select_option("120")
            self.assertAlmostEqual(p.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)"),original*1.2,delta=.1)
            p.evaluate("LifeRPGNonogram.startNext()")
            cell=p.locator('[data-nonogram-cell="0"]')
            cell.click()
            self.assertTrue(cell.evaluate("e=>e.classList.contains('filled')"))
            cell.evaluate("e=>window.savedCell=e")
            board=p.locator("#nonogramScale");board.select_option("100")
            base=cell.bounding_box()["width"]
            board.select_option("150")
            self.assertGreater(cell.bounding_box()["width"],base*1.45)
            self.assertTrue(cell.evaluate("e=>window.savedCell===e && e.classList.contains('filled')"))
            cell.click(button="right")
            self.assertTrue(cell.evaluate("e=>window.savedCell===e && e.classList.contains('crossed')"))
            p.locator("#nonogramUndoButton").click();self.assertTrue(cell.evaluate("e=>e.classList.contains('filled')"))
            p.set_viewport_size({"width":390,"height":844})
            p.locator("#nonogramScale").select_option("200")
            p.reload();p.wait_for_function("window.LifeRPGNonogram")
            self.assertEqual(p.evaluate("document.documentElement.dataset.uiScale"),"120")
            p.evaluate("LifeRPGNonogram.startNext()")
            self.assertEqual(p.locator("#nonogramScale").input_value(),"200")
            self.assertTrue(p.locator('[data-nonogram-cell="0"]').evaluate("e=>e.classList.contains('filled')"))
            # A 5×5 can still fit at 200%; explicitly exercise an oversized 15×15.
            p.evaluate("""() => {const j=LifeRPGApp.getState().nonogram.journey;
                j.completedLevels=Array.from({length:79},(_,i)=>i+1);
                j.active=null;LifeRPGNonogram.startNext();}""")
            self.assertEqual(p.locator("[data-nonogram-cell]").count(),225)
            self.assertTrue(p.locator("#nonogramBoard").evaluate("e=>e.scrollWidth>e.clientWidth"))
            self.assertTrue(p.locator("#nonogramBoard").evaluate("e=>{e.scrollLeft=0;return e.querySelector('.nonogram-row-clues-v314k').getBoundingClientRect().left>=e.getBoundingClientRect().left-1}"))
            # The next chapter extends the same journey; old completion IDs stay.
            p.evaluate("""() => {const j=LifeRPGApp.getState().nonogram.journey;
                j.completedLevels=Array.from({length:80},(_,i)=>i+1);
                j.active=null;LifeRPGNonogram.startNext();}""")
            self.assertEqual(p.evaluate("LifeRPGNonogram.getProgress()"),{"completed":80,"total":110,"next":81,"active":81})
            self.assertEqual(p.locator("[data-nonogram-cell]").count(),225)
            p.evaluate("""() => {const a=LifeRPGApp.getState().nonogram.journey.active;
                a.marks=Array.from(a.solution,v=>v==='1'?1:2);}""")
            p.locator("#nonogramCheckButton").click()
            self.assertEqual(p.evaluate("LifeRPGNonogram.getProgress().next"),82)
            self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='nonogram-complete'&&e.sourceId==='journey-l81').length"),1)
            p.evaluate("""() => {const j=LifeRPGApp.getState().nonogram.journey;
                j.completedLevels=Array.from({length:90},(_,i)=>i+1);
                j.active=null;LifeRPGNonogram.startNext();}""")
            self.assertEqual(p.locator("[data-nonogram-cell]").count(),400)
            self.assertTrue(p.locator("#nonogramBoard").evaluate("e=>e.scrollWidth>e.clientWidth"))
            p.locator('[data-nonogram-cell="0"]').click()
            p.locator("#nonogramCheckpointButton").click()
            p.reload();p.wait_for_function("window.LifeRPGNonogram")
            p.evaluate("LifeRPGNonogram.startNext()")
            self.assertEqual(p.evaluate("LifeRPGNonogram.getProgress().active"),91)
            self.assertTrue(p.locator('[data-nonogram-cell="0"]').evaluate("e=>e.classList.contains('filled')"))
            self.assertTrue(p.evaluate("LifeRPGApp.getState().nonogram.journey.active.checkpoint.marks[0]===1"))
            p.locator("#trainingFocusBack").click()
            self.assertTrue(p.locator("#nonogramDialog").is_visible())
            p.locator("#nonogramClose").click()
            # Browser zoom-equivalent narrow CSS viewport at 120% on a laptop.
            p.set_viewport_size({"width":1067,"height":708})
            p.evaluate("LifeRPGApp.showView('basecamp')")
            self.assertTrue(p.locator(".p2a-nav-button").first.is_visible())
            self.assertEqual(errors,[])
            browser.close()

if __name__=="__main__":unittest.main()
