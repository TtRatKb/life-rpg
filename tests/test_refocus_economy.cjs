"use strict";
const assert=require("node:assert/strict"),fs=require("fs"),vm=require("vm"),path=require("path");
const eco=require("../economy.js"), root=path.resolve(__dirname,".."), read=f=>fs.readFileSync(path.join(root,f),"utf8");
const at="2026-12-27T12:00:00Z";
const fresh=()=>({rewardLedger:{events:[]}});
function add(s,spec,time=at){
 const r=eco.apply(s,spec,time);s.rewardLedger.events.push({...r,at:time});return r;
}
const reading=p=>({source:"library",xp:30,coins:15,storyEnergyBase:3,metadata:{pages:p}});
const single=add(fresh(),reading(500));assert.equal(single.coins,504);assert.equal(single.xp,134);assert.equal(single.metadata.skillXP,44.72);
const split=fresh();let coins=0,xp=0,skill=0;
for(let i=0;i<5;i++){const r=add(split,reading(100));coins+=r.coins;xp+=r.xp;skill+=r.metadata.skillXP;}
assert.equal(coins,single.coins);assert.equal(xp,single.xp);assert.equal(Math.round(skill*100),4472);
assert(add(split,reading(10000)).coins>0);
assert.equal(add(split,reading(100),"2026-12-28T12:00:00Z").coins,150);
assert.equal(add(split,{source:"game",xp:15,coins:0,metadata:{amount:60,trackingMode:"minutes"}}).coins,30);
assert.equal(add(split,{source:"time",xp:0,coins:0,metadata:{minutes:60,categoryId:"recovery",economyFallback:true}}).coins,30);
assert.equal(add(split,{source:"habit",coins:10}).coins,30);
assert.equal(add(split,{source:"daily-pick-bonus",coins:9,progressionRelevant:false}).coins,9);
assert.equal(add(split,{source:"talent-v2-cache",coins:25}).coins,25);
assert.equal(eco.chapterCost(0),0);assert.equal(eco.chapterCost(6),5);assert.equal(eco.chapterCost(20),12);
const old={source:"library",coins:15,metadata:{economyVersion:1}};assert.equal(eco.apply(split,old,at).coins,15);
const music= fresh();assert.deepEqual(Array.from({length:6},()=>add(music,{source:"sound-garden-reflection",coins:4}).metadata.skillXP),[5,3,3,3,1,1]);
console.log("P4a curves: 500 pages, split invariance, no cutoff, independent activities, next day, unchanged one-time rewards.");
// Real Skill projection with synthetic root; no DOM and no local/cloud writes.
const state={skills:{events:[],migrations:{economyPracticeV1:1,activityCoverageDZ50At:1,homeRecoverySkillSplitV1At:1,japaneseSkillSplitV1At:1}},rewardLedger:{events:[]},timeTracking:{entries:[]},completionLog:[]};
const win={LifeRPGApp:{getState:()=>state,saveState:()=>true,getQuestById:()=>null},setTimeout(){}};
vm.runInNewContext(read("skills.js").replace("  init();","  window.audit={deriveEvents,totalsBySkill,skillForRewardEvent};"),{window:win,console});
const event=(id,source,meta,label=source)=>({id,source,realm:"Recovery",at,metadata:meta,label,xp:5,realmXP:5,statXP:3});
state.timeTracking.entries=[{id:"timer",categoryId:"recovery",subcategory:"rest",label:"Recovery Studio · Quiet Rest",minutes:10,endAt:at}];
state.rewardLedger.events=[event("rec","recovery-studio",{sessionId:"quiet-rest",sessionMinutes:10,economyVersion:1,skillViaTime:true})];
assert.equal(win.audit.deriveEvents().length,1);state.rewardLedger.events[0].metadata={sessionId:"quiet-rest",sessionMinutes:10};assert.equal(win.audit.deriveEvents().length,2,"old XP is not removed");
const unknown=event("unknown","external",{economyVersion:1},"XYZ");assert.equal(win.audit.skillForRewardEvent(unknown),null);
state.skills.events=[{id:"reward:song",skillId:"recreation-play",xp:5}];state.skills.archivedPracticeV1={"reward:song":["recreation-play",5,at],"reward:older":["recreation-play",3,at]};
assert.equal(win.audit.totalsBySkill()["recreation-play"],8);state.skills.events=[];assert.equal(win.audit.totalsBySkill()["recreation-play"],8);
console.log("P4a skills: no new Recovery double, legacy unchanged, unmatched free text, archived totals without double counting.");
// Canonical wallet functions, not a second implementation of their logic.
const appSrc=read("app.js");
function extract(name){const start=appSrc.indexOf("  function "+name+"(");assert(start>=0);return appSrc.slice(start,appSrc.indexOf("\n  }",start)+4);}
const wallet={characterXP:20,coins:100,storyEnergy:12,realms:{Hobbies:0},stats:{},rewardLedger:{events:[{id:"old",at,storyEnergy:12,coins:100}]}};
const ctx=vm.createContext({window:{LifeRPGEconomy:eco},state:wallet,REALM_META:{Hobbies:true},STAT_META:{},MAX_REWARD_EVENTS:3000,REWARD_DEDUPE_WINDOW_MS:600000,ensureProgressionState(){},refreshRewardResourceNumbers(){},archiveSkillRows(){},applyHiddenEngineChecks(){},console});
vm.runInContext(appSrc.match(/const STORY_ENERGY_TIERS = \[[\s\S]*?\];/)[0]+"\n"+["floor2","localDateKey","rewardEventDateKey","storyEnergyEarnedOnDate","applyStoryEnergyDiminishing","recentCrossSourceDuplicate","calculateActivityReward","awardActivity","revokeActivityReward"].map(extract).join("\n"),ctx);
const a=ctx.awardActivity({source:"external",sourceId:"unique",at,coins:10,xp:5,storyEnergyBase:1});assert.equal(a.coins,30);assert.equal(wallet.coins,130);
ctx.awardActivity({source:"external",sourceId:"unique",at,coins:10,xp:5});assert.equal(wallet.coins,130);
assert(ctx.revokeActivityReward(a.eventId));assert.equal(wallet.coins,100);
const start=wallet.storyEnergy;for(let i=0;i<20;i++)ctx.awardActivity({source:"sound-garden-reflection",sourceId:"song"+i,at,coins:1,xp:1,storyEnergyBase:.01});
assert(wallet.storyEnergy>start,"fractional payouts accumulate beyond final tier");
assert.equal(wallet.rewardLedger.events[0].coins,100,"historical ledger remains unchanged");
console.log("P4a canonical ledger: no double stable ID, undo, historical value unchanged, tail energy accumulates.");
const stored={skills:{events:[{id:"reward:song",skillId:"recreation-play",xp:5,source:"sound-garden-reflection",metadata:{rewardEventId:"song"},at}]}};
const archiveCtx=vm.createContext({window:{},state:stored,archivingSkillRows:false,console});
vm.runInContext(extract("archiveSkillRows"),archiveCtx);
archiveCtx.archiveSkillRows("reward",[{id:"song"}]);archiveCtx.archiveSkillRows("reward",[{id:"song"}]);
assert.equal(stored.skills.archivedPracticeV1["reward:song"][1],5);
assert.equal(stored.skills.archivedPracticeV1Version,1);
console.log("P4a retention: actual trim hook archives a previously earned receipt exactly once.");
// P4b: mastery is a coin-only, realm-specific marginal supplement.
const skilled=()=>({rewardLedger:{events:[]},talentTreeExpansion:{masteryRanksV1:{Hobbies:1}}});
const withRealm=p=>({...reading(p),realm:"Hobbies"});
const first=add(skilled(),withRealm(500));assert.equal(first.coins,529);assert.equal(first.xp,single.xp);assert.equal(first.metadata.skillXP,single.metadata.skillXP);
const pieces=skilled();let paid=0;
for(let i=0;i<500;i++)paid+=add(pieces,withRealm(1)).coins;
assert.equal(paid,529,"split invariance including fractional Mastery");
assert.equal(add(pieces,{source:"habit",coins:10,realm:"Knowledge"}).coins,30);
assert.equal(add(pieces,{source:"talent-v2-cache",realm:"Hobbies",coins:25}).coins,25);
assert.equal(add(pieces,{source:"habit",realm:"Hobbies",coins:10,skipAddOnRewards:true}).coins,30);
assert.equal(add(pieces,{source:"daily-pick-bonus",realm:"Hobbies",coins:9,progressionRelevant:false}).coins,9);
assert.equal(eco.masteryRate(1),.05);assert.equal(eco.masteryRate(2),.08);
assert(eco.masteryRate(300)>eco.masteryRate(299)&&eco.masteryRate(300)<.2);
assert(eco.masteryRate(3)-eco.masteryRate(2)<eco.masteryRate(2)-eco.masteryRate(1));
const history=skilled();history.rewardLedger.events=[{at,realm:"Hobbies",duplicate:true,metadata:{masteryExactV1:1000,masteryCoinsV1:0}}];
assert.equal(add(history,withRealm(100)).coins,157,"duplicate rows cannot generate carry");
assert.equal(add(history,withRealm(100),"2026-12-28T12:00:00Z").coins,157,"next day no old carry");
const rankChange=skilled();const beforeRank=add(rankChange,withRealm(100));rankChange.talentTreeExpansion.masteryRanksV1.Hobbies=2;
assert.equal(add(rankChange,withRealm(100)).coins,130,"new rank only applies to new reward incl carry");assert.equal(beforeRank.coins,157);
wallet.talentTreeExpansion={masteryRanksV1:{Hobbies:1}};
const rewardSpec={source:"habit",sourceId:"mastery-h",realm:"Hobbies",at,coins:20,xp:5,realmXP:3,storyEnergyBase:.1};
const preview=ctx.calculateActivityReward(rewardSpec);const walletBefore=wallet.coins;
const actual=ctx.awardActivity(rewardSpec);assert.equal(actual.coins,63);assert.equal(actual.coins,preview.coins);
assert.equal(actual.xp,5);assert.equal(actual.realmXP,3);assert.equal(wallet.coins,walletBefore+63);
ctx.awardActivity(rewardSpec);assert.equal(wallet.coins,walletBefore+63);
assert(ctx.revokeActivityReward(actual.eventId));assert.equal(wallet.coins,walletBefore);
console.log("P4b: Mastery marginal split invariance, no XP/point inflation, preview, dedupe, undo, rank change, reset and exclusions.");

