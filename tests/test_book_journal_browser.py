"""Real app/Library/Skills/Book Journal in an isolated browser, no Firebase."""
import functools
import json
import os
import http.server
import pathlib
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

class BookJournalBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True, args=["--no-sandbox"], executable_path=os.environ.get("CHROMIUM_PATH"))
        html = (ROOT / "index.html").read_text()
        html = re.sub(r"<script\b[^>]*>.*?</script>", "", html, flags=re.S)
        html = re.sub(r"<link\b[^>]*>", "", html)
        cls.html = html.replace("</body>",
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/ui-chrome.css"><link rel="stylesheet" href="/book-journal.css"><link rel="stylesheet" href="/book-catalog.css">'
            '<style>.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>'
            '<script src="/data/quests.js"></script><script src="/pako.min.js"></script>'
            '<script src="/app.js"></script><script src="/modal-manager.js"></script><script src="/library.js"></script><script src="/journal-markdown.js"></script><script src="/book-journal.js"></script>'
            '<script src="/skills.js"></script><script src="/activity-log.js"></script></body>')

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.context = self.browser.new_context(service_workers="block", viewport={"width":1200,"height":920})
        self.addCleanup(self.context.close)
        self.context.route("**/*", self.route)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.goto(f"http://127.0.0.1:{self.server.server_port}/", wait_until="domcontentloaded")
        self.page.wait_for_function("window.LifeRPGApp && window.LifeRPGLibrary && window.LifeRPGBookJournal && window.LifeRPGSkills")
        self.page.evaluate("""() => {
          const s=LifeRPGApp.getState(), now=Date.now();
          s.bookLibrary={schemaVersion:4,items:[
            {id:"m",title:"Synthetic Manga",kind:"manga",source:"physical",role:"fun",status:"reading",progressUnit:"volumes",currentVolume:2,totalVolumes:8,notes:"Keep original notes",createdAt:now,updatedAt:now},
            {id:"audio",title:"Synthetic Audiobook",kind:"book",source:"audio",role:"fun",status:"finished",finishedAt:now,createdAt:now,updatedAt:now}
          ],logs:[{id:"old-log",bookId:"m",at:now,volumes:2}]};
          LifeRPGApp.saveState();LifeRPGApp.showView("library");LifeRPGApp.renderAll();
        }""")
        self.page.locator('[data-library-detail="m"]').click()
        self.page.locator('#libraryBookDetail [data-open-book-journal="m"]:not([data-journal-tab])').click()
        self.page.wait_for_selector("#bookJournalDialog[open]")
        self.assertEqual(2, self.page.locator(".bj-reading-page").count())
        self.page.locator(".bj-reading-page [data-bj-tab=thoughts]").click()
        self.assertTrue(self.page.locator("[data-bj-prompt=review]").is_visible())
        self.page.locator("[data-bj-nav] [data-bj-tab=ratings]").click()

    def tearDown(self):
        self.assertEqual([], self.errors)

    def route(self, route):
        origin=f"http://127.0.0.1:{self.server.server_port}/"
        if route.request.url == origin:
            route.fulfill(body=self.html,content_type="text/html")
        elif not route.request.url.startswith(origin) or route.request.resource_type in ("image","media","font"):
            route.abort()
        else:
            route.continue_()

    def count(self):
        return self.page.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='book-journal').length")


    def test_journal_categories_are_independent_and_persistent(self):
        p=self.page
        p.evaluate("""() => {const s=LifeRPGApp.getState();s.bookLibrary.items.push(
            {id:'k',title:'Knowledge',kind:'book',role:'knowledge',status:'finished'},
            {id:'j',title:'Japanese',kind:'book',role:'japanese',status:'finished'},
            {id:'u',title:'Unclassified',kind:'book',status:'finished'});
            LifeRPGApp.saveState();LifeRPGBookJournal.open();}""")
        p.locator("[data-bj-mode=shelf]").click()
        self.assertEqual({"audio","u"},set(p.locator("[data-bj-open]").evaluate_all("els=>els.map(e=>e.dataset.bjOpen)")))
        p.locator("[data-bj-category=manga]").check()
        self.assertTrue(p.locator("[data-bj-open=m]").is_visible())
        p.locator("[data-bj-category=knowledge]").check()
        self.assertTrue(p.locator("[data-bj-open=k]").is_visible())
        self.assertEqual(0,p.locator("[data-bj-open=j]").count())
        p.locator("[data-bj-category=japanese]").check()
        self.assertTrue(p.locator("[data-bj-open=j]").is_visible())
        p.locator("[data-bj-category=manga]").uncheck()
        p.reload(wait_until="domcontentloaded")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=shelf]").click()
        self.assertTrue(p.locator("[data-bj-category=knowledge]").is_checked())
        self.assertTrue(p.locator("[data-bj-category=japanese]").is_checked())
        self.assertFalse(p.locator("[data-bj-category=manga]").is_checked())
        self.assertEqual("Keep original notes",p.evaluate("LifeRPGLibrary.findBook('m').notes"))
        p.locator("[data-bj-open=audio]").click()
        p.locator("[data-bj-nav] [data-bj-tab=thoughts]").click()
        self.assertEqual(2,p.locator(".bj-editor-shell .bj-reading-page").count())
        p.locator("[data-bj-prompt=review]").fill("Discard this")
        p.once("dialog",lambda d:d.accept())
        p.locator("[data-bj-cancel-edit]").click()
        self.assertEqual(0,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries?.length||0"))

    def test_collected_reading_journal_index_and_reviews(self):
        p=self.page
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          for(let i=1;i<=7;i++)s.bookLibrary.items.push({id:"review-"+i,title:"Volume "+i,author:"Example",status:"finished",kind:"book",role:"fun",source:"physical",createdAt:Date.now(),updatedAt:Date.now(),historicalStatus:true});
          LifeRPGApp.saveState();LifeRPGBookJournal.open();
        }""")
        self.assertEqual("My Reading Journal",p.locator(".bj-reading-page h2").first.text_content())
        pages=p.locator(".bj-reading-page")
        self.assertEqual(2,pages.count())
        self.assertAlmostEqual(pages.nth(0).bounding_box()["width"],pages.nth(1).bounding_box()["width"],delta=1)
        p.locator(".bj-index-contents [data-bj-chapter=reviews]").click()
        self.assertEqual(6,p.locator(".bj-index-review").count())
        p.locator(".bj-reading-turn button").last.click()
        self.assertEqual(2,p.locator(".bj-index-review").count())
        first_id=p.locator(".bj-index-review").first.get_attribute("data-bj-review")
        next_id=p.locator(".bj-index-review").nth(1).get_attribute("data-bj-review")
        p.locator(".bj-index-review").first.click()
        self.assertEqual("Book Review",p.locator(".bj-reading-page h2").first.text_content())
        self.assertEqual(first_id,p.evaluate("LifeRPGBookJournal.reviewIndexRows().at(-2).bookId"))
        p.locator("[data-bj-review-step='1']").click()
        self.assertIn(p.evaluate("(id)=>LifeRPGLibrary.findBook(id).title",next_id),p.locator(".bj-reading-page").first.inner_text())
        p.locator("[data-bj-mode=index]").click()
        self.assertEqual(2,p.locator(".bj-index-review").count())
        p.locator(".bj-reading-register [data-bj-journal-spread='0']").click()
        p.locator(".bj-index-contents [data-bj-chapter=adventure]").click()
        self.assertTrue(p.locator("[data-bj-mode=adventure]").get_attribute("aria-pressed")=="true")
        p.locator("[data-bj-mode=index]").click()
        p.locator(".bj-index-contents [data-bj-chapter=bookshelf]").click()
        self.assertFalse(p.locator("#bookJournalDialog").is_visible())
        self.assertEqual("true",p.locator('[data-library-view="shelf"]').get_attribute("aria-pressed"))
        self.assertEqual(0,self.count())

    def test_ny3_today_reading_quick_log(self):
        p=self.page
        p.locator("#bookJournalDialog").evaluate("el=>el.close()")
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), now=Date.now();
          s.bookLibrary.items.push(
            {id:"daily",title:"A rather long fantasy novel for a cozy evening",kind:"book",source:"physical",role:"fun",status:"reading",currentPage:5,totalPages:20,lastReadAt:now,notes:"Keep notes"},
            {id:"listen",title:"Evening audiobook",kind:"book",source:"audio",role:"fun",status:"reading"},
            {id:"last",title:"Almost finished",kind:"book",source:"digital",role:"fun",status:"reading",currentPage:9,totalPages:10},
            {id:"want",title:"Not started",status:"want",kind:"book",role:"fun"});
          s.bookLibrary.logs[0].date="2025-01-01";LifeRPGApp.saveState();LifeRPGApp.showView("basecamp");LifeRPGApp.renderAll();
        }""")
        def mount():
            # The isolated fixture intentionally loads no Firebase/auth scripts.
            # Hide only the fixture’s unresolved sign-in overlay on mobile.
            p.add_style_tag(content="#mobileCloudGate{display:none!important}")
            for css in ["dashboard-v2.css","daily-life-v314cv.css","refocus-navigation.css"]:
                p.add_style_tag(path=str(ROOT/css))
            p.add_script_tag(path=str(ROOT/"refocus-navigation.js"))
            p.wait_for_function("window.LifeRPGRefocusNavigation")
        mount()
        p.set_viewport_size({"width":1440,"height":900})
        card=p.locator(".p2a-reading-log")
        picker=card.locator("select")
        amount=card.locator("input")
        submit=card.locator("[type=submit]")
        status=card.locator("[data-reading-summary]")
        qa=os.environ.get("UX_QA_DIR")
        def screenshot(name,full=False):
            if qa:
                pathlib.Path(qa).mkdir(parents=True,exist_ok=True)
                card.scroll_into_view_if_needed()
                if full:p.screenshot(path=str(pathlib.Path(qa)/name),animations="disabled")
                else:card.screenshot(path=str(pathlib.Path(qa)/name),animations="disabled")
        self.assertTrue(card.is_visible())
        self.assertEqual({"daily","m","listen","last"},set(picker.locator("option").evaluate_all("els=>els.map(e=>e.value)")))
        self.assertEqual("daily",picker.input_value())
        self.assertEqual("1",amount.input_value())
        self.assertIn("One page is enough",status.inner_text())
        self.assertTrue(card.evaluate("""e=>{const f=e.querySelector('input').getBoundingClientRect(),b=e.querySelector('[type=submit]').getBoundingClientRect();return Math.abs(f.bottom-b.bottom)<2 && parseFloat(getComputedStyle(e.querySelector('h2')).fontSize)<22}"""))
        screenshot("ny3-today-before.png",True)
        before=p.evaluate("LifeRPGApp.getState().bookLibrary.logs.length")
        submit.click()
        self.assertIn("one-page goal reached",status.inner_text())
        self.assertIn("1 page",status.inner_text())
        self.assertEqual(6,p.evaluate("LifeRPGLibrary.findBook('daily').currentPage"))
        self.assertEqual(before+1,p.evaluate("LifeRPGApp.getState().bookLibrary.logs.length"))
        self.assertEqual(1,p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='library'&&e.sourceId==='daily').length"))
        self.assertEqual("today-quick-log",p.evaluate("LifeRPGLibrary.getLogs('daily')[0].source"))
        self.assertEqual("Keep notes",p.evaluate("LifeRPGLibrary.findBook('daily').notes"))
        self.assertTrue(p.evaluate("LifeRPGLibrary.logTodayReading('daily','pages',0).skipped"))
        self.assertTrue(p.evaluate("LifeRPGLibrary.logTodayReading('want','pages',1).skipped"))
        self.assertTrue(p.evaluate("LifeRPGLibrary.logTodayReading('daily','volumes',1).skipped"))
        self.assertTrue(p.evaluate("LifeRPGLibrary.logTodayReading('daily','pages',100).skipped"))
        self.assertEqual(before+1,p.evaluate("LifeRPGApp.getState().bookLibrary.logs.length"))
        amount.fill("3")
        p.evaluate("LifeRPGApp.renderAll()")
        self.assertEqual("3",amount.input_value())
        submit.click()
        self.assertIn("4 pages",status.inner_text())
        screenshot("ny3-today-after.png",True)
        card.locator("[data-reading-tracker]").click()
        tracker=p.locator("#bookJournalDialog")
        self.assertTrue(tracker.is_visible())
        self.assertTrue(tracker.locator('[data-bj-track-month="0"][aria-pressed=true]').is_visible())
        day=p.evaluate("LifeRPGLibrary.getLogs('daily')[0].date")
        cell=tracker.locator(f'[data-bj-track-day="{day}"]')
        self.assertEqual("1",cell.get_attribute("data-page-tone"))
        cell.click()
        self.assertIn("4 pages",tracker.locator(".bj-track-day-detail").inner_text())
        screenshot_path=pathlib.Path(qa)/"ny3-tracker-linked.png" if qa else None
        if screenshot_path:p.screenshot(path=str(screenshot_path),animations="disabled")
        tracker.evaluate("el=>el.close()")
        picker.select_option("listen")
        self.assertIn("Minutes listened",card.locator(".p2a-reading-amount").inner_text())
        amount.fill("5");submit.click()
        self.assertIn("5 listening minutes",status.inner_text())
        picker.select_option("m")
        self.assertIn("Volumes read",card.locator(".p2a-reading-amount").inner_text())
        submit.click()
        self.assertEqual(3,p.evaluate("LifeRPGLibrary.findBook('m').currentVolume"))
        picker.select_option("last");submit.click()
        self.assertEqual("finished",p.evaluate("LifeRPGLibrary.findBook('last').status"))
        self.assertEqual(0,picker.locator('option[value="last"]').count())
        self.assertEqual(1,p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='book-finish'&&e.sourceId==='last').length"))
        p.set_viewport_size({"width":390,"height":844})
        picker.select_option("daily")
        self.assertTrue(card.evaluate("e=>e.scrollWidth<=e.clientWidth && e.getBoundingClientRect().right<=innerWidth"))
        screenshot("ny3-today-mobile.png",True)
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary && window.LifeRPGBookJournal")
        p.evaluate("LifeRPGApp.showView('basecamp')")
        mount()
        self.assertIn("5 pages",status.inner_text())
        self.assertEqual(before+5,p.evaluate("LifeRPGApp.getState().bookLibrary.logs.length"))
        self.assertEqual(9,p.evaluate("LifeRPGLibrary.findBook('daily').currentPage"))
        # No reading data is invented by the empty state.
        p.evaluate("""() => {for(const b of LifeRPGApp.getState().bookLibrary.items)if(b.status==='reading')b.status='paused';LifeRPGApp.renderAll();}""")
        self.assertFalse(card.locator("form").is_visible())
        self.assertTrue(card.locator("[data-reading-library]").is_visible())
        screenshot("ny3-no-current-books.png")
        card.locator("[data-reading-library]").click()
        self.assertTrue(p.locator("#view-library").is_visible())

    def test_ny2_chapters_and_twelve_months(self):
        p=self.page
        p.set_viewport_size({"width":1440,"height":900})
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), y=new Date().getFullYear();
          s.bookLibrary.items[0].series="Example Saga";s.bookLibrary.items[0].seriesNumber=1;
          s.bookLibrary.items[1].series="Example Saga";s.bookLibrary.items[1].seriesNumber=2;
          s.bookLibrary.logs.push({id:"ny2-reading",bookId:"m",date:y+"-12-03",pages:1});
          s.bookJournalV1={entries:[{bookId:"m",book:{title:"Synthetic Manga"},quotes:Array.from({length:5},(_,i)=>({id:"q"+i,text:"Memory "+i,comment:"A margin note",favorite:i===4})),characters:[{id:"hero",name:"Example Hero",whyILoveThem:"Kindness"},{id:"friend",name:"Example Friend",personality:"Curious"}]}],moodBoards:[{bookId:null,paper:"rose",items:[{id:"note",kind:"note",text:"A cosy story",x:50,y:45,width:40,angle:-3,color:"rose"}]}]};
          LifeRPGApp.saveState();LifeRPGBookJournal.open();
        }""")
        out=os.environ.get("UX_QA_DIR")
        if out:pathlib.Path(out).mkdir(parents=True,exist_ok=True)
        def snap(name):
            if out:p.screenshot(path=str(pathlib.Path(out)/("ny2-"+name+".png")),animations="disabled")
        def frame():
            pages=p.locator(".bj-reading-book>.bj-reading-page")
            self.assertEqual(2,pages.count())
            left,right=pages.nth(0).bounding_box(),pages.nth(1).bounding_box()
            self.assertAlmostEqual(left["width"],right["width"],delta=2)
            self.assertAlmostEqual(left["x"]+left["width"],right["x"],delta=2)
            self.assertTrue(p.locator("[data-bj-content]").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
        for mode in ("mood","collection","characters","series","wrapped","awards"):
            p.locator(f"[data-bj-nav] [data-bj-mode={mode}]").click()
            frame();snap(mode)
            if mode=="mood":
                self.assertIn("A cosy story",p.locator("[data-bj-mood-stage]").inner_text())
                self.assertTrue(p.locator("[data-bj-mood-picker=note]").is_visible())
            elif mode=="collection":
                # Short quotes now share actual paper space; the final spread
                # is no longer necessarily the third spread.
                seen=[]
                self.assertGreater(p.locator(".bj-collection-entry").count(),2)
                while True:
                    seen.append(p.locator("[data-bj-content]").inner_text())
                    step=p.locator("[data-bj-ny2-step='1']")
                    if step.is_disabled():break
                    step.click()
                self.assertIn("Memory 4","".join(seen))
                p.locator("[data-bj-quote-query]").fill("Memory 1")
                self.assertIn("Memory 1",p.locator("[data-bj-quote-cards]").inner_text())
            elif mode=="series":
                p.locator("[data-bj-series-open]").click()
                frame();snap("series-detail")
                self.assertTrue(p.locator("[data-bj-series-notes]").is_visible())
            elif mode=="wrapped":
                p.locator("[data-bj-ny2-step='1']").click()
                self.assertIn("Rating distribution",p.locator("[data-bj-content]").inner_text())
                snap("wrapped-insights")
                p.locator("[data-bj-ny2-step='1']").click()
                self.assertIn("Books set aside",p.locator("[data-bj-content]").inner_text())
                snap("wrapped-ratings")
            elif mode=="awards":
                p.locator("[data-bj-award-choice=book]").select_option(index=1)
                chosen=p.locator("[data-bj-award-choice=book]").input_value()
                p.locator("[data-bj-ny2-step='1']").click()
                p.locator("[data-bj-ny2-step='1']").click()
                self.assertTrue(p.locator("[data-bj-award-choice=addictive]").is_visible())
                p.locator("[data-bj-ny2-step='-1']").click()
                p.locator("[data-bj-ny2-step='-1']").click()
                self.assertEqual(chosen,p.locator("[data-bj-award-choice=book]").input_value())
        p.locator("[data-bj-nav] [data-bj-mode=tracker]").click()
        frame();snap("tracker-year")
        self.assertEqual("flex",p.locator(".bj-track-legend").evaluate("el=>getComputedStyle(el).display"))
        self.assertEqual(5,p.locator(".bj-track-legend i").count())
        self.assertTrue(p.locator("[data-track-period=year] .bj-track-totals").evaluate("el=>el.getBoundingClientRect().bottom<=el.closest('.bj-reading-paper-content').getBoundingClientRect().bottom+2"))
        tabs=p.locator(".bj-track-register button")
        self.assertEqual(13,tabs.count())
        self.assertEqual(list(range(13)),tabs.evaluate_all("els=>els.map(e=>Number(e.dataset.bjTrackMonth))"))
        for month in range(1,13):
            p.locator(f".bj-track-register [data-bj-track-month='{month}']").click()
            self.assertEqual("true",p.locator(f".bj-track-register [data-bj-track-month='{month}']").get_attribute("aria-pressed"))
        snap("tracker-december")
        p.locator(".bj-track-day[data-page-tone='1']").click()
        self.assertIn("1 pages",p.locator(".bj-track-day-detail").inner_text())
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator(".bj-track-register [data-bj-track-month='12']").is_visible());snap("mobile-tracker")
        p.locator("[data-bj-nav] [data-bj-mode=mood]").click()
        self.assertTrue(p.locator("[data-bj-content]").evaluate("el=>el.scrollWidth<=el.clientWidth+1"));snap("mobile-mood")

    def test_calendar_tracker_and_backdated_reading(self):
        p=self.page
        day=p.evaluate("""() => {
          const s=LifeRPGApp.getState(),d=new Date();d.setDate(d.getDate()-2);
          const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
          s.bookLibrary.items.push({id:"calendar",title:"Calendar Example",kind:"book",source:"physical",role:"fun",status:"reading",currentPage:10,totalPages:300,createdAt:Date.now(),updatedAt:Date.now()});
          s.bookLibrary.logs.push({id:"calendar-old",bookId:"calendar",date:day,pages:10,at:Date.now()});
          LifeRPGApp.saveState();LifeRPGBookJournal.open();return day;
        }""")
        p.locator(".bj-index-contents [data-bj-chapter=tracker]").click()
        p.locator("[data-bj-year]").select_option(day[:4])
        self.assertIn(p.locator("[data-bj-track-day]").count(),[365,366])
        pages=p.locator(".bj-reading-page")
        self.assertAlmostEqual(pages.nth(0).bounding_box()["width"],pages.nth(1).bounding_box()["width"],delta=1)
        p.locator(f'[data-bj-track-day="{day}"]').click()
        self.assertIn("10 p",p.locator(f'[data-bj-track-day="{day}"]').inner_text())
        self.assertIn("Calendar Example",p.locator(".bj-track-day-detail").inner_text())
        p.locator("[data-bj-track-log]").click()
        self.assertEqual(day,p.locator("#bookLogDate").input_value())
        p.locator("#bookLogPicker").select_option("calendar")
        p.locator("#bookLogPages").fill("25")
        p.locator('#bookLogForm button[type=submit]:not([data-log-another])').click()
        p.wait_for_selector("#bookJournalDialog[open] .bj-track-day-detail")
        self.assertIn("35 p",p.locator(f'[data-bj-track-day="{day}"]').inner_text())
        self.assertEqual("2",p.locator(f'[data-bj-track-day="{day}"]').get_attribute("data-page-tone"))
        self.assertEqual(day,p.evaluate("LifeRPGApp.getState().bookLibrary.logs.at(-1).date"))
        self.assertEqual(35,p.evaluate("LifeRPGLibrary.findBook('calendar').currentPage"))

    def test_long_reading_pages_keep_all_text_and_character_notes(self):
        p=self.page
        review="".join(f"Paragraph {i}: This is a longer thought about the book.\n" for i in range(160))
        # Include newlines, Unicode and literal markup; no HTML execution or text loss.
        review += "End of review: <b>literal</b> ✨"
        p.locator("[data-bj-nav] [data-bj-tab=thoughts]").click()
        p.locator("[data-bj-prompt=review]").fill(review)
        p.locator("[data-bj-nav] [data-bj-tab=characters]").click()
        p.locator("[data-bj-add-character]").click()
        p.locator('[data-bj-character="0:name"]').fill("Example character")
        p.locator('[data-bj-character="0:personality"]').fill("Thoughtful and curious. "*120)
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        chunks=[]
        character_chunks=[]
        for _ in range(80):
            for page in p.locator(".bj-reading-page").all():
                review_nodes=page.locator('[data-bj-inline-edit="prompts:review"] .bj-reading-text')
                character_nodes=page.locator('[data-bj-inline-edit^="characters:"] .bj-reading-text')
                chunks.extend(review_nodes.all_text_contents())
                character_chunks.extend(character_nodes.all_text_contents())
                if review_nodes.count() or character_nodes.count():
                    self.assertLessEqual(page.locator(".bj-reading-paper-content").evaluate("el=>el.scrollHeight-el.clientHeight"),2)
            next_button=p.locator(".bj-reading-turn button").last
            if next_button.is_disabled():
                break
            next_button.click()
        else:
            self.fail("Page-turn navigation did not finish")
        self.assertEqual(review, "".join(chunks))
        self.assertEqual("Thoughtful and curious. "*120,"".join(character_chunks))
        self.assertEqual(review,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].prompts.review"))
        p.locator(".bj-reading-register").get_by_role("button",name="Overview",exact=True).click()
        self.assertEqual("Book Review",p.locator(".bj-reading-page h2").first.text_content())

    def test_reader_section_order_and_optional_pages(self):
        p=self.page
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        self.assertEqual(["Overview"],p.locator(".bj-reading-register button").all_text_contents())
        self.assertTrue(p.locator(".bj-reading-turn button").last.is_disabled())
        self.assertTrue(p.locator(".bj-reading-page [data-bj-tab=thoughts]").is_visible())
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.bookJournalV1={...s.bookJournalV1,entries:[{bookId:"m",book:{title:"Synthetic Manga"},ratings:{overall:4.5,plot:4},feels:{spice:0},prompts:{first:"First impressions here",review:"My general review",final:"My distinct final thought"},tags:["Fantasy"],tagGroups:{experience:["Addictive"]},characters:[{id:"hero",name:"Example hero",whyILoveThem:"Kindness"}],quotes:[{id:"q",text:"Exact highlight",comment:"Personal margin note"}],notes:[{id:"n",text:"Diary reflection",date:"2026-01-02"},{id:"empty",text:""}]}]};
          LifeRPGApp.saveState();LifeRPGBookJournal.open("m","memory");
        }""")
        expected=["Book Review","My Ratings","Reading vibes","My Reading Journal","Free review","Example hero","Highlights","Reading diary","Final thoughts"]
        headings=[]
        for _ in range(12):
            headings.extend(p.locator(".bj-reading-page h2").all_text_contents())
            btn=p.locator(".bj-reading-turn button").last
            if btn.is_disabled():break
            btn.click()
        self.assertEqual(expected,headings)
        self.assertEqual(["Overview","Reflections","Review","Characters","Highlights","Diary","Final"],p.locator(".bj-reading-register button").all_text_contents())
        p.locator(".bj-reading-register").get_by_role("button",name="Diary",exact=True).click()
        self.assertIn("Diary reflection",p.locator(".bj-reading-book").inner_text())
        p.locator(".bj-reading-register").get_by_role("button",name="Overview",exact=True).click()
        self.assertIn("4.5/5",p.locator(".bj-reading-book").inner_text())
        p.locator(".bj-reading-page [data-bj-tab=tags]").click()
        self.assertEqual("true",p.locator('[data-tag-value="Fantasy"]').get_attribute("aria-pressed"))
        self.assertEqual("true",p.locator('[data-tag-value="Addictive"]').get_attribute("aria-pressed"))
        p.locator("[data-bj-nav] [data-bj-tab=thoughts]").click()
        self.assertEqual("My distinct final thought",p.locator("[data-bj-prompt=final]").input_value())
        self.assertEqual("",p.locator("[data-bj-prompt=disliked]").input_value())
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator("#bookJournalDialog").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
        self.assertEqual(0,self.count(),"reader navigation must not award anything")

    def test_rewards_roundtrip_notes_quotes_tags_mobile_archive(self):
        p=self.page
        self.assertEqual(1,p.locator("[data-bj-rating=art]").count())
        self.assertEqual(0,p.locator("[data-bj-rating=narration]").count())
        p.locator("[data-bj-rating=overall]").select_option("4.5")
        p.locator("[data-bj-rating=plot]").select_option("4")
        p.locator("[data-bj-rating=art]").select_option("5")
        p.locator("[data-bj-feel=spice]").select_option("0")
        p.locator("[data-bj-nav] [data-bj-tab=tags]").click()
        p.locator('[data-bj-tag-toggle=general][data-tag-value="Fantasy"]').click()
        p.locator('[data-bj-tag-toggle=general][data-tag-value="Found Family"]').click()
        p.locator("[data-bj-tab=thoughts]").click()
        p.locator("[data-bj-prompt=review]").fill("I was curious about the protagonist from the first chapter and enjoyed how the author slowly revealed her conflicting feelings without making the ending predictable.")
        p.locator("[data-bj-tab=quotes]").click()
        p.locator("[data-bj-add=quotes]").click()
        p.locator('[data-bj-entry="quotes:0:text"]').fill("Long copied quote "*100)
        p.locator("[data-bj-tab=notes]").click()
        p.locator("[data-bj-add=notes]").click()
        self.assertEqual("Volume 2",p.locator('[data-bj-entry="notes:0:position"]').input_value())
        p.locator('[data-bj-entry="notes:0:text"]').fill("An original thought.")
        p.locator("[data-bj-save]").click()
        self.assertEqual(4,self.count())
        p.wait_for_function("LifeRPGSkills.getTotals()['language-expression']>=5")
        r=p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0]")
        self.assertEqual(4.5,r["ratings"]["overall"])
        self.assertEqual(0,r["feels"]["spice"])
        self.assertEqual(4,len(r["receipts"]))
        self.assertEqual("Keep original notes",p.evaluate("LifeRPGApp.getState().bookLibrary.items[0].notes"))
        p.locator("[data-bj-tab=scrapbook]").click()
        p.locator("[data-bj-theme]").select_option("sage")
        p.locator("[data-bj-new-deco=tape]").click()
        p.locator("[data-bj-deco]").focus()
        p.keyboard.press("ArrowRight")
        p.locator("[data-bj-save]").click()
        self.assertEqual(4,self.count())
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator("[data-bj-save]").is_visible())
        self.assertTrue(p.locator("#bookJournalDialog").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
        p.locator("[data-bj-close]").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal && window.LifeRPGSkills")
        p.evaluate("LifeRPGBookJournal.open('m')")
        self.assertEqual("4.5",p.locator("[data-bj-rating=overall]").input_value())
        p.locator("[data-bj-tab=scrapbook]").click()
        self.assertEqual("sage",p.locator("[data-bj-theme]").input_value())
        self.assertEqual(1,p.locator("[data-bj-deco]").count())
        p.locator("[data-bj-tab=thoughts]").click()
        p.locator("[data-bj-prompt=review]").fill("")
        p.locator("[data-bj-save]").click()
        self.assertEqual(4,self.count())
        p.locator("[data-bj-prompt=review]").fill("I was curious about the protagonist from the first chapter and enjoyed how the author slowly revealed her conflicting feelings without making the ending predictable.")
        p.locator("[data-bj-save]").click()
        self.assertEqual(4,self.count())
        p.locator("[data-bj-mode=shelf]").click()
        p.locator("[data-bj-mode=collection]").click()
        self.assertIn("Long copied quote",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-mode=wrapped]").click()
        self.assertIn("Volumes logged",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-mode=shelf]").click()
        p.locator("[data-bj-open=audio]").click()
        p.locator("[data-bj-nav] [data-bj-tab=ratings]").click()
        self.assertEqual(1,p.locator("[data-bj-rating=narration]").count())
        p.locator("[data-bj-close]").click()
        # A tracker removal neither erases nor rewards the journal archive.
        p.evaluate("LifeRPGApp.getState().bookLibrary.items=LifeRPGApp.getState().bookLibrary.items.filter(b=>b.id!=='m');LifeRPGApp.saveState();LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=shelf]").click()
        p.locator("[data-bj-category=manga]").check()
        p.locator("[data-bj-open=m]").click()
        p.locator("[data-bj-nav] [data-bj-tab=ratings]").click()
        self.assertEqual("4.5",p.locator("[data-bj-rating=overall]").input_value())
        self.assertEqual(4,self.count())

    def test_quick_tags_and_cover_recovery(self):
        p=self.page
        p.locator('[data-bj-score="rating:overall:5"]').click()
        self.assertEqual("5",p.locator("[data-bj-rating=overall]").input_value())
        p.locator("[data-bj-nav] [data-bj-tab=tags]").click()
        p.locator("[data-bj-tag-search=character]").fill("Clockwork Hero")
        p.locator("[data-bj-tag-create=character]").click()
        chip='[data-bj-tag-toggle=character][data-tag-value="Clockwork Hero"]'
        self.assertEqual("true",p.locator(chip).get_attribute("aria-pressed"))
        p.locator("[data-bj-save]").click()
        p.locator(chip).click()
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGBookJournal.open('audio','tags')")
        self.assertEqual("false",p.locator(chip).get_attribute("aria-pressed"))
        p.locator(chip).click()
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {const s=LifeRPGApp.getState();s.bookLibrary.items[1].author='Example Writer';s.bookLibrary.items[0].isbn='9780140328721';
          s.bookLibrary.items.push({id:'missing',title:'Unmatched Novel',author:'Other Writer',kind:'book',status:'want',role:'fun',source:'kindle'});
          LifeRPGApp.saveState();LifeRPGApp.showView('library');LifeRPGApp.renderAll();}""")
        p.route("https://openlibrary.org/isbn/9780140328721.json",lambda route:route.fulfill(json={"isbn_13":["9780140328721"],"covers":[456],"title":"Synthetic Manga"}))
        p.route("https://openlibrary.org/search.json?**",lambda route:route.fulfill(json={"docs":[{"key":"/works/OL1W","title":"Synthetic Audiobook","author_name":["Example Writer"],"cover_i":123}]}))
        p.route("https://www.googleapis.com/books/v1/volumes?**",lambda route:route.fulfill(json={"items":[]}))
        p.locator("#libraryCoverRecovery summary").click()
        p.locator("#libraryCoverFind").click()
        p.wait_for_selector("[data-cover-row]")
        self.assertIn("2 matching covers",p.locator("#libraryCoverStatus").inner_text())
        self.assertFalse(p.evaluate("Boolean(LifeRPGApp.getState().bookLibrary.items[1].coverUrl)"))
        p.locator("#libraryCoverApply").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        self.assertEqual("https://covers.openlibrary.org/b/id/123-M.jpg",p.evaluate("LifeRPGApp.getState().bookLibrary.items[1].coverUrl"))
        self.assertEqual("https://covers.openlibrary.org/b/id/456-M.jpg",p.evaluate("LifeRPGApp.getState().bookLibrary.items[0].coverUrl"))
        self.assertEqual("finished",p.evaluate("LifeRPGApp.getState().bookLibrary.items[1].status"))
        self.assertIn("0 not searched",p.locator("#libraryCoverCounts").inner_text())
        self.assertIn("1 no hit",p.locator("#libraryCoverCounts").inner_text())
        self.assertTrue(p.locator("#libraryCoverFind").is_disabled())
        p.evaluate("LifeRPGBookJournal.open('audio','tags')")
        self.assertEqual("true",p.locator(chip).get_attribute("aria-pressed"))

    def test_manual_cover_upload(self):
        import base64
        p=self.page
        p.locator("[data-bj-close]").click()
        p.locator('[data-library-detail="m"]').click()
        png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4P3NmecdMBggFADdfB5MvIYz6AAAAAElFTkSuQmCC")
        p.locator("[data-book-cover-upload]").set_input_files({"name":"synthetic.png","mimeType":"image/png","buffer":png})
        p.wait_for_function("LifeRPGApp.getState().bookLibrary.items[0].coverUrl.startsWith('data:image/jpeg;base64,')")
        p.locator("#libraryBookDetailClose").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        self.assertTrue(p.evaluate("LifeRPGApp.getState().bookLibrary.items[0].coverUrl.startsWith('data:image/jpeg;base64,')"))

    def test_chatgpt_import_preview_and_library_tag_search(self):
        p=self.page
        p.locator("[data-bj-rating=overall]").select_option("4.5")
        p.locator("[data-bj-tab=import]").click()
        prompt=p.locator("[data-bj-copy-source]").input_value()
        self.assertIn('"bookId": "m"',prompt)
        payload={"schema":"life-rpg-book-notes-v1","bookId":"m","ratings":{"overall":1,"plot":4},"tagGroups":{"character":["Golden Retriever"]},"notes":[{"text":"Synthetic personal voice note"}]}
        p.locator("[data-bj-import-text]").fill(json.dumps(payload))
        p.locator("[data-bj-preview]").click()
        self.assertIn("existing value kept",p.locator("[data-bj-content]").inner_text())
        self.assertEqual(0,self.count())
        p.locator("[data-bj-apply]").click()
        self.assertEqual(0,self.count())
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-tab=ratings]").click()
        self.assertEqual("4.5",p.locator("[data-bj-rating=overall]").input_value())
        p.locator("[data-bj-nav] [data-bj-tab=tags]").click()
        self.assertEqual("true",p.locator('[data-bj-tag-toggle=character][data-tag-value="Golden Retriever"]').get_attribute("aria-pressed"))
        p.locator("[data-bj-tab=notes]").click()
        self.assertEqual("Synthetic personal voice note",p.locator('[data-bj-entry="notes:0:text"]').input_value())
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGApp.getState().bookLibrary.items[0].status='want';LifeRPGApp.renderAll()")
        p.locator("#libraryStatusFilter").select_option("want")
        p.locator("#librarySearch").fill("golden retriever")
        self.assertEqual(1,p.locator('[data-library-detail="m"]').count())
        p.locator("#librarySearch").fill("black cat")
        self.assertEqual(0,p.locator('[data-library-detail="m"]').count())

    def test_finished_reread_context_structured_import_and_inline_edit(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGBookJournal.open('audio','import')")
        p.locator("[data-bj-reflection-stage]").select_option("finished")
        p.locator("[data-bj-reflection-reread]").check()
        prompt=p.locator("[data-bj-copy-source]").input_value()
        self.assertIn('"stage": "finished"',prompt)
        self.assertIn('"reread": true',prompt)
        self.assertNotIn('"theories":',prompt)
        self.assertIn('"rereadDiscoveries":',prompt)
        source="**A thoughtful second read.**\n\n"+("A long personal thought about the story. "*100)
        payload={"schema":"life-rpg-book-notes-v1","bookId":"audio","reflectionContext":{"stage":"finished","reread":True},"prompts":{"first":"I expected a different story.","thoughts":"I appreciated the slow development.","characters":"The caring main character stayed with me.","moments":"The quiet kitchen scene.","review":source,"rereadReason":"I wanted to revisit the characters."}}
        p.locator("[data-bj-import-text]").fill(json.dumps(payload))
        p.locator("[data-bj-preview]").click()
        p.locator("[data-bj-apply]").click()
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        p.locator(".bj-reading-register").get_by_role("button",name="Review",exact=True).click()
        edit=p.locator('[data-bj-inline-edit="prompts:review"]').first
        edit.click()
        self.assertEqual("**A thoughtful second read.**\n\n",p.locator("[data-bj-inline-source]").input_value())
        p.locator("[data-bj-inline-source]").fill("Discard this")
        p.locator("[data-bj-inline-cancel]").click()
        self.assertEqual(source,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].prompts.review"))
        edit.click()
        replacement="**Edited** safely <img src=x onerror=alert(1)>\n\n"
        p.locator("[data-bj-inline-source]").fill(replacement)
        p.locator("[data-bj-inline-save]").click()
        self.assertTrue(p.locator(".bj-reading-book strong",has_text="Edited").is_visible())
        self.assertEqual(0,p.locator(".bj-reading-book img[src=x]").count())
        p.reload(wait_until="domcontentloaded")
        p.evaluate("LifeRPGBookJournal.open('audio','thoughts')")
        self.assertEqual("finished",p.locator("[data-bj-reflection-stage]").input_value())
        self.assertTrue(p.locator("[data-bj-reflection-reread]").is_checked())
        self.assertEqual(0,p.locator("[data-bj-prompt=theories]").count())
        self.assertEqual(payload["prompts"]["first"],p.locator("[data-bj-prompt=first]").input_value())
        self.assertEqual(replacement+source.split("\n\n",1)[1],p.locator("[data-bj-prompt=review]").input_value())

    def test_ux3_complete_interview_selected_round(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {const s=LifeRPGApp.getState(), b=s.bookLibrary.items.find(x=>x.id==='audio');
          b.readingHistory=[{id:'one',reread:false,finishedAt:Date.now()-86400000},{id:'two',reread:true,finishedAt:Date.now()}];
          s.bookJournalV1={entries:[{bookId:'audio',prompts:{review:'Existing book review'},ratings:{overall:4.5},reflectionContext:{stage:'finished',reread:false},rereadNotes:[{readId:'one',text:'Original round'},{readId:'two',text:'My previous note',prompts:{rereadReason:'I wanted comfort.'}}],characters:[{id:'hero',name:'Hero'}]}]};
          LifeRPGApp.saveState();LifeRPGBookJournal.open('audio','import');}""")
        p.locator("[data-bj-interview-mode]").select_option("complete")
        p.locator("[data-bj-interview-run]").select_option("two")
        prompt=p.locator("[data-bj-copy-source]").input_value()
        self.assertIn('"readId": "two"',prompt)
        self.assertIn("rereadReason | answered",prompt)
        self.assertIn("rereadDiscoveries | open",prompt)
        self.assertIn("first | not_applicable",prompt)
        self.assertNotIn("My previous note",prompt)
        p.locator("[data-bj-interview-text]").check()
        self.assertIn("My previous note",p.locator("[data-bj-copy-source]").input_value())
        self.assertNotIn("Existing book review",p.locator("[data-bj-copy-source]").input_value())
        p.locator("[data-bj-copy-prompt]").click()
        qa=os.environ.get("UX_QA_DIR")
        if qa:
            pathlib.Path(qa).mkdir(parents=True,exist_ok=True)
            p.locator("[data-bj-interview-mode]").focus()
            p.locator("[data-bj-interview-mode]").scroll_into_view_if_needed()
            p.screenshot(path=str(pathlib.Path(qa)/"ux3-interview.png"))
        payload={"schema":"life-rpg-book-notes-v1","bookId":"audio","readId":"two","interviewMode":"complete","reflectionContext":{"stage":"finished","reread":True},"prompts":{"rereadReason":"Do not overwrite","rereadDiscoveries":"I noticed the early hints.","rereadPerspective":"A detail to leave out."},"interviewStatus":{"rereadFavorites":"skipped"}}
        p.locator("[data-bj-import-text]").fill(json.dumps(payload))
        p.locator("[data-bj-preview]").click()
        self.assertTrue(p.locator("[data-bj-import-results]").is_visible())
        self.assertIn("existing value kept",p.locator("[data-bj-import-results]").inner_text())
        p.locator("[data-bj-addition=rereadPerspective]").uncheck()
        self.assertLess(p.locator("[data-bj-addition=rereadPerspective]").bounding_box()["width"],30)
        self.assertEqual("row",p.locator("[data-bj-addition=rereadPerspective]").evaluate("e=>getComputedStyle(e.parentElement).flexDirection"))
        if qa:
            p.locator("[data-bj-import-results]").scroll_into_view_if_needed()
            p.screenshot(path=str(pathlib.Path(qa)/"ux3-preview.png"))
        p.locator("[data-bj-apply]").click()
        p.locator("[data-bj-save]").click()
        saved=p.evaluate("LifeRPGApp.getState().bookJournalV1.entries.find(x=>x.bookId==='audio')")
        self.assertEqual(saved["prompts"]["review"],"Existing book review")
        self.assertEqual(saved["ratings"]["overall"],4.5)
        self.assertEqual(saved["characters"][0]["id"],"hero")
        self.assertEqual(saved["rereadNotes"][0]["text"],"Original round")
        run=saved["rereadNotes"][1]
        self.assertEqual(run["prompts"],{"rereadReason":"I wanted comfort.","rereadDiscoveries":"I noticed the early hints."})
        self.assertEqual(run["interviewStatus"]["rereadFavorites"],"skipped")
        paid=self.count()
        p.reload(wait_until="domcontentloaded")
        p.evaluate("LifeRPGBookJournal.open('audio','memory')")
        p.locator(".bj-reading-register").get_by_role("button",name="Reading rounds",exact=True).click()
        self.assertTrue(p.get_by_text("I noticed the early hints.",exact=True).is_visible())
        p.locator("[data-bj-nav] [data-bj-tab=import]").click()
        p.locator("[data-bj-interview-mode]").select_option("complete")
        p.locator("[data-bj-interview-run]").select_option("two")
        new_prompt=p.locator("[data-bj-copy-source]").input_value()
        self.assertIn("rereadDiscoveries | answered",new_prompt)
        self.assertIn("rereadFavorites | skipped",new_prompt)
        p.locator("[data-bj-import-text]").fill(json.dumps({**payload,"prompts":{"rereadDiscoveries":"I noticed the early hints."}}))
        p.locator("[data-bj-preview]").click()
        self.assertTrue(p.locator("[data-bj-apply]").is_disabled())
        self.assertEqual(paid,self.count())
        p.set_viewport_size({"width":390,"height":844})
        p.locator("[data-bj-interview-mode]").scroll_into_view_if_needed()
        if qa:
            p.screenshot(path=str(pathlib.Path(qa)/"ux3-mobile.png"))

    def test_ux12_measured_reader_local_edit_and_portraits(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        text="First paragraph with **emphasis**.\n\n"+"".join("#"*n+" Heading "+str(n)+"\n"+("A sentence with detail and a little humour. "*20)+"\n\n" for n in range(1,7))+"- [x] checklist\n> a quote\n---\n"+"z"*900
        p.evaluate("""text=>{const s=LifeRPGApp.getState();s.bookJournalV1={entries:[{bookId:'audio',prompts:{review:text,first:'Preserve me.'},characters:[{id:'hero',name:'Synthetic hero',personality:'Quiet and curious.'}]}]};LifeRPGApp.saveState();LifeRPGBookJournal.open('audio','memory')}""",text)
        path='[data-bj-inline-edit="prompts:review"]'
        for width,height,scale in [(1366,768,"100"),(390,844,"100"),(1366,768,"120")]:
            p.evaluate("scale=>document.documentElement.dataset.uiScale=scale",scale)
            p.set_viewport_size({"width":width,"height":height})
            p.locator(".bj-reading-register").get_by_role("button",name="Review",exact=True).click()
            p.wait_for_function(f"document.querySelectorAll('.bj-detail-reader .bj-reading-page').length=={1 if width==390 else 2}")
            if os.environ.get("UX_QA_DIR"):
                pathlib.Path(os.environ["UX_QA_DIR"]).mkdir(parents=True,exist_ok=True)
                p.screenshot(path=str(pathlib.Path(os.environ["UX_QA_DIR"])/(f"ux1-{width}"+("-scale120" if scale=="120" else "")+".png")))
            if width==390:
                main_bottom=p.locator("[data-bj-content]").bounding_box()["y"]+p.locator("[data-bj-content]").bounding_box()["height"]
                turn=p.locator(".bj-reading-turn").bounding_box()
                self.assertLessEqual(turn["y"]+turn["height"],main_bottom+2)
            render_chunks=[]
            for _ in range(100):
                self.assertEqual(0,p.locator(".bj-detail-reader h2",has_text="continued").count())
                for paper in p.locator(".bj-detail-reader .bj-reading-paper-content").all():
                    if paper.locator(path).count():
                        self.assertLessEqual(paper.evaluate("e=>e.scrollHeight-e.clientHeight"),2)
                        render_chunks.extend(paper.locator(path+" .bj-reading-text").all_text_contents())
                        for heading in paper.locator(path+" :is(h1,h2,h3,h4,h5,h6)").all():
                            self.assertTrue(heading.evaluate("e=>!!e.closest('[data-bj-inline-edit]').nextElementSibling"))

                if p.locator(".bj-reading-turn button").last.is_disabled():break
                p.locator(".bj-reading-turn button").last.click()
            else:self.fail("Pagination did not terminate")
            expected=p.evaluate("""text=>{const el=document.createElement("template");el.innerHTML=LifeRPGJournalMarkdown.render(text);return [...el.content.querySelectorAll(".bj-reading-text")].map(e=>e.textContent).join("")}""",text)
            self.assertEqual(expected,"".join(render_chunks))
        p.evaluate("document.documentElement.dataset.uiScale='100'")
        p.set_viewport_size({"width":1366,"height":768})
        p.locator(".bj-reading-register").get_by_role("button",name="Review",exact=True).click()
        first=p.locator(path).first
        first.focus();first.press("Enter")
        self.assertEqual("First paragraph with **emphasis**.\n\n",p.locator("[data-bj-inline-source]").input_value())
        p.locator("[data-bj-inline-source]").fill("Changed paragraph.\n\n")
        if os.environ.get("UX_QA_DIR"):
            p.screenshot(path=str(pathlib.Path(os.environ["UX_QA_DIR"])/"ux2-inline.png"))
        p.locator("[data-bj-inline-save]").click()
        self.assertEqual(text.replace("First paragraph with **emphasis**.","Changed paragraph.",1),p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].prompts.review"))
        p.locator("[data-bj-inline-undo]").click()
        self.assertEqual(text,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].prompts.review"))
        continuation=p.locator(path+'[data-fragment-start]:not([data-fragment-start="0"])').first
        start=int(continuation.get_attribute("data-source-start"))
        end=int(continuation.get_attribute("data-source-end"))
        continuation.click()
        original=p.locator("[data-bj-inline-source]").input_value()
        self.assertIn("A sentence with detail",original)
        edited=original.replace("a little humour","a little joy",1)
        p.locator("[data-bj-inline-source]").fill(edited)
        p.locator("[data-bj-inline-save]").click()
        self.assertEqual(text[:start]+edited+text[end:],p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].prompts.review"))
        p.locator("[data-bj-inline-undo]").click()
        self.assertEqual(text,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].prompts.review"))
        self.assertEqual(0,self.count())
        p.locator("[data-bj-nav] [data-bj-tab=characters]").click()
        upload=p.locator("[data-bj-portrait-file]")
        upload.set_input_files({"name":"bad.txt","mimeType":"text/plain","buffer":b"bad"})
        self.assertIn("Choose",p.locator("[data-bj-portrait-status]").inner_text())
        import base64
        png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4P3NmecdMBggFADdfB5MvIYz6AAAAAElFTkSuQmCC")
        upload.set_input_files({"name":"portrait.png","mimeType":"image/png","buffer":png})
        p.locator("[data-bj-portrait-remove]").wait_for()
        old=p.locator("[data-bj-portrait-file]").element_handle()
        p.locator("[data-bj-portrait-file]").set_input_files({"name":"replacement.png","mimeType":"image/png","buffer":png})
        p.wait_for_function("old=>!old.isConnected",arg=old)
        position=p.locator('[data-bj-portrait-position="0:y"]')
        position.focus();position.press("Home");position.press("ArrowRight")
        p.locator("[data-bj-save]").click()
        p.reload(wait_until="domcontentloaded")
        p.evaluate("LifeRPGBookJournal.open('audio','characters')")
        self.assertEqual(1,p.locator(".bj-character-portrait img").count())
        self.assertEqual("1",p.locator('[data-bj-portrait-position="0:y"]').input_value())
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        p.locator(".bj-reading-register").get_by_role("button",name="Characters",exact=True).click()
        if os.environ.get("UX_QA_DIR"):
            p.screenshot(path=str(pathlib.Path(os.environ["UX_QA_DIR"])/"ux2-character.png"))
        self.assertEqual(1,p.locator(".bj-character-portrait img").count())
        p.locator("[data-bj-nav] [data-bj-tab=characters]").click()
        p.locator("[data-bj-portrait-remove]").click()
        p.locator("[data-bj-save]").click()
        self.assertEqual("hero",p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].characters[0].id"))
        self.assertFalse(p.evaluate("Boolean(LifeRPGApp.getState().bookJournalV1.entries[0].characters[0].portrait)"))

    def test_local_json_file_long_review_roundtrip(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGBookJournal.open('audio','ratings')")
        p.locator("[data-bj-rating=overall]").select_option("4.5")
        p.locator("[data-bj-tab=import]").click()
        fields={k:k+' — “quoted” ✨\nSecond line.' for k in ("review","first","thoughts","characters","moments","theories","loved","disliked","impact","final")}
        fields["review"]="".join(f"Paragraph {i}: A longer original reading reflection.\n" for i in range(520))+"END ✨"
        self.assertGreater(len(fields["review"]),20000)
        payload={"schema":"life-rpg-book-notes-v1","bookId":"audio","ratings":{"overall":1},"prompts":fields,"notes":[{"text":"Diary line 1\nDiary line 2","position":"Chapter 4","date":"2026-01-02"}],"quotes":[{"text":"Exact quote ✨","comment":"My margin note"}],"characters":[{"name":"Example","personality":"Funny\nKind","favorite":True}]}
        file={"name":"reading.json","mimeType":"application/json","buffer":json.dumps(payload,ensure_ascii=False).encode()}
        p.locator("[data-bj-import-file]").set_input_files(file)
        p.locator("[data-bj-apply]").wait_for()
        self.assertIn("existing value kept",p.locator("[data-bj-content]").inner_text())
        self.assertEqual(0,p.evaluate("LifeRPGApp.getState().bookJournalV1?.entries?.length||0"))
        p.locator("[data-bj-apply]").click()
        p.locator("[data-bj-save]").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open('audio','thoughts')")
        for k,value in fields.items():
            self.assertEqual(value,p.locator(f"[data-bj-prompt={k}]").input_value())
        p.locator("[data-bj-nav] [data-bj-tab=notes]").click()
        self.assertEqual(payload["notes"][0]["text"],p.locator('[data-bj-entry="notes:0:text"]').input_value())
        p.locator("[data-bj-nav] [data-bj-tab=ratings]").click()
        self.assertEqual("4.5",p.locator("[data-bj-rating=overall]").input_value())
        p.locator("[data-bj-nav] [data-bj-tab=import]").click()
        p.locator("[data-bj-import-file]").set_input_files(file)
        p.locator("[data-bj-apply]").wait_for()
        self.assertTrue(p.locator("[data-bj-apply]").is_disabled())
        p.locator("[data-bj-import-text]").fill("not json")
        p.locator("[data-bj-preview]").click()
        self.assertIn("Invalid JSON",p.locator("[data-bj-import-feedback]").inner_text())
        self.assertEqual(0,p.locator("[data-bj-apply]").count())
        p.locator("[data-bj-nav] [data-bj-tab=memory]").click()
        chunks=[]
        for _ in range(180):
            for page in p.locator(".bj-reading-page").all():
                chunks.extend(page.locator('[data-bj-inline-edit^="prompts:"] .bj-reading-text').all_text_contents())
            button=p.locator(".bj-reading-turn button").last
            if button.is_disabled():
                break
            button.click()
        else:
            self.fail("Page turns did not finish")
        self.assertEqual("".join(fields[k] for k in ("first","thoughts","characters","moments","theories","loved","disliked","impact","review","final")),"".join(chunks))

    def test_qol2_collection_pagination_and_portrait_entry(self):
        import base64
        p=self.page
        p.locator("[data-bj-close]").click()
        passage=("A long passage with a quiet evening. "*140)+"last quote!"
        profile=("A complex character with a memorable personality. "*110)+"last detail!"
        p.evaluate("""([passage,profile])=>{
          const s=LifeRPGApp.getState();s.bookJournalV1={entries:[{bookId:'m',quotes:[{id:'q',text:passage,color:'rose',favorite:true,comment:'My margin note'}],characters:[{id:'other',name:'Zed'},{id:'hero',name:'Mira',personality:profile}]}]};
          LifeRPGApp.saveState();LifeRPGBookJournal.open();
        }""",[passage,profile])
        for width,height,scale in [(1366,768,"100"),(390,844,"100"),(1366,768,"120")]:
            p.set_viewport_size({"width":width,"height":height})
            p.evaluate("scale=>document.documentElement.dataset.uiScale=scale",scale)
            for chapter,search,query,cls,expected in [
                ("collection","[data-bj-quote-query]","quiet evening","bj-collection-passage",passage),
                ("characters","[data-bj-character-search]","Mira","bj-collection-character-text",profile)]:
                p.locator(f"[data-bj-mode={chapter}]").click()
                p.locator(search).fill(query)
                chunks=[]
                for _ in range(100):
                    papers=p.locator(".bj-collection-reader .bj-reading-page:visible .bj-reading-paper-content")
                    self.assertEqual(1 if width==390 else 2,papers.count())
                    for paper in papers.all():
                        self.assertLessEqual(paper.evaluate("e=>e.scrollHeight-e.clientHeight"),2)
                        chunks.extend(paper.locator(f".{cls}").all_text_contents())
                    step=p.locator("[data-bj-ny2-step='1']")
                    if step.is_disabled():break
                    step.click()
                self.assertEqual(expected,"".join(chunks))
        p.locator("[data-bj-character-search]").fill("Mira")
        p.locator("[data-bj-character-search]").fill("")
        p.locator("[data-bj-character-search]").fill("Mira")
        p.locator("[data-bj-edit-portrait=m]").click()
        self.assertEqual("1",p.locator("[data-bj-portrait-file]:focus").get_attribute("data-bj-portrait-file"))
        self.assertTrue(p.locator("[data-bj-portrait-drop]").nth(1).is_visible())
        png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4P3NmecdMBggFADdfB5MvIYz6AAAAAElFTkSuQmCC")
        p.locator('[data-bj-portrait-file="1"]').set_input_files({"name":"portrait.png","mimeType":"image/png","buffer":png})
        p.locator('[data-bj-portrait-remove="1"]').wait_for()
        p.locator("[data-bj-save]").click()
        self.assertTrue(p.evaluate("Boolean(LifeRPGApp.getState().bookJournalV1.entries[0].characters[1].portrait)"))
        self.assertFalse(p.evaluate("Boolean(LifeRPGApp.getState().bookJournalV1.entries[0].characters[0].portrait)"))

    def test_character_collection_import_and_reload(self):
        p=self.page
        p.locator("[data-bj-tab=characters]").click()
        p.locator("[data-bj-character-prompt]").click()
        prompt=p.locator("[data-bj-copy-source]").input_value()
        self.assertIn("life-rpg-book-notes-v1",prompt)
        self.assertIn('"bookId": "m"',prompt)
        payload={"schema":"life-rpg-book-characters-v1","bookId":"m","characters":[
            {"name":"Mira","whyILoveThem":"Her wicked sense of humour.","tags":["Witty"],"favorite":True}
        ]}
        p.locator("[data-bj-import-text]").fill(json.dumps(payload))
        p.locator("[data-bj-preview]").click()
        self.assertIn("Her wicked sense of humour",p.locator("[data-bj-content]").inner_text())
        self.assertFalse(p.evaluate("Boolean(LifeRPGApp.getState().bookJournalV1?.entries?.length)"))
        p.locator("[data-bj-apply]").click()
        p.locator("[data-bj-tab=characters]").click()
        p.locator('[data-bj-character="0:rating"]').select_option("5")
        p.locator("[data-bj-save]").click()
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=characters]").click()
        p.locator("[data-bj-character-search]").fill("other")
        self.assertIn("No matching characters",p.locator("[data-bj-character-cards]").inner_text())
        p.locator("[data-bj-character-search]").fill("Witty")
        self.assertIn("Mira",p.locator("[data-bj-character-cards]").inner_text())
        p.locator("[data-bj-open-characters=m]").click()
        self.assertEqual("5",p.locator('[data-bj-character="0:rating"]').input_value())

    def test_bulk_prompt_and_journal_tags(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.locator("#bulkAddBooksButton").click()
        p.locator("#bookBulkCopyPrompt").click()
        self.assertIn("Character types | Relationship dynamics",p.locator("#bookBulkPromptText").input_value())
        p.locator("#bookBulkText").fill("New Example | Example Writer | 250 | Example Series | 1 | | unowned | kindle | Romance | Golden Retriever | He Falls First | Magic | Cozy")
        p.locator("#bookBulkSubmit").click()
        p.wait_for_function("LifeRPGLibrary.getItems().some(b=>b.title==='New Example')")
        data=p.evaluate("""() => {
          const s=LifeRPGApp.getState(), b=s.bookLibrary.items.find(b=>b.title==='New Example');
          return {book:b, journal:s.bookJournalV1.entries.find(r=>r.bookId===b.id)};
        }""")
        self.assertEqual(250,data["book"]["totalPages"])
        self.assertEqual(["Golden Retriever"],data["journal"]["tagGroups"]["character"])
        self.assertEqual(["Romance"],data["journal"]["tags"])
        self.assertEqual(0,self.count())
        p.locator("#libraryStatusFilter").select_option("want")
        p.locator("#librarySearch").fill("Golden Retriever")
        self.assertEqual(1,p.locator('[data-library-detail]').count())

    def test_reading_adventure_custom_and_persistence(self):
        p=self.page
        p.locator("[data-bj-mode=shelf]").click()
        p.locator("[data-bj-mode=adventure]").click()
        p.locator(".bj-challenge-overview [data-bj-challenge-tab=adventure]").click()
        self.assertIn("0 / 12 discoveries",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-challenge-pick=reread]").click()
        p.locator("[data-bj-challenge-memory]").fill("A happy reread")
        p.locator("[data-bj-challenge-memory-save]").click()
        self.assertIn("1 / 12 discoveries",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-challenge-pick=dragons]").click()
        p.locator("[data-bj-challenge-hide=dragons]").click()
        self.assertIn("1 / 11 discoveries",p.locator("[data-bj-content]").inner_text())
        p.locator("summary").filter(has_text="Personalize your adventure").click()
        p.locator("[data-bj-challenge-custom]").fill("Explore a new magical world")
        p.locator("[data-bj-challenge-add]").click()
        self.assertIn("1 / 12 discoveries",p.locator("[data-bj-content]").inner_text())
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=adventure]").click()
        p.locator(".bj-challenge-overview [data-bj-challenge-tab=adventure]").click()
        self.assertIn("A happy reread",p.locator("[data-bj-content]").inner_text())
        self.assertIn("Explore a new magical world",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-challenge-pick=reread]").click()
        p.locator("[data-bj-challenge-undo]").click()
        self.assertIn("0 / 12 discoveries",p.locator("[data-bj-content]").inner_text())

    def test_annual_reading_challenge_boards(self):
        p=self.page
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          // Keep the shared synthetic audiobook outside this fixed 2027 challenge,
          // regardless of the actual date when CI runs.
          s.bookLibrary.items.find(b=>b.id==="audio").finishedAt=new Date(2026,11,31,12).getTime();
          s.bookLibrary.items.push({id:"amber",title:"The Amber Book",author:"Test Writer",kind:"book",role:"fun",source:"physical",status:"finished",finishedAt:new Date(2027,0,3).getTime()});
          LifeRPGBookJournal.mergeCatalogTags(s,s.bookLibrary.items.at(-1),{tagGroups:{character:["Golden Retriever"]}});
          LifeRPGApp.saveState();LifeRPGBookJournal.open();
        }""")
        p.locator("[data-bj-mode=adventure]").click()
        pages=p.locator(".bj-reading-page")
        self.assertAlmostEqual(pages.nth(0).bounding_box()["width"],pages.nth(1).bounding_box()["width"],delta=1)
        p.locator(".bj-challenge-overview [data-bj-challenge-tab=romance]").click()
        p.locator('[data-bj-challenge-pick="romance:golden"]').click()
        self.assertEqual(1,p.locator("[data-bj-challenge-book]").count())
        p.locator("[data-bj-challenge-book=amber]").click()
        self.assertIn("1 / 12 completed",p.locator("[data-bj-content]").inner_text())
        p.locator(".bj-reading-register [data-bj-challenge-tab=alphabet]").click()
        self.assertEqual(26,p.locator("[data-bj-challenge-pick]").count())
        p.locator('[data-bj-challenge-pick="az:A"]').click()
        p.locator("[data-bj-challenge-book=amber]").click()
        self.assertIn("1 / 26 completed",p.locator("[data-bj-content]").inner_text())
        # These three existing completions retain their physical positions and
        # exact saved book/memory data when the layout becomes a square.
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), c=s.bookJournalV1.readingAdventure2027.completed;
          for(const k of ['dragon','cover','heart'])c['bingo:'+k]={bookId:'amber',title:'The Amber Book',at:'2027-01-03'};
          LifeRPGApp.saveState();
        }""")
        p.locator(".bj-reading-register [data-bj-challenge-tab=bingo]").click()
        self.assertEqual(16,p.locator("[data-bj-challenge-pick]").count())
        board=p.locator("[data-board=bingo]")
        expected=["dragon","cover","heart","short","friend","reread","surprise","manga","magic","newauthor","winter","series","shelf","laugh","quote","world"]
        self.assertEqual(["bingo:"+k for k in expected],board.locator("button").evaluate_all("els=>els.map(e=>e.dataset.bjChallengePick)"))
        self.assertEqual(3,board.locator(".is-complete").count())
        self.assertIn("0 bingo lines",p.locator(".bj-challenge-progress").inner_text())
        for width,height,scale in [(1366,768,"100"),(1366,768,"120"),(390,844,"100")]:
            p.set_viewport_size({"width":width,"height":height})
            p.evaluate("scale=>document.documentElement.dataset.uiScale=scale",scale)
            self.assertEqual(1,board.count())
            tiles=board.locator("button").all()
            bounds=[tile.bounding_box() for tile in tiles]
            box=board.bounding_box()
            self.assertAlmostEqual(box["width"],box["height"],delta=2)
            for i,b in enumerate(bounds):
                self.assertAlmostEqual(b["width"],b["height"],delta=2)
                self.assertAlmostEqual(b["x"],bounds[i%4]["x"],delta=2)
                self.assertAlmostEqual(b["y"],bounds[i//4*4]["y"],delta=2)
            self.assertTrue(board.evaluate("e=>e.scrollWidth<=e.clientWidth+1"))
            self.assertTrue(board.evaluate("e=>[...e.children].every(b=>b.scrollHeight<=b.clientHeight+1)"))
        board.locator('[data-bj-challenge-pick="bingo:short"]').click()
        p.locator("[data-bj-challenge-memory]").fill("A short reading memory")
        p.locator("[data-bj-challenge-memory-save]").click()
        self.assertIn("1 bingo lines",p.locator(".bj-challenge-progress").inner_text())
        self.assertEqual(4,board.locator(".is-complete").count())
        p.set_viewport_size({"width":1200,"height":920})
        p.locator("[data-bj-close]").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=adventure]").click()
        p.locator(".bj-reading-register [data-bj-challenge-tab=bingo]").click()
        self.assertIn("1 bingo lines",p.locator(".bj-challenge-progress").inner_text())
        self.assertEqual(4,board.locator(".is-complete").count())
        p.locator('[data-bj-challenge-memory-pick="bingo:short"]').click()
        p.locator("[data-bj-challenge-undo]").click()
        self.assertIn("0 bingo lines",p.locator(".bj-challenge-progress").inner_text())
        self.assertEqual(3,board.locator(".is-complete").count())
        p.locator(".bj-reading-register [data-bj-challenge-tab=goal]").click()
        self.assertEqual(0,p.locator(".bj-goal-empty").count())
        p.locator("[data-bj-challenge-goal]").click()
        self.assertIn("1 / 12 reads",p.locator("[data-bj-content]").inner_text())
        self.assertEqual(11,p.locator(".bj-goal-empty").count())
        state=p.evaluate("LifeRPGApp.getState().bookJournalV1.readingAdventure2027")
        self.assertTrue(state["goalEnabled"])
        self.assertEqual("amber",state["completed"]["romance:golden"]["bookId"])
        self.assertEqual("amber",state["completed"]["az:A"]["bookId"])
        self.assertEqual(0,self.count())

    def test_series_journal_and_taste_filters(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          Object.assign(s.bookLibrary.items[0],{series:"Example Saga",author:"Example Writer",seriesNumber:"2",seriesTotal:3,totalPages:250,status:"want"});
          Object.assign(s.bookLibrary.items[1],{series:"Example Saga",author:"Example Writer",seriesNumber:"1",seriesTotal:3,totalPages:480});
          LifeRPGBookJournal.mergeCatalogTags(s,s.bookLibrary.items[0],{tags:["Fantasy"],tagGroups:{character:["Golden Retriever"],experience:["Cozy"]}});
          LifeRPGBookJournal.mergeCatalogTags(s,s.bookLibrary.items[1],{tags:["Cheating"],tagGroups:{character:["Black Cat"]}});
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        p.locator("#libraryStatusFilter").select_option("all")
        p.locator("#libraryTasteFilters > summary").click()
        p.locator("#libraryDiscoveryGroups summary").filter(has_text="Character types").click()
        p.locator('[data-discovery-search="character"]').fill("golden retriever")
        p.locator('[data-discovery-group="character"][data-discovery-tag="Golden Retriever"][data-discovery-exclude="false"]').click()
        self.assertEqual(1,p.locator('[data-library-detail="m"]').count())
        self.assertEqual(0,p.locator('[data-library-detail="audio"]').count())
        p.locator("#libraryTagExclude").fill("Fantasy")
        self.assertEqual(0,p.locator('[data-library-detail="m"]').count())
        p.locator("#libraryTasteReset").click()
        p.locator("#libraryLengthFilter").select_option("long")
        self.assertEqual(1,p.locator('[data-library-detail="audio"]').count())
        p.locator("#libraryTasteReset").click()
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=series]").click()
        p.locator("[data-bj-series-open]").click()
        self.assertIn("1 / 3 finished",p.locator("[data-bj-content]").inner_text())
        self.assertIn("Synthetic Manga",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-series-notes]").fill("A lovely series memory.")
        p.locator("[data-bj-series-rating]").select_option("4.5")
        p.locator("[data-bj-series-publication]").select_option("ongoing")
        p.locator("[data-bj-series-save]").click()
        self.assertIn("saved locally",p.locator("[data-bj-series-feedback]").inner_text())
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=series]").click()
        p.locator("[data-bj-series-open]").click()
        self.assertEqual("A lovely series memory.",p.locator("[data-bj-series-notes]").input_value())
        self.assertEqual("4.5",p.locator("[data-bj-series-rating]").input_value())
        self.assertEqual("ongoing",p.locator("[data-bj-series-publication]").input_value())

    def test_discovery_combined_filters_large_library_and_premise(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.locator("#libraryTasteFilters > summary").click()
        p.locator("#libraryNextRead").click()
        for group,label,tag in [("general","Genres & tropes","Why Choose"),("relationship","Relationship dynamics","Slow Burn")]:
            p.locator("#libraryDiscoveryGroups summary").filter(has_text=label).click()
            p.locator(f'[data-discovery-search="{group}"]').fill(tag)
            p.locator(f'[data-discovery-group="{group}"][data-discovery-tag="{tag}"][data-discovery-exclude="false"]').click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), now=Date.now();
          const book=(id,extra={})=>({id,title:"Read "+id,author:"Writer",kind:"book",role:"fun",source:"kindle",ownership:"owned",status:"want",createdAt:now,updatedAt:now,...extra});
          s.bookLibrary.items.push(book("match",{series:"Saga",seriesNumber:"1"}),book("single"),
            book("excluded"),book("unowned",{ownership:"unowned"}),book("finished",{status:"finished"}),book("one"),book("missing"),
            ...Array.from({length:1007},(_,i)=>book("extra"+i)));
          for(const id of ["match","single","excluded","unowned","finished","one"]){
            const b=s.bookLibrary.items.find(b=>b.id===id);
            LifeRPGBookJournal.mergeCatalogTags(s,b,{tags:["Why Choose"],tagGroups:{relationship:id==="one"?[]:["Slow Burn",...(id==="excluded"?["Cheating"]:[])]}});
          }
          // Legacy spelling is read without mutating its saved value.
          s.bookJournalV1.entries.find(e=>e.bookId==="match").tagGroups.relationship=["slow-burn"];
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        visible=lambda: set(p.locator("[data-library-detail]").evaluate_all("els=>els.map(e=>e.dataset.libraryDetail)"))
        self.assertEqual({"match","single","excluded"},visible())
        p.locator('[data-discovery-search="relationship"]').fill("Cheating")
        p.locator('[data-discovery-tag="Cheating"][data-discovery-exclude="true"]').click()
        self.assertEqual({"match","single"},visible())
        self.assertIn("2 of 1016 reads",p.locator("#libraryResultCount").inner_text())
        self.assertIn("Cheating",p.locator("#libraryActiveFilters").inner_text())
        p.locator("#libraryDiscoveryMode").select_option("any")
        self.assertEqual({"match","single","one"},visible())
        p.locator("#librarySeriesFilter").select_option("series")
        self.assertEqual({"match"},visible())
        p.locator("#librarySeriesFilter").select_option("standalone")
        self.assertEqual({"single","one"},visible())
        p.locator("#libraryDiscoveryMode").select_option("all")
        p.locator("#librarySort").select_option("title-desc")
        self.assertEqual({"single"},visible())
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator("#libraryTasteFilters").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
        # Cloud scripts are intentionally absent in the isolated browser fixture.
        p.locator("#mobileCloudGate").evaluate("(e)=>e.classList.add('hidden')")
        p.locator('[data-library-detail="single"]').click()
        p.locator("#libraryBookDetail [data-book-edit]").click()
        p.wait_for_function("document.activeElement?.id === 'bookTitle'")
        p.locator("#bookDescription").fill("A quiet town hides an unexpected secret.")
        self.assertEqual("A quiet town hides an unexpected secret.",p.locator("#bookDescription").input_value())
        p.locator('#bookForm button[type="submit"]:not([data-save-another])').click()
        self.assertEqual("A quiet town hides an unexpected secret.",p.evaluate("LifeRPGLibrary.findBook('single').description"))
        if p.locator("#libraryBookDetail").is_visible():
            p.locator("#libraryBookDetailClose").click()
        self.assertIn("unexpected secret",p.locator('[data-library-detail="single"]').inner_text())
        p.evaluate("LifeRPGBookJournal.open('single','memory')")
        p.locator(".bj-reading-register").get_by_role("button",name="Premise",exact=True).click()
        self.assertIn("unexpected secret",p.locator(".bj-reading-book").inner_text())
        self.assertEqual(0,self.count())
        self.assertEqual(["slow-burn"],p.evaluate("LifeRPGApp.getState().bookJournalV1.entries.find(e=>e.bookId==='match').tagGroups.relationship"))
        p.locator("[data-bj-close]").click()
        p.locator("#librarySearch").fill("nonexistent premise")
        self.assertEqual(set(),visible())
        self.assertTrue(p.locator("#libraryEmpty").is_visible())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        self.assertEqual("A quiet town hides an unexpected secret.",p.evaluate("LifeRPGLibrary.findBook('single').description"))

    def test_bulk_metadata_cancel_resume_and_ai_preview(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), now=Date.now();
          const book=(id,extra={})=>({id,title:"Read "+id,author:"Writer",kind:"book",role:"fun",source:"kindle",status:"want",createdAt:now,updatedAt:now,...extra});
          s.bookLibrary.items.push(book("enrich"),book("unavailable",{description:"Manual premise",currentPage:22,totalPages:300}),book("fic",{kind:"fanfiction"}));
          LifeRPGBookJournal.mergeCatalogTags(s,s.bookLibrary.items.find(b=>b.id==="unavailable"),{tags:["Why Choose"]});
          const r=s.bookJournalV1.entries.find(e=>e.bookId==="unavailable");r.tags=["why-choose"];r.ratings={overall:4.5};r.prompts={review:"Original reflection"};
          LifeRPGApp.saveState();LifeRPGApp.renderAll();
        }""")
        def catalog(route):
            from urllib.parse import unquote
            url=unquote(route.request.url)
            if "unavailable" in url:
                route.fulfill(status=503,content_type="application/json",body="{}")
            elif "googleapis" in url:
                route.fulfill(json={"items":[{"id":"g","volumeInfo":{"title":"Read enrich","authors":["Writer"],"description":"A catalog premise.","pageCount":240,"industryIdentifiers":[{"type":"ISBN_13","identifier":"9781234567890"}]}}]})
            else:
                route.fulfill(json={"docs":[]})
        p.route("https://openlibrary.org/**",catalog)
        p.route("https://www.googleapis.com/books/**",catalog)
        p.locator("#libraryMetadataEnrichment > summary").click()
        p.locator("#libraryMetadataStart").click()
        p.wait_for_function("LifeRPGApp.getState().bookLibrary.metadataEnrichmentV1.rows['book:enrich']?.status==='ready'")
        p.locator("#libraryMetadataStop").click()
        p.wait_for_function("document.getElementById('libraryMetadataStop').hidden")
        self.assertIsNone(p.evaluate("LifeRPGLibrary.findBook('enrich').description ?? null"))
        p.locator("#libraryMetadataClear").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary && window.LifeRPGBookJournal")
        p.evaluate("LifeRPGApp.showView('library')")
        p.wait_for_function("LifeRPGApp.getState().bookLibrary.metadataEnrichmentV1?.rows['book:enrich']?.status==='ready'")
        if not p.locator("#libraryMetadataEnrichment").evaluate("el=>el.open"):
            p.locator("#libraryMetadataEnrichment > summary").click()
        p.locator('[data-meta-select="enrich"]').wait_for()
        self.assertFalse(p.locator('[data-meta-select="enrich"]').is_checked())
        self.assertIn("ready",p.locator("#libraryMetadataRows").inner_text())
        p.locator("#libraryMetadataSelect").click()
        p.locator("#libraryMetadataStart").click()
        p.wait_for_function("document.getElementById('libraryMetadataStop').hidden")
        self.assertIn("1 unavailable",p.locator("#libraryMetadataCounts").inner_text())
        p.locator("#libraryMetadataApply").click()
        self.assertEqual("A catalog premise.",p.evaluate("LifeRPGLibrary.findBook('enrich').description"))
        self.assertFalse(p.evaluate("Boolean(LifeRPGLibrary.findBook('enrich').totalPages)"))
        self.assertFalse(p.evaluate("Boolean(LifeRPGLibrary.findBook('enrich').isbn)"))
        self.assertEqual("Manual premise",p.evaluate("LifeRPGLibrary.findBook('unavailable').description"))
        p.locator("#libraryMetadataMode").select_option("ai")
        # C4: explicitly request populated fields too; existing values are protected.
        p.locator("#libraryResearchScope").select_option("all")
        p.locator("#libraryMetadataPrepare").click()
        prompt=p.locator("#libraryMetadataPrompt").input_value()
        self.assertIn('"id":"enrich"',prompt)
        self.assertNotIn('"id":"fic"',prompt)
        rows=[{"id":"unavailable","title":"Read unavailable","author":"Writer","description":"Do not overwrite","source":"https://example.test/book","tags":["Why Choose","Fantasy"],"tagGroups":{"relationship":["Slow Burn","Invented tag"]}},
              {"id":"enrich","title":"Read enrich","author":"Writer","description":"Do not replace","source":"https://example.test/book","tags":["Fantasy"]}]
        p.locator("#libraryMetadataAIInput").fill(json.dumps(rows+[rows[1]]))
        p.locator("#libraryMetadataPreviewAI").click()
        self.assertIn("2 unknown, stale or duplicate IDs",p.locator("#libraryMetadataStatus").inner_text())
        self.assertIn("Fantasy",p.locator("#libraryMetadataRows").inner_text())
        tags=p.locator(".library-research-field").filter(has_text="Genres & tropes").locator("input")
        self.assertFalse(tags.is_checked())
        tags.check()
        p.locator("#libraryMetadataApply").click()
        self.assertEqual("Manual premise",p.evaluate("LifeRPGLibrary.findBook('unavailable').description"))
        record=p.evaluate("LifeRPGApp.getState().bookJournalV1.entries.find(e=>e.bookId==='unavailable')")
        self.assertEqual(["why-choose","Fantasy"],record["tags"])
        self.assertEqual(["Slow Burn"],record["tagGroups"]["relationship"])
        self.assertEqual(4.5,record["ratings"]["overall"])
        self.assertEqual("Original reflection",record["prompts"]["review"])
        self.assertEqual(22,p.evaluate("LifeRPGLibrary.findBook('unavailable').currentPage"))
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGLibrary")
        self.assertEqual("A catalog premise.",p.evaluate("LifeRPGLibrary.findBook('enrich').description"))
        self.assertTrue(p.evaluate("Boolean(LifeRPGApp.getState().bookLibrary.metadataEnrichmentV1.aiDone['book:unavailable'])"))

    def test_kindle_clippings_and_annotated_highlights(self):
        p=self.page
        p.locator("[data-bj-tab=quotes]").click()
        p.locator(".bj-clipping-panel summary").click()
        raw="Synthetic Manga (Writer)\n- Your Highlight on page 12 | Location 42-43 | Added on January 1\n\nA synthetic passage.\n==========\nOther Book (Another Writer)\n- Your Highlight on page 3\n\nWrong book excerpt.\n=========="
        p.locator("[data-bj-clipping-file]").set_input_files({"name":"My Clippings.txt","mimeType":"text/plain","buffer":raw.encode()})
        p.locator("[data-bj-clipping-group]").select_option("0")
        p.locator("[data-bj-clipping-apply]").click()
        self.assertEqual(1,p.locator(".bj-highlight-card").count())
        self.assertEqual("A synthetic passage.",p.locator('[data-bj-entry="quotes:0:text"]').input_value())
        p.locator('[data-bj-entry="quotes:0:comment"]').fill("My margin note")
        p.locator('[data-bj-entry="quotes:0:color"]').select_option("rose")
        p.locator('[data-bj-entry="quotes:0:favorite"]').check()
        p.locator('[data-bj-sticker="0:heart"]').click()
        p.locator("[data-bj-clipping-apply]").click()
        self.assertIn("1 already present",p.locator("[data-bj-clipping-feedback]").inner_text())
        self.assertEqual("My margin note",p.locator('[data-bj-entry="quotes:0:comment"]').input_value())
        self.assertEqual("true",p.locator('[data-bj-sticker="0:heart"]').get_attribute("aria-pressed"))
        p.locator("[data-bj-save]").click()
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=collection]").click()
        p.locator("[data-bj-quote-query]").fill("margin note")
        p.locator("[data-bj-quote-favorites]").check()
        self.assertIn("A synthetic passage.",p.locator("[data-bj-quote-cards]").inner_text())
        self.assertNotIn("Wrong book excerpt",p.locator("[data-bj-quote-cards]").inner_text())
        p.locator("[data-bj-open-quotes=m]").click()
        self.assertEqual("rose",p.locator('[data-bj-entry="quotes:0:color"]').input_value())
        self.assertEqual("My margin note",p.locator('[data-bj-entry="quotes:0:comment"]').input_value())
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator("[data-bj-content]").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))

    def test_reread_history_keeps_prior_book_and_highlights(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(), b=s.bookLibrary.items.find(x=>x.id==="audio");
          b.finishedAt=new Date(2025,5,12).getTime();b.startedAt=new Date(2025,5,10).getTime();
          LifeRPGApp.saveState();LifeRPGApp.renderAll();LifeRPGBookJournal.open("audio");
        }""")
        p.locator("[data-bj-rating=overall]").select_option("5")
        p.locator("[data-bj-tab=quotes]").click()
        p.locator("[data-bj-add=quotes]").click()
        p.locator('[data-bj-entry="quotes:0:text"]').fill("A favourite passage.")
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-tab=history]").click()
        p.once("dialog",lambda dialog:dialog.accept())
        p.locator("[data-bj-reread-start]").click()
        self.assertIn("Reread 1",p.locator("[data-bj-content]").inner_text())
        p.locator("[data-bj-run-note]").last.fill("A new reading memory.")
        p.locator("[data-bj-run-rating]").last.select_option("4.5")
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-nav] [data-bj-tab=quotes]").click()
        self.assertEqual("A favourite passage.",p.locator('[data-bj-entry="quotes:0:text"]').input_value())
        p.locator("[data-bj-close]").click()
        p.locator("#libraryStatusFilter").select_option("reading")
        p.locator('[data-library-detail="audio"]').click()
        p.once("dialog",lambda dialog:dialog.accept())
        p.locator("#libraryBookDetail [data-book-finish-reread]").click()
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open('audio')")
        p.locator("[data-bj-tab=history]").click()
        self.assertIn("Reread 1 · Completed",p.locator("[data-bj-content]").inner_text())
        self.assertEqual("A new reading memory.",p.locator("[data-bj-run-note]").last.input_value())
        self.assertEqual("4.5",p.locator("[data-bj-run-rating]").last.input_value())
        p.locator("[data-bj-tab=ratings]").click()
        self.assertEqual("5",p.locator("[data-bj-rating=overall]").input_value())
        self.assertEqual(1,p.evaluate("LifeRPGBookJournal.readingStats(LifeRPGApp.getState(),2025).completedReads"))
        self.assertEqual(1,p.evaluate("LifeRPGBookJournal.readingStats(LifeRPGApp.getState(),new Date().getFullYear()).rereads"))

    def test_wrapped_month_and_award_persistence(self):
        p=self.page
        p.locator("[data-bj-mode=shelf]").click()
        p.locator("[data-bj-mode=wrapped]").click()
        month=p.evaluate("new Date().getMonth()+1")
        p.locator(f"[data-bj-month-button='{month}']").click()
        self.assertIn("Synthetic Audiobook",p.locator(".bj-cover-wall").inner_text())
        p.locator(f"[data-bj-award-choice='month-{month}']").select_option(index=1)
        p.locator(f"[data-bj-award-save='month-{month}']").click()
        self.assertIn("saved locally",p.locator("[data-bj-award-feedback]").inner_text())
        p.locator("[data-bj-mode=awards]").click()
        p.locator("[data-bj-award-choice=book]").select_option(index=1)
        p.locator("[data-bj-award-save=book]").click()
        self.assertIn("Synthetic Audiobook",p.locator(".bj-award-winner").inner_text())
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator("[data-bj-mode=awards]").click()
        self.assertIn("Synthetic Audiobook",p.locator(".bj-award-winner").inner_text())
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator("[data-bj-content]").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
        p.locator("[data-bj-mode=wrapped]").click()
        self.assertTrue(p.locator("[data-bj-content]").evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGApp.showView('library');LifeRPGApp.renderAll()")
        p.locator("#libraryStatusFilter").select_option("all")
        self.assertIn("Book of the Year",p.locator(".library-award-badges").first.inner_text())

    def test_failed_save_retry_and_state_replacement_no_double(self):
        p=self.page
        p.locator("[data-bj-rating=overall]").select_option("3")
        p.evaluate("() => {window.originalBookSave=LifeRPGApp.saveState;LifeRPGApp.saveState=()=>false;}")
        p.locator("[data-bj-save]").click()
        self.assertIn("Local save failed",p.locator("[data-bj-status]").inner_text())
        self.assertEqual(1,self.count())
        p.evaluate("() => {LifeRPGApp.saveState=window.originalBookSave;}")
        p.locator("[data-bj-save]").click()
        self.assertEqual(1,self.count())
        p.locator("[data-bj-rating=overall]").select_option("5")
        p.evaluate("LifeRPGApp.replaceState(JSON.parse(JSON.stringify(LifeRPGApp.getState())))")
        p.locator("[data-bj-save]").click()
        self.assertIn("Save changed elsewhere",p.locator("[data-bj-status]").inner_text())
        self.assertEqual(3,p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].ratings.overall"))

    def test_favourites_reuse_existing_notes(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.bookLibrary.items[0].author="Example Author";
          s.bookJournalV1={...s.bookJournalV1,entries:[{bookId:"m",book:{title:"Synthetic Manga"},characters:[{id:"hero",name:"Favourite hero",whyILoveThem:"Kind and loyal"}],quotes:[{id:"q1",text:"A saved highlight",comment:"A personal note",favorite:true},{id:"q2",text:"Another quote",favorite:false}]}]};
          LifeRPGApp.saveState();LifeRPGBookJournal.open("m","memory");
        }""")
        p.locator(".bj-fav-controls [data-bj-favorite-kind=books]").click()
        p.locator(".bj-fav-controls [data-bj-favorite-kind=authors]").click()
        p.locator("[data-bj-mode=index]").click()
        p.locator(".bj-index-contents [data-bj-chapter=favorites]").click()
        p.locator(".bj-reading-register [data-bj-favorite-tab=authors]").click()
        self.assertIn("Example Author",p.locator(".bj-fav-author-card").inner_text())
        p.locator(".bj-reading-register [data-bj-favorite-tab=boyfriends]").click()
        p.locator("[data-bj-favorite-pick]").click()
        p.locator("[data-bj-favorite-search]").fill("hero")
        p.locator(".bj-fav-candidate button").click()
        self.assertIn("Kind and loyal",p.locator(".bj-fav-character-card").inner_text())
        p.locator(".bj-reading-register [data-bj-favorite-tab=quotes]").click()
        self.assertIn("A personal note",p.locator(".bj-fav-quote-card").inner_text())
        p.locator("[data-bj-favorite-pick]").click()
        p.locator("[data-bj-favorite-search]").fill("Another quote")
        p.locator(".bj-fav-candidate button").click()
        self.assertEqual([True,True],p.evaluate("LifeRPGApp.getState().bookJournalV1.entries[0].quotes.map(q=>q.favorite)"))
        self.assertEqual(0,self.count())
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator(".bj-index-contents [data-bj-chapter=favorites]").click()
        self.assertIn("Synthetic Manga",p.locator(".bj-fav-book-card").inner_text())
        self.assertEqual(0,self.count())

    def test_mood_board_drag_layers_and_reload(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.bookJournalV1={...s.bookJournalV1,entries:[{bookId:"m",book:{title:"Synthetic Manga"},quotes:[{id:"q1",text:"A treasured quote",favorite:true}]}]};
          LifeRPGApp.saveState();LifeRPGBookJournal.open();
        }""")
        p.locator(".bj-index-contents [data-bj-chapter=mood]").click()
        p.locator("[data-bj-mood-search]").fill("Synthetic Manga")
        p.locator("[data-bj-mood-add-ref]").click()
        cover=p.locator("[data-bj-mood-piece][data-kind=cover]")
        self.assertEqual(1,cover.count())
        box=cover.bounding_box()
        before=p.evaluate("LifeRPGApp.getState().bookJournalV1.moodBoards[0].items[0].x")
        p.mouse.move(box["x"]+box["width"]/2,box["y"]+box["height"]/2)
        p.mouse.down()
        p.mouse.move(box["x"]+box["width"]/2+36,box["y"]+box["height"]/2+25,steps=6)
        p.mouse.up()
        self.assertGreater(p.evaluate("LifeRPGApp.getState().bookJournalV1.moodBoards[0].items[0].x"),before)
        p.locator("[data-bj-mood-range=width]").evaluate("(el)=>{el.value=28;el.dispatchEvent(new Event('change',{bubbles:true}))}")
        p.locator("[data-bj-mood-range=angle]").evaluate("(el)=>{el.value=12;el.dispatchEvent(new Event('change',{bubbles:true}))}")
        self.assertEqual(28,p.evaluate("LifeRPGApp.getState().bookJournalV1.moodBoards[0].items[0].width"))
        self.assertEqual(12,p.evaluate("LifeRPGApp.getState().bookJournalV1.moodBoards[0].items[0].angle"))
        p.locator("[data-bj-mood-paper]").select_option("rose")
        p.locator("[data-bj-mood-picker=quote]").click()
        p.locator("[data-bj-mood-search]").fill("treasured")
        p.locator("[data-bj-mood-add-ref]").click()
        p.locator("[data-bj-mood-picker=note]").click()
        p.locator("[data-bj-mood-note]").fill("A little memory")
        p.locator("[data-bj-mood-add-note]").click()
        p.locator("[data-bj-mood-edit]").fill("A different memory")
        p.locator("[data-bj-mood-update-note]").click()
        p.locator("[data-bj-mood-layer=back]").click()
        p.locator("[data-bj-mood-picker=sticker]").click()
        p.locator("[data-bj-mood-sticker=heart]").click()
        p.locator("[data-bj-mood-picker=photo]").click()
        import base64
        png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4P3NmecdMBggFADdfB5MvIYz6AAAAAElFTkSuQmCC")
        p.locator("[data-bj-mood-file]").set_input_files({"name":"test.png","mimeType":"image/png","buffer":png})
        p.wait_for_selector("[data-bj-mood-piece][data-kind=photo]")
        self.assertEqual(5,p.locator("[data-bj-mood-piece]").count())
        self.assertEqual(0,self.count())
        self.assertEqual("note",p.evaluate("LifeRPGApp.getState().bookJournalV1.moodBoards[0].items[0].kind"))
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGBookJournal")
        p.evaluate("LifeRPGBookJournal.open()")
        p.locator(".bj-index-contents [data-bj-chapter=mood]").click()
        self.assertEqual("rose",p.locator("[data-bj-mood-stage]").get_attribute("data-paper"))
        self.assertEqual(5,p.locator("[data-bj-mood-piece]").count())
        self.assertIn("A treasured quote",p.locator("[data-bj-mood-piece][data-kind=quote]").inner_text())
        self.assertIn("A different memory",p.locator("[data-bj-mood-piece][data-kind=note]").inner_text())
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGBookJournal.open('m','memory')")
        p.locator("[data-bj-mood-book]").click()
        self.assertEqual(0,p.locator("[data-bj-mood-piece]").count())
        p.locator("[data-bj-mood-add-ref]").first.click()
        self.assertEqual(1,p.locator("[data-bj-mood-piece]").count())
        p.locator("[data-bj-mood-general]").click()
        self.assertEqual(5,p.locator("[data-bj-mood-piece]").count())
        self.assertEqual(0,self.count())

    def test_unified_voice_import_and_date_correction(self):
        p=self.page
        p.locator("[data-bj-close]").click()
        p.evaluate("LifeRPGBookJournal.open('audio','history')")
        before=p.evaluate("LifeRPGApp.getState().bookLibrary.logs.length")
        p.locator("[data-bj-date-start]").fill("2025-10-01")
        p.locator("[data-bj-date-finish]").fill("2025-10-05")
        p.locator("[data-bj-date-save]").click()
        self.assertIn("Dates corrected",p.locator("[data-bj-date-feedback]").inner_text())
        self.assertEqual(before,p.evaluate("LifeRPGApp.getState().bookLibrary.logs.length"))
        p.locator("[data-bj-tab=import]").click()
        prompt=p.locator("[data-bj-copy-source]").input_value()
        self.assertIn("EXPORT",prompt)
        self.assertIn("Existing tag vocabulary",prompt)
        payload={"schema":"life-rpg-book-notes-v1","bookId":"audio","prompts":{"review":"I enjoyed this story","moments":"The ending"},"tagGroups":{"character":["Grumpy MMC","Grumpy (MMC)"]},"characters":[{"name":"Example","whyILoveThem":"Kind and loyal"}]}
        p.locator("[data-bj-import-text]").fill("Here is your export:\n```json\n"+json.dumps(payload)+"\n```")
        p.locator("[data-bj-preview]").click()
        p.locator("[data-bj-apply]").click()
        p.locator("[data-bj-save]").click()
        p.locator("[data-bj-tab=tags]").click()
        self.assertEqual(1,p.locator('[data-tag-value="Grumpy (MMC)"]').count())
        p.locator("[data-bj-tag-role=FMC]").click()
        p.locator("[data-bj-tag-search=character]").fill("sunshine")
        self.assertTrue(p.locator('[data-tag-value="Sunshine (FMC)"]').is_visible())
        p.locator("[data-bj-tab=characters]").click()
        self.assertEqual("Example",p.locator('[data-bj-character="0:name"]').input_value())
        p.locator("[data-bj-tab=history]").click()
        self.assertEqual("2025-10-05",p.locator("[data-bj-date-finish]").input_value())

if __name__=="__main__":
    unittest.main()

