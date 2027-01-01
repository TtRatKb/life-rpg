"""NY1 visual/interaction regression, real app HTML/CSS and journal modules.
Synthetic local state only; no Firebase, no production account.
"""
import functools
from datetime import datetime, timezone
import http.server
import os
from pathlib import Path
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = (
    "data/quests.js", "pako.min.js", "app.js", "modal-manager.js", "library.js",
    "journal-markdown.js", "book-journal.js", "habits.js",
    "data/year-journal-questions.js", "journal-three-year.js", "journal.js",
    "journal-personal-writing.js", "journal-page-design.js", "bullet-journal-book.js",
    "journal-art-editable.js", "bullet-journal-habit-tracker.js",
    "bullet-journal-monthly.js", "bullet-journal-collections.js",
    "journal-custom-collections.js", "refocus-navigation.js",
)
HTML = re.sub(r"<script\b[^>]*>.*?</script>", "", (ROOT / "index.html").read_text(), flags=re.S)
HTML = HTML.replace("</body>", '<style>#mobileCloudGate{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>'
                    + "".join(f'<script src="/{name}"></script>' for name in SCRIPTS) + "</body>")


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass


class NY1(unittest.TestCase):
    def test_journal_navigation_and_book_frame(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        origin = f"http://127.0.0.1:{server.server_port}/"
        out = Path(os.environ.get("UX_QA_DIR", ""))
        capture = bool(os.environ.get("UX_QA_DIR"))
        if capture:
            out.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
            context = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            def route(r):
                if r.request.url == origin:
                    r.fulfill(body=HTML, content_type="text/html")
                elif r.request.url.startswith(origin):
                    r.continue_()
                else:
                    r.abort()
            context.route("**/*", route)
            page.goto(origin)
            page.wait_for_function("window.LifeRPGRefocusNavigation && window.LifeRPGBulletJournalBook && window.LifeRPGBookJournal")
            page.evaluate("""() => {
                document.documentElement.dataset.uiScale='120';
                const root=LifeRPGApp.getState();
                root.journal.entries['2020-04-17']={date:'2020-04-17',bookNote:'A quiet evening with a good book.',mood:'good',energy:'okay',stress:'light'};
                root.bookLibrary={schemaVersion:4,items:[{id:'ny1',title:'Synthetic read',kind:'book',status:'reading',role:'fun'}],logs:[]};
            }""")
            before = page.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries['2020-04-17'])")
            page.locator(".p2a-nav-button[data-group=journal]").click()
            page.evaluate("LifeRPGBulletJournalBook.open('2020-04-17')")
            page.wait_for_selector("#bjPersonalReader .bj-reading-page")
            page.wait_for_function("document.querySelectorAll('#bjPersonalReader .bj-reading-page').length === 2")
            def shot(name):
                if capture:
                    page.screenshot(path=str(out / f"ny1-{name}.png"), animations="disabled")
            def assert_frame(chapter):
                spread = page.locator("#view-bullet-journal .bj-book-spread:not([hidden])")
                self.assertEqual(spread.count(), 1)
                register = spread.locator(".bj-edge-register")
                self.assertEqual(register.count(), 1)
                self.assertEqual(register.locator("[aria-current=page]").get_attribute("data-bj-chapter"), chapter)
                self.assertEqual(register.evaluate("e=>getComputedStyle(e.querySelector('button')).writingMode"), "vertical-rl")
                paper = spread.locator("#bjPersonalReader .bj-reading-page" if chapter == "daily" else "#bjWeeklyReader .bj-jb-paper" if chapter == "weekly" else ":scope > .bj-book-page")
                self.assertEqual(paper.count(), 2)
                left, right = [p.bounding_box() for p in paper.all()]
                self.assertAlmostEqual(left["width"], right["width"], delta=2)
                self.assertLessEqual(abs(left["x"]+left["width"]-right["x"]), 8)
                register_box = register.bounding_box()
                self.assertLessEqual(register_box["x"]+register_box["width"], 1441)
                self.assertLessEqual(abs(register_box["y"]-left["y"]), 90 if chapter=="weekly" else 24)
                self.assertLessEqual(register_box["y"]+register_box["height"], left["y"]+left["height"]+8)
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"))
                shot(chapter)
            self.assertFalse(page.locator("#bjBookDayTitle").is_visible())
            assert_frame("daily")
            self.assertLessEqual(page.locator("#bjPersonalReader .bj-reading-book").bounding_box()["y"]+page.locator("#bjPersonalReader .bj-reading-book").bounding_box()["height"], 901)
            for chapter in ("weekly", "monthly", "collections", "three-year"):
                page.locator(f'#view-bullet-journal .bj-book-spread:not([hidden]) [data-bj-chapter="{chapter}"]').click()
                assert_frame(chapter)
            page.locator(".p2a-sub-button[data-route=book-journal]").click()
            page.wait_for_selector("#bookJournalDialog[open]")
            shot("book-journal")
            page.locator("[data-bj-journal-route=healthsync]").click()
            page.wait_for_selector("#view-healthsync.active")
            page.locator(".p2a-sub-button[data-route=book-journal]").click()
            page.locator("[data-bj-journal-route=journal]").click()
            page.wait_for_selector("#view-bullet-journal.active")
            # Library opens the SAME dialog, not a second journal store.
            page.locator(".p2a-nav-button[data-group=library]").click()
            page.locator('#view-library [data-open-book-journal=""]:not([data-journal-mode])').click()
            page.wait_for_selector("#bookJournalDialog[open]")
            page.locator("[data-bj-close]").click()
            self.assertTrue(page.locator("#view-library.active").is_visible())
            self.assertEqual(before, page.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries['2020-04-17'])"))
            page.locator(".p2a-nav-button[data-group=journal]").click()
            page.set_viewport_size({"width":390,"height":844})
            page.wait_for_function("document.querySelectorAll('#bjPersonalReader .bj-reading-page').length === 1")
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth<=innerWidth+2"))
            self.assertTrue(page.locator('#bjBookDailySpread [data-bj-chapter=three-year]').is_visible())
            shot("mobile")
            # NY4b: use the real app frame, stylesheet stack, and a synthetic
            # mixed-length evening entry. No cloud data or writes on viewing.
            page.set_viewport_size({"width":1440,"height":900})
            page.evaluate("""() => {
                const state=LifeRPGApp.getState(),day='2020-04-18';
                state.journal.entries[day]={id:'ny4b-test',date:day,mood:'good',energy:'okay',
                  bookNote:'Beginning of long reflection. '+('A calm moment with a book and a cup of tea. ').repeat(135)+'Last sentence preserved.',
                  gratitude:'Tea with a friend.',smallWin:'Finished a lesson plan.',
                  dailySpreadV1:{happyMomentsText:'Sunlight on the windowsill.',focusText:'One small thing'},
                  personalJournalV1:{evening:{mood:4,stress:2,energy:3,physicalTension:2,switchingOff:4,joy:5},
                  sections:{selfCare:['Read for fun.'],selfCompassion:['I can rest.'],lifeBeyondWork:['A good chapter.'],
                  protectingMyPeace:['I can reply tomorrow.'],onMyMind:['Keep this thought.'],lettingGo:['The unfinished email.']}}};
                LifeRPGBulletJournalBook.open(day);
            }""")
            page.wait_for_selector("#bjPersonalReader .bj-ny4-rating-card")
            before_day=page.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries['2020-04-18'])")
            rewards=page.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)")
            self.assertEqual(page.locator("#bjPersonalReader .bj-ny4-rating").count(),6)
            if capture: page.screenshot(path=str(out/"ny4b-book.png"),animations="disabled")
            contents=[]
            for _ in range(60):
                for paper in page.locator("#bjPersonalReader .bj-reading-paper-content").all():
                    self.assertLessEqual(paper.evaluate("el=>el.scrollHeight-el.clientHeight"),2)
                    contents.append(paper.inner_text())
                nxt=page.locator("[data-bj-action=read-next]")
                if nxt.is_disabled():break
                nxt.click()
                if len(contents)==4 and capture:page.screenshot(path=str(out/"ny4b-notes.png"),animations="disabled")
            joined=" ".join(contents)
            for value in ["Beginning of long reflection","Last sentence preserved","Tea with a friend.","I can rest.","Keep this thought."]:
                self.assertIn(value,joined)
            self.assertEqual(before_day,page.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries['2020-04-18'])"))
            page.locator("[data-bj-action=evening]").click()
            dialog=page.locator("#bjPersonalWritingDialog")
            self.assertEqual(dialog.locator(".bj-evening-paper:visible").count(),2)
            if capture:page.screenshot(path=str(out/"ny4b-editor.png"),animations="disabled")
            dialog.get_by_role("button",name="Next ›",exact=True).click()
            dialog.get_by_label("Protecting my peace").fill("I can leave this until tomorrow.")
            if capture:page.screenshot(path=str(out/"ny4b-editor-next.png"),animations="disabled")
            dialog.get_by_role("button",name="‹ Previous",exact=True).click()
            dialog.get_by_role("button",name="Joy 5 of 5").click()
            dialog.get_by_role("button",name="Save evening reflection").click()
            page.wait_for_function("!document.querySelector('#bjPersonalWritingDialog')")
            after=page.evaluate("LifeRPGApp.getState().journal.entries['2020-04-18']")
            self.assertEqual(after["id"],"ny4b-test")
            self.assertEqual(after["mood"],"good")
            self.assertNotIn("joy",after["personalJournalV1"]["evening"])
            self.assertEqual(after["personalJournalV1"]["sections"]["protectingMyPeace"],["I can leave this until tomorrow."])
            self.assertEqual(after["personalJournalV1"]["sections"]["selfCompassion"],["I can rest."])
            self.assertEqual(rewards,page.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
            page.locator("#bjBookDailySpread [data-bj-chapter=weekly]").click()
            self.assertEqual(page.locator("#bjBookWeekDays button").count(),7)
            if capture:page.screenshot(path=str(out/"ny4b-week.png"),animations="disabled")
            page.locator("#bjBookWeeklySpread [data-bj-chapter=monthly]").click()
            self.assertEqual(page.locator("#bjBookMonthCalendar [data-bj-month-day]").count(),30)
            if capture:page.screenshot(path=str(out/"ny4b-month.png"),animations="disabled")
            page.locator("#bjBookMonthlySpread [data-bj-chapter=daily]").click()
            page.set_viewport_size({"width":390,"height":844})
            page.wait_for_function("document.querySelectorAll('#bjPersonalReader .bj-reading-page').length === 1")
            page.locator("[data-bj-action=evening]").click()
            dialog=page.locator("#bjPersonalWritingDialog")
            self.assertEqual(dialog.locator(".bj-evening-paper:visible").count(),1)
            self.assertTrue(dialog.evaluate("el=>el.scrollWidth<=el.clientWidth+2"))
            if capture:page.screenshot(path=str(out/"ny4b-mobile-editor.png"),animations="disabled")
            dialog.get_by_role("button",name="Next ›",exact=True).click()
            self.assertTrue(dialog.get_by_label("Self-compassion",exact=True).is_visible())
            dialog.get_by_role("button",name="Close",exact=True).click()
            # NY4c: actual chart & custom pixel UI, using canonical data and no reward writes.
            page.set_viewport_size({"width":1440,"height":900})
            page.evaluate("""() => {
                const root=LifeRPGApp.getState();
                root.journal.entries['2020-04-19']={mood:'rough',personalJournalV1:{evening:{mood:2,stress:4,joy:1}}};
                root.journal.entries['2020-04-21']={mood:'great',personalJournalV1:{evening:{mood:5,stress:1,joy:5}}};
                root.bookLibrary.logs=[{id:'ny4c-read',bookId:'ny1',date:'2020-04-19',pages:1}];
                LifeRPGBulletJournalBook.openMonth('2020-04-01');
            }""")
            month=page.locator("#bjBookMonthCollection")
            journal_before=page.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries)")
            month.locator("[data-bj-j2-layout=trends]").click()
            self.assertEqual(month.locator(".bj-ny4c-chart").count(),6)
            self.assertIn("3 recorded",month.locator("[data-ny4-metric=mood]").inner_text())
            month.locator("[data-bj-ny4-compare]").check()
            month.locator("[data-bj-ny4-trend-year='1']").click()
            self.assertEqual(month.locator(".bj-ny4c-chart svg").count(),6)
            if capture:month.screenshot(path=str(out/"ny4c-year-trends.png"),animations="disabled")
            month.locator("[data-bj-j2-layout=pixels]").click()
            month.locator("[data-bj-ny4-metric]").select_option("evening:mood")
            self.assertEqual(month.locator(".bj-j2-pixel").count(),366)
            self.assertEqual(month.locator("[data-bj-month-day='2020-04-19']").get_attribute("aria-label"),"2020-04-19: 2 / 5")
            self.assertEqual(month.locator("[data-bj-month-day='2020-04-20']").get_attribute("aria-label"),"2020-04-20: No entry")
            if capture:month.screenshot(path=str(out/"ny4c-year-pixels.png"),animations="disabled")
            month.locator("[data-bj-ny4-month-picker]").select_option("4")
            self.assertEqual(month.locator(".bj-j2-pixel").count(),30)
            month.locator(".bj-ny4c-palette summary").click()
            month.locator("[data-bj-ny4-color='1']").fill("#9b769d")
            month.locator("[data-bj-ny4-save-colors]").click()
            self.assertEqual(page.evaluate("LifeRPGApp.getState().journal.pixelPreferencesV1.palettes['evening:mood'][1]"),"#9b769d")
            self.assertIn("#9b769d",month.locator("[data-bj-month-day='2020-04-19']").get_attribute("style"))
            month.locator("[data-bj-ny4-metric]").select_option("reading:pages")
            self.assertIn("1 page",month.locator("[data-bj-ny4-reading-day='2020-04-19']").get_attribute("aria-label"))
            month.locator("[data-bj-ny4-reading-day='2020-04-19']").click()
            reading_dialog=page.locator("#bookJournalDialog")
            self.assertEqual(reading_dialog.locator("[data-bj-track-day='2020-04-19']").get_attribute("aria-pressed"),"true")
            reading_dialog.evaluate("el=>el.close()")
            self.assertEqual(journal_before,page.evaluate("JSON.stringify(LifeRPGApp.getState().journal.entries)"))
            self.assertEqual(rewards,page.evaluate("JSON.stringify(LifeRPGApp.getState().rewardLedger.events)"))
            month.locator("[data-bj-ny4-metric]").select_option("evening:mood")
            page.set_viewport_size({"width":390,"height":844})
            month.locator("[data-bj-ny4-month-picker]").select_option("4")
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth<=innerWidth+2"))
            if capture:month.screenshot(path=str(out/"ny4c-mobile-pixels.png"),animations="disabled")
            month.locator("[data-bj-month-day='2020-04-19']").click()
            self.assertEqual(page.locator("#bjBookDate").input_value(),"2020-04-19")
            page.set_viewport_size({"width":1440,"height":900})
            page.evaluate("LifeRPGBulletJournalBook.openWeekly('2020-04-20')")
            page.locator("#bjBookWeeklySpread .bj-jb-options > summary").click()
            page.locator("#bjBookWeekTrends > details > summary").click()
            self.assertIn("1 recorded",page.locator("#bjBookWeekTrends [data-ny4-metric=mood]").inner_text())
            if capture:page.locator("#bjBookWeekTrends").screenshot(path=str(out/"ny4c-week-trends.png"),animations="disabled")
            # NY4d: prepare January in December; no implicit plan, writes or rewards.
            page.set_viewport_size({"width":1440,"height":900})
            page.clock.set_fixed_time(datetime(2026,12,31,12,tzinfo=timezone.utc))
            page.evaluate("LifeRPGBulletJournalBook.openMonth('2026-12-01')")
            month_goals=page.locator("#bjBookMonthGoals")
            self.assertIn("2027",month_goals.inner_text())
            self.assertIsNone(page.evaluate("LifeRPGApp.getState().journal.personalGoalsV1||null"))
            month_goals.locator("summary").first.click()
            month_goals.locator("[data-bj-ny4d-edit]").click()
            editor=page.locator("#bjGoalEditor")
            self.assertEqual(editor.locator('[name=evening]').input_value(),"0")
            self.assertEqual(editor.locator('[name=life]').input_value(),"0")
            editor.locator("[data-bj-ny4d-suggest]").click()
            self.assertIsNone(page.evaluate("LifeRPGApp.getState().journal.personalGoalsV1||null"))
            editor.locator("[data-bj-ny4d-save]").click()
            self.assertIn("will start in January",month_goals.inner_text())
            if capture:month_goals.screenshot(path=str(out/"ny4d-december-plan.png"),animations="disabled")
            page.clock.set_fixed_time(datetime(2027,1,6,12,tzinfo=timezone.utc))
            page.evaluate("""() => {
                const state=LifeRPGApp.getState();
                state.journal.entries['2027-01-04']={personalJournalV1:{evening:{mood:3,stress:4,physicalTension:3,switchingOff:2},sections:{lifeBeyondWork:['A walk.']}}};
                state.journal.entries['2027-01-05']={personalJournalV1:{sections:{selfCare:['Read a chapter.']}}};
                state.journal.entries['2027-01-06']={mood:'good'};
                state.journal.entries['2027-01-07']={personalJournalV1:{evening:{joy:5}}};
                state.journal.periodReflectionsV1 ||= {};
                state.journal.periodReflectionsV1.weekly ||= {};
                state.journal.periodReflectionsV1.weekly['2027-01-04']={text:'I can leave this until tomorrow.'};
                state.bookLibrary.logs.push({id:'goal-read',bookId:'ny1',date:'2027-01-04',pages:1},{id:'goal-read2',bookId:'ny1',date:'2027-01-04',pages:2});
                LifeRPGBulletJournalBook.openWeekly('2027-01-04');
            }""")
            if not page.locator("#bjBookWeeklySpread .bj-jb-options").evaluate("e=>e.open"):
                page.locator("#bjBookWeeklySpread .bj-jb-options > summary").click()
            week_goals=page.locator("#bjBookWeekGoals")
            self.assertEqual(week_goals.locator("[data-bj-ny4d-goal=evening] .bj-ny4d-count strong").inner_text(),"2")
            self.assertEqual(week_goals.locator("[data-bj-ny4d-goal=life] .bj-ny4d-count strong").inner_text(),"1")
            self.assertEqual(week_goals.locator("[data-bj-ny4d-goal=reading] .bj-ny4d-count strong").inner_text(),"1")
            self.assertEqual(week_goals.locator("[data-bj-ny4d-goal=weekly] .bj-ny4d-count strong").inner_text(),"1")
            if capture:week_goals.screenshot(path=str(out/"ny4d-weekly-goals.png"),animations="disabled")
            data_before=page.evaluate("JSON.stringify([LifeRPGApp.getState().journal.entries,LifeRPGApp.getState().journal.periodReflectionsV1,LifeRPGApp.getState().bookLibrary.logs,LifeRPGApp.getState().rewardLedger.events])")
            week_goals.locator("[data-bj-ny4d-pause]").click()
            self.assertIn("Taking a break",week_goals.inner_text())
            self.assertNotIn("5 days/week",week_goals.inner_text())
            self.assertEqual(week_goals.locator("[data-bj-ny4d-goal=evening] .bj-ny4d-count strong").inner_text(),"2")
            week_goals.locator("[data-bj-ny4d-pause]").click()
            self.assertIn("5 days/week",week_goals.inner_text())
            page.evaluate("LifeRPGBulletJournalBook.openMonth('2027-01-01')")
            month_goals.locator(".bj-ny4d-baseline summary").click()
            self.assertIn("Jan · 4.0 / 5 · 1 recorded",month_goals.inner_text())
            if capture:month_goals.screenshot(path=str(out/"ny4d-january-baseline.png"),animations="disabled")
            month_goals.locator("[data-bj-ny4d-pause]").click()
            self.assertIn("Taking a break",month_goals.inner_text())
            self.assertEqual(data_before,page.evaluate("JSON.stringify([LifeRPGApp.getState().journal.entries,LifeRPGApp.getState().journal.periodReflectionsV1,LifeRPGApp.getState().bookLibrary.logs,LifeRPGApp.getState().rewardLedger.events])"))
            page.set_viewport_size({"width":390,"height":844})
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth<=innerWidth+2"))
            if capture:month_goals.screenshot(path=str(out/"ny4d-mobile-pause.png"),animations="disabled")
            # NY4e: automatic collections use native and NY4a source fields.
            page.set_viewport_size({"width":1440,"height":900})
            page.evaluate("""() => {
                const s=LifeRPGApp.getState();
                s.journal.entries['2027-01-04'].gratitude='**A quiet tea**';
                s.journal.entries['2027-01-04'].smallWin='Closed the laptop on time.';
                s.journal.entries['2027-01-04'].dailySpreadV1={happyMomentsText:'Sunlight on the windowsill.'};
                Object.assign(s.journal.entries['2027-01-04'].personalJournalV1.sections,{energySources:['A quiet walk.'],energyDrains:['A noisy room.'],lookingForward:['A new book.']});
                for(let i=1;i<=7;i++){const day='2020-03-0'+i;s.journal.entries[day]={gratitude:'Memory '+i};}
                s.journal.entries['2020-03-07'].gratitude='**A good day**\\n\\n<img src=x onerror=alert(1)> '+ 'long '.repeat(130);
                LifeRPGApp.saveState();LifeRPGBulletJournalBook.openCollections();
            }""")
            nav=page.locator("#bjJ5Navigator")
            content=page.locator("#bjJ5Content")
            before=page.evaluate("JSON.stringify(LifeRPGApp.getState())")
            nav.locator('[data-j5=reflections]').click()
            self.assertEqual(content.locator(".bj-ny4e-note strong").inner_text(),"A quiet tea")
            category=content.locator('[data-ny4e-filter=category]')
            year=content.locator('[data-ny4e-filter=year]')
            month=content.locator('[data-ny4e-filter=month]')
            self.assertEqual(year.input_value(),"2027")
            self.assertEqual(month.locator("option").count(),13)
            for cat,note in [("glimmers","Sunlight on the windowsill."),("wins","Closed the laptop on time."),("energy","A quiet walk."),("forward","A new book."),("life","A walk.")]:
                category.select_option(cat)
                self.assertIn(note,content.inner_text())
            category.select_option("energy")
            self.assertIn("A noisy room.",content.inner_text())
            self.assertEqual(content.locator(".bj-ny4e-words").count(),2)
            if capture:content.screenshot(path=str(out/"ny4e-energy.png"),animations="disabled")
            category.select_option("gratitude")
            year.select_option("2020")
            month.select_option("03")
            self.assertIn("7 dated notes",content.inner_text())
            self.assertEqual(content.locator(".bj-ny4e-note").count(),6)
            self.assertEqual(content.locator(".bj-ny4e-note img").count(),0)
            self.assertIn("<img src=x onerror=alert(1)>",content.inner_text())
            self.assertIn(("long "*130).strip(),content.inner_text())
            content.locator("[data-j5=reflection-next]").click()
            self.assertEqual(content.locator(".bj-ny4e-note").count(),1)
            self.assertIn("Memory 1",content.inner_text())
            content.locator("[data-j5=reflection-prev]").click()
            month.select_option("02")
            self.assertIn("Nothing written",content.inner_text())
            year.select_option("2027")
            month.select_option("01")
            self.assertEqual(before,page.evaluate("JSON.stringify(LifeRPGApp.getState())"))
            if capture:content.screenshot(path=str(out/"ny4e-gratitude.png"),animations="disabled")
            content.locator("[data-j5=reflection-source]").click()
            self.assertEqual(page.locator("#bjBookDate").input_value(),"2027-01-04")
            page.evaluate("""() => {const s=LifeRPGApp.getState();s.journal.entries['2027-01-04'].gratitude='Edited original';LifeRPGApp.saveState();LifeRPGBulletJournalBook.openCollections();}""")
            self.assertIn("Edited original",content.inner_text())
            data_before=page.evaluate("JSON.stringify([LifeRPGApp.getState().journal.entries,LifeRPGApp.getState().journalCollectionsV1,LifeRPGApp.getState().rewardLedger.events])")
            content.locator("[data-j5=reflection-settings]").click()
            dialog=page.locator("#bjJ5Dialog")
            dialog.locator('[data-ny4e-visible=gratitude]').uncheck()
            dialog.get_by_role("button",name="Save",exact=True).click()
            self.assertEqual(category.locator('option[value=gratitude]').count(),0)
            content.locator("[data-j5=reflection-settings]").click()
            for checkbox in dialog.locator("[data-ny4e-visible]").all():
                checkbox.uncheck()
            dialog.get_by_role("button",name="Save",exact=True).click()
            self.assertIn("collections are hidden",content.inner_text())
            content.locator("[data-j5=reflection-settings]").click()
            dialog.locator('[data-ny4e-visible=gratitude]').check()
            dialog.locator('[data-ny4e-visible=energy]').check()
            dialog.get_by_role("button",name="Save",exact=True).click()
            self.assertEqual(category.input_value(),"gratitude")
            self.assertEqual(data_before,page.evaluate("JSON.stringify([LifeRPGApp.getState().journal.entries,LifeRPGApp.getState().journalCollectionsV1,LifeRPGApp.getState().rewardLedger.events])"))
            page.set_viewport_size({"width":390,"height":844})
            category.select_option("energy")
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth<=innerWidth+2"))
            if capture:content.screenshot(path=str(out/"ny4e-mobile.png"),animations="disabled")
            nav.locator("[data-j5=media]").click()
            self.assertTrue(page.locator("#bjBookCollectionsContent").is_visible())
            nav.locator("[data-j5=home]").click()
            self.assertTrue(content.locator(".bj-j5-templates").is_visible())
            self.assertEqual(errors, [])
            browser.close()


if __name__ == "__main__":
    unittest.main()