// S3: approved additive rates use the original base, no extra Skill XP,
// no re-pricing of old receipts, and split invariance on a 500-page day.
const s3=()=>({rewardLedger:{events:[]},talentTreeExpansion:{masteryRanksV1:{Hobbies:10},rewardSkillsV1:{
 realms:{Hobbies:{fortune:3,ascension:3,"ascension-mastery":5,"story-mastery":5}},
 global:{wishkeeper:["Work","Home","Health"],serendipity:["Work","Home","Health"]},
 synergies:{"work-hard-play-cozy":true,"creative-bloom":true,"a-life-well-lived":true},
 serendipitySeed:"test"
}}});
const complete=s3(),whole=add(complete,withRealm(500));
assert.equal(whole.coins,504+Math.floor(504*eco.masteryRate(10))+Math.floor(504*(.15+.10+.08+.05)));
assert.equal(whole.xp,134+Math.floor(134*.15));
assert.equal(whole.realmXP,134+Math.floor(134*(.15+eco.ascensionRate(5))));
assert.equal(whole.metadata.skillXP,single.metadata.skillXP);
const spl=s3(),tot={coins:0,xp:0,realmXP:0,story:0,units:0};
for(let i=0;i<500;i++){const r=add(spl,withRealm(1));tot.coins+=r.coins;tot.xp+=r.xp;tot.realmXP+=r.realmXP;tot.story+=r.storyEnergyBase;tot.units+=r.metadata.s3SerendipityUnits||0;}
assert.equal(tot.coins,whole.coins);assert.equal(tot.xp,whole.xp);assert.equal(tot.realmXP,whole.realmXP);
assert(Math.abs(tot.story-whole.storyEnergyBase)<.001);assert.equal(tot.units,whole.metadata.s3SerendipityUnits);
assert.equal(add(s3(),{source:"talent-v2-cache",realm:"Hobbies",coins:25}).coins,25);
assert.equal(add(s3(),{source:"habit",realm:"Hobbies",coins:10,skipAddOnRewards:true}).coins,30);
assert(Math.abs(eco.synergyRates(complete,{source:"drawing-studio",realm:"Hobbies"}).coins-.15)<1e-9);
assert.equal(eco.wishCost(2999,15),2550);assert.equal(eco.wishCost(1,15),1);assert.equal(eco.wishCost(0,15),0);assert.equal(eco.wishCost(100,-15),100);
// Canonical reward settlement: permanent claim ordinal survives undo/reload.
wallet.talentTreeExpansion={rewardSkillsV1:{global:{serendipity:["Work","Home","Health"]},serendipitySeed:"s3-test"}};
const dropSpec={source:"external",sourceId:"drop-source",realm:"Hobbies",at,coins:200,xp:10};
const drop=ctx.awardActivity(dropSpec);
assert.equal(drop.serendipityDrops,1);assert.equal(eco.dropProgress(wallet).claimed,1);
const persisted=JSON.stringify(wallet.talentTreeExpansion);
ctx.awardActivity(dropSpec);assert.equal(JSON.stringify(wallet.talentTreeExpansion),persisted);
assert(ctx.revokeActivityReward(drop.eventId));assert.equal(eco.dropProgress(wallet).units,0);assert.equal(eco.dropProgress(wallet).claimed,1);
const replay=ctx.awardActivity({...dropSpec,sourceId:"drop-reearned"});assert.equal(replay.serendipityDrops,undefined);
const next=ctx.awardActivity({...dropSpec,sourceId:"drop-new"});assert.equal(next.serendipityDrops,1);
const beforeDrop=eco.dropProgress(wallet);const saved=JSON.parse(JSON.stringify(wallet));
assert.equal(eco.dropProgress(saved).claimed,beforeDrop.claimed);
const count={coins:0,story:0,gift:0};
for(let i=1;i<=20000;i++){const d=eco.rollDrop("fixed",i,["giftA","giftB"]);count[d.kind]++;assert.deepEqual(d,eco.rollDrop("fixed",i,["giftA","giftB"]));}
assert(Math.abs(count.coins/20000-.6)<.04);assert(Math.abs(count.story/20000-.25)<.04);assert(Math.abs(count.gift/20000-.15)<.04);
console.log("S3: additive rates, split invariance, no old receipt repricing, deterministic surprise distribution, undo/reload and long-run chance simulation.");

