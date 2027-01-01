"""Isolated browser regression: daily check-in reflection -> the actual book.

Uses synthetic localStorage only; no cloud connection, HealthKit or personal data.
"""
import functools
import os
import http.server
import pathlib
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


class SilentHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class JournalBookBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(SilentHandler, directory=str(ROOT))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True, args=["--no-sandbox"], executable_path=os.environ.get("CHROMIUM_PATH"))
        html = (ROOT / "index.html").read_text()
        html = re.sub(r"<script\b[^>]*>.*?</script>", "", html, flags=re.S)
        html = re.sub(r"<link\b[^>]*>", "", html)
        cls.html = html.replace("</body>",
            '<style>.hidden{display:none!important}.view:not(.active){display:none!important}</style>'
            '<link rel="stylesheet" href="/bullet-journal-book.css"><link rel="stylesheet" href="/book-journal.css"><link rel="stylesheet" href="/journal-paper-notebook.css">'
            '<script src="/data/quests.js"></script>'
            '<script src="/pako.min.js"></script>'
            '<script src="/app.js"></script>'
            '<script src="/journal.js"></script>'
            '<script src="/journal-personal-writing.js"></script>'
            '<script src="/journal-markdown.js"></script>'
            '<script src="/bullet-journal-book.js"></script>'
            '<script src="/journal-art-editable.js"></script>'
            '</body>')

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
        self.page.wait_for_function("window.LifeRPGApp && window.LifeRPGJournal && window.LifeRPGBulletJournalBook")
        self.day = self.page.evaluate("""() => {
           const d=new Date();
           return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
        }""")

    def tearDown(self):
        self.assertEqual([], self.errors, "Uncaught browser errors")

    def route(self, route):
        origin = f"http://127.0.0.1:{self.server.server_port}/"
        if route.request.url == origin:
            route.fulfill(body=self.html, content_type="text/html")
        elif route.request.url.startswith(origin) or route.request.url.startswith("https://fonts.googleapis.com/") or route.request.url.startswith("https://fonts.gstatic.com/"):
            route.continue_()
        else:
            route.abort()

    def test_personal_reader_pagination_cancel_and_archive(self):
        p=self.page
        text="".join(f"Paragraph {i}: synthetic text <literal> ✨\n" for i in range(170))
        p.evaluate("(text)=>{const s=LifeRPGApp.getState();s.journal.entries['2020-04-17']={date:'2020-04-17',bookNote:text,gratitude:'Keep this old reflection'};LifeRPGApp.saveState();}",text)
        p.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
        p.wait_for_selector("#bjPersonalReader .bj-reading-page")
        self.assertFalse(p.locator("#bjBookText").is_visible())
        chunks=[]
        for _ in range(100):
            for paper in p.locator("#bjPersonalReader .bj-reading-paper-content").all():
                self.assertLessEqual(paper.evaluate("el=>el.scrollHeight-el.clientHeight"),2)
                chunks.extend(paper.locator(".bj-reading-text").all_text_contents())
            btn=p.locator("[data-bj-action=read-next]")
            if btn.is_disabled():break
            btn.click()
        self.assertIn(text,"".join(chunks))
        p.locator("[data-bj-action=edit]").click()
        p.locator("#bjBookText").fill("Discard this")
        p.locator("[data-bj-action=cancel-edit]").click()
        self.assertEqual(text,p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].bookNote"))
        p.locator("[data-bj-action=edit]").click()
        p.locator("#bjBookText").fill("A saved edit")
        p.locator("[data-bj-action=finish-edit]").click()
        p.locator("[data-bj-action=today]").click()
        p.locator("#bjPersonalArchive").select_option("2020-04-17")
        p.wait_for_function("document.querySelector('#bjPersonalReader').textContent.includes('A saved edit')")
        p.set_viewport_size({"width":390,"height":844})
        p.wait_for_timeout(200)
        self.assertTrue(p.locator("#bjPersonalReader").is_visible())
        self.assertEqual("Keep this old reflection",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].gratitude"))
        p.reload(wait_until="domcontentloaded")
        p.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
        p.wait_for_function("document.querySelector('#bjPersonalReader.bj-single-page .bj-reading-page h2')?.textContent==='My day'")
        p.locator("[data-bj-action=read-next]").click()
        p.wait_for_function("document.querySelector('#bjPersonalReader').textContent.includes('A saved edit')")

    def test_personal_markdown_source_and_safe_rendering(self):
        p=self.page
        source="# Heading\n**Bold** and *italic*\n~~old~~\n> Quote\n---\n1. Ordered\n- Item\n- [x] Done\n<img src=x onerror=alert(1)>"
        p.evaluate("(source)=>{let s=LifeRPGApp.getState();s.journal.entries['2020-04-17']={date:'2020-04-17',bookNote:source};LifeRPGApp.saveState();}",source)
        p.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
        p.wait_for_selector("#bjPersonalReader .bj-reading-page")
        seen=set()
        for _ in range(20):
            for selector in ("h1.journal-markdown","strong","em","del","blockquote","hr","ol","ul","input[type=checkbox]:checked"):
                if p.locator("#bjPersonalReader .bj-reading-page "+selector).count(): seen.add(selector)
            self.assertEqual(0,p.locator("#bjPersonalReader img[src=x]").count())
            btn=p.locator("[data-bj-action=read-next]")
            if btn.is_disabled():break
            btn.click()
        self.assertEqual(9,len(seen))
        self.assertEqual(source,p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].bookNote"))
        p.locator("[data-bj-action=edit]").click()
        self.assertEqual(source,p.locator("#bjBookText").input_value())

    def test_p5a_module_cards_and_mobile_page_turns(self):
        p=self.page
        # Production paper layers; all fixtures are synthetic and local.
        for sheet in ("styles.css","bullet-journal-book.css","journal-daily-spread-v1.css","journal-paper-notebook.css"):
            p.add_style_tag(url="/"+sheet)
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        p.set_viewport_size({"width":1440,"height":950})
        text="First paragraph. <literal> ✨\n\n"+("longword"*420)+"\n"+("A little synthetic thought.\n"*80)
        p.evaluate("""text=>{
          const s=LifeRPGApp.getState(),date='2020-04-17';
          s.journal.entries[date]={date,bookNote:text,mood:'Content',energy:'Steady',stress:'Low'};
          s.rewardLedger.events.push(
            {id:'p5a-book',source:'book',label:'Synthetic reading',at:date+'T12:00:00'},
            {id:'p5a-habit',source:'habit',label:'Synthetic habit',at:date+'T13:00:00'});
          LifeRPGBulletJournalBook.open(date);
        }""",text)
        p.wait_for_selector("#bjPersonalReader .bj-module-checkin")
        p.evaluate("document.fonts.ready")
        p.wait_for_function("document.querySelectorAll('#bjPersonalReader .bj-reading-page').length === 2")
        self.assertIn("Content",p.locator("#bjPersonalReader .bj-module-checkin").inner_text())
        self.assertIn("Synthetic reading",p.locator("#bjPersonalReader .bj-module-book").inner_text())
        self.assertIn("Synthetic habit",p.locator("#bjPersonalReader .bj-module-habit").inner_text())
        self.assertNotIn("Journal / check-in",p.locator("#bjPersonalReader .bj-module-checkin").inner_text())
        before=p.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries['2020-04-17'])")
        for width,height in [(1440,950),(390,844),(320,640)]:
            p.set_viewport_size({"width":width,"height":height})
            p.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
            count=2 if width>800 else 1
            p.wait_for_function("count=>document.querySelectorAll('#bjPersonalReader .bj-reading-page').length===count && document.querySelector('#bjPersonalReader .bj-module-checkin')",arg=count)
            self.assertTrue(p.evaluate("""()=>{
              const toolbar=document.querySelector('.bj-personal-toolbar'),title=document.querySelector('#bjBookDayTitle');
              const t=title.getBoundingClientRect(),nav=toolbar.querySelector('.bj-book-nav').getBoundingClientRect();
              return document.documentElement.scrollWidth<=innerWidth+2 && (t.right<=nav.left+1 || t.bottom<=nav.top+1 || nav.bottom<=t.top+1);
            }"""),"Header overlap or horizontal overflow at "+str(width))
            chunks=[]
            for _ in range(100):
                for paper in p.locator("#bjPersonalReader .bj-reading-paper-content").all():
                    self.assertLessEqual(paper.evaluate("el=>el.scrollHeight-el.clientHeight"),2)
                    chunks.extend(paper.locator(".bj-reading-text").all_text_contents())
                btn=p.locator("[data-bj-action=read-next]")
                if btn.is_disabled():break
                btn.click()
            else:self.fail("Journal pagination failed to terminate")
            self.assertIn(text,"".join(chunks))
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries['2020-04-17'])"))

    def test_daily_overview_modules_persist_and_refresh_without_reward(self):
        p = self.page
        p.add_script_tag(url="/activity-log.js")
        p.evaluate("""() => {
          const root=LifeRPGApp.getState(),date='2020-04-17';
          root.journal.entries[date]={date,mood:'Synthetic cozy mood',bookNote:'Keep my note'};
          root.rewardLedger.events.push({id:'journal-overview-game',source:'game',label:'Synthetic game session',at:date+'T12:00:00'});
          LifeRPGBulletJournalBook.open(date);
        }""")
        p.wait_for_function("document.querySelector('#bjPersonalReader').textContent.includes('Synthetic game session')")
        before = p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)")
        p.locator(".bj-overview-options summary").click()
        p.locator("[data-bj-overview-module=game]").uncheck()
        p.wait_for_function("!document.querySelector('#bjPersonalReader').textContent.includes('Synthetic game session')")
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        p.reload(wait_until="domcontentloaded")
        p.add_script_tag(url="/activity-log.js")
        p.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
        p.locator(".bj-overview-options summary").click()
        self.assertFalse(p.locator("[data-bj-overview-module=game]").is_checked())
        self.assertFalse(p.locator("[data-bj-overview-module=health]").is_checked())
        self.assertFalse(p.locator("[data-bj-overview-module=symptoms]").is_checked())
        p.locator("[data-bj-overview-module=game]").check()
        p.wait_for_function("document.querySelector('#bjPersonalReader').textContent.includes('Synthetic game session')")
        p.evaluate("""() => {
          LifeRPGApp.getState().journal.entries['2020-04-17'].mood='Updated synthetic mood';
          window.dispatchEvent(new Event('life-rpg:render'));
        }""")
        p.wait_for_function("document.querySelector('#bjPersonalReader').textContent.includes('Updated synthetic mood')")
        self.assertEqual('Keep my note',p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].bookNote"))

    def test_personal_import_preview_cancel_merge_reload_and_custom_prompts(self):
        p = self.page
        day = "2020-04-17"
        p.evaluate("""day => {
          const root=LifeRPGApp.getState();
          root.journal.entries[day]={date:day,bookNote:'Old note',gratitude:'Keep existing reflection',mood:'Cozy'};
          LifeRPGBulletJournalBook.open(day);
        }""", day)
        payload = '{"schema":"life-rpg-personal-journal-v1","date":"2020-04-17","reflection":"New note <b>literal</b>","sections":{"highlights":["Cozy tea"],"ideas":["Keep private"]},"taskSuggestions":[{"title":"Send mail","action":"create"}]}'
        before = p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)")
        def import_form():
            p.locator("[data-bj-action=import]").click()
            dialog = p.locator("#bjPersonalWritingDialog")
            dialog.get_by_label("Paste the returned JSON").fill(payload)
            dialog.get_by_role("button", name="Validate & review").click()
            return dialog
        d = import_form()
        d.get_by_role("button", name="Preview result").click()
        d.get_by_text("Resolve conflict", exact=False).wait_for()
        d.get_by_role("button", name="Close", exact=True).click()
        self.assertEqual("Old note",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].bookNote"))
        d=import_form()
        d.get_by_label("Ideas",exact=True).uncheck()
        d.get_by_role("button",name="Preview result").click()
        d.get_by_text("Resolve conflict",exact=False).wait_for()
        d.locator("fieldset").filter(has_text="Resolve conflict").locator("select").select_option("both")
        d.get_by_role("button",name="Apply selected content").click()
        p.wait_for_function("!document.querySelector('#bjPersonalWritingDialog')")
        state=p.evaluate("""() => LifeRPGApp.getState().journal.entries['2020-04-17']""")
        self.assertEqual("Old note\n\nNew note <b>literal</b>",state["bookNote"])
        self.assertEqual("Keep existing reflection",state["gratitude"])
        self.assertEqual(["Cozy tea"],state["personalJournalV1"]["sections"]["highlights"])
        self.assertNotIn("ideas",state["personalJournalV1"]["sections"])
        self.assertEqual("Send mail",state["personalJournalV1"]["taskSuggestions"][0]["title"])
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        p.reload(wait_until="domcontentloaded")
        p.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
        d=import_form()
        d.get_by_label("Ideas",exact=True).uncheck()
        d.get_by_role("button",name="Preview result").click()
        d.get_by_text("This exact selected content was already imported.",exact=False).wait_for()
        self.assertTrue(d.get_by_role("button",name="Apply selected content").is_disabled())
        d.get_by_role("button",name="Close",exact=True).click()
        p.locator("[data-bj-action=guided]").click()
        d=p.locator("#bjPersonalWritingDialog")
        d.get_by_role("button",name="Manage my collections").click()
        d.get_by_role("button",name="New collection").click()
        d.get_by_label("Collection name").fill("My questions")
        d.get_by_role("button",name="Add question").click()
        d.get_by_label("Question",exact=True).fill("Original question?")
        d.get_by_role("button",name="Save collections").click()
        d.get_by_label("Original question?").fill("Historical answer")
        d.get_by_role("button",name="Save answers").click()
        p.locator("[data-bj-action=guided]").click()
        d=p.locator("#bjPersonalWritingDialog")
        d.get_by_role("button",name="Manage my collections").click()
        d.get_by_label("Question",exact=True).fill("Renamed question?")
        d.get_by_role("button",name="Save collections").click()
        d.get_by_role("button",name="Close",exact=True).click()
        historic=p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].personalJournalV1.promptAnswers[0]")
        self.assertEqual("Original question?",historic["question"])
        self.assertEqual("Historical answer",historic["answer"])
        self.assertEqual(historic["promptId"],p.evaluate("LifeRPGApp.getState().journal.personalPromptCollectionsV1[0].questions[0].id"))

    def test_ny4a_evening_document_contract_file_merge_and_reload(self):
        import json
        p=self.page
        p.set_viewport_size({"width":1440,"height":900})
        # Test the actual published copyable project instruction example, not a second schema.
        doc=(ROOT/"docs/TAGESABSCHLUSS_PROJEKTANWEISUNGEN.md").read_text()
        payload=json.loads(re.search(r"```json\s*(.*?)```",doc,re.S).group(1))
        day=payload["date"]
        p.evaluate("""({day,payload})=>{
            const s=LifeRPGApp.getState();
            s.journal.entries[day]={id:'old-id',date:day,mood:'Cozy',energy:5,stress:1,gratitude:'Earlier gratitude',bookNote:'Old note',dailySpreadV1:{focusText:'Keep focus',happyMomentsText:payload.sections.glimmers[0]},personalJournalV1:{evening:{stress:4},sections:{insights:['Keep insight']}}};
            LifeRPGBulletJournalBook.open(day);
        }""",{"day":day,"payload":payload})
        get_entry=lambda:p.evaluate("day=>LifeRPGApp.getState().journal.entries[day]",day)
        before=get_entry()
        rewards=p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)")
        qa=os.environ.get("UX_QA_DIR")
        def snap(name,locator=None):
            if qa:
                out=pathlib.Path(qa);out.mkdir(parents=True,exist_ok=True)
                (locator or p).screenshot(path=str(out/f"ny4a-{name}.png"),animations="disabled")
        p.locator("[data-bj-action=evening]").click()
        d=p.locator("#bjPersonalWritingDialog")
        self.assertEqual(30,d.locator("[data-evening-value]").count())
        self.assertEqual("true",d.get_by_role("button",name="Stress 4 of 5").get_attribute("aria-pressed"))
        snap("evening-desktop")
        d.get_by_role("button",name="Close",exact=True).click()
        p.locator("[data-bj-action=import]").click()
        d=p.locator("#bjPersonalWritingDialog")
        d.get_by_label("Or upload a JSON file").set_input_files({"name":"tagesabschluss.json","mimeType":"application/json","buffer":json.dumps(payload,ensure_ascii=False).encode()})
        d.get_by_text("Valid import for "+day+".",exact=True).wait_for()
        d.get_by_role("button",name="Preview result").click()
        d.get_by_text("Resolve conflict · Stress",exact=True).wait_for()
        self.assertEqual(before,get_entry())
        d.locator("fieldset").filter(has_text="Resolve conflict · Notes & thoughts").locator("select").select_option("both")
        d.locator("fieldset").filter(has_text="Resolve conflict · Stress").locator("select").select_option("new")
        d.get_by_text("Preview only. Nothing has been saved.",exact=True).wait_for()
        d.get_by_text("Result for "+day,exact=True).scroll_into_view_if_needed()
        snap("import-review")
        d.get_by_role("button",name="Apply selected content").click()
        p.wait_for_function("!document.querySelector('#bjPersonalWritingDialog')")
        state=get_entry()
        self.assertEqual("old-id",state["id"])
        self.assertEqual("Cozy",state["mood"])
        self.assertEqual(5,state["energy"])
        self.assertEqual(1,state["stress"])
        self.assertEqual(payload["evening"],state["personalJournalV1"]["evening"])
        self.assertEqual("Earlier gratitude\n\n"+payload["sections"]["gratitude"][0],state["gratitude"])
        self.assertEqual(payload["sections"]["glimmers"][0],state["dailySpreadV1"]["happyMomentsText"])
        self.assertEqual("Keep focus",state["dailySpreadV1"]["focusText"])
        self.assertEqual(["Keep insight"],state["personalJournalV1"]["sections"]["insights"])
        self.assertEqual("Old note\n\n"+payload["reflection"],state["bookNote"])
        self.assertEqual(rewards,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        p.reload(wait_until="domcontentloaded")
        p.evaluate("day=>LifeRPGBulletJournalBook.open(day)",day)
        p.locator("[data-bj-action=import]").click()
        d=p.locator("#bjPersonalWritingDialog")
        d.get_by_label("Paste the returned JSON").fill("```json\n"+json.dumps(payload,ensure_ascii=False)+"\n```")
        d.get_by_role("button",name="Validate & review").click()
        d.get_by_role("button",name="Preview result").click()
        d.get_by_text("This exact selected content was already imported.",exact=False).wait_for()
        self.assertTrue(d.get_by_role("button",name="Apply selected content").is_disabled())
        d.get_by_role("button",name="Close",exact=True).click()
        p.locator("[data-bj-action=evening]").click()
        d=p.locator("#bjPersonalWritingDialog")
        d.get_by_role("button",name="Joy 4 of 5").click()
        d.get_by_label("Self-compassion",exact=True).fill("Ich darf mich ausruhen.")
        d.get_by_role("button",name="Save evening reflection").click()
        p.wait_for_function("!document.querySelector('#bjPersonalWritingDialog')")
        self.assertNotIn("joy",get_entry()["personalJournalV1"]["evening"])
        self.assertEqual(["Ich darf mich ausruhen."],get_entry()["personalJournalV1"]["sections"]["selfCompassion"])
        self.assertEqual(rewards,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        # Verify the actual reader pages contain the imported fields, without clipping.
        pages=[]
        for _ in range(40):
            for paper in p.locator("#bjPersonalReader .bj-reading-paper-content").all():
                self.assertLessEqual(paper.evaluate("el=>el.scrollHeight-el.clientHeight"),2)
                pages.append(paper.inner_text())
            n=p.locator("[data-bj-action=read-next]")
            if not n.count() or n.is_disabled():break
            n.click()
        self.assertIn("Evening check-out"," ".join(pages))
        self.assertIn("Ich darf mich ausruhen."," ".join(pages))
        snap("reader")
        p.set_viewport_size({"width":390,"height":844})
        p.locator("[data-bj-action=evening]").click()
        d=p.locator("#bjPersonalWritingDialog")
        self.assertLessEqual(d.evaluate("el=>el.scrollWidth-el.clientWidth"),2)
        snap("evening-mobile")
        d.get_by_role("button",name="Close",exact=True).click()

    def test_personal_import_wrong_day_replace_and_failed_save(self):
        p=self.page
        p.evaluate("""() => {
          const root=LifeRPGApp.getState();
          root.journal.entries['2020-04-17']={date:'2020-04-17',bookNote:'Open day unchanged'};
          root.journal.entries['2020-04-16']={date:'2020-04-16',bookNote:'Replace only this',mood:'Keep mood',gratitude:'Keep gratitude'};
          LifeRPGBulletJournalBook.open('2020-04-17');
        }""")
        p.locator("[data-bj-action=import]").click()
        d=p.locator("#bjPersonalWritingDialog")
        d.get_by_label("Paste the returned JSON").fill('{"schema":"life-rpg-personal-journal-v1","date":"2020-04-16","reflection":"New"}')
        d.get_by_role("button",name="Validate & review").click()
        d.get_by_label("How to combine with existing writing").select_option("replace")
        d.get_by_role("button",name="Preview result").click()
        d.get_by_role("button",name="Apply selected content").wait_for()
        p.once("dialog",lambda dialog:dialog.dismiss())
        d.get_by_role("button",name="Apply selected content").click()
        self.assertEqual("Replace only this",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-16'].bookNote"))
        p.evaluate("() => {window.originalJournalSave=LifeRPGApp.saveState; LifeRPGApp.saveState=()=>false;}")
        p.on("dialog",lambda dialog:dialog.accept())
        d.get_by_role("button",name="Apply selected content").click()
        d.get_by_text("Save failed. Nothing was imported.",exact=True).wait_for()
        self.assertEqual("Replace only this",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-16'].bookNote"))
        p.evaluate("() => {LifeRPGApp.saveState=window.originalJournalSave;}")
        d.get_by_role("button",name="Apply selected content").click()
        p.wait_for_function("!document.querySelector('#bjPersonalWritingDialog')")
        self.assertEqual("New",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-16'].bookNote"))
        self.assertEqual("Open day unchanged",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-17'].bookNote"))
        self.assertEqual("Keep mood",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-16'].mood"))
        self.assertEqual("Keep gratitude",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-16'].gratitude"))

    def test_period_recaps_reflections_archive_and_legacy_review(self):
        p=self.page
        p.add_script_tag(url="/activity-log.js")
        p.add_script_tag(url="/bullet-journal-monthly.js")
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.journal.entries['2020-12-31']={date:'2020-12-31',bookNote:'Old daily entry',mood:'Synthetic cozy mood'};
          s.journal.weeklyReviews={'2020-W53':{weekKey:'2020-W53',answers:{good:'Legacy reflection'},completedAt:1,rewardEventId:'keep'}};
          for(const [id,date] of [['week-start','2020-12-28'],['month-start','2021-01-01'],['week-end','2021-01-03'],['other-week','2021-01-04']]){
            s.rewardLedger.events.push({id,source:'game',label:id,at:date+'T12:00:00'});
          }
          window.LifeRPGWeeklyReview={open:key=>window.testClassicWeek=key};
          LifeRPGBulletJournalBook.openWeekly('2021-01-01');
        }""")
        before=p.evaluate("""() => {const s=LifeRPGApp.getState();return JSON.stringify({journal:s.journal,rewardLedger:s.rewardLedger,talent:s.talentTreeExpansion,habits:s.habits});}""")
        self.assertEqual('2020-12-28',p.locator('#bjBookWeekArchive').input_value())
        p.locator('#bjBookWeeklySpread .bj-jb-options > summary').click()
        p.locator('#bjWeekDetail > summary').click()
        p.locator('#bjBookWeekRecap .bj-recap-date').first.wait_for()
        game=p.locator('#bjBookWeekRecap [data-period-group=game]')
        self.assertIn('3 recorded items',game.inner_text())
        game.locator('summary').click()
        self.assertIn('week-start',game.inner_text())
        self.assertIn('week-end',game.inner_text())
        self.assertNotIn('other-week',game.inner_text())
        p.locator('#bjBookClassicReview summary').click()
        self.assertIn('Legacy reflection',p.locator('#bjBookClassicReview').inner_text())
        p.locator('[data-bj-action=classic-review]').click()
        self.assertEqual('2020-W53',p.evaluate('window.testClassicWeek'))
        self.assertEqual(before,p.evaluate("""() => {const s=LifeRPGApp.getState();return JSON.stringify({journal:s.journal,rewardLedger:s.rewardLedger,talent:s.talentTreeExpansion,habits:s.habits});}"""))
        p.locator('#bjBookWeeklySpread .bj-jb-options > summary').click()
        p.locator('#bjWeeklyReader [data-bj-action=week-reflection]').first.click()
        p.locator('#bjWeekDraft').fill('Discard this')
        p.locator('#bjWeekCancel').click()
        p.locator('#bjWeeklyReader [data-bj-action=week-reflection]').first.click()
        p.locator('#bjWeekDraft').fill('My weekly note <b>literal</b>')
        p.evaluate("() => {window.originalPeriodSave=LifeRPGApp.saveState;LifeRPGApp.saveState=()=>false;}")
        p.locator('#bjWeekSave').click()
        p.wait_for_function("document.querySelector('#bjWeekDraftStatus').textContent.includes('Could not save')")
        self.assertEqual('My weekly note <b>literal</b>',p.locator('#bjWeekDraft').input_value())
        self.assertTrue(p.evaluate("!LifeRPGApp.getState().journal.periodReflectionsV1"))
        p.evaluate("() => {LifeRPGApp.saveState=window.originalPeriodSave;}")
        p.locator('#bjWeekSave').click()
        p.wait_for_function("!document.querySelector('#bjWeekDraft')")
        self.assertIn('My weekly note <b>literal</b>',p.locator('#bjWeeklyReader').inner_text())
        p.locator('#bjBookWeekArchive').fill('2021-01-04')
        self.assertNotIn('My weekly note',p.locator('#bjWeeklyReader').inner_text())
        p.locator('#bjBookWeekArchive').fill('2021-01-01')
        self.assertIn('My weekly note',p.locator('#bjWeeklyReader').inner_text())
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2021-01-01')")
        p.locator('[data-bj-action=month-reflection]').click()
        dialog=p.locator('#bjPeriodReflectionDialog')
        dialog.get_by_label('My reflection').fill('My monthly note')
        dialog.get_by_role('button',name='Save reflection').click()
        p.wait_for_function("!document.querySelector('#bjPeriodReflectionDialog')")
        p.locator('#bjBookMonthArchive').fill('2020-02')
        self.assertEqual('2020-02-01',p.evaluate("LifeRPGBulletJournalBook.getMonth()"))
        self.assertIn('No recorded data',p.locator('#bjBookMonthRecap').inner_text())
        p.reload(wait_until='domcontentloaded')
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2021-01-01')")
        self.assertEqual('My monthly note',p.locator('#bjBookMonthReflectionText').inner_text())
        p.evaluate("LifeRPGBulletJournalBook.openWeekly('2021-01-01')")
        self.assertIn('My weekly note <b>literal</b>',p.locator('#bjWeeklyReader').inner_text())
        self.assertEqual('Old daily entry',p.evaluate("LifeRPGApp.getState().journal.entries['2020-12-31'].bookNote"))
        self.assertEqual('keep',p.evaluate("LifeRPGApp.getState().journal.weeklyReviews['2020-W53'].rewardEventId"))

    def test_daily_prompt_writes_same_entry_and_survives_reload_without_duplicate_reward(self):
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.assertTrue(self.page.locator("#view-bullet-journal.active").count()==1)
        self.assertEqual(1,self.page.locator("#bjBookPrompt-gratitude").count())
        self.assertEqual(1,self.page.locator("#bjBookText").count())
        self.page.locator("#bjBookPrompt-gratitude").fill("A synthetic sunshine moment.")
        self.page.evaluate("LifeRPGBulletJournalBook.save()")
        self.page.wait_for_function("""day => LifeRPGApp.getState().journal.entries[day]?.gratitude === 'A synthetic sunshine moment.'""",arg=self.day)
        self.page.locator("#bjBookText").fill("A private synthetic notebook note.")
        self.page.locator("[data-bj-action=finish-edit]").click()
        self.page.wait_for_function("""day => LifeRPGApp.getState().journal.entries[day]?.bookNote === 'A private synthetic notebook note.'""",arg=self.day)
        self.assertEqual(1,self.page.evaluate("""day => LifeRPGApp.getState().rewardLedger.events.filter(
          e => e.source==='journal-reflection-base' && e.sourceId===day+':base-v0310').length""",arg=self.day))
        self.page.reload(wait_until="domcontentloaded")
        self.page.wait_for_function("window.LifeRPGJournal && window.LifeRPGBulletJournalBook")
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.assertEqual("A synthetic sunshine moment.",self.page.locator("#bjBookPrompt-gratitude").input_value())
        self.assertEqual("A private synthetic notebook note.",self.page.locator("#bjBookText").input_value())
        self.page.locator("#bjBookPrompt-gratitude").fill("A synthetic sunshine moment.")
        self.page.locator("#bjBookText").click()
        self.assertEqual(1,self.page.evaluate("""day => LifeRPGApp.getState().rewardLedger.events.filter(
          e => e.source==='journal-reflection-base' && e.sourceId===day+':base-v0310').length""",arg=self.day))

    def test_journal_book_navigation_does_not_erase_prompt(self):
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.page.locator("#bjBookPrompt-smallWin").fill("Synthetic small win")
        self.page.evaluate("LifeRPGBulletJournalBook.save()")
        self.page.wait_for_function("""day => LifeRPGApp.getState().journal.entries[day]?.smallWin === 'Synthetic small win'""",arg=self.day)
        self.page.locator("#view-bullet-journal [data-bj-chapter='weekly']").first.click()
        self.page.locator("#bjBookWeeklySpread [data-bj-chapter='daily']").click()
        self.assertEqual("Synthetic small win",self.page.locator("#bjBookPrompt-smallWin").input_value())

    def test_paper_notebook_default_and_switch(self):
        self.page.add_style_tag(url="/styles.css")
        self.page.add_style_tag(url="/bullet-journal-book.css")
        self.page.add_style_tag(url="/journal-daily-spread-v1.css")
        self.page.add_style_tag(url="/journal-art-editable.css")
        self.page.add_style_tag(url="/journal-paper-notebook.css")
        self.page.add_style_tag(content="#mobileCloudGate{display:none!important}")
        self.page.evaluate("LifeRPGBulletJournalBook.open()")
        self.assertEqual(0,self.page.locator("#bjArtPaper").count())
        self.assertTrue(self.page.locator("#bjPersonalReader").is_visible())
        self.page.locator("[data-bj-action=edit]").click()
        self.assertTrue(self.page.locator(".bj-daily-right #bjBookText").is_visible())
        self.page.locator("#bjBookText").fill("My paper notebook")
        self.page.locator("[data-bj-action=layout]").click()
        self.assertTrue(self.page.locator("#bjArtPaper #bjBookText").is_visible())
        self.page.locator("[data-bj-action=layout]").click()
        self.assertEqual(0,self.page.locator("#bjArtPaper").count())
        self.assertEqual("My paper notebook",self.page.locator("#bjBookText").input_value())
        self.page.set_viewport_size({"width":390,"height":844})
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"))
        self.assertEqual(1,self.page.locator("#bjBookPrompt-gratitude").count())

    def test_soft_floral_live_meter_optional_notes_and_screenshots(self):
        self.page.set_viewport_size({"width": 1440, "height": 950})
        self.page.add_style_tag(url="/styles.css")
        self.page.add_style_tag(url="/bullet-journal-book.css")
        self.page.add_style_tag(url="/journal-daily-spread-v1.css")
        self.page.add_style_tag(url="/journal-art-background-v2.css")
        self.page.add_style_tag(url="/journal-art-editable.css")
        # Preview uses the same publicly hosted typefaces as the shipped app.
        self.page.evaluate("""() => {
          const link=document.createElement('link');
          link.rel='stylesheet';
          link.href='https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800&family=Parisienne&family=Sue+Ellen+Francisco&family=Shadows+Into+Light&display=swap';
          document.head.appendChild(link);
        }""")
        try:
            self.page.wait_for_function("document.fonts.check('400 28px Parisienne') && document.fonts.check('400 17px \"Sue Ellen Francisco\"')",timeout=3500)
        except Exception:
            pass

        # Isolated browser fixture has no Firebase session. Remove the unrelated sign-in gate from screenshots only.
        self.page.add_style_tag(content="#mobileCloudGate{display:none!important}")
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.page.locator("[data-bj-action=layout]").click()
        self.assertEqual(1,self.page.locator("#bjExtra-focusText").count())
        self.assertEqual(1,self.page.locator("#bjBookMoodText").count())
        self.assertEqual(1,self.page.locator("[data-bj-preview='gratitude']").count())
        style=self.page.locator("#bjBookPrompt-gratitude").evaluate("""el => {
          const c=getComputedStyle(el);return {font:c.fontFamily,size:c.fontSize,weight:c.fontWeight,line:c.lineHeight};
        }""")
        self.assertIn("Sue Ellen Francisco",style["font"])
        self.assertEqual("17px",style["size"])
        self.assertEqual("400",style["weight"])
        self.assertEqual("35px",style["line"])
        art=self.page.locator("#bjBookDailySpread img.bj-daily-illustration")
        self.assertEqual(3,art.count())
        self.page.wait_for_function("""() => [...document.querySelectorAll('#bjBookDailySpread img.bj-daily-illustration')].every(img => img.complete && img.naturalWidth>0)""",timeout=15000)
        overlaps=self.page.evaluate("""() => {
            const imgs=[...document.querySelectorAll('#bjBookDailySpread img.bj-daily-illustration')];
            const fields=[...document.querySelectorAll('#bjBookDailySpread textarea')];
            const intersects=(a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            return imgs.some(img => fields.some(field => intersects(img.getBoundingClientRect(),field.getBoundingClientRect())));
        }""")
        self.assertFalse(overlaps,"Illustration overlays a writable field")

        self.page.locator("#bjBookPrompt-gratitude").fill("g" * 49)
        self.assertIn("49 characters",self.page.locator("#bjArtSaveStatus").inner_text())
        self.page.locator("#bjBookPrompt-gratitude").fill("g" * 50)
        self.assertIn("50 characters",self.page.locator("#bjArtSaveStatus").inner_text())
        self.page.locator("#bjExtra-focusText").fill("A gentle intention, not a task.")
        self.page.locator("#bjBookText").click()
        self.page.wait_for_function("""day => LifeRPGApp.getState().journal.entries[day]?.dailySpreadV1?.focusText === 'A gentle intention, not a task.'""",arg=self.day)
        count=self.page.evaluate("""day => LifeRPGApp.getState().rewardLedger.events.filter(
            e => e.source==='journal-reflection-field-effort' && e.sourceId.startsWith(day+':gratitude:')).length""",arg=self.day)
        self.assertEqual(1,count)
        self.page.locator("#bjBookPrompt-gratitude").fill("g" * 50)
        self.page.locator("#bjBookText").click()
        self.assertEqual(count,self.page.evaluate("""day => LifeRPGApp.getState().rewardLedger.events.filter(
            e => e.source==='journal-reflection-field-effort' && e.sourceId.startsWith(day+':gratitude:')).length""",arg=self.day))
        screenshots=ROOT/"test-artifacts"
        screenshots.mkdir(exist_ok=True)
        self.page.screenshot(path=str(screenshots/"journal-soft-floral-desktop.png"),full_page=True)
        for width,height,label in [(768,1024,"tablet"),(390,844,"mobile"),(320,640,"small-mobile")]:
            self.page.set_viewport_size({"width":width,"height":height})
            self.page.screenshot(path=str(screenshots/("journal-soft-floral-"+label+".png")),full_page=True)
            self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth + 2"),"Horizontal overflow at "+str(width))
            if width <= 440:
                size=self.page.locator("#bjBookPrompt-gratitude").evaluate("el=>getComputedStyle(el).fontSize")
                self.assertEqual("16px",size)
        self.page.reload(wait_until="domcontentloaded")
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.assertEqual("A gentle intention, not a task.",self.page.locator("#bjExtra-focusText").input_value())

    def test_original_art_page_uses_canonical_live_editors_and_rewards(self):
        self.page.add_style_tag(url="/styles.css")
        self.page.add_style_tag(url="/bullet-journal-book.css")
        self.page.add_style_tag(url="/journal-daily-spread-v1.css")
        self.page.add_style_tag(url="/journal-art-background-v2.css")
        self.page.add_style_tag(url="/journal-art-editable.css")
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.page.locator("[data-bj-action=layout]").click()
        self.assertEqual(1,self.page.locator("#bjArtPaper").count())
        for field, selector in {
            "gratitude":"#bjBookPrompt-gratitude",
            "focusText":"#bjExtra-focusText",
            "intentionText":"#bjExtra-intentionText",
            "happyMomentsText":"#bjExtra-happyMomentsText",
            "bookNote":"#bjBookText",
        }.items():
            self.assertEqual(1,self.page.locator("#bjArtPaper "+selector).count(),field)
            self.assertEqual(field,self.page.locator("#bjArtPaper "+selector).get_attribute("data-bj-art"))
        self.page.locator("#bjBookPrompt-gratitude").fill("Jasmine sunshine and a calm morning, just for my synthetic test.")
        self.page.locator("#bjExtra-focusText").fill("A gentle plan")
        self.page.locator("#bjExtra-happyMomentsText").fill("A lovely little moment")
        self.page.locator("#bjBookText").fill("My own journal notes")
        self.page.evaluate("document.activeElement?.blur()")
        self.page.wait_for_function("""day => {
          const e=LifeRPGApp.getState().journal.entries[day];
          return e?.gratitude?.startsWith('Jasmine sunshine') &&
            e?.dailySpreadV1?.focusText==='A gentle plan' &&
            e?.dailySpreadV1?.happyMomentsText==='A lovely little moment' &&
            e?.bookNote==='My own journal notes';
        }""",arg=self.day)
        self.assertEqual(1,self.page.evaluate("""day => LifeRPGApp.getState().rewardLedger.events.filter(
          e => e.source==='journal-reflection-base' && e.sourceId===day+':base-v0310').length""",arg=self.day))
        self.page.reload(wait_until="domcontentloaded")
        self.page.wait_for_function("window.LifeRPGBulletJournalBook && window.LifeRPGJournalArtSpread")
        # The isolated fixture intentionally strips every CSS link. Reapply the
        # production styles after reload so the mobile geometry is meaningful.
        for stylesheet in ["styles.css","bullet-journal-book.css","journal-daily-spread-v1.css",
                           "journal-art-background-v2.css","journal-art-editable.css"]:
            self.page.add_style_tag(url="/"+stylesheet)
        self.page.evaluate("LifeRPGJournal.openReflection()")
        self.page.locator("[data-bj-action=layout]").click()
        self.assertEqual("A gentle plan",self.page.locator("#bjExtra-focusText").input_value())
        self.assertEqual("My own journal notes",self.page.locator("#bjBookText").input_value())
        self.assertTrue(self.page.locator("#bjArtPaper").is_visible())
        self.assertEqual(1,self.page.locator("#bjBookPrompt-smallWin").count(),
                         "Other existing reflection fields must remain available beneath the art page")
        self.page.locator(".bj-art-more > summary").click()
        self.assertTrue(self.page.locator("#bjBookPrompt-smallWin").is_visible())
        self.page.set_viewport_size({"width":390,"height":844})
        mobile_geometry=self.page.evaluate("""() => {
            const scroller=document.querySelector('.bj-art-scroller'),paper=document.querySelector('#bjArtPaper');
            return {viewport:innerWidth,client:scroller.clientWidth,scroll:scroller.scrollWidth,
                    sheet:paper.getBoundingClientRect().width,overflow:getComputedStyle(scroller).overflowX};
        }""")
        self.assertTrue(mobile_geometry["scroll"]>mobile_geometry["client"],
                        "Mobile needs a readable horizontally scrollable art spread: "+str(mobile_geometry))
        self.page.locator("#bjBookPrompt-gratitude").fill("Another synthetic thought saved after mobile zoom.")
        self.page.evaluate("document.activeElement?.blur()")
        self.page.wait_for_function("""day => LifeRPGApp.getState().journal.entries[day]?.gratitude==='Another synthetic thought saved after mobile zoom.'""",arg=self.day)

    def test_j1_design_themes_layout_decorations_and_long_entry(self):
        p = self.page
        self.html = self.html.replace('<link rel="stylesheet" href="/book-journal.css">',
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/bullet-journal-book.css">'
            '<link rel="stylesheet" href="/journal-daily-spread-v1.css"><link rel="stylesheet" href="/book-journal.css">')
        self.html = self.html.replace('<script src="/bullet-journal-book.js"></script>',
            '<link rel="stylesheet" href="/journal-page-design.css"><link rel="stylesheet" href="/bullet-journal-atelier.css">'
            '<script src="/journal-page-design.js"></script><script src="/bullet-journal-book.js"></script>'
            '<script src="/bullet-journal-atelier.js"></script>')
        p.set_viewport_size({"width":1440,"height":950})
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        date="2020-04-17"
        text="**First thought**\n\n"+("Synthetic long reflection, <literal> ✨.\n"*115)
        p.evaluate("""({date,text})=>{
          const s=LifeRPGApp.getState();
          s.journal.entries[date]={date,bookNote:text,gratitude:'Keep gratitude',mood:'Content'};
          s.rewardLedger.events.push({id:'j1-test-book',source:'book',label:'Synthetic reading',at:date+'T12:00:00'});
          LifeRPGApp.saveState();LifeRPGBulletJournalBook.open(date);
        }""",{"date":date,"text":text})
        p.wait_for_selector("#bjPersonalReader .bj-module-checkin")
        baseline=p.evaluate("date=>JSON.stringify([LifeRPGApp.getState().journal.entries[date],LifeRPGApp.getState().rewardLedger.events])", date)
        p.locator(".bj-j1-customize summary").click()
        p.locator('[data-preset="dream"]').click()
        p.locator('[data-j1="illustrations"]').uncheck()
        p.locator('[data-side=left][data-id=checkin] [data-j1=visible]').uncheck()
        p.locator('[data-side=right][data-id=reflection] [data-j1=size]').select_option("roomy")
        p.locator('[data-name=themes]').fill("Night paper")
        p.locator('[data-j1=save-theme]').click()
        p.locator('[data-name=layouts]').fill("My layout")
        p.locator('[data-j1=save-layout]').click()
        p.wait_for_function("!document.querySelector('#bjPersonalReader .bj-module-checkin')")
        self.assertEqual("dream",p.locator("#bjBookDailySpread").get_attribute("data-bj-j1"))
        self.assertEqual("false",p.locator("#bjBookDailySpread").get_attribute("data-bj-j1-art"))
        p.locator(".bj-j1-customize summary").click()
        p.wait_for_selector("#bjPersonalReader strong")
        chunks=[]
        for _ in range(100):
            for paper in p.locator("#bjPersonalReader .bj-reading-paper-content").all():
                self.assertLessEqual(paper.evaluate("el=>el.scrollHeight-el.clientHeight"),2)
                chunks.extend(paper.locator(".bj-reading-text").all_text_contents())
            btn=p.locator("[data-bj-action=read-next]")
            if btn.is_disabled():break
            btn.click()
        else:self.fail("J1 long pagination did not terminate")
        self.assertIn("First thought","".join(chunks))
        self.assertIn("Synthetic long reflection, <literal> ✨.\n"*115,"".join(chunks))
        self.assertEqual(baseline,p.evaluate("date=>JSON.stringify([LifeRPGApp.getState().journal.entries[date],LifeRPGApp.getState().rewardLedger.events])",date))
        p.locator(".bj-j1-customize summary").click()
        p.locator("[data-j1=decorate]").click()
        p.locator("[data-bj-atelier-asset=j1-heart]").click()
        p.locator("[data-bj-action=finish-edit]").click()
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        p.evaluate("date=>LifeRPGBulletJournalBook.open(date)",date)
        p.wait_for_selector("#bjPersonalReader .bj-j1-read-decoration")
        self.assertEqual("dream",p.locator("#bjBookDailySpread").get_attribute("data-bj-j1"))
        self.assertEqual("false",p.locator("#bjBookDailySpread").get_attribute("data-bj-j1-art"))
        self.assertEqual(0,p.locator("#bjPersonalReader .bj-module-checkin").count())
        self.assertEqual(baseline,p.evaluate("date=>JSON.stringify([LifeRPGApp.getState().journal.entries[date],LifeRPGApp.getState().rewardLedger.events])",date))
        p.set_viewport_size({"width":390,"height":844})
        p.wait_for_function("document.querySelectorAll('#bjPersonalReader .bj-reading-page').length===1")
        self.assertTrue(p.evaluate("document.documentElement.scrollWidth<=innerWidth+2"))

    def test_j2_habit_week_month_wheel_pixels_and_native_sync(self):
        p=self.page
        self.html=self.html.replace('<link rel="stylesheet" href="/book-journal.css">',
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/bullet-journal-book.css">'
            '<link rel="stylesheet" href="/bullet-journal-monthly.css"><link rel="stylesheet" href="/bullet-journal-habit-tracker.css">'
            '<link rel="stylesheet" href="/book-journal.css">')
        self.html=self.html.replace('<script src="/bullet-journal-book.js"></script>',
            '<script src="/habits.js"></script><script src="/bullet-journal-book.js"></script>'
            '<script src="/bullet-journal-monthly.js"></script><script src="/bullet-journal-habit-tracker.js"></script>')
        p.set_viewport_size({"width":1440,"height":950})
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating body{visibility:visible!important}")
        p.evaluate("""()=>{
          const s=LifeRPGApp.getState();
          s.habits={schemaVersion:4,items:[{id:'j2-habit',name:'Read a little',active:true,realm:'Hobbies',daypart:'anytime',effort:'low',schedule:{type:'daily'},createdDate:'2020-04-01',scheduleStartDate:'2020-04-01',trackingFrom:1}],completions:[],reminders:{}};
          s.journal.entries['2020-04-20']={date:'2020-04-20',mood:'good',bookNote:'Keep my original entry'};
          LifeRPGApp.saveState();LifeRPGBulletJournalBook.openWeekly('2020-04-20');
        }""")
        week="#bjBookHabitTracker"
        def cell(date,scope=week):
            return p.locator(scope+' [data-bj-j2-habit="j2-habit"][data-bj-habit-date="'+date+'"]')
        cell("2020-04-20").click()
        self.assertIn("state-done",cell("2020-04-20").get_attribute("class"))
        p.locator(week+' [data-bj-j2-brush=incomplete]').click()
        cell("2020-04-21").click()
        self.assertIn("state-incomplete",cell("2020-04-21").get_attribute("class"))
        p.evaluate("LifeRPGHabits.openFromJournal('j2-habit','2020-04-21')")
        native=p.locator('#habitBoard [data-habit-day-status="j2-habit"]')
        self.assertEqual(native.input_value(),"incomplete")
        native.select_option("done")
        self.assertEqual(native.input_value(),"done")
        p.evaluate("LifeRPGBulletJournalBook.openWeekly('2020-04-20')")
        self.assertIn("state-done",cell("2020-04-21").get_attribute("class"))
        before=p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)")
        ids=p.evaluate("LifeRPGHabits.getCompletions().map(c=>c.id)")
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2020-04-01')")
        month="#bjBookMonthCollection"
        p.locator(month+' [data-bj-j2-brush=missing]').click()
        cell("2020-04-20",month).click()
        self.assertIn("state-open",cell("2020-04-20",month).get_attribute("class"))
        p.evaluate("LifeRPGHabits.openFromJournal('j2-habit','2020-04-20')")
        self.assertEqual(native.input_value(),"missing")
        native.select_option("done")
        self.assertEqual(native.input_value(),"done")
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        self.assertEqual(ids,p.evaluate("LifeRPGHabits.getCompletions().map(c=>c.id)"))
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2020-04-01')")
        p.locator(month+' [data-bj-j2-layout=wheel]').click()
        self.assertEqual(p.locator(month+" .bj-j2-wheel .bj-habit-cell").count(),30)
        p.locator(month+' [data-bj-j2-brush=incomplete]').click()
        cell("2020-04-23",month).click()
        self.assertIn("state-incomplete",cell("2020-04-23",month).get_attribute("class"))
        p.locator(month+' [data-bj-j2-layout=pixels]').click()
        self.assertEqual(p.locator(month+' .bj-j2-pixel[data-bj-month-day="2020-04-20"]').get_attribute("aria-label"),"2020-04-20: Good")
        self.assertEqual(p.locator(month+' .bj-j2-pixel[data-bj-month-day="2020-02-29"]').count(),1)
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator(month+" .bj-j2-pixels-scroll").evaluate("el=>el.clientWidth<=innerWidth"))
        p.locator(month+' [data-bj-ny4-metric]').select_option("evening:joy")
        p.locator(month+' .bj-ny4c-palette summary').click()
        p.locator(month+' [data-bj-ny4-color="1"]').fill("#9b769d")
        p.locator(month+' [data-bj-ny4-save-colors]').click()
        self.assertEqual(p.evaluate("LifeRPGApp.getState().journal.pixelPreferencesV1.palettes['evening:joy'][1]"),"#9b769d")
        goals=p.locator("#bjBookMonthGoals")
        goals.locator("summary").first.click()
        goals.locator("[data-bj-ny4d-edit]").click()
        p.locator('#bjGoalEditor [name="evening"]').select_option("3")
        p.locator("#bjGoalEditor [data-bj-ny4d-save]").click()
        self.assertEqual(p.evaluate("LifeRPGApp.getState().journal.personalGoalsV1['2020'].evening"),3)
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2020-04-01')")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().journal.personalGoalsV1['2020'].evening"),3)
        self.assertIn("3 days/week",goals.inner_text())
        self.assertIn("state-incomplete",cell("2020-04-23",month).get_attribute("class"))
        self.assertIn("state-done",cell("2020-04-20",month).get_attribute("class"))
        self.assertEqual(ids,p.evaluate("LifeRPGHabits.getCompletions().map(c=>c.id)"))
        self.assertEqual("Keep my original entry",p.evaluate("LifeRPGApp.getState().journal.entries['2020-04-20'].bookNote"))
        p.locator(month+' [data-bj-j2-layout=pixels]').click()
        self.assertEqual(p.locator(month+' [data-bj-ny4-metric]').input_value(),"evening:joy")
        p.locator(month+' .bj-ny4c-palette summary').click()
        self.assertEqual(p.locator(month+' [data-bj-ny4-color="1"]').input_value(),"#9b769d")
        # No write or reward for viewing and selecting a previously persisted palette.
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))

    def test_ux4_native_home_and_habit_matrix(self):
        p=self.page
        self.html=self.html.replace('<link rel="stylesheet" href="/book-journal.css">',
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/ui-chrome.css">'
            '<link rel="stylesheet" href="/daily-life-v314cv.css"><link rel="stylesheet" href="/bullet-journal-book.css">'
            '<link rel="stylesheet" href="/bullet-journal-monthly.css"><link rel="stylesheet" href="/bullet-journal-habit-tracker.css">'
            '<link rel="stylesheet" href="/book-journal.css">')
        self.html=self.html.replace('<script src="/bullet-journal-book.js"></script>',
            '<script src="/habits.js"></script><script src="/daily-life-v314cv.js"></script><script src="/bullet-journal-book.js"></script>'
            '<script src="/bullet-journal-monthly.js"></script><script src="/bullet-journal-habit-tracker.js"></script>')
        p.set_viewport_size({"width":1366,"height":768})
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating body,.life-rpg-hydrating #view-basecamp,.life-rpg-hydrating .bottom-nav{visibility:visible!important}")
        p.evaluate("""()=>{const s=LifeRPGApp.getState(),q=LifeRPGApp.getQuestCatalog().find(q=>q.id&&Number(q.units)>1);
          const base={active:true,realm:'Hobbies',daypart:'anytime',effort:'low',createdDate:'2020-01-01',scheduleStartDate:'2020-01-01',trackingFrom:1};
          s.habits={schemaVersion:4,items:[
            {...base,id:'uxdaily',name:'Read a little',schedule:{type:'daily'}},
            {...base,id:'uxweekly',name:'Practice Japanese',schedule:{type:'weekly',target:2}},
            {...base,id:'uxmonthly',name:'Creative project',schedule:{type:'monthly',target:3}},
            {...base,id:'uxlinked',name:'Linked quest progress',linkedQuestId:q.id,schedule:{type:'daily'}},
            {...base,id:'uxarchive',name:'Archived habit',active:false,schedule:{type:'daily'}}],completions:[],reminders:{}};
          s.completionLog.push({questId:q.id,at:new Date().toISOString(),units:Number(q.units)/2});
          LifeRPGApp.saveState();LifeRPGApp.showView('basecamp');LifeRPGApp.renderAll();}""")
        home=p.locator("#view-basecamp #dashboardHabits")
        toggle=home.locator(f'[data-dashboard-cell="uxdaily"][data-habit-date="{self.day}"]')
        self.assertTrue(home.is_visible())
        self.assertEqual(toggle.get_attribute("aria-pressed"),"false")
        self.assertEqual(toggle.get_attribute("data-habit-date"),self.day)
        self.assertEqual(home.locator(f'[data-dashboard-cell="uxlinked"][data-habit-date="{self.day}"]').count(),1)
        self.assertTrue(home.locator(f'[data-dashboard-cell="uxlinked"][data-habit-date="{self.day}"]').is_enabled())
        self.assertTrue(p.locator("#dailyRewardsPanel").is_visible())
        toggle.click()
        self.assertEqual(toggle.get_attribute("aria-pressed"),"true")
        self.assertTrue(home.is_visible())
        get_events="JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"
        get_ids="JSON.stringify(LifeRPGHabits.getCompletions().map(c=>c.id))"
        ledger=p.evaluate(get_events);ids=p.evaluate(get_ids)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='habit' && e.sourceId.startsWith('uxdaily:')).length"),1)
        toggle.press("Space")
        self.assertEqual(toggle.get_attribute("aria-pressed"),"false")
        toggle.press("Enter")
        self.assertEqual(toggle.get_attribute("aria-pressed"),"true")
        self.assertEqual(p.evaluate(get_events),ledger)
        self.assertEqual(p.evaluate(get_ids),ids)
        qa=os.environ.get("UX_QA_DIR")
        if qa:
            pathlib.Path(qa).mkdir(parents=True,exist_ok=True)
            p.locator("#view-basecamp .daily-life-priority-v314cv").scroll_into_view_if_needed()
            p.screenshot(path=str(pathlib.Path(qa)/"ux4-home.png"))
        p.locator("#view-basecamp [data-view-target=habits]").first.click()
        matrix=p.locator("#habitHistoryMatrix")
        self.assertTrue(matrix.is_visible())
        def cell(habit,date):
            return matrix.locator(f'[data-habit-matrix-cell="{habit}"][data-habit-date="{date}"]')
        self.assertEqual(cell("uxdaily",self.day).get_attribute("data-habit-status"),"done")
        self.assertTrue(cell("uxlinked",self.day).is_enabled())
        p.evaluate("""()=>{const s=LifeRPGApp.getState(),h=s.habits.items.find(h=>h.id==='uxlinked'),q=LifeRPGApp.getQuestById(h.linkedQuestId);
          s.completionLog.push({questId:q.id,at:new Date().toISOString(),units:Number(q.units)/2});
          LifeRPGApp.saveState();LifeRPGApp.renderAll();}""")
        self.assertTrue(cell("uxlinked",self.day).is_enabled())
        self.assertEqual(cell("uxlinked",self.day).get_attribute("data-habit-status"),"done")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='habit' && e.sourceId.startsWith('uxlinked:')).length"),0)
        matrix.locator("[data-habit-matrix-date]").fill("2020-04-20")
        cell("uxdaily","2020-04-20").click()
        self.assertEqual(cell("uxdaily","2020-04-20").get_attribute("data-habit-status"),"done")
        matrix.locator("[data-habit-matrix-brush=incomplete]").click()
        cell("uxdaily","2020-04-21").click()
        self.assertEqual(cell("uxdaily","2020-04-21").get_attribute("data-habit-status"),"incomplete")
        matrix.locator("[data-habit-matrix-brush=toggle]").click()
        cell("uxweekly","2020-04-20").click()
        cell("uxweekly","2020-04-21").click()
        self.assertIn("2 check-ins",cell("uxweekly","2020-04-20").locator("xpath=../..").inner_text())
        matrix.locator("[data-habit-matrix-mode=month]").click()
        self.assertEqual(matrix.locator("[data-habit-matrix-cell=uxdaily]").count(),30)
        cell("uxmonthly","2020-04-22").click()
        self.assertEqual(cell("uxmonthly","2020-04-22").get_attribute("data-habit-status"),"done")
        cell("uxdaily","2020-04-20").click()
        self.assertEqual(cell("uxdaily","2020-04-20").get_attribute("data-habit-status"),"open")
        p.evaluate("LifeRPGBulletJournalBook.openWeekly('2020-04-20')")
        week=p.locator("#bjBookHabitTracker")
        jcell=week.locator('[data-bj-j2-habit="uxdaily"][data-bj-habit-date="2020-04-20"]')
        self.assertIn("state-open",jcell.get_attribute("class"))
        self.assertIn("state-incomplete",week.locator('[data-bj-j2-habit="uxdaily"][data-bj-habit-date="2020-04-21"]').get_attribute("class"))
        before=p.evaluate(get_events);before_ids=p.evaluate(get_ids)
        get_habit_receipts="JSON.stringify(LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='habit'||e.source==='habit-daypart-clear').map(e=>[e.id,e.source,e.sourceId,e.xp,e.coins,e.storyEnergy]).sort((a,b)=>a[0].localeCompare(b[0])))"
        before_receipts=p.evaluate(get_habit_receipts)
        jcell.click()
        self.assertIn("state-done",jcell.get_attribute("class"))
        self.assertEqual(p.evaluate(get_events),before)
        self.assertEqual(p.evaluate(get_ids),before_ids)
        p.evaluate("LifeRPGApp.showView('habits')")
        self.assertEqual(cell("uxdaily","2020-04-20").get_attribute("data-habit-status"),"done")
        matrix.locator("[data-habit-matrix-mode=week]").click()
        if qa:
            matrix.scroll_into_view_if_needed()
            p.locator("#habitToast").wait_for(state="hidden")
            p.screenshot(path=str(pathlib.Path(qa)/"ux4-habits.png"))
        p.evaluate("LifeRPGApp.showView('basecamp')")
        self.assertEqual(toggle.get_attribute("data-habit-date"),self.day)
        self.assertEqual(toggle.get_attribute("aria-pressed"),"true")
        p.set_viewport_size({"width":390,"height":844})
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        if qa:
            home.scroll_into_view_if_needed()
            p.locator("#habitToast").wait_for(state="hidden")
            p.screenshot(path=str(pathlib.Path(qa)/"ux4-home-mobile.png"))
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating #view-basecamp,.life-rpg-hydrating .bottom-nav{visibility:visible!important}")
        p.evaluate("LifeRPGApp.showView('basecamp')")
        self.assertEqual(toggle.get_attribute("aria-pressed"),"true")
        p.evaluate("LifeRPGApp.showView('habits')")
        matrix.locator("[data-habit-matrix-date]").fill("2020-04-20")
        self.assertEqual(cell("uxdaily","2020-04-20").get_attribute("data-habit-status"),"done")
        self.assertEqual(cell("uxdaily","2020-04-21").get_attribute("data-habit-status"),"incomplete")
        scroller=matrix.locator(".habit-matrix-scroll-ux4")
        self.assertLessEqual(scroller.evaluate("el=>el.clientWidth"),390)
        self.assertLessEqual(scroller.evaluate("el=>el.scrollWidth-el.clientWidth"),2,"Mobile week fits as one grid")
        if qa:
            matrix.scroll_into_view_if_needed()
            p.screenshot(path=str(pathlib.Path(qa)/"ux4-habits-mobile.png"))
        self.assertEqual(p.evaluate(get_ids),before_ids)
        # Startup sorts historical events and migrates our synthetic quest log.
        # Compare actual Habit receipt identity and reward amounts, not ledger order.
        self.assertEqual(p.evaluate(get_habit_receipts),before_receipts)

    def test_j3_three_year_questions_answers_import_and_reload(self):
        import json
        p=self.page
        self.html=self.html.replace('<link rel="stylesheet" href="/book-journal.css">',
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/bullet-journal-book.css">'
            '<link rel="stylesheet" href="/journal-three-year.css"><link rel="stylesheet" href="/journal-feel-good.css"><link rel="stylesheet" href="/journal-growth-challenge.css"><link rel="stylesheet" href="/book-journal.css">')
        self.html=self.html.replace('<script src="/journal.js"></script>',
            '<script src="/data/year-journal-questions.js"></script><script src="/journal-three-year.js"></script><script src="/journal-feel-good.js"></script><script src="/journal-growth-challenge.js"></script><script src="/journal.js"></script>')
        p.set_viewport_size({"width":1440,"height":950})
        p.clock.set_fixed_time(__import__("datetime").datetime(2027,5,1,12))
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating body{visibility:visible!important}")
        p.evaluate("""()=>{
          window.LifeRPGTalentV2={isContentUnlocked:(_realm,id)=>id==='year-question'};
          const s=LifeRPGApp.getState();
          s.journal.entries['2018-04-17']={date:'2018-04-17',yearQuestion:'**First old answer**',bookNote:'Keep note'};
          s.journal.entries['2019-04-17']={date:'2019-04-17',yearQuestion:'Second old answer',yearQuestionPrompt:'Original alternative?'};
          LifeRPGApp.saveState();LifeRPGBulletJournalBook.openThreeYear('2027-04-17');
        }""")
        spread="#bjBookThreeYearSpread"
        p.locator(spread).wait_for(state="visible")
        self.assertEqual(p.locator(spread+" .bj-j3-answer").count(),5)
        self.assertEqual(p.locator('[data-j3-year="2018"] strong').inner_text(),"First old answer")
        # TY4: capture an existing answer without changing it, then edit the separate collection.
        p.locator('[data-j3-year="2018"] [data-j3="feel-good"]').click()
        fg_dialog=p.locator("#bjFeelGoodDialog")
        fg_dialog.locator('[name="category"]').select_option("quote")
        fg_dialog.locator('[name="body"]').fill("A thought to keep")
        fg_dialog.get_by_role("button",name="Save entry").click()
        p.locator(spread+' [data-bj-chapter="feel-good"]').click()
        fg=p.locator("#bjBookFeelGoodSpread")
        self.assertIn("A thought to keep",fg.inner_text())
        self.assertEqual(fg.locator(".bj-fg-section").count(),5)
        fg.get_by_role("button",name="Edit",exact=True).click()
        fg_dialog.locator('[name="note"]').fill("My own note")
        fg_dialog.get_by_role("button",name="Save entry").click()
        self.assertIn("My own note",fg.inner_text())
        fg.get_by_role("button",name="Journal · 2018-04-17 ↗").click()
        p.locator(spread).wait_for(state="visible")
        self.assertEqual(p.locator('[data-j3-year="2018"] strong').inner_text(),"First old answer")
        p.evaluate("LifeRPGBulletJournalBook.openThreeYear('2027-04-17')")
        # TY5: start, skip ahead, complete, write a note and repeat without erasing round one.
        p.locator(spread+' [data-bj-chapter="growth-challenge"]').click()
        growth=p.locator("#bjBookGrowthChallengeSpread")
        self.assertEqual(growth.locator("[data-growth-day]").count(),30)
        growth.get_by_role("button",name="Start challenge").click()
        first_round=p.evaluate("LifeRPGApp.getState().journal.growthChallengeV1.activeId")
        growth.locator('[data-growth-day="30"]').click()
        growth.get_by_role("button",name="Mark complete").click()
        self.assertIn("1 of 30",growth.locator(".bj-growth-progress").inner_text())
        growth.get_by_role("button",name="Add note").click()
        note=p.locator("#bjGrowthNoteDialog")
        note.get_by_label("Personal note").fill("A synthetic challenge reflection")
        note.get_by_role("button",name="Save note").click()
        self.assertIn("A synthetic challenge reflection",growth.inner_text())
        p.once("dialog",lambda d:d.accept())
        growth.get_by_role("button",name="Start another round").click()
        self.assertIn("0 of 30",growth.locator(".bj-growth-progress").inner_text())
        growth.get_by_label("Challenge round").select_option(first_round)
        growth.locator('[data-growth-day="30"]').click()
        self.assertIn("A synthetic challenge reflection",growth.inner_text())
        self.assertIn("1 of 30",growth.locator(".bj-growth-progress").inner_text())
        p.evaluate("LifeRPGBulletJournalBook.openThreeYear('2027-04-17')")
        old_question=p.evaluate("LifeRPGThreeYearJournal.promptForDate('2018-04-17')")
        p.locator(spread+' [data-j3="question"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Calendar-date question").fill("My own recurring question?")
        d.get_by_role("button",name="Save question").click()
        self.assertIn("My own recurring question?",p.locator(spread+" .bj-j3-question").inner_text())
        self.assertIn(old_question,p.locator('[data-j3-year="2018"] .bj-j3-original').inner_text())
        self.assertIn("Original alternative?",p.locator('[data-j3-year="2019"] .bj-j3-original').inner_text())
        before=p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)")
        p.locator('[data-j3-year="2027"] [data-j3=answer]').click()
        d=p.locator("#bjThreeYearDialog")
        long="**A long answer**\n\n"+("Synthetic reflection. "*220)
        d.get_by_label("Three-Year Journal answer").fill(long)
        d.get_by_role("button",name="Save answer").click()
        self.assertEqual(long.strip(),p.evaluate("LifeRPGApp.getState().journal.entries['2027-04-17'].yearQuestion"))
        self.assertEqual("A long answer",p.locator('[data-j3-year="2027"] .bj-j3-answer-text strong').inner_text())
        p.locator(spread+' [data-j3="import-questions"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Questions to import").fill("04-17 | New imported wording?\n02-29 | Leap day question?")
        d.get_by_role("button",name="Preview questions").click()
        self.assertEqual("My own recurring question?",p.evaluate("LifeRPGThreeYearJournal.defaultQuestion('04-17')"))
        check=d.locator(".bj-j3-import-preview label").filter(has_text="04-17").locator("input")
        self.assertFalse(check.is_checked());check.check()
        d.get_by_role("button",name="Apply selected questions").click()
        self.assertIn("New imported wording?",p.locator(spread+" .bj-j3-question").inner_text())
        self.assertIn("My own recurring question?",p.locator('[data-j3-year="2027"] .bj-j3-original').inner_text())
        p.locator(spread+' [data-j3="import-history"]').click()
        d=p.locator("#bjThreeYearDialog")
        past={"schema":"life-rpg-three-year-answers-v1","answers":[{"date":"2026-04-17","answer":"Historical memory"},{"date":"2018-04-17","answer":"Do not overwrite"}]}
        d.get_by_label("Dated answers JSON").fill(json.dumps(past))
        d.get_by_role("button",name="Preview answers").click()
        self.assertFalse(d.locator(".bj-j3-import-preview label").filter(has_text="2018-04-17").locator("input").is_checked())
        self.assertIsNone(p.evaluate("LifeRPGApp.getState().journal.entries['2026-04-17']?.yearQuestion||null"))
        d.get_by_role("button",name="Import selected answers").click()
        self.assertIn("Historical memory",p.locator('[data-j3-year="2026"]').inner_text())
        self.assertIn("First old answer",p.locator('[data-j3-year="2018"]').inner_text())
        p.locator("#bjThreeYearDate").fill("2020-02-29")
        self.assertEqual(p.locator(spread+" .bj-j3-answer").filter(has_text="No February 29").count(),2)
        self.assertIn("Leap day question?",p.locator(spread+" .bj-j3-question").inner_text())
        p.locator(spread+' [data-j3="import-answer"]').click()
        d=p.locator("#bjPersonalWritingDialog")
        payload={"schema":"life-rpg-personal-journal-v1","date":"2020-02-29","yearQuestion":{"question":"Leap day question?","answer":"**Leap answer**"}}
        d.get_by_label("Paste the returned JSON").fill(json.dumps(payload))
        d.get_by_role("button",name="Validate & review").click()
        d.get_by_role("button",name="Preview result").click()
        d.get_by_text("Preview only. Nothing has been saved.").wait_for()
        self.assertIsNone(p.evaluate("LifeRPGApp.getState().journal.entries['2020-02-29']?.yearQuestion||null"))
        d.get_by_role("button",name="Apply selected content").click()
        p.wait_for_function("!document.querySelector('#bjPersonalWritingDialog')")
        self.assertEqual("**Leap answer**",p.evaluate("LifeRPGApp.getState().journal.entries['2020-02-29'].yearQuestion"))
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator(spread).evaluate("el=>el.getBoundingClientRect().width<=innerWidth+2"))
        p.reload(wait_until="domcontentloaded")
        p.evaluate("window.LifeRPGTalentV2={isContentUnlocked:(_realm,id)=>id==='year-question'}; LifeRPGBulletJournalBook.openThreeYear('2027-04-17')")
        self.assertIn("New imported wording?",p.locator(spread+" .bj-j3-question").inner_text())
        self.assertEqual(long.strip(),p.evaluate("LifeRPGApp.getState().journal.entries['2027-04-17'].yearQuestion"))
        self.assertEqual("Keep note",p.evaluate("LifeRPGApp.getState().journal.entries['2018-04-17'].bookNote"))
        self.assertIn("Historical memory",p.locator('[data-j3-year="2026"]').inner_text())
        self.assertEqual(p.locator('[data-j3-year="2025"]').count(),0)
        self.assertEqual("**Leap answer**",p.evaluate("LifeRPGApp.getState().journal.entries['2020-02-29'].yearQuestion"))
        # TY2: optional prompts, actual image upload, linked favourite, date gates and reload.
        import base64
        p.set_viewport_size({"width":1440,"height":950})
        p.locator(spread+' .bj-j3-due').filter(has_text="Where do I see myself").click()
        p.locator(spread+' [data-kind=vision][data-id=start]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Vision reflection").fill("My synthetic three-year vision")
        d.get_by_role("button",name="Save reflection").click()
        self.assertIn("My synthetic three-year vision",p.locator(spread).inner_text())
        self.assertEqual(0,p.locator(spread+' [data-kind=vision][data-id=end]').count())
        p.locator(spread+' [data-page=daily]').click()
        p.locator(spread+' [data-kind=day][data-id="2027-04-17"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Memory text").fill("A lovely synthetic day")
        image=p.evaluate("""()=>{const c=document.createElement('canvas');c.width=32;c.height=24;const x=c.getContext('2d');x.fillStyle='#bd8089';x.fillRect(0,0,32,24);return c.toDataURL('image/png').split(',')[1]}""")
        d.get_by_label("Memory photo").set_input_files({"name":"memory.png","mimeType":"image/png","buffer":base64.b64decode(image)})
        d.get_by_text("Photo ready.").wait_for()
        d.get_by_role("button",name="Save memory").click()
        p.locator(spread+' [data-page=days]').click()
        self.assertIn("A lovely synthetic day",p.locator(spread).inner_text())
        p.wait_for_function("()=>{const img=document.querySelector('#bjBookThreeYearSpread .bj-j3-memory-photo');return img?.complete&&img.naturalWidth>0}")
        p.locator(spread+' [data-page=favourites]').click()
        self.assertEqual(0,p.locator(spread+' [data-kind=favourite]').count())
        p.clock.set_fixed_time(__import__("datetime").datetime(2027,12,25,12))
        p.locator(spread+' [data-page=daily]').click()
        p.locator(spread+' .bj-j3-due').filter(has_text="My favourite memory of 2027").click()
        p.locator(spread+' [data-kind=favourite][data-id="2027"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Choose a remembered day").select_option("2027-04-17")
        d.get_by_role("button",name="Use selected memory").click()
        d.get_by_role("button",name="Save memory").click()
        self.assertIn("A lovely synthetic day",p.locator(spread).inner_text())
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        p.reload(wait_until="domcontentloaded")
        p.evaluate("window.LifeRPGTalentV2={isContentUnlocked:(_realm,id)=>id==='year-question'}; LifeRPGBulletJournalBook.openThreeYear('2027-04-17')")
        p.locator(spread+' [data-page=favourites]').click()
        self.assertIn("A lovely synthetic day",p.locator(spread).inner_text())
        p.wait_for_function("()=>{const img=document.querySelector('#bjBookThreeYearSpread .bj-j3-memory-photo');return img?.complete&&img.naturalWidth>0}")
        self.assertEqual("2027-04-17",p.evaluate("LifeRPGApp.getState().journal.threeYearV1.journeyV1.favourites['2027'].sourceDate"))
        # TY3: open the ordinary date first, then its distinct reflection; optional scores and reload.
        p.clock.set_fixed_time(__import__("datetime").datetime(2027,6,29,12))
        p.locator(spread+' [data-page=daily]').click()
        p.locator(spread+' .bj-j3-subnav [data-page=mid]').click()
        self.assertEqual(0,p.locator(spread+' [data-kind=mid]').count())
        p.clock.set_fixed_time(__import__("datetime").datetime(2027,6,30,12))
        p.locator(spread+' [data-page=daily]').click()
        p.locator("#bjThreeYearDate").fill("2027-06-30")
        self.assertEqual(1,p.locator(spread+' .bj-j3-question').count())
        p.locator(spread+' .bj-j3-due').filter(has_text="Mid-Year Reflection · 2027").click()
        p.locator(spread+' [data-kind=mid][data-id="2027"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Wofür bist du dankbar?").fill("My mid-year gratitude")
        d.get_by_label("Bist du auf dem richtigen Weg?").select_option("no")
        d.get_by_role("button",name="Save reflection").click()
        self.assertIn("My mid-year gratitude",p.locator(spread).inner_text())
        self.assertIn("Nein",p.locator(spread).inner_text())
        p.clock.set_fixed_time(__import__("datetime").datetime(2027,12,31,12))
        p.locator(spread+' [data-page=daily]').click()
        p.locator("#bjThreeYearDate").fill("2027-12-31")
        p.locator(spread+' .bj-j3-due').filter(has_text="Annual Reflection · 2027").click()
        p.locator(spread+' [data-kind=annual][data-id="2027"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Highlight 1").fill("A synthetic highlight")
        d.get_by_label("Liebe & Beziehungen").select_option("7")
        d.get_by_label("Worauf möchtest du im nächsten Jahr deinen Fokus richten?").fill("Rest more")
        d.get_by_label("Eigene Zeitanteile verwenden").check()
        for i,v in enumerate([50,30,20],1):d.get_by_label("Zeitanteil "+str(i)+" (%)").fill(str(v))
        d.get_by_role("button",name="Save reflection").click()
        self.assertIn("A synthetic highlight",p.locator(spread).inner_text())
        row=p.locator(spread+" .bj-j3-balance tr").filter(has_text="Liebe & Beziehungen")
        self.assertIn("7/10",row.inner_text())
        self.assertEqual(2,row.locator("td").filter(has_text="—").count())
        p.clock.set_fixed_time(__import__("datetime").datetime(2028,12,31,12))
        p.locator(spread+' [data-j3=reflection-year][data-year="2028"]').click()
        p.locator(spread+' [data-kind=annual][data-id="2028"]').click()
        d=p.locator("#bjThreeYearDialog")
        d.get_by_label("Liebe & Beziehungen").select_option("9")
        d.get_by_role("button",name="Save reflection").click()
        row=p.locator(spread+" .bj-j3-balance tr").filter(has_text="Liebe & Beziehungen")
        self.assertIn("7/10",row.inner_text());self.assertIn("9/10",row.inner_text())
        self.assertEqual(before,p.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
        p.reload(wait_until="domcontentloaded")
        p.evaluate("window.LifeRPGTalentV2={isContentUnlocked:(_realm,id)=>id==='year-question'}; LifeRPGBulletJournalBook.openThreeYear('2027-12-31')")
        p.locator(spread+' .bj-j3-subnav [data-page=annual]').click()
        self.assertIn("A synthetic highlight",p.locator(spread).inner_text())
        self.assertEqual([50,30,20],p.evaluate("LifeRPGApp.getState().journal.threeYearV1.journeyV1.annual['2027'].shares"))
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator(spread).evaluate("el=>el.getBoundingClientRect().width<=innerWidth+2"))

    def test_j4_recap_modules_historical_corrections_and_reflections(self):
        p=self.page
        self.html=self.html.replace('<link rel="stylesheet" href="/book-journal.css">',
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/bullet-journal-book.css">'
            '<link rel="stylesheet" href="/book-journal.css">')
        self.html=self.html.replace('<script src="/bullet-journal-book.js"></script>',
            '<script src="/habits.js"></script><script src="/bullet-journal-book.js"></script>')
        p.set_viewport_size({"width":1440,"height":950})
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating body{visibility:visible!important}")
        p.evaluate("""()=>{
          const s=LifeRPGApp.getState();
          s.habits={schemaVersion:4,items:[{id:'j4-habit',name:'Gentle walk',active:true,realm:'Health',daypart:'anytime',effort:'low',schedule:{type:'daily'},createdDate:'2020-02-01',scheduleStartDate:'2020-02-01',trackingFrom:1}],completions:[],reminders:{}};
          s.bookLibrary={items:[{id:'j4-book',title:'Reading tale',status:'reading',role:'fun'}],logs:[{id:'j4-read',bookId:'j4-book',date:'2020-02-29',at:Date.parse('2020-03-05T12:00:00'),pages:20,minutes:15}]};
          s.journal.entries['2020-02-29']={date:'2020-02-29',bookNote:'Old daily note'};
          s.journal.periodReflectionsV1={weekly:{'2020-02-24':{text:'**Keep weekly**'}},monthly:{'2020-02-01':{text:'Keep monthly'}}};
          LifeRPGHabits.setDayStatus('j4-habit','2020-02-29','done');
          LifeRPGApp.saveState();LifeRPGBulletJournalBook.openWeekly('2020-02-29');
        }""")
        week="#bjBookWeeklySpread"
        recap="#bjBookWeekRecap"
        p.locator(week).wait_for(state="visible")
        p.locator(week+" .bj-jb-options > summary").click()
        p.locator("#bjWeekDetail > summary").click()
        p.locator(recap+" .bj-recap-date").first.wait_for()
        self.assertEqual(p.locator(recap+" .bj-recap-date").count(),7)
        self.assertIn("20",p.locator(recap+" [data-recap-feature=book]").inner_text())
        self.assertIn("Done",p.locator(recap+" [data-recap-feature=habit]").inner_text())
        self.assertIn("Keep weekly",p.locator("#bjWeeklyReader").inner_text())
        self.assertTrue(p.locator("#bjWeeklyReader .bj-jb-paper").count())
        p.locator(week+" .bj-recap-options summary").click()
        p.locator(week+" [data-bj-recap-module=book]").uncheck()
        self.assertEqual(0,p.locator(recap+" [data-recap-feature=book]").count())
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2020-02-29')")
        month="#bjBookMonthlySpread"
        mr="#bjBookMonthRecap"
        self.assertEqual(p.locator(mr+" .bj-recap-date").count(),29)
        self.assertIn("20",p.locator(mr+" [data-recap-feature=book]").inner_text())
        p.evaluate("""()=>{
          LifeRPGApp.getState().bookLibrary.logs[0].pages=7;
          LifeRPGHabits.setDayStatus('j4-habit','2020-02-29','incomplete');
          LifeRPGApp.saveState();
          window.dispatchEvent(new Event('life-rpg:render'));
        }""")
        p.wait_for_function("document.querySelector('#bjBookMonthRecap [data-recap-feature=book] .bj-recap-metrics').querySelectorAll('strong')[1].textContent==='7'")
        self.assertEqual("Keep monthly",p.locator("#bjBookMonthReflectionText").inner_text())
        self.assertEqual(1,p.evaluate("LifeRPGBulletJournalBook.projectPeriod('monthly','2020-02-01').habits.incomplete"))
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator(month).evaluate("el=>el.getBoundingClientRect().width<=innerWidth+2"))
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        p.evaluate("LifeRPGBulletJournalBook.openWeekly('2020-02-29')")
        p.locator(week+" .bj-jb-options > summary").click()
        p.locator("#bjWeekDetail > summary").click()
        p.locator(recap+" .bj-recap-date").first.wait_for()
        self.assertEqual(0,p.locator(recap+" [data-recap-feature=book]").count())
        p.locator(week+" .bj-jb-options > summary").click()
        p.locator("[data-bj-action=week-page-next]").click()
        self.assertIn("Keep weekly",p.locator("#bjWeeklyReader").inner_text())
        p.evaluate("LifeRPGBulletJournalBook.openMonth('2020-02-29')")
        self.assertIn("7",p.locator(mr+" [data-recap-feature=book]").inner_text())
        self.assertEqual("Keep monthly",p.locator("#bjBookMonthReflectionText").inner_text())
        self.assertEqual("Old daily note",p.evaluate("LifeRPGApp.getState().journal.entries['2020-02-29'].bookNote"))

    def test_j5_custom_collections_bingo_and_decorations_reload(self):
        p=self.page
        self.html=self.html.replace('<link rel="stylesheet" href="/book-journal.css">',
            '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/bullet-journal-book.css">'
            '<link rel="stylesheet" href="/bullet-journal-collections.css"><link rel="stylesheet" href="/book-journal.css">')
        self.html=self.html.replace('<script src="/bullet-journal-book.js"></script>',
            '<script src="/bullet-journal-book.js"></script><script src="/bullet-journal-collections.js"></script>'
            '<script src="/journal-custom-collections.js"></script>')
        p.set_viewport_size({"width":1440,"height":950})
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating body{visibility:visible!important}")
        p.evaluate("""()=>{
          const s=LifeRPGApp.getState();
          s.journalCollectionsV1={pages:{readingMedia:{note:'Old media note',pinned:{books:['old-book']}}}};
          s.bookLibrary={items:[{id:'old-book',title:'Saved book',status:'reading',role:'fun'}],logs:[]};
          s.bookJournalV1={readingAdventure2027:{completed:{'bingo:dragon':{bookId:'old-book'}}}};
          s.journal.pageDesignV1={themes:{'custom-theme':{name:'My saved palette',value:{preset:'botanical',paper:'#f7f8ee',accent:'#74916c'}}}};
          LifeRPGApp.saveState();LifeRPGBulletJournalBook.openCollections();
        }""")
        nav=p.locator("#bjJ5Navigator")
        content=p.locator("#bjJ5Content")
        content.get_by_role("button",name="My 2027 Bingo",exact=True).click()
        d=p.locator("#bjJ5Dialog")
        d.get_by_role("button",name="Save",exact=True).click()
        self.assertEqual(content.locator(".bj-j5-square").count(),16)
        first=content.locator(".bj-j5-square").first
        first.locator("[data-j5=toggle]").click()
        self.assertIn("is-done",first.get_attribute("class"))
        first.get_by_role("button",name="Edit goal").click()
        d.get_by_label("Goal or item").fill("Try a new bookshop")
        d.get_by_role("button",name="Save",exact=True).click()
        self.assertIn("Try a new bookshop",first.inner_text())
        self.assertIn("is-done",first.get_attribute("class"))
        content.get_by_role("button",name="Customize").click()
        d.get_by_label("Paper theme").select_option("saved:custom-theme")
        d.get_by_label("Automatic decoration").uncheck()
        d.get_by_label("Add decoration").select_option("j1-heart")
        d.get_by_label("Placement").select_option("bottom-right")
        d.get_by_role("button",name="Save",exact=True).click()
        self.assertEqual(1,content.locator(".bj-j5-decor-row img").count())
        content.get_by_role("button",name="+ Block",exact=True).click()
        d.get_by_label("Block type").select_option("text")
        d.get_by_label("Block title").fill("Memories")
        d.get_by_role("button",name="Save",exact=True).click()
        notes=content.locator(".bj-j5-block").filter(has_text="Memories")
        notes.get_by_role("button",name="Edit",exact=True).click()
        d.get_by_label("Text (Markdown)").fill("**A memory**")
        d.get_by_role("button",name="Save",exact=True).click()
        self.assertEqual("A memory",notes.locator("strong").inner_text())
        nav.get_by_role("button",name="Reading & Media",exact=True).click()
        self.assertIn("Saved book",p.locator("#bjBookCollectionsContent").inner_text())
        nav.locator("[data-j5=reflections]").click()
        content.locator("[data-j5=reflection-settings]").click()
        d.locator("[data-ny4e-visible=glimmers]").uncheck()
        d.get_by_role("button",name="Save",exact=True).click()
        nav.get_by_role("button",name="My 2027 Bingo",exact=True).click()
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(p.locator("#bjBookCollectionsSpread").evaluate("el=>el.getBoundingClientRect().width<=innerWidth+2"))
        p.reload(wait_until="domcontentloaded")
        p.add_style_tag(content="#mobileCloudGate{display:none!important}")
        p.evaluate("LifeRPGBulletJournalBook.openCollections()")
        nav.get_by_role("button",name="My 2027 Bingo",exact=True).click()
        self.assertIn("Try a new bookshop",content.locator(".bj-j5-square").first.inner_text())
        self.assertIn("is-done",content.locator(".bj-j5-square").first.get_attribute("class"))
        self.assertEqual("A memory",content.locator(".bj-j5-writing strong").inner_text())
        self.assertEqual(1,content.locator(".bj-j5-decor-row img").count())
        self.assertEqual("Old media note",p.evaluate("LifeRPGApp.getState().journalCollectionsV1.pages.readingMedia.note"))
        self.assertEqual("old-book",p.evaluate("LifeRPGApp.getState().bookJournalV1.readingAdventure2027.completed['bingo:dragon'].bookId"))
        nav.locator("[data-j5=reflections]").click()
        self.assertEqual(content.locator('[data-ny4e-filter=category] option[value=glimmers]').count(),0)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().journal.reflectionCollectionsV1.hidden"),["glimmers"])

