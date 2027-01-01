"""Measured weekly pages and canonical actions, using a local deterministic fixture."""
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class WeeklyBook(unittest.TestCase):
    def test_paginated_weekly(self):
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1250, "height": 850})
            faults = []
            page.on("pageerror", lambda exc: faults.append(str(exc)))
            page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
            page.set_content('<div class="app-shell"><main></main></div><style>body{margin:0}main{padding:10px 40px}@media(max-width:800px){main{padding:5px}}</style>')
            for name in ("bullet-journal-book.css", "bullet-journal-habit-tracker.css", "bullet-journal-monthly.css", "journal-paper-notebook.css", "book-journal.css"):
                page.add_style_tag(path=str(ROOT / name))
            page.evaluate("""() => {
              const k='2020-12-21';
              const token=i=>'Marker'+String(i).padStart(3,'0');
              window.fixture={journal:{entries:{[k]:{gratitude:'A warm cup of tea.',smallWin:'Finished a chapter',sleepHours:7.5,personalJournalV1:{evening:{mood:4,energy:3}}}},periodReflectionsV1:{weekly:{[k]:{text:Array.from({length:400},(_,i)=>token(i)+' **cozy reflection**').join(' ')}}}},bookLibrary:{items:[{id:'b',title:'A novel'}],logs:[{id:'l',bookId:'b',date:k,pages:19}]}};
              window.saves=0;window.edits=[];window.failSave=false;
              window.LifeRPGApp={getState:()=>fixture,saveState:()=>{saves++;return !failSave;},showView:view=>{document.querySelector('#view-bullet-journal')?.classList.toggle('active',view==='bullet-journal');window.dispatchEvent(new CustomEvent('life-rpg:view-changed',{detail:{view}}));}};
              window.LifeRPGJournal={getEntry:()=>({})};
              window.LifeRPGHabits={getJournalTrackerWeek:start=>({start,end:start,days:Array.from({length:7},(_,i)=>'2020-12-'+(21+i)),habits:Array.from({length:35},(_,i)=>({id:'h'+i,name:'Habit '+i+' · a lovely regular habit',schedule:'Daily',cells:Array(7).fill('open'),editable:Array(7).fill(true)}))}),setDayStatus:(...args)=>{edits.push(args);return true;}};
              window.LifeRPGTalentTreeGraph={isContentUnlocked:()=>false};
            }""")
            for name in ("journal-markdown.js", "bullet-journal-book.js", "bullet-journal-monthly.js", "bullet-journal-habit-tracker.js"):
                page.add_script_tag(path=str(ROOT / name))
            self.assertTrue(page.evaluate("LifeRPGBulletJournalBook.openWeekly('2020-12-21')"))
            page.wait_for_function("document.querySelector('#bjWeekPageNumber').textContent.startsWith('Pages 1')")
            def traverse():
                all_text, rows, turns = [], 0, 0
                while True:
                    contents = page.locator("#bjWeeklyReader .bj-jb-content").evaluate_all("""els=>els.map(e=>({text:e.innerText,h:e.clientHeight,sh:e.scrollHeight,w:e.clientWidth,sw:e.scrollWidth,rows:e.querySelectorAll('.bj-habit-row').length}))""")
                    for item in contents:
                        self.assertLessEqual(item["sh"], item["h"]+2, str(item)[:200])
                        self.assertLessEqual(item["sw"], item["w"]+2, str(item)[:200])
                        rows += item["rows"]
                        all_text.append(item["text"])
                    next_page=page.locator('[data-bj-action="week-page-next"]')
                    if next_page.is_disabled():
                        break
                    turns += 1
                    self.assertLess(turns, 150)
                    next_page.click()
                self.assertEqual(rows,35)
                joined=" ".join(all_text)
                for i in range(400):
                    self.assertIn(f"Marker{i:03}",joined)
                for text in ("A warm cup of tea.", "A novel", "Sleep · hours"):
                    self.assertIn(text,joined)
                self.assertNotIn("Recorded moments",joined)
            self.assertEqual(page.locator("#bjWeeklyReader .bj-jb-paper").count(),2)
            traverse()
            self.assertEqual(page.evaluate("saves"),0)
            page.evaluate("LifeRPGBulletJournalBook.changeWeek('2020-12-14');LifeRPGBulletJournalBook.changeWeek('2020-12-21')")
            page.wait_for_function("document.querySelector('#bjWeekPageNumber').textContent.startsWith('Pages 1')")
            page.locator('#bjWeeklyReader [data-bj-j2-habit="h0"]').first.click()
            self.assertEqual(page.evaluate("edits.length"),1)
            page.locator('#bjWeeklyReader [data-bj-action="week-reflection"]').first.click()
            page.locator("#bjWeekDraft").fill("Updated weekly memory")
            page.evaluate("failSave=true")
            page.locator("#bjWeekSave").click()
            self.assertEqual(page.locator("#bjWeekDraft").input_value(),"Updated weekly memory")
            self.assertIn("Marker000",page.evaluate("fixture.journal.periodReflectionsV1.weekly['2020-12-21'].text"))
            page.evaluate("failSave=false")
            page.locator("#bjWeekCancel").click()
            page.set_viewport_size({"width":390,"height":750})
            page.wait_for_function("document.querySelector('#bjWeeklyReader').classList.contains('bj-jb-single')")
            self.assertEqual(page.locator("#bjWeeklyReader .bj-jb-paper").count(),1)
            traverse()
            self.assertEqual(faults,[])
            browser.close()

if __name__ == "__main__":
    unittest.main()
