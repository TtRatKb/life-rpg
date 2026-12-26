"""P3a browser integration: actions, voluntary swap feedback, and one native-log bonus."""
import functools
import http.server
from datetime import datetime
from pathlib import Path
import re
import threading
import unittest
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
html=re.sub(r"<script\b[^>]*>.*?</script>","",(ROOT/"index.html").read_text(),flags=re.S)
html=re.sub(r"<link\b[^>]*>","",html)
HTML=html.replace("</body>","""
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/daily-plan-v2.css">
<style>#mobileCloudGate,.view:not(.active),.hidden{display:none!important}.life-rpg-hydrating body{visibility:visible!important}</style>
<script src="/data/quests.js"></script><script src="/pako.min.js"></script><script src="/app.js"></script><script src="/daily.js"></script></body>""")

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_GET(self):
        if self.path=="/":
            body=HTML.encode();self.send_response(200);self.send_header("Content-Type","text/html");self.end_headers();self.wfile.write(body);return
        return super().do_GET()

class RefocusDailyBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=ROOT))
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()
        cls.origin=f"http://127.0.0.1:{cls.server.server_port}/"
        cls.pw=sync_playwright().start();cls.browser=cls.pw.chromium.launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.pw.stop();cls.server.shutdown();cls.server.server_close()
    def test_swaps_action_and_bonus(self):
        p=self.browser.new_page(viewport={"width":1280,"height":900},timezone_id="Europe/Berlin")
        self.addCleanup(p.close)
        p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(self.origin) or r.request.url.startswith("about:") else r.abort())
        p.clock.set_fixed_time(datetime.fromisoformat("2026-12-27T09:00:00+00:00"))
        p.goto(self.origin);p.wait_for_function("window.LifeRPGDaily")
        p.evaluate("""() => {
          const s=LifeRPGApp.getState(),checkIn={mood:'good',sleep:'great',energy:'lots',stress:'calm',time:'plenty',obligations:'open'};
          LifeRPGApp.getQuestCatalog=()=>[];
          s.bookLibrary={items:Array.from({length:6},(_,i)=>({id:'b'+i,title:'Fixture '+i,status:'reading',role:'fun',preferredGoal:'chapter',totalPages:300,currentPage:70})),logs:[]};
          s.gameLibrary={items:[],logs:[]};s.sideAdventures={items:[],logs:[]};s.coins=20;
          window.LifeRPGLibrary={openLog:(id,goal)=>window.openedBook={id,goal}};
          window.LifeRPGShop={getCurrentWish:()=>({name:'Wish fixture',coinCost:100})};
          const pick=LifeRPGDaily.previewPicks(checkIn).find(p=>p.slot==='joy');
          s.dailyPlanner.days['2026-12-27']={date:'2026-12-27',checkIn,checkInReward:{storyEnergyVersion:2,coinVersion:1,coins:10},picks:[pick],batchIndex:1,batchHistory:[],rerollHistory:{focus:[],joy:[],gentle:[]}};
          s.integritySentinel={unlocks:['keep']};LifeRPGApp.saveState();LifeRPGDaily.render();
        }""")
        start=p.evaluate("LifeRPGDaily.getToday().picks[0].sourceId")
        p.locator("#dailyPicks [data-daily-swap]").click()
        titles=p.locator("#dailySwapOptions button strong").all_text_contents()
        self.assertGreaterEqual(len(titles),2);self.assertEqual(len(titles),len(set(titles)))
        p.locator("#dailySwapReason").select_option("not-today")
        p.locator("#dailySwapOptions button").first.click()
        second=p.evaluate("LifeRPGDaily.getToday().picks[0].sourceId")
        self.assertNotEqual(start,second)
        self.assertEqual(p.evaluate("LifeRPGDaily.getToday().swapFeedback[0].reason"),"not-today")
        p.locator("#dailyPicks [data-daily-swap]").click()
        p.locator("#dailySwapSurprise").click()
        third=p.evaluate("LifeRPGDaily.getToday().picks[0].sourceId")
        self.assertNotIn(third,[start,second])
        p.locator("#dailyPicks [data-daily-book-log]").click()
        self.assertEqual(p.evaluate("openedBook.id"),third)
        self.assertEqual(p.evaluate("openedBook.goal.type"),"chapter")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),20)
        p.evaluate("""() => {
            const s=LifeRPGApp.getState(),id=LifeRPGDaily.getToday().picks[0].sourceId;
            s.bookLibrary.logs.push({id:'old',bookId:id,at:Date.now()-10000,chapter:true});
            LifeRPGDaily.render();
        }""")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),20)
        p.evaluate("""() => {
            const s=LifeRPGApp.getState(),id=LifeRPGDaily.getToday().picks[0].sourceId;
            LifeRPGApp.awardActivity({source:'library-fixture',sourceId:'native',label:'Actual reading',coins:2,xp:4,storyEnergyBase:1});
            s.bookLibrary.logs.push({id:'new',bookId:id,at:Date.now(),chapter:true});
            LifeRPGApp.saveState();LifeRPGDaily.render();LifeRPGDaily.render();
        }""")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),25)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='daily-pick-bonus').length"),1)
        self.assertIn("25 / 100 Coins",p.locator("#dailyBatchStatus").inner_text())
        p.reload();p.wait_for_function("window.LifeRPGDaily")
        self.assertEqual(p.evaluate("LifeRPGApp.getState().rewardLedger.events.filter(e=>e.source==='daily-pick-bonus').length"),1)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().integritySentinel.unlocks"),["keep"])
        self.assertEqual(p.evaluate("LifeRPGDaily.getToday().picks[0].sourceId"),third)

if __name__=="__main__":unittest.main()
