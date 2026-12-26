"""Isolated browser smoke test with the actual Story reader and synthetic progress."""
import functools
import http.server
from pathlib import Path
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
src = (ROOT / "story-ui.js").read_text()
assert src.count("  init();") == 1
INSTRUMENTED = re.sub(r"\}\)\(\);\s*$",
    'window.novelQA={async init(){pack=await engine.loadPack();novelPack=await novel.loadPublished();bindEvents();renderNovelPane();}};})();',
    src.replace("  init();", "  // Isolated fixture."))
html = (ROOT / "index.html").read_text()
panel = html[html.index('<section class="panel" aria-labelledby="novelTitle">'):html.index('<section class="panel story-world-pulse-panel"')]
reader = html[html.index('<section id="storyReaderPage"'):html.index('</section>',html.index('<div id="storyBacklogList"'))]
reader += '</section></div></section>'
HTML = ('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        '<link rel="stylesheet" href="styles.css">' + panel + reader +
        '<script>window.qaState={storyEnergy:12,flags:{keep:true},story:{unlockedSceneIds:["V2_001"],completedSceneIds:[],choiceSelections:{"V2_001:c1_reply":"dry"},relationships:{},social:{}}};'
        'window.qaOriginal=JSON.stringify(qaState);window.LifeRPGApp={getState:()=>qaState,saveState:()=>{}};</script>'
        '<script src="story-engine.js"></script><script src="story-novel.js"></script>'
        '<script src="bakugo-visual-map.js"></script><script src="kirishima-visual-map.js"></script><script src="qa-story-ui.js"></script>')

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path in ("/", "/qa-story-ui.js"):
            body = (HTML if self.path == "/" else INSTRUMENTED).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html" if self.path == "/" else "text/javascript")
            self.end_headers(); self.wfile.write(body); return
        super().do_GET()

class NovelReader(unittest.TestCase):
    def test_preview_resume_complete_and_local_import(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width":390,"height":844})
            page.goto(f"http://127.0.0.1:{server.server_port}")
            page.evaluate("novelQA.init()")
            self.assertTrue(page.locator('[data-novel-id="N002"]').is_disabled())
            page.locator('[data-novel-id="N001"]').click()
            self.assertTrue(page.locator('#storyReaderPage').is_visible())
            self.assertEqual(page.locator('#storyReaderEnergy').inner_text(),"Free")
            page.locator('#storyAdvanceButton').click()
            status=page.locator('#storyReaderProgressLabel').inner_text()
            page.locator('#storyReaderClose').click()
            page.locator('[data-novel-id="N001"]').click()
            self.assertEqual(page.locator('#storyReaderProgressLabel').inner_text(),status)
            remembered=False
            for _ in range(25):
                if page.locator('.story-completion-title').count(): break
                options=page.locator('#storyChoices button')
                if options.count() and options.first.is_visible():
                    if options.first.get_attribute('data-choice-continue'): remembered=True
                    options.first.click()
                else: page.locator('#storyAdvanceButton').click()
            self.assertTrue(remembered)
            self.assertTrue(page.locator('.story-completion-title').is_visible())
            self.assertEqual(page.evaluate("qaState.story.novel.completed"),["N001"])
            self.assertTrue(page.evaluate("(()=>{const s=structuredClone(qaState);delete s.story.novel;return JSON.stringify(s)===qaOriginal})()"))
            page.locator('#storyReaderClose').click()
            page.locator('summary').first.click()
            page.locator('#novelImportText').fill('{"schema":"life-rpg-novel-import-v1","kind":"chapter","chapter":{"id":"MY_TEST","revision":1,"title":"Test","nodes":[{"id":"b01","type":"beat","content":[{"kind":"prose","text":"Local only"}]}]}}')
            page.locator('#novelImportPreview').click()
            self.assertIn("local draft only",page.locator('#novelImportStatus').inner_text())
            self.assertEqual(page.evaluate("localStorage.length"),0)
            page.locator('#novelImportCommit').click()
            page.locator('[data-novel-draft="MY_TEST"]').click()
            self.assertEqual(page.locator('#storyBeatContent').inner_text(),"Local only")
            page.locator('#storyAdvanceButton').click()
            self.assertTrue(page.locator('.story-completion-title').is_visible())
            self.assertEqual(page.evaluate("qaState.story.novel.completed"),["N001"])
            browser.close()
