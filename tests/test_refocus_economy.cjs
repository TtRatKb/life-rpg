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
