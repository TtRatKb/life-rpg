"""Browser smoke test with synthetic empty state and no external services."""
import functools
import json
from urllib.parse import unquote
import http.server
import pathlib
import os
import re
import threading
import unittest

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class ReadingLibraryBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(QuietHandler, directory=str(ROOT))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
        html = (ROOT / "index.html").read_text()
        html = re.sub(r"<script\b[^>]*>.*?</script>", "", html, flags=re.S)
        html = re.sub(r"<link\b[^>]*>", "", html)
        cls.html = html.replace("</body>",
            '<style>.hidden{display:none!important}</style>'
            '<script src="/data/quests.js"></script><script src="/pako.min.js"></script>'
            '<script src="/app.js"></script><script src="/creative-assets.js"></script><script src="/library-duplicates.js"></script><script src="/library.js"></script><script src="/library-duplicate-ui.js"></script></body>')

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.context = self.browser.new_context(service_workers="block")
        self.addCleanup(self.context.close)
        self.context.route("**/*", self.route)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.goto(f"http://127.0.0.1:{self.server.server_port}/", wait_until="domcontentloaded")
        self.page.wait_for_function("window.LifeRPGLibrary && window.LifeRPGApp")
        self.page.evaluate("LifeRPGApp.showView('library')")
        self.page.locator('[data-library-view="list"]').click()

    def tearDown(self):
        self.assertEqual([], self.errors, "uncaught page errors")

    def route(self, route):
        origin = f"http://127.0.0.1:{self.server.server_port}/"
        if route.request.url == origin:
            route.fulfill(body=self.html, content_type="text/html")
        elif not route.request.url.startswith(origin) or route.request.resource_type in ("image", "media", "font"):
            route.abort()
        else:
            route.continue_()

    def test_c3_merge_reload_undo_and_trash(self):
        p=self.page
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.bookLibrary.items.push({id:'c3-a',title:'Testing Duplicate',author:'',status:'reading',currentPage:20,totalPages:100},
            {id:'c3-b',title:'Testing Duplicate',author:'Author',status:'reading',currentPage:30,totalPages:100});
          LifeRPGLibrary.refreshMaintenance();LifeRPGApp.saveState({source:'fixture'});
          LifeRPGLibraryMaintenance.open('scan');
        }""")
        p.locator('[data-lm-pair="c3-a"][data-lm-source="c3-b"]').click()
        for radio in p.locator('[data-lm-field][value="target"]').all():
            radio.check()
        p.locator('[data-lm-confirm]').check()
        p.locator('[data-lm-action="apply"]').click()
        self.assertIn("Merged",p.locator('[data-lm-status]').inner_text())
        self.assertEqual(p.evaluate("LifeRPGApp.getState().bookLibrary.items.filter(b=>b.id.startsWith('c3-')).map(b=>b.id)"),["c3-a"])
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibraryMaintenance")
        p.evaluate("LifeRPGLibraryMaintenance.open('archive')")
        p.once("dialog",lambda d:d.accept())
        p.locator('[data-lm-action="undo"]').click()
        self.assertIn("Previous state restored",p.locator('[data-lm-status]').inner_text())
        p.evaluate("LifeRPGLibraryMaintenance.open('menu','c3-b')")
        p.once("dialog",lambda d:d.accept())
        p.locator('[data-lm-action="delete-book"]').click()
        self.assertEqual(p.evaluate("LifeRPGApp.getState().bookLibrary.removedBooks.find(r=>r.book.id==='c3-b').kind"),"deleted")
        p.locator('[data-lm-action="restore"][data-lm-id="c3-b"]').click()
        self.assertTrue(p.evaluate("LifeRPGApp.getState().bookLibrary.items.some(b=>b.id==='c3-b')"))

    def test_c4_provider_diagnosis_and_resume(self):
        p=self.page
        def ol(route):
            url=unquote(route.request.url).lower()
            if "quota" in url:
                route.fulfill(status=403,json={},headers={"Access-Control-Allow-Origin":"*"})
            elif "network" in url:
                route.abort()
            elif "missing" in url:
                route.fulfill(json={"docs":[{"key":"/works/OL123W","title":"Missing Metadata","author_name":["Writer"]}]},headers={"Access-Control-Allow-Origin":"*"})
            else:
                route.fulfill(json={"docs":[]},headers={"Access-Control-Allow-Origin":"*"})
        def google(route):
            if "Quota" in unquote(route.request.url):
                route.fulfill(status=429,json={},headers={"Access-Control-Allow-Origin":"*"})
            else:
                route.fulfill(json={"totalItems":0},headers={"Access-Control-Allow-Origin":"*"})
        self.context.route("https://openlibrary.org/search.json?**",ol)
        self.context.route("https://openlibrary.org/works/OL123W.json",lambda r:r.fulfill(json={"key":"/works/OL123W"},headers={"Access-Control-Allow-Origin":"*"}))
        self.context.route("https://www.googleapis.com/books/v1/volumes?**",google)
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();s.bookLibrary.items=[];
          for (const [id,title] of [['no','No Hit'],['missing','Missing Metadata'],['network','Network Failure'],['quota','Quota Access']])s.bookLibrary.items.push({id,title,author:'Writer',kind:'book',status:'want'});
          LifeRPGLibrary.refreshMaintenance();LifeRPGApp.saveState({source:'fixture'});
          document.getElementById('libraryMetadataEnrichment').open=true;
        }""")
        p.locator("#libraryMetadataStart").click()
        p.wait_for_function("document.getElementById('libraryMetadataStop').hidden",timeout=45000)
        results=p.evaluate("LifeRPGApp.getState().bookLibrary.metadataEnrichmentV1.rows")
        self.assertEqual(results["book:no"]["status"],"unmatched")
        self.assertEqual(results["book:missing"]["status"],"missing-fields")
        self.assertEqual(results["book:network"]["status"],"failed")
        self.assertIn("network",results["book:network"]["warning"])
        self.assertEqual(results["book:quota"]["status"],"failed")
        self.assertIn("quota",results["book:quota"]["warning"])
        self.assertIn("access denied",results["book:quota"]["warning"])
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().bookLibrary.metadataEnrichmentV1.rows['book:quota'].status"),"failed")
        self.context.route("https://openlibrary.org/search.json?**",lambda r:r.fulfill(json={"docs":[]},headers={"Access-Control-Allow-Origin":"*"}))
        self.context.route("https://www.googleapis.com/books/v1/volumes?**",lambda r:r.fulfill(json={"totalItems":0},headers={"Access-Control-Allow-Origin":"*"}))
        p.evaluate("LifeRPGApp.showView('library');document.getElementById('libraryMetadataEnrichment').open=true")
        p.locator("#libraryMetadataRetry").click()
        p.wait_for_function("document.getElementById('libraryMetadataStop').hidden",timeout=45000)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().bookLibrary.metadataEnrichmentV1.rows['book:quota'].status"),"unmatched")

    def test_c4_external_research_file_roundtrip(self):
        p=self.page
        p.add_script_tag(url=f"http://127.0.0.1:{self.server.server_port}/book-journal.js")
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();s.bookLibrary.items=[
            {id:'r-a',title:'Research Book',author:'Writer',kind:'book',status:'finished',description:'Original description',currentPage:120,totalPages:120,ownership:'owned'},
            {id:'r-b',title:'Missing Book',author:'Writer',kind:'book',status:'want'},
            {id:'r-m',title:'Manga',kind:'manga',status:'want'}];
          s.bookJournalV1={entries:[{bookId:'r-a',ratings:{overall:5},notes:[{id:'note',text:'PRIVATE NOTE'}],tags:[],tagGroups:{},receipts:{}}]};
          LifeRPGLibrary.refreshMaintenance();LifeRPGApp.saveState({source:'fixture'});
          document.getElementById('libraryMetadataEnrichment').open=true;
        }""")
        coins=p.evaluate("LifeRPGApp.getState().coins")
        p.locator("#libraryMetadataMode").select_option("ai")
        p.locator("#libraryResearchScope").select_option("all")
        p.locator("#libraryMetadataPrepare").click()
        prompt=p.locator("#libraryMetadataPrompt").input_value()
        self.assertIn("r-a",prompt)
        self.assertNotIn("r-m",prompt)
        self.assertNotIn("PRIVATE NOTE",prompt)
        with p.expect_download() as downloaded:
            p.locator("#libraryResearchDownload").click()
        with open(downloaded.value.path(),encoding="utf-8") as f:
            data=json.load(f)
        self.assertEqual([b["id"] for b in data["books"]],["r-a","r-b"])
        rows=[{"id":"r-a","title":"Research Book","author":"Writer","description":"Do not overwrite","source":"https://publisher.example/book","tags":["Romance"],"tagGroups":{"character":["Golden Retriever"],"relationship":["Forced Proximity"],"setting":["Academy"],"experience":["Cozy"]}},
              {"id":"r-b","title":"Missing Book","author":"Writer","description":"New premise","source":"https://publisher.example/book"}]
        p.locator("#libraryResearchFile").set_input_files({"name":"research.json","mimeType":"application/json","buffer":json.dumps(rows).encode()})
        p.locator('#libraryMetadataRows [data-meta-field="r-a"]').first.wait_for()
        self.assertFalse(p.locator('#libraryMetadataRows [data-meta-field="r-a"]').first.is_checked())
        p.locator("#libraryMetadataApply").click()
        result=p.evaluate("""() => {const s=LifeRPGApp.getState();return {books:s.bookLibrary.items,journal:s.bookJournalV1.entries.find(r=>r.bookId==='r-a'),coins:s.coins};}""")
        self.assertEqual(result["books"][0]["description"],"Original description")
        self.assertEqual(result["books"][1]["description"],"New premise")
        self.assertEqual(result["books"][0]["currentPage"],120)
        self.assertEqual(result["journal"]["ratings"]["overall"],5)
        self.assertEqual(result["journal"]["notes"][0]["text"],"PRIVATE NOTE")
        self.assertEqual(result["journal"]["tagGroups"]["experience"],["Cozy"])
        self.assertEqual(result["coins"],coins)
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().bookLibrary.items.find(b=>b.id==='r-b').description"),"New premise")

    def test_bookshelf_theme_and_arrangement_roundtrip(self):
        p = self.page
        p.add_style_tag(url=f"http://127.0.0.1:{self.server.server_port}/book-catalog.css")
        p.evaluate("""() => {
          LifeRPGApp.getState().bookLibrary.items.push(
            {id:'phase-b', title:'Beta', author:'Example', status:'reading', series:'Cycle', seriesNumber:'2'},
            {id:'phase-a', title:'Alpha', author:'Example', status:'reading', series:'Cycle', seriesNumber:'1'},
            {id:'phase-c', title:'Gamma', author:'Example', status:'reading'});
          LifeRPGApp.saveState({source:'browser-fixture'});
          LifeRPGApp.renderAll();
        }""")
        p.locator('[data-library-view="shelf"]').click()
        p.locator('[data-shelf-toolbar="theme"]').select_option("pastels")
        self.assertEqual(3, p.locator("#libraryBoard .shelf-custom-spine").count())
        p.locator('[data-shelf-action="theme"]').click()
        p.locator('[data-shelf-action="duplicate-palette"]').click()
        p.locator('[data-shelf-field="paletteName"]').fill("Temporary")
        p.locator("#shelfCancel").click()
        self.assertFalse(p.evaluate("LifeRPGApp.getState().bookLibrary.shelfCustomization.palettes.some(x=>x.name==='Temporary')"))
        p.locator('[data-shelf-action="arrange"]').click()
        p.locator('[data-shelf-field="arrangementMode"]').select_option("manual")
        p.locator("#shelfIndividualMove").check()
        p.locator('[data-shelf-action="move-down:0"]').click()
        p.locator("#shelfSave").click()
        order = p.evaluate("LifeRPGApp.getState().bookLibrary.shelfCustomization.arrangements[0].orderedBookIds")
        self.assertEqual(3, len(set(order)))
        p.locator("#librarySearch").fill("Gamma")
        self.assertEqual(1, p.locator("#libraryBoard [data-library-detail]").count())
        p.locator("#librarySearch").fill("")
        self.assertEqual(order, p.locator("#libraryBoard [data-library-detail]").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.libraryDetail)"))
        p.set_viewport_size({"width": 390, "height": 844})
        self.assertEqual(order, p.locator("#libraryBoard [data-library-detail]").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.libraryDetail)"))
        p.locator('[data-shelf-toolbar="theme"]').select_option("legacy")
        self.assertEqual(order, p.locator("#libraryBoard [data-library-detail]").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.libraryDetail)"))
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        p.evaluate("LifeRPGApp.showView('library')")
        self.assertEqual(order, p.locator("#libraryBoard [data-library-detail]").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.libraryDetail)"))

    def test_spine_design_studio_roundtrip(self):
        p = self.page
        p.add_style_tag(url=f"http://127.0.0.1:{self.server.server_port}/book-catalog.css")
        p.evaluate("""() => {
          LifeRPGApp.getState().bookLibrary.items.push({id:'studio-b',title:'Real title',author:'Real author',series:'Example',seriesNumber:'2',status:'reading'});
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        p.locator('[data-library-view="shelf"]').click()
        p.locator('[data-shelf-toolbar="theme"]').select_option("pastels")
        p.locator('[data-shelf-action="studio"]').click()
        p.locator('[data-shelf-action="spine-new"]').click()
        p.locator('[data-shelf-field="spine.name"]').fill("Botanical")
        p.locator('[data-shelf-field="spine.bgMode"]').select_option("pattern")
        p.locator('[data-shelf-field="spine.pattern"]').select_option("stripes")
        p.locator('[data-shelf-action="spine-add:text"]').click()
        p.locator('[data-shelf-field="spine.text"]').fill("{{title}} — {{volume}}")
        p.locator('[data-shelf-field="spine.rotation"]').fill("90")
        p.locator('[data-shelf-action="spine-add:image"]').click()
        # A tiny transparent PNG, used only inside this synthetic browser fixture.
        import struct, zlib
        def chunk(name, data):
            return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
        png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00\x80")) + chunk(b"IEND", b"")
        p.locator("#spineImageInput").set_input_files({"name":"ornament.png","mimeType":"image/png","buffer":png})
        p.wait_for_function("document.querySelector('#spineUploadStatus')?.textContent==='Graphic loaded'")
        p.locator('[data-shelf-action="spine-apply-theme"]').click()
        self.assertIn("Real title",p.locator("#spineDesignCanvas").inner_text())
        p.locator("#shelfSave").click()
        p.wait_for_selector("#libraryBoard .spine-design")
        self.assertIn("Real title",p.locator("#libraryBoard .spine-design").inner_text())
        self.assertEqual(1,p.locator("#libraryBoard .spine-design img").count())
        before=p.evaluate("LifeRPGApp.getState().bookLibrary.shelfCustomization")
        p.locator('[data-shelf-action="studio"]').click()
        p.locator('[data-shelf-action="spine-duplicate"]').click()
        p.locator("#shelfCancel").click()
        self.assertEqual(before,p.evaluate("LifeRPGApp.getState().bookLibrary.shelfCustomization"))
        p.set_viewport_size({"width":390,"height":844})
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        p.evaluate("LifeRPGApp.showView('library')")
        p.wait_for_selector("#libraryBoard .spine-design")
        self.assertEqual("Real title",p.evaluate("LifeRPGLibrary.getItems()[0].title"))
        self.assertIn("Real title",p.locator("#libraryBoard .spine-design").inner_text())

    def test_creative_assets_shared_references(self):
        p = self.page
        p.add_style_tag(url=f"http://127.0.0.1:{self.server.server_port}/creative-assets.css")
        p.evaluate("""() => {
          LifeRPGApp.getState().bookLibrary.items.push({id:'asset-book',title:'Sticker fixture',author:'Example',status:'reading'});
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        p.locator('[data-library-view="shelf"]').click()
        p.locator('[data-shelf-toolbar="theme"]').select_option("pastels")
        p.locator('[data-shelf-action="creative-assets"]').click()
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="#9876AB"/></svg>'
        p.locator("[data-ca-file]").set_input_files({"name":"lavender.svg","mimeType":"image/svg+xml","buffer":svg})
        p.wait_for_function("LifeRPGCreativeAssets.list().length===1")
        p.wait_for_selector("[data-ca-name]")
        asset_id = p.evaluate("LifeRPGCreativeAssets.list()[0].id")
        p.locator("[data-ca-collection]").fill("Botanical")
        p.locator("[data-ca-tags]").fill("flower, purple")
        p.locator("[data-ca-save]").click()
        self.assertEqual("Botanical",p.evaluate("LifeRPGCreativeAssets.list()[0].collection"))
        self.assertTrue(p.evaluate("""() => {try{LifeRPGCreativeAssets.svgSanitize('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');return false;}catch{return true;}}"""))
        self.assertFalse(p.evaluate("""() => LifeRPGCreativeAssets.svgSanitize('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle r="1"/></svg>').includes('onload')"""))
        p.locator("[data-ca-close]").click()
        p.locator('[data-shelf-action="studio"]').click()
        p.locator('[data-shelf-action="spine-new"]').click()
        p.locator('[data-shelf-action="spine-add:image"]').click()
        p.locator('[data-shelf-action="spine-choose-asset"]').click()
        p.locator("[data-ca-select]").first.click()
        p.locator("[data-ca-use]").click()
        p.locator('[data-shelf-action="spine-apply-theme"]').click()
        p.locator("#shelfSave").click()
        self.assertEqual(asset_id,p.evaluate("LifeRPGApp.getState().bookLibrary.shelfCustomization.templates[0].layers.find(l=>l.type==='image').assetId"))
        self.assertFalse(p.evaluate("!!LifeRPGApp.getState().bookLibrary.shelfCustomization.templates[0].layers.find(l=>l.type==='image').image"))
        p.add_script_tag(url=f"http://127.0.0.1:{self.server.server_port}/journal-markdown.js")
        p.add_script_tag(url=f"http://127.0.0.1:{self.server.server_port}/book-journal.js")
        p.evaluate("LifeRPGBookJournal.open('asset-book','scrapbook')")
        p.locator("[data-bj-shared-deco]").click()
        p.locator("[data-ca-select]").first.click()
        p.locator("[data-ca-use]").click()
        p.locator("[data-bj-deco-mirror]").click()
        p.locator("[data-bj-save]").click()
        self.assertEqual(asset_id,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries.find(e=>e.bookId==='asset-book').decorations[0].assetId"))
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator('[data-bj-mode="mood"]').click()
        p.locator('[data-bj-mood-picker="sticker"]').click()
        p.locator("[data-bj-mood-shared]").click()
        p.locator("[data-ca-select]").first.click()
        p.locator("[data-ca-use]").click()
        self.assertEqual(asset_id,p.evaluate("LifeRPGApp.getState().bookJournalV1.moodBoards[0].items[0].assetId"))
        p.locator("[data-bj-mood-mirror]").click()
        p.locator("[data-bj-close]").click()
        for module in ("journal.js","journal-markdown.js","bullet-journal-book.js","bullet-journal-atelier.js"):
            p.add_script_tag(url=f"http://127.0.0.1:{self.server.server_port}/{module}")
        p.evaluate("LifeRPGBulletJournalBook.open()")
        p.locator("[data-bj-atelier-toggle]").click()
        p.locator("[data-bj-atelier-shared]").click()
        p.locator("[data-ca-select]").first.click()
        p.locator("[data-ca-use]").click()
        self.assertEqual(asset_id,p.evaluate("LifeRPGJournalAtelier.getPlacements()[0].assetKey"))
        self.assertEqual(1,p.evaluate("LifeRPGCreativeAssets.list().length"))
        p.evaluate("LifeRPGCreativeAssets.open()")
        p.locator("[data-ca-select]").first.click()
        p.once("dialog",lambda d:d.accept())
        p.locator("[data-ca-delete]").click()
        self.assertIn("used",p.locator("[data-ca-status]").inner_text())
        self.assertEqual(1,p.evaluate("LifeRPGCreativeAssets.list().length"))
        p.locator("[data-ca-close]").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGCreativeAssets")
        self.assertEqual(asset_id,p.evaluate("LifeRPGCreativeAssets.list()[0].id"))
        self.assertEqual(1,p.evaluate("LifeRPGCreativeAssets.list().length"))

    def test_shelf_decorations_roundtrip(self):
        p = self.page
        p.add_style_tag(url=f"http://127.0.0.1:{self.server.server_port}/book-catalog.css")
        p.add_style_tag(url=f"http://127.0.0.1:{self.server.server_port}/creative-assets.css")
        p.evaluate("""() => {
          LifeRPGApp.getState().bookLibrary.items.push(
            {id:'deco-a',title:'Alpha',author:'Example',status:'reading'},
            {id:'deco-b',title:'Beta',author:'Example',status:'finished'});
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        p.locator('[data-library-view="shelf"]').click()
        p.locator("#libraryStatusFilter").select_option("all")
        p.locator('[data-shelf-action="decorate"]').click()
        p.locator('[data-shelf-action="decor-add:plant"]').click()
        p.locator('[data-shelf-field="decor.before"]').select_option("deco-a")
        p.locator('[data-shelf-field="decor.mirror"]').check()
        p.locator('[data-shelf-action="decor-add:gap"]').click()
        p.locator('[data-shelf-field="decor.before"]').select_option("deco-b")
        p.locator("#shelfCancel").click()
        self.assertEqual(0,p.locator("#libraryBoard .shelf-decor-slot").count())
        p.locator('[data-shelf-action="decorate"]').click()
        p.locator('[data-shelf-action="decor-add:plant"]').click()
        p.locator('[data-shelf-field="decor.before"]').select_option("deco-a")
        p.locator('[data-shelf-field="decor.mirror"]').check()
        p.locator('[data-shelf-action="decor-add:gap"]').click()
        p.locator('[data-shelf-field="decor.before"]').select_option("deco-b")
        p.locator('[data-shelf-action="decor-shared"]').click()
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="#9876AB"/></svg>'
        p.locator("[data-ca-file]").set_input_files({"name":"shelf.svg","mimeType":"image/svg+xml","buffer":svg})
        p.wait_for_function("LifeRPGCreativeAssets.list().length===1")
        p.locator("[data-ca-use]").click()
        p.locator('[data-shelf-field="decor.before"]').select_option("")
        p.locator("#shelfSave").click()
        self.assertEqual(3,p.locator("#libraryBoard .shelf-decor-slot").count())
        self.assertEqual(2,p.locator("#libraryBoard [data-library-detail]").count())
        self.assertTrue(p.evaluate("LifeRPGCreativeAssets.used(LifeRPGApp.getState(),LifeRPGCreativeAssets.list()[0].id)"))
        p.locator('[data-shelf-toolbar="theme"]').select_option("pastels")
        self.assertEqual(3,p.locator("#libraryBoard .shelf-decor-slot").count())
        p.locator("#librarySearch").fill("Beta")
        self.assertEqual(2,p.locator("#libraryBoard .shelf-decor-slot").count())
        p.locator("#librarySearch").fill("")
        p.set_viewport_size({"width":390,"height":844})
        self.assertEqual(3,p.locator("#libraryBoard .shelf-decor-slot").count())
        p.locator('[data-shelf-action="arrange"]').click()
        p.locator('[data-shelf-action="new-arrangement"]').click()
        p.locator("#shelfSave").click()
        self.assertEqual(0,p.locator("#libraryBoard .shelf-decor-slot").count())
        p.locator('[data-shelf-toolbar="arrangement"]').select_option("default")
        self.assertEqual(3,p.locator("#libraryBoard .shelf-decor-slot").count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary && window.LifeRPGApp")
        p.evaluate("LifeRPGApp.showView('library')")
        p.locator('[data-library-view="shelf"]').click()
        p.locator("#libraryStatusFilter").select_option("all")
        self.assertEqual(3,p.locator("#libraryBoard .shelf-decor-slot").count())
        self.assertEqual(1,p.evaluate("LifeRPGCreativeAssets.list().length"))
        self.assertTrue(p.evaluate("LifeRPGApp.getState().bookLibrary.shelfCustomization.arrangements[0].decorations[0].mirror"))

    def test_mixed_media_import_and_quick_classification(self):
        p = self.page
        p.locator("#bulkAddBooksButton").click()
        p.locator("#bookPasteTab").click()
        p.locator("#bookBulkText").fill("Example Manga 1 | Writer | 190 | Example Manga | 1 | | owned | physical | Manga | | | | | manga | finished\nExample Manga 2 | Writer | 200 | Example Manga | 2 | | owned | physical | | | | | | book | want\nNovel | Writer | 300 | | | | unowned | kindle | | | | | | book | reading")
        p.locator("#bookBulkSubmit").click()
        before = p.evaluate("LifeRPGLibrary.getItems()")
        self.assertEqual(["manga", "book", "book"], [x["kind"] for x in before])
        self.assertEqual(["finished", "want", "reading"], [x["status"] for x in before])
        self.assertIsNone(before[0]["finishedAt"])
        p.locator("#libraryBulkEditOpen").click()
        p.locator("#libraryBulkEditSearch").fill("Example Manga")
        p.locator("#libraryBulkEditAll").check()
        p.locator("#libraryBulkEdit-kind").select_option("manga")
        p.locator("#libraryBulkEdit-status").select_option("finished")
        p.locator("#libraryBulkEditApply").click()
        p.locator("#libraryBulkEditSave").click()
        after = p.evaluate("LifeRPGLibrary.getItems()")
        self.assertEqual([x["id"] for x in before], [x["id"] for x in after])
        self.assertEqual(["manga", "manga", "book"], [x["kind"] for x in after])
        self.assertEqual(["finished", "finished", "reading"], [x["status"] for x in after])
        self.assertIsNone(after[1]["finishedAt"])
        self.assertEqual(before[1]["currentPage"], after[1]["currentPage"])
        self.assertEqual([], p.evaluate("LifeRPGApp.getState().bookLibrary.logs"))

    def test_quick_edit_series_suggestions_filters_and_purpose(self):
        p = self.page
        p.set_viewport_size({"width": 1280, "height": 900})
        p.add_style_tag(path=str(ROOT / "styles.css"))
        p.add_style_tag(path=str(ROOT / "book-catalog.css"))
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          for(const [id,title,author] of [["a1","Example Cycle 1","Writer"],["a2","Example Cycle 2","Writer"],["a3","Example Cycle 3","Writer"],["different","Example Cycle 4","Other"],["single","Knowledge Example","Writer"]]){
            s.bookLibrary.items.push({id,title,author,kind:"book",role:"fun",status:"want",source:"physical",ownership:"owned",createdAt:Date.now(),updatedAt:Date.now(),currentPage:12,totalPages:190,finishedAt:null});
          }
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        p.locator("#libraryBulkEditOpen").click()
        dialog=p.locator("#libraryBulkEditDialog")
        self.assertGreater(dialog.bounding_box()["width"],1100)
        self.assertGreater(p.locator("#libraryBulkEditAll").bounding_box()["width"],20)
        p.locator("#libraryBulkFilter-structure").select_option("series")
        group=p.locator(".library-edit-group").filter(has_text="Example Cycle")
        self.assertEqual(1,group.count())
        self.assertIn("Suggested series",group.inner_text())
        group.locator("[data-group-manga]").click()
        group.locator("[data-select-group]").check()
        p.locator("#libraryBulkEdit-role").select_option("japanese")
        p.locator("#libraryBulkEdit-status").select_option("finished")
        p.locator("#libraryBulkEditApply").click()
        group.locator("[data-expand-group]").click()
        p.locator('[data-classification-id="a2"] [data-field="status"]').select_option("want")
        group.locator("[data-group-done]").click()
        self.assertEqual(0,group.count())
        p.locator("#libraryBulkEditSave").click()
        self.assertTrue(dialog.is_visible())
        items=p.evaluate("LifeRPGLibrary.getItems()")
        by_id={x["id"]:x for x in items}
        self.assertEqual("manga",by_id["a1"]["kind"])
        self.assertEqual("Example Cycle",by_id["a1"]["series"])
        self.assertEqual("2",by_id["a2"]["seriesNumber"])
        self.assertEqual("want",by_id["a2"]["status"])
        self.assertEqual("finished",by_id["a3"]["status"])
        self.assertIsNone(by_id["a3"]["finishedAt"])
        self.assertEqual("japanese",by_id["a1"]["role"])
        self.assertEqual(12,by_id["a1"]["currentPage"])
        self.assertEqual("book",by_id["different"]["kind"])
        p.locator("#libraryBulkFilter-review").select_option("reviewed")
        self.assertEqual(1,group.count())
        p.locator("#libraryBulkFilter-review").select_option("pending")
        p.locator("#libraryBulkFilter-structure").select_option("single")
        p.locator("#libraryBulkEditSearch").fill("Knowledge Example")
        p.locator('[data-classification-id="single"] [data-field="role"]').select_option("knowledge")
        p.locator("#libraryBulkEditSave").click()
        self.assertEqual("knowledge",p.evaluate("LifeRPGLibrary.findBook('single').role"))

    def test_catalog_search_series_import_and_duplicate_safety(self):
        # Simulated independent providers (no personal data or live third-party calls).
        def google(route):
            route.fulfill(json={"items": [{"id":"g1", "volumeInfo":{
                "title":"Moon One", "authors":["Example Writer"], "pageCount":315
            }}, {"id":"g2", "volumeInfo":{
                "title":"Moon Two", "authors":["Example Writer"], "pageCount":400
            }}]}, headers={"Access-Control-Allow-Origin":"*"})
        self.context.route("https://www.googleapis.com/books/v1/volumes?**", google)
        self.context.route("https://openlibrary.org/search.json?**", lambda route:
            route.fulfill(status=429, json={}, headers={"Access-Control-Allow-Origin":"*"}))
        self.context.route("https://www.wikidata.org/w/api.php?**", lambda route:
            route.fulfill(json={"search":[{"id":"Q123","label":"Moon Cycle","description":"book series"}]},
                          headers={"Access-Control-Allow-Origin":"*"}))
        self.context.route("https://query.wikidata.org/sparql?**", lambda route:
            route.fulfill(json={"results":{"bindings":[
                {"work":{"value":"http://www.wikidata.org/entity/Q1"},"workLabel":{"value":"Moon One"},
                 "authorLabel":{"value":"Example Writer"},"ordinal":{"value":"1"}},
                {"work":{"value":"http://www.wikidata.org/entity/Q2"},"workLabel":{"value":"Moon Two"},
                 "authorLabel":{"value":"Example Writer"},"ordinal":{"value":"2"}},
                {"work":{"value":"http://www.wikidata.org/entity/Q3"},"workLabel":{"value":"Moon Three"},
                 "authorLabel":{"value":"Example Writer"},"ordinal":{"value":"3"}}
            ]}}, headers={"Access-Control-Allow-Origin":"*"}))
        self.page.locator("#addBookButton").click()
        self.page.locator("#bookLookupQuery").fill("Moon One")
        self.page.locator("#bookLookupSearch").click()
        self.page.locator("#bookLookupResults").get_by_text("Moon One", exact=True).wait_for()
        self.assertIn("temporarily unavailable", self.page.locator("#bookLookupStatus").inner_text())
        self.page.locator("#bookLookupResults [data-book-lookup-use]").first.click()
        self.assertEqual("315", self.page.locator("#bookTotalPages").input_value())
        self.page.locator('input[name="bookStatus"][value="reading"]').check()
        self.page.locator("#bookCurrentPage").fill("25")
        self.page.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        old_id = self.page.evaluate("LifeRPGLibrary.getItems()[0].id")
        self.page.locator("#bulkAddBooksButton").click()
        self.page.locator("#bookCatalogQuery").fill("Moon Cycle")
        self.page.locator("#bookSeriesFind").click()
        self.page.locator("#bookCatalogSeriesMatches button").first.click()
        self.page.locator("#bookCatalogRows").get_by_text("Already in library").wait_for()
        self.page.wait_for_function("document.querySelector('#bookCatalogStatus').textContent.includes('linked volumes')")
        self.assertEqual(2, self.page.locator("#bookCatalogRows input[type=checkbox]:checked").count())
        self.page.locator("#bookBulkSubmit").click()
        self.page.wait_for_function("LifeRPGLibrary.getItems().length === 3")
        items = self.page.evaluate("LifeRPGLibrary.getItems()")
        old = next(book for book in items if book["id"] == old_id)
        self.assertEqual(25, old["currentPage"])
        second = next(book for book in items if book["title"] == "Moon Two")
        self.assertEqual(400, second["totalPages"])
        self.assertEqual("Moon Cycle", second["series"])
        self.assertEqual("2", second["seriesNumber"])
        third = next(book for book in items if book["title"] == "Moon Three")
        self.assertIsNone(third["totalPages"])
        self.page.locator("#bulkAddBooksButton").click()
        self.page.locator("#bookPasteTab").click()
        self.page.locator("#bookBulkText").fill("A pasted book — Example Writer")
        self.page.locator("#bookBulkSubmit").click()
        self.page.wait_for_function("LifeRPGLibrary.getItems().length === 4")

    def test_ownership_tsv_review_and_series_dnf(self):
        self.page.locator("#addBookButton").click()
        self.page.locator("#bookTitle").fill("The Long Novele")
        self.page.locator("#bookAuthor").fill("Example Writer")
        self.page.locator('input[name="bookStatus"][value="reading"]').check()
        self.page.locator("#bookAdvancedDetails").evaluate("(el) => el.open = true")
        self.page.locator("#bookTotalPages").fill("300")
        self.page.locator("#bookCurrentPage").fill("42")
        self.page.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        old_id = self.page.evaluate("LifeRPGLibrary.getItems()[0].id")
        self.page.locator("#bulkAddBooksButton").click()
        self.page.locator("#bookPasteTab").click()
        contents = "Title\tAuthor\tPages\tSeries\tVolume\tISBN\tOwnership\tFormat\nThe Long Novel\tExample Writer\t350\tCycle\t1\t\towned\tkindle\nNext Novel\tExample Writer\t200\tCycle\t2\t\tunowned\tkindle"
        self.page.locator("#bookBulkFile").set_input_files({"name":"library.tsv","mimeType":"text/tab-separated-values","buffer":contents.encode()})
        choice = self.page.locator("#bookBulkReview select")
        choice.wait_for()
        self.assertTrue(self.page.locator("#bookBulkSubmit").is_disabled())
        choice.select_option(old_id)
        self.page.locator("#bookBulkSubmit").click()
        self.page.wait_for_function("LifeRPGLibrary.getItems().length === 2")
        items = self.page.evaluate("LifeRPGLibrary.getItems()")
        old = next(book for book in items if book["id"] == old_id)
        self.assertEqual((42, 300, "reading", "owned", "kindle", "Cycle"), (old["currentPage"], old["totalPages"], old["status"], old["ownership"], old["ownedSource"], old["series"]))
        new = next(book for book in items if book["id"] != old_id)
        self.assertEqual(("want","unowned","kindle"), (new["status"],new["ownership"],new["source"]))
        self.page.locator("#libraryStatusFilter").select_option("all")
        self.page.locator("#libraryOwnershipFilter").select_option("kindle")
        self.assertEqual(1,self.page.locator(".library-book-card-v16").count())
        self.page.locator("#libraryOwnershipFilter").select_option("all")
        self.page.locator("[data-book-edit='"+old_id+"']").first.click()
        self.page.locator('input[name="bookStatus"][value="dnf"]').check()
        self.page.locator("#bookDnfSeries").check()
        self.page.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        self.page.locator("#libraryStatusFilter").select_option("dnf")
        self.assertEqual(1,self.page.locator(".library-dnf-group").count())
        self.assertEqual(["dnf","dnf"],self.page.evaluate("LifeRPGLibrary.getItems().map(x=>x.status)"))
        self.page.reload(wait_until="domcontentloaded")
        self.page.wait_for_function("window.LifeRPGLibrary")
        self.assertEqual("owned",self.page.evaluate("(id)=>LifeRPGLibrary.getItems().find(x=>x.id===id).ownership",old_id))

    def test_reading_map_sort_spread_and_scroll_restoration(self):
        p=self.page
        # Exercise the actual page lock and lazy Journal dialog, not only markup.
        p.add_style_tag(path=str(ROOT/"styles.css"))
        p.add_style_tag(path=str(ROOT/"book-catalog.css"))
        p.add_style_tag(path=str(ROOT/"book-journal.css"))
        p.add_script_tag(path=str(ROOT/"modal-manager.js"))
        p.add_script_tag(path=str(ROOT/"journal-markdown.js"))
        p.add_script_tag(path=str(ROOT/"book-journal.js"))
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), now=Date.now();
          s.bookLibrary={schemaVersion:4,items:Array.from({length:90},(_,i)=>({
            id:'map-'+i,title:'Book '+String(i).padStart(2,'0'),author:i%2?'Baker':'Adams',
            kind:'book',status:i%6===0?'finished':i%6===1?'dnf':i%6===2?'reading':'want',
            ownership:'owned',ownedSource:'kindle',source:'kindle',role:'fun',
            series:i<3?'Sample series':'',seriesNumber:i<3?String(i):'',
            totalPages:300,currentPage:i%6===0?300:0,createdAt:now,updatedAt:now
          })),logs:[]};
          s.bookJournalV1={schemaVersion:1,entries:[{bookId:'map-78',ratings:{overall:4.5,plot:4},
             prompts:{review:'A thoughtful review.'},notes:[{id:'note-1',text:'My diary note.'}],
             quotes:[{id:'quote-1',text:'A quote.'}],receipts:{}}]};
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        p.locator('[data-library-view="overview"]').click()
        self.assertEqual("all",p.locator("#libraryStatusFilter").input_value())
        self.assertEqual(90,p.locator(".library-map-book").count())
        self.assertEqual(15,p.locator(".library-map-book.map-status-finished").count())
        self.assertEqual(15,p.locator(".library-map-book.map-status-dnf").count())
        card=p.locator('[data-library-detail="map-78"]')
        self.assertIn("4.5/5",card.inner_text())
        self.assertIn("1 note",card.inner_text())
        p.locator("#librarySort").select_option("title-desc")
        self.assertEqual("map-89",p.locator(".library-map-book").first.get_attribute("data-library-detail"))
        p.locator("#librarySort").select_option("author")
        self.assertEqual("map-0",p.locator(".library-map-book").first.get_attribute("data-library-detail"))
        self.assertEqual("map-88",p.locator(".library-map-book").nth(44).get_attribute("data-library-detail"))
        p.locator("#librarySort").select_option("series")
        self.assertEqual("map-0",p.locator(".library-map-book").first.get_attribute("data-library-detail"))
        p.locator("#librarySort").select_option("title")
        # Reach a late book without allowing Playwright to auto-scroll it again.
        p.evaluate("""() => {const e=document.querySelector('[data-library-detail="map-78"]'); window.scrollTo({top:e.getBoundingClientRect().top+scrollY-180,behavior:'instant'});}""")
        p.wait_for_function("window.scrollY > 500")
        before=p.evaluate("window.scrollY")
        card.click()
        self.assertEqual(2,p.locator("#libraryBookDetail .library-book-page").count())
        self.assertEqual("Book 78",p.locator(".library-spread-title h2").text_content())
        self.assertIn("4.5",p.locator(".library-spread-overall").inner_text())
        p.locator("#libraryBookDetailClose").click()
        p.wait_for_function("!document.documentElement.classList.contains('rpg-modal-open')")
        self.assertLessEqual(abs(p.evaluate("window.scrollY")-before),3)
        self.assertEqual("title",p.locator("#librarySort").input_value())
        # Native ESC and going from book details to the lazily mounted journal
        # must also restore scroll rather than keep body fixed or jump to top.
        card.click()
        p.keyboard.press("Escape")
        p.wait_for_function("!document.documentElement.classList.contains('rpg-modal-open')")
        self.assertLessEqual(abs(p.evaluate("window.scrollY")-before),3)
        card.click()
        p.locator('#libraryBookDetail [data-open-book-journal="map-78"]:not([data-journal-tab])').click()
        p.wait_for_selector("#bookJournalDialog[open]")
        self.assertEqual(2,p.locator(".bj-reading-page").count())
        self.assertIn("My Ratings",p.locator(".bj-reading-book").inner_text())
        p.locator(".bj-reading-register").get_by_role("button",name="Review",exact=True).click()
        self.assertIn("A thoughtful review.",p.locator(".bj-reading-book").inner_text())
        self.assertEqual(0,p.locator(".bj-reading-register").get_by_role("button",name="Characters",exact=True).count())
        p.locator("[data-bj-nav] [data-bj-tab=characters]").click()
        self.assertTrue(p.locator("[data-bj-add-character]").is_visible())
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        p.locator(".bj-reading-register").get_by_role("button",name="Overview",exact=True).click()
        p.locator(".bj-reading-page").first.locator("[data-bj-tab='ratings']").click()
        p.locator('[data-bj-rating="overall"]').select_option("5")
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-close]").click()
        p.wait_for_function("!document.documentElement.classList.contains('rpg-modal-open')")
        self.assertLessEqual(abs(p.evaluate("window.scrollY")-before),3)
        self.assertIn("5/5",card.inner_text())
        self.assertEqual(90,p.locator(".library-map-book").count())
        # This fixture deliberately strips the cloud-sign-in scripts. On mobile,
        # hide only that uninitialized fixture gate; production auth is untouched.
        p.locator("#mobileCloudGate").evaluate("(e)=>e.classList.add('hidden')")
        p.set_viewport_size({"width":390,"height":780})
        card.click()
        p.wait_for_selector("#libraryBookDetail[open]")
        self.assertEqual(1,p.locator(".library-open-book").evaluate("(el)=>getComputedStyle(el).gridTemplateColumns.split(' ').length"))
        self.assertLessEqual(p.locator("#libraryBookDetailBody").evaluate("(e)=>e.scrollWidth-e.clientWidth"),2)
        p.locator("#libraryBookDetailClose").click()

    def test_book_shelves_compact_gallery_paste_and_progress(self):
        self.page.locator("#bulkAddBooksButton").click()
        self.page.locator("#bookPasteTab").click()
        self.page.locator("#bookBulkText").fill("\n".join(f"Book {n} | Test Author | {n*50+100} | Test Series | {n}" for n in range(1,7)))
        self.page.locator("#bookBulkSubmit").click()
        self.page.wait_for_function("LifeRPGLibrary.getItems().length === 6")
        self.page.locator('[data-library-status="want"]').click()
        self.page.locator('[data-library-view="grid"]').click()
        self.assertEqual(6,self.page.locator(".library-gallery-book").count())
        self.page.add_style_tag(path=str(ROOT/"book-catalog.css"))
        self.page.locator('[data-library-view="shelf"]').click()
        self.assertEqual(6,self.page.locator(".library-shelf-spine").count())
        spines=self.page.locator(".library-shelf-spine")
        first_book=spines.filter(has=self.page.locator(".shelf-spine-title",has_text="Book 1"))
        self.assertEqual("Book 1",first_book.locator(".shelf-spine-title").inner_text().replace("\n"," "))
        self.assertEqual("Test Series",first_book.locator(".shelf-spine-subtitle").inner_text())
        self.assertTrue(spines.evaluate_all("""els => els.every(el => {
            const spine=el.getBoundingClientRect();
            return [".shelf-spine-textblock",".shelf-spine-number"].every(sel => {
                const r=el.querySelector(sel).getBoundingClientRect();
                return Math.abs(r.x+r.width/2-spine.x-spine.width/2)<2;
            });
        })"""))
        self.page.locator(".library-shelf-spine").first.click()
        self.page.locator("#libraryBookDetail [data-book-start]").click()
        self.page.locator("#libraryBookDetailClose").click()
        self.assertEqual(5,self.page.locator(".library-shelf-spine").count())
        self.page.locator('[data-library-status="reading"]').click()
        self.assertEqual(1,self.page.locator(".library-shelf-spine").count())
        self.page.locator(".library-shelf-spine").first.click()
        self.page.locator('#libraryBookDetail [data-book-log-type="pages"][data-book-log-amount="10"]').click()
        self.assertEqual(10,self.page.evaluate("LifeRPGLibrary.getItems().find(x=>x.status==='reading').currentPage"))
        self.page.locator("#libraryBookDetail [data-book-edit]").click()
        self.page.locator('input[name="bookStatus"][value="finished"]').check()
        self.page.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        self.page.locator('[data-library-status="finished"]').click()
        self.assertEqual(1,self.page.locator(".library-shelf-spine").count())
        self.page.reload(wait_until="domcontentloaded")
        self.page.wait_for_function("window.LifeRPGLibrary")
        self.page.evaluate("LifeRPGApp.showView('library')")
        self.page.locator('[data-library-status="finished"]').click()
        self.assertEqual(1,self.page.locator(".library-shelf-spine").count())
        self.assertEqual(6,self.page.evaluate("LifeRPGLibrary.getItems().length"))

    def test_catalog_author_filter_typos_and_fresh_results(self):
        # The author-only retry returns books, not unrelated series.
        def google(route):
            from urllib.parse import urlparse, parse_qs
            q=parse_qs(urlparse(route.request.url).query).get("q",[""])[0]
            items=[]
            if "inauthor:moon" in q:
                items=[{"id":"one","volumeInfo":{"title":"The Alpha of Bleake Isle (Dragonkin Book One)","authors":["Kathryn Moon"],"pageCount":426}},
                       {"id":"two","volumeInfo":{"title":"The Alpha of Grave Hills","subtitle":"Dragonkin Book 2","authors":["Kathryn Moon"],"pageCount":376}},
                       {"id":"wrong","volumeInfo":{"title":"Unrelated","authors":["Other Moon"]}}]
            elif "different" in q:
                items=[{"id":"fresh","volumeInfo":{"title":"Different Novel","authors":["New Author"]}}]
            route.fulfill(json={"items":items},headers={"Access-Control-Allow-Origin":"*"})
        self.context.route("https://www.googleapis.com/books/v1/volumes?**",google)
        self.context.route("https://openlibrary.org/search.json?**",lambda route:route.fulfill(json={"docs":[]},headers={"Access-Control-Allow-Origin":"*"}))
        self.context.route("https://www.wikidata.org/w/api.php?**",lambda route:route.fulfill(json={"search":[{"id":"Q123","label":"Dragonkin","description":"fictional species"}]},headers={"Access-Control-Allow-Origin":"*"}))
        self.page.locator("#bulkAddBooksButton").click()
        self.page.locator("#bookCatalogQuery").fill("Dragonkin")
        self.page.locator("#bookCatalogAuthor").fill("Catherine Moon")
        self.page.locator("#bookSeriesFind").click()
        self.page.wait_for_function("document.querySelector('#bookCatalogStatus').textContent.includes('2 catalog volumes')")
        self.assertEqual(2,self.page.locator("#bookCatalogRows input[type=checkbox]:checked").count())
        self.assertEqual(0,self.page.locator("#bookCatalogSeriesMatches button").count())
        self.page.locator("#bookCatalogQuery").fill("Different")
        self.page.locator("#bookCatalogAuthor").fill("")
        self.page.locator("#bookCatalogFind").click()
        self.page.wait_for_function("document.querySelector('#bookCatalogStatus').textContent.includes('1 matches')")
        self.assertEqual(2,self.page.locator("#bookCatalogRows").get_by_text("Selected in an earlier search").count())
        self.assertEqual(1,self.page.locator('#bookCatalogRows input[value="Different Novel"]').count())
        self.page.locator("#bookBulkSubmit").click()
        self.assertEqual(2,self.page.evaluate("LifeRPGLibrary.getItems().length"))

    def test_fanfiction_add_and_caught_up_does_not_finish(self):
        self.page.locator("#addBookButton").click()
        self.page.locator("#bookKind").select_option("fanfiction")
        self.assertTrue(self.page.locator("#bookKindDetails").is_visible())
        self.assertFalse(self.page.locator("#bookLookupPanel").is_visible())
        self.page.locator("#bookTitle").fill("Synthetic AO3 Work")
        self.page.locator("#bookAuthor").fill("ExampleWriter")
        self.page.locator("#bookExternalUrl").fill("https://archiveofourown.org/works/123")
        self.page.locator("#bookCurrentChapter").fill("2")
        self.page.locator("#bookTotalChapters").fill("3")
        self.page.locator("#bookPublicationStatus").select_option("ongoing")
        self.page.locator('input[name="bookStatus"][value="reading"]').check()
        self.page.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        self.page.wait_for_function("LifeRPGLibrary.getItems().some(x=>x.title==='Synthetic AO3 Work')")
        self.assertEqual(2, self.page.evaluate("LifeRPGLibrary.getItems().find(x=>x.title==='Synthetic AO3 Work').currentChapter"))
        self.page.locator('#libraryBoard [data-book-log-type="chapter"]').click()
        work = self.page.evaluate("LifeRPGLibrary.getItems().find(x=>x.title==='Synthetic AO3 Work')")
        self.assertEqual(3, work["currentChapter"])
        self.assertEqual("reading", work["status"])
        self.assertTrue(self.page.locator("#libraryBoard").get_by_text("Caught up", exact=False).count() > 0)
        self.assertTrue(self.page.locator("#libraryBoard a[href='https://archiveofourown.org/works/123']").count() > 0)

    def test_manhwa_volume_tracking_and_filters(self):
        self.page.evaluate("LifeRPGLibrary.openBook()")
        self.page.locator("#bookKind").select_option("manhwa")
        self.page.locator("#bookProgressUnit").select_option("volumes")
        self.assertTrue(self.page.locator("#bookVolumeDetails").is_visible())
        self.page.locator("#bookTitle").fill("Synthetic Manhwa")
        self.page.locator("#bookCurrentVolume").fill("1")
        self.page.locator("#bookTotalVolumes").fill("8")
        self.page.locator('input[name="bookStatus"][value="reading"]').check()
        self.page.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        self.page.locator('[data-library-kind="manhwa"]').click()
        self.assertEqual(1, self.page.locator("#libraryBoard .library-book-card-v16").count())
        self.page.locator('#libraryBoard [data-book-log-type="volume"]').click()
        item = self.page.evaluate("LifeRPGLibrary.getItems().find(x=>x.title==='Synthetic Manhwa')")
        self.assertEqual("manhwa", item["kind"])
        self.assertEqual(2, item["currentVolume"])
        self.assertEqual(0, item["currentChapter"])
        self.assertEqual("reading", item["status"])

    def test_ao3_bookmarklet_import_want_to_read_without_overwriting_progress(self):
        bookmarklet = self.page.locator("#libraryAo3Bookmarklet").get_attribute("href")
        self.assertTrue(bookmarklet.startswith("javascript:"))
        ao3_fixture = '''<!doctype html><html><body>
          <h2 class="title heading">The Synthetic Story</h2>
          <h3 class="byline heading"><a rel="author">TestWriter</a></h3>
          <h5 class="fandom heading"><a class="tag">My Hero Academia</a></h5>
          <dl><dd class="chapters">5/?</dd></dl>
          <button id="sendToLifeRpg">Add to Life RPG</button>
        </body></html>'''
        self.context.route("https://archiveofourown.org/works/123", lambda route:
            route.fulfill(body=ao3_fixture, content_type="text/html"))
        ao3 = self.context.new_page()
        ao3.goto("https://archiveofourown.org/works/123")
        ao3.evaluate("""code => document.getElementById('sendToLifeRpg').addEventListener('click',
            () => (0, eval)(code.slice('javascript:'.length)))""", bookmarklet)

        with self.context.expect_page() as new_page:
            ao3.locator("#sendToLifeRpg").click()
        imported = new_page.value
        imported.on("pageerror", lambda error: self.errors.append(str(error)))
        imported.wait_for_function("window.LifeRPGLibrary && document.querySelector('#bookDialog').open")
        self.assertEqual("The Synthetic Story", imported.locator("#bookTitle").input_value())
        self.assertEqual("TestWriter", imported.locator("#bookAuthor").input_value())
        self.assertEqual("My Hero Academia", imported.locator("#bookFandom").input_value())
        self.assertEqual("5", imported.locator("#bookTotalChapters").input_value())
        self.assertEqual("ongoing", imported.locator("#bookPublicationStatus").input_value())
        self.assertTrue(imported.locator('input[name="bookStatus"][value="want"]').is_checked())
        self.assertEqual(0, imported.evaluate("LifeRPGLibrary.getItems().length"), "import does not save before confirmation")
        imported.locator('input[name="bookStatus"][value="reading"]').check()
        imported.locator("#bookCurrentChapter").fill("2")
        imported.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        self.assertEqual(1, imported.evaluate("LifeRPGLibrary.getItems().length"))

        with self.context.expect_page() as second_page:
            ao3.locator("#sendToLifeRpg").click()
        existing = second_page.value
        existing.on("pageerror", lambda error: self.errors.append(str(error)))
        existing.wait_for_function("window.LifeRPGLibrary && document.querySelector('#bookDialog').open")
        self.assertEqual("2", existing.locator("#bookCurrentChapter").input_value())
        self.assertTrue(existing.locator('input[name="bookStatus"][value="reading"]').is_checked())
        self.assertEqual(1, existing.evaluate("LifeRPGLibrary.getItems().length"), "same AO3 work is not duplicated")


if __name__ == "__main__":
    unittest.main()
