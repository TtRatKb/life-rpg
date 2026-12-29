"""P4b: real graph, Skills, save codec and wallet; synthetic save, mocked cloud."""
import test_series_library as base
import os
from pathlib import Path

class MasteryBrowser(base.SeriesLibraryTests):
    def load_mastery(self):
        for file in ("economy.js","talent-v2.js","journal-cosmetics.js","world-outings.js","talent-tree-v2-graph.js","skillpoint-exchange.js"):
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
        p.locator('[data-s1-select="Hobbies|mastery"]').click()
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

    def test_s1_connected_nodes_and_detail(self):
        p=self.page
        p.evaluate("LifeRPGApp.getState().skills.realmBonusPoints.Work=30")
        self.load_mastery()
        p.add_style_tag(url="/talent-tree-v2-graph.css")
        p.evaluate("LifeRPGTalentTreeGraph.focusRealm('Work')")
        tree=p.locator("#talentV2WorkTree")
        core=tree.locator('[data-s1-select="Work|resonance"]')
        core.wait_for(state="visible")
        self.assertGreater(tree.locator(".s1-edges path").count(),4)
        self.assertIn("Locked",tree.locator('[data-s1-select="Work|momentum"]').get_attribute("aria-label"))
        core.click()
        self.assertIn("10% chance",tree.locator("[data-s1-detail]").inner_text())
        tree.locator('[data-talent-v3-core="Work|resonance"]').click()
        p.wait_for_function("LifeRPGTalentV2.getRank('Work','resonance')===1")
        momentum=tree.locator('[data-s1-select="Work|momentum"]')
        p.wait_for_function("document.querySelector('[data-s1-select=\"Work|momentum\"]').getAttribute('aria-label').includes('Ready')")
        tree.locator("[data-ux5-close]").click()
        momentum.click()
        self.assertIn("25% Realm XP",tree.locator("[data-s1-detail]").inner_text())
        p.evaluate("LifeRPGTalentTreeGraph.focusContent('Work','work-debrief')")
        p.wait_for_function("document.querySelector('[data-s1-select=\"Work|work-debrief\"]').getAttribute('aria-pressed')==='true'")
        self.assertTrue(tree.locator('[data-talent-v3-content="Work|work-debrief"]').is_visible())
        # Mobile layout must use actual production shell/Skills styles, not the markup-only fixture.
        tree.locator("[data-ux5-close]").click()
        for sheet in ("styles.css","ui-chrome.css","skills.css","talent-v2.css","skillpoint-exchange.css","qol-dz50c.css"):
            p.add_style_tag(url="/"+sheet)
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating .bottom-nav{visibility:visible!important}")
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(tree.locator(".s1-scroll").evaluate("(e)=>e.scrollWidth<=e.clientWidth+2"))
        self.assertTrue(tree.locator(".ux5-list-title").first.is_visible())


    def test_s2_path_focus_and_synergy_preview(self):
        p=self.page
        p.evaluate("LifeRPGApp.getState().skills.realmBonusPoints.Work=30;LifeRPGApp.getState().skills.realmBonusPoints.Hobbies=30")
        self.load_mastery()
        p.add_style_tag(url="/talent-tree-v2-graph.css")
        p.evaluate("LifeRPGTalentTreeGraph.focusRealm('Work')")
        tree=p.locator("#talentV2WorkTree")
        path=tree.locator('[data-s2-path="Work|1"]')
        path.click()
        self.assertEqual(path.get_attribute("aria-pressed"),"true")
        self.assertIn("After Hours",tree.locator("[data-s1-detail]").inner_text())
        self.assertGreater(tree.locator(".s2-muted").count(),0)
        before=p.evaluate("LifeRPGSkills.getRealmPoints('Work').available")
        tree.locator("[data-ux5-close]").click()
        synergy=tree.locator('[data-s2-path="Work|synergy"]')
        synergy.click()
        node=tree.locator('[data-s1-select="Work|synergy-work-hard-play-cozy"]')
        node.click()
        self.assertIn("Hidden synergy",tree.locator("[data-s1-detail]").inner_text())
        self.assertIn("2 SP total",tree.locator("[data-s1-detail]").inner_text())
        self.assertTrue(tree.locator("[data-s3-synergy]").is_disabled())
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Work').available"),before)
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.purchaseContent('Work','work-debrief')"))
        p.wait_for_function("""document.querySelector('[data-s1-select="Work|synergy-work-hard-play-cozy"]').getAttribute('aria-label').includes('Work Hard, Play Cozy')""")
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.purchaseContent('Hobbies','coloring-studio')"))
        p.wait_for_function("""document.querySelector('[data-s1-select="Work|synergy-work-hard-play-cozy"]').getAttribute('aria-label').includes('Eligible')""")
        self.assertIn("Requirements and points met",tree.locator("[data-s1-detail]").inner_text())
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Work').available"),before-1)
        tree.locator('[data-s3-synergy="work-hard-play-cozy"]').click()
        p.wait_for_function("LifeRPGTalentTreeGraph.synergyStatus('work-hard-play-cozy').owned")
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Work').available"),before-2)
        self.assertFalse(p.evaluate("LifeRPGTalentTreeGraph.purchaseSynergy('work-hard-play-cozy')"))
        p.evaluate("LifeRPGTalentTreeGraph.focusContent('Work','work-debrief')")
        p.wait_for_function("""document.querySelector('[data-s1-select="Work|work-debrief"]').getAttribute('aria-pressed')==='true'""")
        self.assertEqual(tree.locator('[data-s2-path="Work|all"]').get_attribute("aria-pressed"),"true")


    def test_ux5_radial_all_realms(self):
        p=self.page
        p.set_viewport_size({"width":1366,"height":768})
        p.evaluate("""() => {for(const r of window.LifeRPGTalentV2?.realms||['Work','Knowledge','Japanese','Health','Recovery','Home','Hobbies'])LifeRPGApp.getState().skills.realmBonusPoints[r]=30;}""")
        # Actual app DOM and production styles; no authenticated or real save.
        for sheet in ("styles.css","ui-chrome.css","skills.css","talent-v2.css","talent-tree-v2-graph.css","skillpoint-exchange.css","qol-dz50c.css","refocus-navigation.css"):
            p.add_style_tag(url="/"+sheet)
        p.add_style_tag(content="#mobileCloudGate{display:none!important}.life-rpg-hydrating .bottom-nav{visibility:visible!important}")
        self.load_mastery()
        p.add_script_tag(url="/refocus-navigation.js")
        p.evaluate("LifeRPGTalentV2.purchase('Work','resonance');LifeRPGTalentV2.purchase('Work','momentum');LifeRPGTalentTreeGraph.purchaseContent('Work','work-debrief');LifeRPGTalentTreeGraph.purchaseContent('Hobbies','coloring-studio');LifeRPGTalentTreeGraph.purchaseContent('Hobbies','color-card-bakugo-hero-classic')")
        p.evaluate("LifeRPGTalentTreeGraph.focusRealm('Work')")
        p.locator("#talentV2WorkTree .s1-node").first.wait_for(state="visible")
        p.wait_for_timeout(1700)
        qa=os.environ.get("UX5_QA_DIR")
        if qa:Path(qa).mkdir(parents=True,exist_ok=True)
        for width,height in [(1366,768),(1440,900),(1920,1080)]:
            p.set_viewport_size({"width":width,"height":height})
            for realm in ["Work","Knowledge","Japanese","Health","Recovery","Home","Hobbies"]:
                p.locator(f'[data-skill-tree-tab="{realm}"]').click()
                tree=p.locator(f"#talentV2{realm}Tree")
                graph=tree.locator(".ux5-radial")
                p.evaluate("document.getElementById('skillsTalentHub').scrollIntoView({block:'start',behavior:'instant'})")
                p.wait_for_timeout(120)
                self.assertEqual(tree.locator(".s1-node").count(),p.evaluate("r=>LifeRPGTalentTreeGraph.graphNodes(r).length",realm),realm)
                self.assertTrue(graph.locator(".s1-edges").is_visible(),f"{realm} radial @ {width}")
                actual=graph.evaluate("""e=>{const b=e.getBoundingClientRect(),nodes=[...e.querySelectorAll('.s1-node')].map(n=>n.getBoundingClientRect());return {top:b.top,bottom:b.bottom,width:b.width,scroll:e.scrollWidth-e.clientWidth,overlap:nodes.some((a,i)=>nodes.slice(i+1).some(b=>Math.hypot((a.left+a.right-b.left-b.right)/2,(a.top+a.bottom-b.top-b.bottom)/2)<Math.min(a.width,b.width)-.5)),clipped:nodes.some(n=>n.left<b.left-1||n.right>b.right+1||n.top<b.top-1||n.bottom>b.bottom+1)}}""")
                self.assertLessEqual(actual["scroll"],2,actual)
                self.assertFalse(actual["overlap"],actual)
                self.assertFalse(actual["clipped"],actual)
                self.assertGreaterEqual(actual["top"],0,actual)
                self.assertLessEqual(actual["bottom"],height+2,actual)
                edges=graph.locator(".s1-edges path").count()
                self.assertEqual(edges,p.evaluate("r=>LifeRPGTalentTreeGraph.graphNodes(r).reduce((a,n)=>a+Math.max(1,n.parents.length),0)",realm))
                if qa and realm in ("Work","Hobbies"):p.screenshot(path=str(Path(qa)/f"ux5-{realm.lower()}-{width}.png"))
        p.set_viewport_size({"width":1366,"height":768})
        p.locator('[data-skill-tree-tab="Work"]').click()
        tree=p.locator("#talentV2WorkTree")
        core=tree.locator('[data-s1-select="Work|resonance"]')
        self.assertEqual(tree.locator("[data-s1-detail]").count(),0)
        core.focus()
        self.assertTrue(core.locator("..").locator("..").locator(".ux5-tip").is_visible())
        before=p.evaluate("JSON.stringify(LifeRPGApp.getState())")
        core.press("Enter")
        self.assertTrue(tree.locator("[data-s1-detail]").is_visible())
        self.assertEqual(p.evaluate("JSON.stringify(LifeRPGApp.getState())"),before)
        self.assertTrue(tree.locator("[data-s1-detail]").evaluate("e=>{const b=e.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight+1}"))
        if qa:p.screenshot(path=str(Path(qa)/"ux5-details.png"))
        p.keyboard.press("Escape")
        self.assertEqual(tree.locator("[data-s1-detail]").count(),0)
        self.assertTrue(core.evaluate("e=>e===document.activeElement"))
        # High zoom CSS viewport and phone: same nodes, compact one-axis list.
        for width,height in [(1366,768),(1138,640),(390,844)]:
            p.set_viewport_size({"width":width,"height":height})
            p.evaluate("w=>{if(w===1366)document.documentElement.dataset.uiScale='120';else delete document.documentElement.dataset.uiScale}",width)
            p.locator('[data-skill-tree-tab="Hobbies"]').click()
            tree=p.locator("#talentV2HobbiesTree")
            self.assertFalse(tree.locator(".s1-edges").is_visible())
            self.assertEqual(tree.locator(".s1-node").count(),66)
            self.assertTrue(tree.locator(".ux5-list-title").first.is_visible())
            self.assertTrue(tree.locator(".s1-scroll").evaluate("e=>e.scrollWidth<=e.clientWidth+2"))
            p.evaluate("document.getElementById('skillsTalentHub').scrollIntoView({block:'start',behavior:'instant'})")
            if qa:p.screenshot(path=str(Path(qa)/f"ux5-list-{width}.png"))
            card=tree.locator('[data-s1-select="Hobbies|coloring-studio"]')
            card.click()
            self.assertTrue(tree.locator("[data-s1-detail]").is_visible())
            self.assertTrue(tree.locator("[data-s1-detail]").evaluate("e=>{const b=e.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight+1}"))
            if qa and width==390:p.screenshot(path=str(Path(qa)/"ux5-mobile-details.png"))
            tree.locator("[data-ux5-close]").click()

    def test_s3_rank_purchase_and_reload(self):
        p=self.page
        p.evaluate("LifeRPGApp.getState().skills.realmBonusPoints.Work=40")
        self.load_mastery()
        p.add_style_tag(url="/talent-tree-v2-graph.css")
        p.evaluate("LifeRPGTalentTreeGraph.focusRealm('Work')")
        tree=p.locator("#talentV2WorkTree")
        tree.locator('[data-s1-select="Work|fortune"]').click()
        tree.locator('[data-s3-rank="Work|fortune|1"]').click()
        p.wait_for_function("LifeRPGEconomy.localRank(LifeRPGApp.getState(),'Work','fortune')===1")
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.purchaseRewardSkill('Work','wishkeeper',1)"))
        expected=p.evaluate("LifeRPGSkills.getRealmPoints('Work').available")
        result=p.evaluate("""() => {
            const a=LifeRPGApp,s={source:'external',sourceId:'s3-fixture',realm:'Work',coins:100,xp:100,realmXP:100};
            const before=a.getState().coins,preview=a.previewActivityReward(s),actual=a.awardActivity(s);
            a.awardActivity(s);return [preview.coins,actual.coins,a.getState().coins-before];
        }""")
        self.assertEqual(result,[324,324,324])
        p.evaluate("LifeRPGApp.saveState({suppressCloud:true})")
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGSkills && window.saveSafetyTest")
        self.load_mastery()
        self.assertEqual(p.evaluate("LifeRPGEconomy.localRank(LifeRPGApp.getState(),'Work','fortune')"),1)
        self.assertEqual(p.evaluate("LifeRPGEconomy.wishRate(LifeRPGApp.getState())"),5)
        self.assertGreaterEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Work').available"),expected)

    def test_s4a_cosmetics_purchase_mix_and_reload(self):
        p=self.page
        def load_journal():
            for file in ("journal.js","journal-page-design.js","bullet-journal-book.js","bullet-journal-atelier.js"):
                p.add_script_tag(url="/"+file)
            for file in ("journal-page-design.css","bullet-journal-book.css","bullet-journal-atelier.css"):
                p.add_style_tag(url="/"+file)
        p.evaluate("Object.assign(LifeRPGApp.getState().skills.realmBonusPoints,{Health:10,Japanese:10,Knowledge:10})")
        self.load_mastery()
        load_journal()
        p.add_style_tag(url="/talent-tree-v2-graph.css")
        p.evaluate("LifeRPGTalentTreeGraph.focusRealm('Health')")
        tree=p.locator("#talentV2HealthTree")
        tree.locator('[data-s1-select="Health|journal-cosmetics-coquette"]').click()
        self.assertEqual(tree.locator(".s4-pack-art img").count(),9)
        p.wait_for_function("Array.from(document.querySelectorAll('.s4-pack-art img')).every(img=>img.complete && img.naturalWidth>0)")
        before=p.evaluate("LifeRPGSkills.getRealmPoints('Health').available")
        tree.locator('[data-talent-v3-content="Health|journal-cosmetics-coquette"]').click()
        p.wait_for_function("LifeRPGJournalCosmetics.owns('coquette')")
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Health').available"),before-2)
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.purchaseContent('Japanese','journal-cosmetics-sakura')"))
        self.assertTrue(p.evaluate("LifeRPGTalentTreeGraph.purchaseContent('Knowledge','journal-cosmetics-cozy-reading')"))
        self.assertTrue(p.evaluate("LifeRPGJournalDesign.openCollection('coquette')"))
        p.locator('[data-j1="collection-theme"][data-preset="coquette"]').click()
        p.locator('[data-j1="collection-background"]').select_option("sakura")
        p.locator('[data-j1="collection-layout"]').select_option("cozy-reading")
        spread=p.locator("#bjBookDailySpread")
        self.assertEqual(spread.get_attribute("data-bj-j1"),"s4-coquette")
        self.assertEqual(spread.get_attribute("data-s4-background"),"true")
        p.locator('[data-j1="decorate"]').click()
        self.assertEqual(p.locator('[data-bj-atelier-asset^="s4-coquette-"]').count(),9)
        self.assertEqual(p.locator('[data-bj-atelier-asset^="s4-botanical-"]').count(),0)
        p.locator('[data-bj-atelier-asset="s4-sakura-sticker-1"]').click()
        p.locator('[data-bj-atelier-asset="s4-cozy-reading-banner-1"]').click()
        self.assertEqual(p.locator('#bjAtelierStageLeft .bj-atelier-item').count(),2)
        p.wait_for_function("Array.from(document.querySelectorAll('#bjAtelierStageLeft .bj-atelier-sticker img')).every(img=>img.complete && img.naturalWidth>0)")
        self.assertFalse(p.evaluate("LifeRPGJournalAtelier.isPreview()"))
        date=p.evaluate("LifeRPGBulletJournalBook.getDate()")
        p.evaluate("LifeRPGApp.saveState({suppressCloud:true})")
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGSkills && window.saveSafetyTest")
        self.load_mastery()
        load_journal()
        self.assertTrue(p.evaluate("LifeRPGBulletJournalBook.open()"))
        self.assertEqual(p.evaluate("(date)=>LifeRPGJournalDesign.get(date).theme.preset",date),"s4-coquette")
        self.assertEqual(p.evaluate("(date)=>LifeRPGJournalDesign.get(date).theme.background",date),"sakura")
        self.assertEqual(p.evaluate("(date)=>LifeRPGJournalDesign.get(date).layout.left[0].id",date),"book")
        self.assertEqual(p.evaluate("LifeRPGJournalAtelier.getPlacements().map(p=>p.assetKey)"),["s4-sakura-sticker-1","s4-cozy-reading-banner-1"])
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Health').available"),before-2)

    def test_s4b_outings_purchase_visit_resume_replay(self):
        p=self.page
        p.evaluate("Object.assign(LifeRPGApp.getState().skills.realmBonusPoints,{Knowledge:20,Japanese:20,Hobbies:20})")
        self.load_mastery()
        p.add_style_tag(url="/world-outings.css")
        p.add_style_tag(url="/talent-tree-v2-graph.css")
        p.evaluate("LifeRPGApp.showView('world')")
        button=p.locator('[data-outing-world="bookshop-museum"]')
        self.assertIn("View unlock",button.inner_text())
        self.assertFalse(p.evaluate("LifeRPGWorldOutings.open('bookshop-museum')"))
        button.click()
        tree=p.locator("#talentV2KnowledgeTree")
        tree.locator('[data-s1-select="Knowledge|world-outing-bookshop-museum"]').wait_for(state="visible")
        self.assertIn("Notes in the Margins",tree.locator(".s4b-preview").inner_text())
        before=p.evaluate("LifeRPGSkills.getRealmPoints('Knowledge').available")
        tree.locator('[data-talent-v3-content="Knowledge|world-outing-bookshop-museum"]').click()
        p.wait_for_function("LifeRPGWorldOutings.owned('bookshop-museum')")
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Knowledge').available"),before-3)
        protected=p.evaluate("""() => {const s=LifeRPGApp.getState();return JSON.stringify([s.coins,s.characterXP,s.storyEnergy,s.rewardLedger,s.story,s.locations,s.flags,s.journal,s.livingWorldV3])}""")
        tree.locator('[data-talent-v3-open="Knowledge|world-outing-bookshop-museum"]').click()
        d=p.locator("#worldOutingsDialog")
        d.locator('[data-outing-route="margins"]').click()
        d.locator('[data-outing-choice="1"]').click()
        self.assertIn("recipe",d.locator(".s4b-scene").inner_text().lower())
        self.assertIn("Stop 2 of 3",d.inner_text())
        d.locator('[data-outing-action="close"]').click()
        p.evaluate("LifeRPGApp.saveState({suppressCloud:true})")
        p.reload(wait_until="domcontentloaded")
        p.wait_for_function("window.LifeRPGSkills && window.saveSafetyTest")
        self.load_mastery()
        p.add_style_tag(url="/world-outings.css")
        p.evaluate("LifeRPGApp.showView('world')")
        p.locator('[data-outing-world="bookshop-museum"]').click()
        self.assertIn("Resume",d.locator('[data-outing-route="margins"]').inner_text())
        d.locator('[data-outing-route="margins"]').click()
        self.assertIn("Stop 2 of 3",d.inner_text())
        p.evaluate("() => {window.s4bSave=LifeRPGApp.saveState;LifeRPGApp.saveState=()=>false;}")
        d.locator('[data-outing-choice="0"]').click()
        self.assertIn("Could not save",d.locator(".s4b-status").inner_text())
        self.assertIn("Stop 2 of 3",d.inner_text())
        p.evaluate("() => {LifeRPGApp.saveState=window.s4bSave;}")
        d.locator('[data-outing-choice="0"]').click()
        d.locator('[data-outing-choice="1"]').click()
        self.assertIn("A handwritten recipe",d.locator(".s4b-ticket").inner_text())
        self.assertIn("Comfort",d.locator(".s4b-ticket").inner_text())
        d.locator('[data-outing-action="replay"]').click()
        for i in [0,1,0]:
            d.locator('[data-outing-choice="'+str(i)+'"]').click()
        self.assertIn("A railway bookmark",d.locator(".s4b-ticket").inner_text())
        self.assertIn("Curiosity",d.locator(".s4b-ticket").inner_text())
        d.locator(".s4b-past summary").click()
        self.assertIn("A handwritten recipe",d.locator(".s4b-past").inner_text())
        p.set_viewport_size({"width":390,"height":844})
        self.assertTrue(d.evaluate("(el)=>el.scrollWidth<=el.clientWidth+1"))
        d.locator('[data-outing-action="routes"]').click()
        self.assertIn("View ticket",d.locator('[data-outing-route="margins"]').inner_text())
        self.assertIn("Begin outing",d.locator('[data-outing-route="cabinet"]').inner_text())
        d.locator('[data-outing-action="close"]').click()
        self.assertIn("1 / 2 routes explored",p.locator(".s4b-card").first.inner_text())
        self.assertEqual(p.evaluate("LifeRPGSkills.getRealmPoints('Knowledge').available"),before-3)
        self.assertEqual(p.evaluate("""() => {const s=LifeRPGApp.getState();return JSON.stringify([s.coins,s.characterXP,s.storyEnergy,s.rewardLedger,s.story,s.locations,s.flags,s.journal,s.livingWorldV3])}"""),protected)
