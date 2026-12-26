"""P2b: synthetic main-save and IndexedDB regressions, no real account or artwork."""
import base64
import functools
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
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/series-library.css">
<style>#mobileCloudGate,.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>
<script src="/data/quests.js"></script><script src="/pako.min.js"></script><script src="/app.js"></script>
<script src="/inspirations.js"></script><script src="/series-library.js"></script><script src="/coloring-storage-v2.js"></script></body>""")
# Neutral transparent fixture; not a production asset.
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=")

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == "/":
            body = HTML.encode()
            self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(body)
            return
        return super().do_GET()

class DataIntegrityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1",0), functools.partial(Handler,directory=ROOT))
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()
        cls.origin = f"http://127.0.0.1:{cls.server.server_port}/"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.server.shutdown(); cls.server.server_close()
    def setUp(self):
        self.p = self.browser.new_page(viewport={"width":1024,"height":768},has_touch=True)
        self.addCleanup(self.p.close)
        self.p.route("**/*",lambda r:r.fulfill(status=200,content_type="image/png",body=PNG) if "/assets/coloring/" in r.request.url else r.continue_() if r.request.url.startswith(self.origin) or r.request.url.startswith("about:") else r.abort())
        self.p.goto(self.origin)
        self.p.wait_for_function("window.LifeRPGInspirations && window.LifeRPGSeries")
    def test_inspiration_over_limit_failed_save_and_reload(self):
        p=self.p
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();s.inspirations={schemaVersion:1,items:Array.from({length:301},(_,i)=>({id:'old-'+i,type:i%2?'makeup':'hairstyle',title:'Fixture '+i,status:'want',createdAt:i+1,updatedAt:i+1})),assignments:{'2026-01-01':{hairstyle:'old-0'}}};
          s.integritySentinel={unlocks:['keep-id']};
          LifeRPGApp.saveState();LifeRPGInspirations.render();
        }""")
        self.assertEqual(p.evaluate("LifeRPGInspirations.getItems().length"),301)
        p.evaluate("LifeRPGInspirations.openEditor(null,'makeup')")
        p.locator("#inspirationTitle").fill("New makeup")
        p.locator("#inspirationNote").fill("Draft to retain")
        p.evaluate("""() => {window.originalSave=LifeRPGApp.saveState;LifeRPGApp.saveState=()=>false;}""")
        p.locator("#inspirationForm button[type=submit]").click()
        self.assertTrue(p.locator("#inspirationDialog").is_visible())
        self.assertEqual(p.locator("#inspirationNote").input_value(),"Draft to retain")
        self.assertEqual(p.evaluate("LifeRPGInspirations.getItems().length"),301)
        p.evaluate("""() => {LifeRPGApp.saveState=originalSave;window.persisted=[];window.addEventListener('life-rpg:state-persisted',e=>persisted.push(e.detail.source));}""")
        p.locator("#inspirationForm button[type=submit]").click()
        self.assertFalse(p.locator("#inspirationDialog").is_visible())
        self.assertIn("inspiration-add",p.evaluate("persisted"))
        new_id=p.evaluate("LifeRPGInspirations.getItems().find(x=>x.title==='New makeup').id")
        p.reload()
        p.wait_for_function("window.LifeRPGInspirations")
        self.assertEqual(p.evaluate("LifeRPGInspirations.getItems().length"),302)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().inspirations.assignments['2026-01-01'].hairstyle"),"old-0")
        p.evaluate("(id)=>LifeRPGInspirations.openEditor(id)",new_id)
        p.locator("#inspirationTitle").fill("Edited makeup")
        self.assertEqual(p.locator("#inspirationId").input_value(),new_id)
        p.locator("#inspirationForm button[type=submit]").click()
        self.assertFalse(p.locator("#inspirationDialog").is_visible())
        self.assertEqual(p.evaluate("(id)=>LifeRPGInspirations.getItems().find(x=>x.id===id).title",new_id),"Edited makeup")
        self.assertTrue(p.evaluate("""() => LifeRPGApp.replaceState(JSON.parse(JSON.stringify(LifeRPGApp.getState())),{suppressCloud:true,source:'cloud-fixture'})"""))
        self.assertEqual(p.evaluate("(id)=>LifeRPGInspirations.getItems().find(x=>x.id===id).title",new_id),"Edited makeup")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().integritySentinel.unlocks"),["keep-id"])
    def test_series_manual_status_and_filters(self):
        p=self.p
        ids=p.evaluate("""() => {
          const a=LifeRPGSeries;
          return ['Paused fixture','Complete fixture','Watching fixture'].map(title=>a.addItem({title,seasons:[{number:1,episodeCount:2,ended:false}]}).item.id);
        }""")
        self.assertEqual(len(ids),3)
        p.evaluate("(id)=>LifeRPGSeries.open(id)",ids[0])
        p.locator("#seriesEditForm select[name=status]").select_option("paused")
        p.locator("#seriesEditForm button").click()
        p.locator("#seriesDetail [data-series-close]").click()
        p.evaluate("(id)=>LifeRPGSeries.open(id)",ids[1])
        xp=p.evaluate("LifeRPGApp.getState().characterXP")
        original=p.evaluate("(id)=>LifeRPGSeries.find(id).seasons[0].episodes.map(x=>x.id)",ids[1])
        p.locator("#seriesEditForm select[name=status]").select_option("completed")
        p.locator("#seriesEditForm select[name=motivation]").select_option("low")
        p.locator("#seriesEditForm button").click()
        self.assertEqual(p.evaluate("(id)=>LifeRPGSeries.find(id).status",ids[1]),"completed")
        self.assertFalse(p.evaluate("(id)=>LifeRPGSeries.complete(LifeRPGSeries.find(id))",ids[1]))
        self.assertEqual(p.evaluate("LifeRPGApp.getState().characterXP"),xp)
        self.assertEqual(p.evaluate("LifeRPGSeries.getLogs().length"),0)
        p.locator("#seriesDetail [data-series-close]").click()
        p.reload();p.wait_for_function("window.LifeRPGSeries")
        p.evaluate("LifeRPGApp.showView('series')")
        for status,title in [("paused","Paused fixture"),("completed","Complete fixture"),("watching","Watching fixture")]:
            p.locator("#seriesStatusFilter").select_option(status)
            self.assertEqual(p.locator("#seriesBoard .series-card h3").all_text_contents(),[title])
        p.locator("#seriesStatusFilter").select_option("")
        self.assertEqual(p.locator("#seriesBoard .series-card").count(),3)
        self.assertEqual(p.evaluate("(id)=>LifeRPGSeries.find(id).seasons[0].episodes.map(x=>x.id)",ids[1]),original)
        self.assertEqual(p.evaluate("(id)=>LifeRPGSeries.find(id).motivation",ids[1]),"low")
        self.assertTrue(p.evaluate("""() => LifeRPGApp.replaceState(JSON.parse(JSON.stringify(LifeRPGApp.getState())),{suppressCloud:true,source:'cloud-fixture'})"""))
        self.assertEqual(p.evaluate("(id)=>LifeRPGSeries.find(id).status",ids[1]),"completed")
    def test_coloring_legacy_conflict_read_failure_and_retry(self):
        p=self.p
        card="bakugo-trading-card-level-1"
        p.evaluate("""async card => {
          const store=LifeRPGColoringStorage;await store.migrateLegacy();
          const png=color=>{const c=document.createElement('canvas');c.width=c.height=32;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,32,32);return c.toDataURL();};
          const red=png('#ff0000'),blue=png('#0000ff');
          await store.savePainting(card,red,{finished:true});
          localStorage.setItem('lifeRpgColoringStudio:'+card,JSON.stringify({painting:blue,updatedAt:1,finished:false}));
          localStorage.setItem('lifeRpgColoringStudio:another-original',JSON.stringify({painting:blue,updatedAt:2,finished:false}));
        }""",card)
        p.reload();p.wait_for_function("window.LifeRPGColoringStorage")
        outcome=p.evaluate("""async card => {
          const s=LifeRPGColoringStorage,m=await s.migrateLegacy();
          const record=await s._test.getRecord(card),other=await s._test.getRecord('another-original');
          return {conflicts:m.conflicts,finished:record.finished,legacy:!!JSON.parse(localStorage.getItem('lifeRpgColoringStudio:'+card)).painting,other:!!other.painting};
        }""",card)
        self.assertEqual(outcome,{"conflicts":[card],"finished":True,"legacy":True,"other":True})
        p.goto(self.origin+"coloring-studio.html")
        p.wait_for_function("document.querySelector('#savePill b').textContent==='Ready' && document.querySelector('#paintCanvas').getContext('2d').getImageData(10,10,1,1).data[0]===255")
        self.assertEqual(p.evaluate("Array.from(document.querySelector('#paintCanvas').getContext('2d').getImageData(10,10,1,1).data)"),[255,0,0,255])
        # Failure must not treat a failed read as an editable blank painting.
        p.evaluate("() => {window.originalRead=LifeRPGColoringStorage.getPainting;LifeRPGColoringStorage.getPainting=async()=>{throw Error('fixture read failure')};}")
        self.assertFalse(p.evaluate("(id)=>LifeRPGColoringStudioBridge.openCard(id)",card))
        self.assertIn("not loaded",p.locator("#savePill b").inner_text())
        p.locator("#clearButton").click()
        p.evaluate("() => {LifeRPGColoringStorage.getPainting=originalRead;}")
        self.assertTrue(p.evaluate("(id)=>LifeRPGColoringStudioBridge.openCard(id)",card))
        # Clear an editable synthetic painting, fail the write, then retry it.
        p.evaluate("() => {window.originalWrite=LifeRPGColoringStorage.savePainting;LifeRPGColoringStorage.savePainting=async()=>{throw Error('fixture write failure')};}")
        p.locator("#clearButton").click()
        self.assertFalse(p.evaluate("LifeRPGColoringStudioBridge.flush()"))
        self.assertIn("Not saved",p.locator("#savePill b").inner_text())
        p.evaluate("() => {LifeRPGColoringStorage.savePainting=originalWrite;}")
        self.assertTrue(p.evaluate("LifeRPGColoringStudioBridge.flush()"))
        self.assertEqual(p.evaluate("""async id => {const blob=await LifeRPGColoringStorage.getPainting(id);const bitmap=await createImageBitmap(blob);const c=document.createElement('canvas');c.width=c.height=16;const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0,16,16);return Array.from(ctx.getImageData(10,10,1,1).data);}""",card),[0,0,0,0])
        p.reload()
        p.wait_for_function("document.querySelector('#savePill b').textContent==='Ready' && document.querySelector('#lineArt').getAttribute('src')")
        self.assertEqual(p.evaluate("Array.from(document.querySelector('#paintCanvas').getContext('2d').getImageData(10,10,1,1).data)"),[0,0,0,0])
        self.assertTrue(p.evaluate("(id)=>!!JSON.parse(localStorage.getItem('lifeRpgColoringStudio:'+id)).painting",card))
        self.assertTrue(p.evaluate("async()=>!!(await LifeRPGColoringStorage._test.getRecord('another-original')).painting"))

if __name__=="__main__": unittest.main()
