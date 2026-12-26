"""Actual Story stage renderer, isolated from personal saves and unreleased prose."""
import functools
import http.server
from pathlib import Path
import re
import threading
import unittest

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SRC = (ROOT / "story-ui.js").read_text(encoding="utf-8")
# Only the fixture suppresses initialization; production JS is not modified.
assert SRC.count("  init();") == 1
INSTRUMENTED = re.sub(
    r"\}\)\(\);\s*$",
    'window.stageQA={setPack(p){pack=p;},render(v,s){runtime={scene:s,sequence:[]};'
    'applyVisual(v,{visual:v,content:[]});}};})();',
    SRC.replace("  init();", "  // Isolated renderer fixture, no personal state."),
)
READER = re.search(
    r'<section id="storyReaderPage"[\s\S]*?</main>',
    (ROOT / "index.html").read_text(encoding="utf-8"),
).group().replace("story-reader-page hidden", "story-reader-page") + "</div></section>"
HTML = (
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    '<link rel="stylesheet" href="styles.css">' + READER +
    '<script>window.LifeRPGApp={getState:()=>({})};</script>'
    '<script src="story-engine.js"></script><script src="bakugo-visual-map.js"></script>'
    '<script src="kirishima-visual-map.js"></script><script src="qa-story-ui.js"></script>'
)


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path in ("/", "/qa-story-ui.js"):
            body = (HTML if self.path == "/" else INSTRUMENTED).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html" if self.path == "/" else "text/javascript")
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


class KirishimaHeroRenderer(unittest.TestCase):
    def test_authored_hero_frames_and_casual_transition(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            for width, height in ((1280, 900), (390, 844)):
                with self.subTest(viewport=width):
                    page = browser.new_page(viewport={"width": width, "height": height})
                    page.goto(f"http://127.0.0.1:{server.server_port}")
                    count = page.evaluate("""async () => {
                        window.qaPack=await LifeRPGStoryEngine.loadPack();
                        stageQA.setPack(qaPack); window.qaFrames=[];
                        for(const scene of qaPack.scenes){
                            function scan(v){
                                if(!v||typeof v!=='object')return;
                                if(v.characters?.some?.(c=>c.id==='kirishima'&&c.outfit==='hero'))
                                    qaFrames.push({visual:v,scene});
                                Object.values(v).forEach(scan);
                            }
                            scan(scene);
                        }
                        return qaFrames.length;
                    }""")
                    self.assertEqual(count, 16)
                    for i in range(count):
                        result = page.evaluate("""async i => {
                            const {visual,scene}=qaFrames[i];stageQA.render(visual,scene);
                            const slots=[...document.querySelectorAll('.story-sprite:not(.hidden)')];
                            await Promise.all(slots.map(s=>s.querySelector('img').decode()));
                            const k=slots.find(s=>s.dataset.characterId==='kirishima');
                            const b=slots.find(s=>s.dataset.characterId==='bakugo');
                            return {
                                k:k?.dataset.assetSrc,
                                expected:LifeRPGKirishimaVisuals.forItem(qaPack.assets.characters.kirishima,visual.characters.find(c=>c.id==='kirishima')).src,
                                b:b?.dataset.assetSrc, visible:k?.getBoundingClientRect().width>0,
                                stageWidth:document.querySelector('#storyVisualStage').getBoundingClientRect().width,
                                images:slots.every(s=>s.querySelector('img').naturalWidth===1122)
                            };
                        }""", i)
                        self.assertEqual(result["k"], result["expected"])
                        self.assertIn("kirishima-hero-", result["k"])
                        if result.get("b"):
                            self.assertIn("bakugo-hero-", result["b"])
                        self.assertTrue(result["visible"] and result["images"])
                        self.assertLessEqual(result["stageWidth"], width + 1)
                        if i == 2:
                            page.wait_for_timeout(600)
                            artifact = ROOT / "test-artifacts" / f"kirishima-hero-{width}.png"
                            artifact.parent.mkdir(exist_ok=True)
                            page.locator("#storyReaderPage").screenshot(path=str(artifact))
                    casual = page.evaluate("""async () => {
                        stageQA.render({background:'gym',characters:[{id:'kirishima',outfit:'offduty',expression:'neutral'}],portrait:{id:'luca',expression:'neutral'}},qaFrames[0].scene);
                        const s=document.querySelector('[data-character-id="kirishima"]');
                        await s.querySelector('img').decode();return s.dataset.assetSrc;
                    }""")
                    self.assertIn("kirishima-offduty-neutral-v2.png", casual)
                    page.close()
            browser.close()
