"""P4b: real graph, Skills, save codec and wallet; synthetic save, mocked cloud."""
import test_series_library as base

class MasteryBrowser(base.SeriesLibraryTests):
    def load_mastery(self):
        for file in ("economy.js","talent-v2.js","talent-tree-v2-graph.js","skillpoint-exchange.js"):
            self.page.add_script_tag(url="/"+file)
        self.page.wait_for_function("window.LifeRPGTalentTreeGraph && window.LifeRPGPointExchange")

    def test_mastery_buy_reload_and_conflict(self):
        p=self.page
        p.evaluate("""() => {
            const s=LifeRPGApp.getState();
            s.skills.realmBonusPoints.Hobbies=20;
            s.skills.realmBonusPoints.Work=10;
            s.characterMilestonesV1={schemaVersion:1,earnedLevels:[5,10],assignments:[{milestoneLevel:5,realm:'Hobbies',at:'2026-12-27T00:00:00Z'}]};
            s.talentTreeExpansion={schemaVersion:7,unlocks:{Hobbies:{'coloring-studio':1,'color-card-bakugo-hero-classic':1700000000000}},dreamThreads:{Hobbies:1},migrations:{}};
            s.flags={...(s.flags||{}),fixturePreserved:true};
        }""")
        self.load_mastery()
        p.evaluate("LifeRPGApp.showView('skills');LifeRPGTalentTreeGraph.refresh();LifeRPGTalentTreeGraph.focusRealm('Hobbies')")
        button=p.locator('[data-talent-v3-mastery="Hobbies|1"]')
        self.assertIn("2 points",button.inner_text())
        self.assertIn("+0% now → +5% next",p.locator('[aria-label="Joy Mastery"]').inner_text())
        before=p.evaluate("""() => ({points:LifeRPGSkills.getRealmPoints('Hobbies'),coins:LifeRPGApp.getState().coins,xp:LifeRPGApp.getState().characterXP,journey:LifeRPGApp.getState().characterMilestonesV1})""")
        button.click()
        p.wait_for_function("LifeRPGTalentTreeGraph.getMasteryRank('Hobbies')===1")
        self.assertFalse(p.evaluate("LifeRPGTalentTreeGraph.purchaseMastery('Hobbies',1)"))
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.purchaseMastery('Hobbies',2)"))
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Hobbies').available"),before['points']['available']-4)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().coins"),before['coins'])
        self.assertEqual(p.evaluate("LifeRPGApp.getState().characterXP"),before['xp'])
        self.assertFalse(p.evaluate("""() => {
            const save=LifeRPGApp.saveState;
            LifeRPGApp.saveState=()=>false;
            try{return LifeRPGTalentTreeGraph.purchaseMastery('Hobbies',3)}
            finally{LifeRPGApp.saveState=save}
        }"""))
        self.assertEqual(p.evaluate("LifeRPGTalentTreeGraph.getMasteryRank('Hobbies')"),2)
        self.assertFalse(p.evaluate("""() => {
            const old=window.LifeRPGCloudStatus;
            window.LifeRPGCloudStatus={snapshot:()=>({uid:'fixture',ready:false,settled:true})};
            try{return LifeRPGTalentTreeGraph.purchaseMastery('Hobbies',3)}
            finally{window.LifeRPGCloudStatus=old}
        }"""))
        self.assertTrue(p.evaluate("LifeRPGPointExchange.exchange('Work','Hobbies',{confirmed:true})"))
        expected=p.evaluate("LifeRPGSkills.getRealmPoints('Hobbies').available")
        self.assertEqual(expected,before['points']['available']-3)
        p.evaluate("LifeRPGApp.saveState({suppressCloud:true})")
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGSkills && window.saveSafetyTest")
        self.load_mastery()
        self.assertEqual(p.evaluate("LifeRPGTalentTreeGraph.getMasteryRank('Hobbies')"),2)
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Hobbies').available"),expected)
        self.assertEqual(p.evaluate("LifeRPGApp.getState().characterMilestonesV1"),before['journey'])
        self.assertTrue(p.evaluate("LifeRPGApp.getState().flags.fixturePreserved"))
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.isContentUnlocked('Hobbies','color-card-bakugo-hero-classic')"))
        self.assertFalse(p.evaluate("LifeRPGTalentTreeGraph.purchaseContent('Hobbies','color-card-bakugo-hero-classic')"))
        self.assertEqual(p.evaluate("LifeRPGTalentTreeGraph.getDreamThreadRank('Hobbies')"),1)
        self.assertFalse(p.evaluate("LifeRPGTalentTreeGraph.purchaseMastery('Hobbies',2)"))
        self.assertTrue(p.evaluate("""() => {
            const s=JSON.parse(JSON.stringify(LifeRPGApp.getState()));
            return LifeRPGApp.replaceState(s,{suppressCloud:true,source:'mastery-cloud-fixture'});
        }"""))
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Hobbies').available"),expected)
        self.assertEqual(p.evaluate("LifeRPGTalentTreeGraph.getMasteryRank('Hobbies')"),2)
        result=p.evaluate("""() => {
            const a=LifeRPGApp, spec={source:'habit',realm:'Hobbies',sourceId:'mastery-fixture',coins:100,xp:0,realmXP:0};
            const before=a.getState().coins,preview=a.previewActivityReward(spec),paid=a.awardActivity(spec);
            a.awardActivity(spec);
            const event=a.getState().rewardLedger.events.find(e=>e.id===paid.eventId);
            return {preview:preview.coins,paid:paid.coins,delta:a.getState().coins-before,bonus:event.metadata.masteryCoinsV1,xp:paid.xp};
        }""")
        self.assertEqual(result,{"preview":324,"paid":324,"delta":324,"bonus":24,"xp":0})
