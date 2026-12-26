"""P2c: canonical local-day rewards and school vacation ranges with a synthetic save."""
from datetime import datetime
import functools
import http.server
from pathlib import Path
import os
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
html = re.sub(r"<script\b[^>]*>.*?</script>", "", (ROOT / "index.html").read_text(), flags=re.S)
html = re.sub(r"<link\b[^>]*>", "", html)
HTML = html.replace("</body>", """
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/my-week.css">
<style>#mobileCloudGate,.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>
<script src="/data/quests.js"></script><script src="/pako.min.js"></script><script src="/app.js"></script>
<script src="/habits.js"></script><script src="/time.js"></script><script src="/my-week.js"></script><script src="/holiday-planner.js"></script></body>""")

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == "/":
            body = HTML.encode()
            self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(body)
            return
        return super().do_GET()

class RefocusHabitsWeekTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1",0), functools.partial(Handler,directory=ROOT))
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()
        cls.origin = f"http://127.0.0.1:{cls.server.server_port}/"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(**({"executable_path":os.environ["TEST_CHROMIUM"]} if os.environ.get("TEST_CHROMIUM") else {}))
    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.server.shutdown(); cls.server.server_close()
    def setUp(self):
        self.p = self.browser.new_page(viewport={"width":1280,"height":900},timezone_id="Europe/Berlin")
        self.addCleanup(self.p.close)
        self.p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(self.origin) or r.request.url.startswith("about:") else r.abort())
        self.p.clock.set_fixed_time(datetime.fromisoformat("2026-04-03T22:30:00+00:00"))
        self.p.goto(self.origin)
        self.p.wait_for_function("window.LifeRPGHabits && window.LifeRPGWeekV2 && window.LifeRPGHoliday")
    def test_past_local_day_reward_and_reload(self):
        p=self.p
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.habits={schemaVersion:4,items:[{id:'habit-fixture',name:'Read',active:true,realm:'Hobbies',daypart:'anytime',effort:'low',schedule:{type:'daily'},createdDate:'2026-03-20',scheduleStartDate:'2026-03-20',trackingFrom:1}],completions:[{id:'old-log',habitId:'habit-fixture',date:'2026-03-26',periodKey:'D:2026-03-26',timestamp:1,reward:1}],reminders:{}};
          s.integritySentinel={unlocks:['keep-id']};
          LifeRPGApp.saveState();LifeRPGApp.showView('habits');LifeRPGHabits.render();
        }""")
        self.assertEqual(p.locator("#habitLogDate").get_attribute("max"),"2026-04-04")
        p.locator("#habitLogDate").fill("2026-03-29")
        p.locator("#habitBoard [data-habit-complete='habit-fixture']").click()
        logs=p.evaluate("LifeRPGHabits.getCompletions()")
        self.assertEqual([x["date"] for x in logs],["2026-03-26","2026-03-29"])
        self.assertTrue(logs[-1]["backfilled"])
        self.assertEqual(logs[-1]["loggedAt"],"2026-04-03T22:30:00.000Z")
        reward=p.evaluate("LifeRPGApp.getState().rewardLedger.events.find(e=>e.sourceId==='habit-fixture:2026-03-29')")
        self.assertEqual(reward["at"],"2026-03-29T10:00:00.000Z") # local noon after DST
        self.assertEqual(reward["metadata"]["completedForDate"],"2026-03-29")
        p.evaluate("""() => {for(const d of ['2026-03-29','2026-03-32','2026-04-05','2026-03-19']) LifeRPGHabits.complete('habit-fixture',d);}""")
        self.assertEqual(p.evaluate("LifeRPGHabits.getCompletions().length"),2)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='habit'&&e.sourceId==='habit-fixture:2026-03-29').length"),1)
        p.reload()
        p.wait_for_function("window.LifeRPGHabits")
        self.assertEqual(p.evaluate("LifeRPGHabits.getCompletions().map(c=>c.id)"),[x["id"] for x in logs])
        self.assertEqual(p.evaluate("LifeRPGApp.getState().integritySentinel.unlocks"),["keep-id"])
        # An orphaned reward from an older save still cannot be paid twice.
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.habits.completions=s.habits.completions.filter(c=>c.date!=='2026-03-29');
          LifeRPGHabits.complete('habit-fixture','2026-03-29');
        }""")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='habit'&&e.sourceId==='habit-fixture:2026-03-29').length"),1)
    def test_historical_week_does_not_count_later_completion(self):
        p=self.p
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.habits={schemaVersion:4,items:[{id:'weekly-fixture',name:'Weekly',active:true,realm:'Hobbies',daypart:'anytime',effort:'low',schedule:{type:'weekly',target:2},createdDate:'2026-03-20',scheduleStartDate:'2026-03-20',trackingFrom:1}],completions:[],reminders:{}};
          LifeRPGHabits.complete('weekly-fixture','2026-04-03');
          LifeRPGApp.showView('habits');LifeRPGHabits.render();
        }""")
        p.locator("#habitLogDate").fill("2026-03-31")
        self.assertIn("0 / 2 that week",p.locator("#habitBoard").inner_text())
        self.assertTrue(p.evaluate("LifeRPGHabits.completeFromJournal('weekly-fixture','2026-03-31')"))
        self.assertIn("1 / 2 that week",p.locator("#habitBoard").inner_text())
        self.assertEqual(p.evaluate("LifeRPGHabits.getCompletions().length"),2)

    def test_week_holiday_keeps_history_and_manual_work(self):
        p=self.p
        p.evaluate("""() => {
          const s=LifeRPGApp.getState();
          s.breakPlannerV1={schemaVersion:1,seedVersion:1,activeId:'old-chapter',breaks:[{id:'old-chapter',title:'Previous project',start:'2026-01-01',end:'2026-01-03',goals:[{id:'keep-goal',title:'Keep',group:'joy',priority:'want',doneAt:'2026-01-02T10:00:00Z'}]}]};
          s.weekPlanner={schemaVersion:2,plans:[{id:'test-plan',name:'School',from:'2026-03-01',slots:[{id:'slot1',weekday:0,start:'08:00',minutes:85,type:'teaching',label:'Fixture lesson'}]}],appointments:[],exceptions:{days:{}},autoEnabled:false,autoFrom:'2026-03-29'};
          LifeRPGApp.saveState();LifeRPGApp.showView('week');LifeRPGWeekV2.render();
        }""")
        self.assertFalse(p.evaluate("LifeRPGWeekV2.getOccurrences('2026-03-30')[0].canceled"))
        p.evaluate("LifeRPGApp.getState().weekPlanner.autoEnabled=true; LifeRPGWeekV2.reconcile()")
        self.assertEqual(p.evaluate("LifeRPGTime.getEntries().filter(e=>e.weekPlannerAuto).length"),1)
        self.assertTrue(p.evaluate("""() => LifeRPGTime.logInterval({startAt:'2026-03-30T12:00:00+02:00',endAt:'2026-03-30T12:30:00+02:00',categoryId:'work_home',label:'Voluntary work'}).ok"""))
        p.locator(".week-holiday-panel summary").click()
        p.locator("#weekHolidayForm [name=title]").fill("Easter holiday")
        p.locator("#weekHolidayForm [name=start]").fill("2026-03-29")
        p.locator("#weekHolidayForm [name=end]").fill("2026-04-05")
        p.locator("#weekHolidayForm button").click()
        self.assertTrue(p.evaluate("LifeRPGWeekV2.isHoliday('2026-03-30')"))
        self.assertTrue(p.evaluate("LifeRPGWeekV2.getOccurrences('2026-03-30')[0].canceled"))
        self.assertFalse(p.evaluate("LifeRPGWeekV2.getOccurrences('2026-04-06')[0].canceled"))
        self.assertEqual(p.evaluate("LifeRPGTime.getEntries().filter(e=>e.weekPlannerAuto).length"),0)
        p.evaluate("LifeRPGWeekV2.reconcile()")
        self.assertEqual(p.evaluate("LifeRPGTime.getEntries().filter(e=>e.label==='Voluntary work').length"),1)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().breakPlannerV1.activeId"),"old-chapter")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().breakPlannerV1.breaks[0].goals[0].id"),"keep-goal")
        p.reload()
        p.wait_for_function("window.LifeRPGWeekV2 && window.LifeRPGHoliday")
        self.assertTrue(p.evaluate("LifeRPGWeekV2.isHoliday('2026-03-30')"))
        self.assertEqual(p.evaluate("LifeRPGTime.getEntries().filter(e=>e.label==='Voluntary work').length"),1)
        p.evaluate("LifeRPGApp.showView('breaks'); LifeRPGHoliday.render()")
        self.assertEqual(p.locator("[data-break-switch] optgroup[label^=Archiv] option").count(),1)

if __name__ == "__main__":
    unittest.main()
