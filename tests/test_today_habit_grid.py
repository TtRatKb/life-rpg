import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class TodayHabitGridTest(unittest.TestCase):
    def test_native_tracker_views_and_dated_checkins(self):
        with sync_playwright() as pw:
            browser = pw.chromium.launch(args=["--no-sandbox"])
            page = browser.new_page(viewport={"width": 1400, "height": 900}, timezone_id="Europe/Berlin")
            page.route("http://life-rpg.test/", lambda route: route.fulfill(body="<!doctype html><html></html>", content_type="text/html"))
            page.goto("http://life-rpg.test/")
            page.set_content('<main id="view-basecamp"><section class="daily-life-priority-v314cv" aria-label="Today’s essentials and rewards">' + (ROOT / "index.html").read_text().split('aria-label="Today’s essentials and rewards">',1)[1].split('<section id="dailyRewardsPanel"',1)[0] + '</section></main>')
            page.add_style_tag(path=str(ROOT / "daily-life-v314cv.css"))
            page.evaluate("""() => {
                const fixed=Date.parse("2026-04-04T10:00:00+02:00"), RealDate=Date;
                window.Date=class extends RealDate {constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};
                const items=Array.from({length:9},(_,i)=>({id:"h"+i,name:"Habit "+i,active:true,realm:"Health",daypart:"anytime",effort:"low",createdDate:"2024-01-01",scheduleStartDate:"2024-01-01",trackingFrom:1,schedule:{type:"daily"}}));
                items[8].linkedQuestId="q";
                window.state={habits:{schemaVersion:4,items,completions:[],reminders:{}},rewardLedger:{events:[]},completionLog:[]};
                window.LifeRPGApp={getState:()=>state,saveState:()=>true,getQuestById:id=>({id,units:1}),awardActivity:info=>{const e={...info,id:"e"+state.rewardLedger.events.length,storyEnergy:info.storyEnergyBase};state.rewardLedger.events.push(e);return {...e,eventId:e.id};}};
            }""")
            page.add_script_tag(path=str(ROOT / "habits.js"))
            tracker=page.locator("#dashboardHabits")
            self.assertEqual(tracker.locator("tbody tr").count(),9)
            self.assertEqual(tracker.locator("thead th").count(),8)
            linked=tracker.locator('[data-dashboard-cell="h8"][data-habit-date="2026-04-02"]')
            linked.click()
            self.assertIn("state-done",linked.get_attribute("class"))
            self.assertEqual(page.evaluate("state.rewardLedger.events.length"),0)
            cell=tracker.locator('[data-dashboard-cell="h0"][data-habit-date="2026-04-02"]')
            cell.click()
            self.assertIn("state-done",cell.get_attribute("class"))
            cell.click()
            self.assertIn("state-open",cell.get_attribute("class"))
            cell.click()
            self.assertEqual(page.evaluate("state.rewardLedger.events.length"),1)
            tracker.locator('[data-dashboard-mode="month"]').click()
            self.assertEqual(tracker.locator("thead th").count(),31)
            self.assertIn("state-done",cell.get_attribute("class"))
            tracker.locator('[data-dashboard-mode="year"]').click()
            self.assertEqual(tracker.locator("tbody tr").count(),31)
            self.assertEqual(tracker.locator("thead th").count(),13)
            self.assertIn("state-done",cell.get_attribute("class"))
            tracker.locator('[data-dashboard-year-habit]').select_option("h1")
            self.assertEqual(tracker.locator('[data-dashboard-cell="h1"]').count(),365)
            tracker.locator('[data-dashboard-nav="-1"]').click()
            self.assertEqual(tracker.locator('[data-dashboard-cell="h1"]').count(),365)
            tracker.locator('[data-dashboard-nav="-1"]').click()
            self.assertEqual(tracker.locator('[data-dashboard-cell="h1"]').count(),366)
            tracker.locator('[data-dashboard-mode="week"]').click()
            tracker.locator('[data-dashboard-nav="today"]').click()
            page.set_viewport_size({"width":390,"height":844})
            scroll=tracker.locator(".habit-matrix-scroll-ux4")
            self.assertTrue(scroll.evaluate("el=>el.scrollHeight===el.clientHeight"))
            self.assertTrue(scroll.evaluate("el=>el.scrollWidth===el.clientWidth"))
            self.assertEqual(tracker.locator("tbody tr").count(),9)
            browser.close()

if __name__ == "__main__":
    unittest.main()