// Real Shop price transaction functions. Fixture uses synthetic wallet and DOM.
const shopRoot={coins:10000,shop:{schemaVersion:3,seededNotionV306:true,items:[{id:"wish",name:"Test wish",coinCost:2000,realPriceCents:2000,status:"wishlist"}],transactions:[],currentWishId:"wish"},talentTreeExpansion:{rewardSkillsV1:{global:{wishkeeper:["Work","Home","Health"]}}}};
let saveFails=false;
const fields=Object.fromEntries(["shopPriceTitle","shopPriceOriginal","shopPriceCurrent","shopPriceActual","shopPriceError","shopPriceSubmit","shopPriceBalance","shopPriceDialog"].map(id=>[id,{value:"",showModal(){},close(){}}]));
const shopWindow={LifeRPGApp:{getState:()=>shopRoot,saveState:()=>!saveFails},LifeRPGEconomy:eco,confirm:()=>true,dispatchEvent(){}};
vm.runInNewContext(read("shop.js").replace("  init();","  window.shopTest={openPriceReview,confirmPriceAction,refund};"),{window:shopWindow,document:{getElementById:id=>fields[id]||null},CustomEvent:class{},console});
const st=shopWindow.shopTest,confirmPrice=()=>st.confirmPriceAction({preventDefault(){}});
st.openPriceReview("wish","redeem");confirmPrice();
assert.equal(shopRoot.coins,8300);assert.equal(shopRoot.shop.items[0].redemptionCoins,1700);assert.equal(shopRoot.shop.items[0].realPriceCents,2000);
assert.equal(shopRoot.shop.items[0].redemptionDiscountV1,15);
shopRoot.talentTreeExpansion.rewardSkillsV1.global.wishkeeper=[];
st.openPriceReview("wish","purchase");fields.shopPriceActual.value="25,00";confirmPrice();
assert.equal(shopRoot.coins,7875);assert.equal(shopRoot.shop.items[0].purchaseCoins,2125);assert.equal(shopRoot.shop.items[0].purchasePriceCents,2500);
shopRoot.shop.items[0].status="wishlist";shopRoot.talentTreeExpansion.rewardSkillsV1.global.wishkeeper=["Work"];
st.openPriceReview("wish","redeem");saveFails=true;confirmPrice();saveFails=false;
assert.equal(shopRoot.coins,7875);assert.equal(shopRoot.shop.items[0].status,"wishlist");
confirmPrice();assert.equal(shopRoot.coins,5500);
saveFails=true;st.refund("wish");saveFails=false;assert.equal(shopRoot.coins,5500);assert.equal(shopRoot.shop.items[0].status,"redeemed");
st.refund("wish");assert.equal(shopRoot.coins,7875);
st.refund("wish");assert.equal(shopRoot.coins,7875);
console.log("S3: genuine Shop discount, frozen redemption rate, actual price reconciliation, rollback and exact refund.");
const originalPractice=win.audit.skillForRewardEvent({source:"knowledge-workshop-time",realm:"Knowledge",xp:5});
const boostedPractice=win.audit.skillForRewardEvent({source:"knowledge-workshop-time",realm:"Knowledge",xp:6,metadata:{s3BonusV1:{xp:{exact:1,paid:1}}}});
assert.equal(boostedPractice.xp,originalPractice.xp);
const oldDungeon=win.audit.skillForRewardEvent({source:"kotoba-dungeon",realm:"Japanese",xp:5,realmXP:6,at});
const newDungeon=win.audit.skillForRewardEvent({source:"kotoba-dungeon",realm:"Japanese",xp:6,realmXP:7,at,metadata:{s3BonusV1:{xp:{exact:1,paid:1},realmXP:{exact:1,paid:1}}}});
assert.equal(newDungeon.xp,oldDungeon.xp);
shopRoot.shop.items.push({id:"manual",name:"Manual wish without a linked price",coinCost:1000,realPriceCents:null,status:"wishlist"});
st.openPriceReview("manual","redeem");
assert.equal(fields.shopPriceActual.value,"10,00");
const manualBefore=shopRoot.coins;confirmPrice();
assert.equal(shopRoot.coins,manualBefore-950,"the original price is not discounted twice");
