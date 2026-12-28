'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const NOW=Date.parse('2026-12-27T10:00:00+01:00'), DAY='2026-12-27';
class FixedDate extends Date {constructor(...a){super(...(a.length?a:[NOW]));}static now(){return NOW;}}
const state={coins:20,completionLog:[],rewardLedger:{events:[]},bookLibrary:{items:[],logs:[]},gameLibrary:{items:[],logs:[]},sideAdventures:{items:[],logs:[]}};
let catalog=[],series=[],holiday=false,workMinutes=0,awards=0,saves=0;
const quests={getQuestCatalog:()=>catalog,getQuestById:id=>catalog.find(q=>q.id===id),getQuestAvailability:()=>({available:true})};
const app={...quests,getState:()=>state,saveState:()=>{saves++;return true;},awardActivity:spec=>{const e={id:'event-'+(++awards),...spec,at:new FixedDate().toISOString()};state.rewardLedger.events.push(e);state.coins+=Number(spec.coins||0);return {...e,eventId:e.id};},renderAll(){},showToast(){},escapeHtml:String};
const localStorage={getItem(){return null;},removeItem(){}};
const document={getElementById(){return null;},querySelectorAll(){return [];},addEventListener(){}};
const window={LifeRPGApp:app,LifeRPGWeekV2:{isHoliday:()=>holiday},LifeRPGTime:{getTodaySummary:()=>({workMinutes})},LifeRPGSeries:{eligibleItems:()=>series,find:id=>series.find(s=>s.id===id),nextEpisode:item=>item.episode,completion:()=>({done:false})},addEventListener(){},setInterval(){}};
const ctx=vm.createContext({window,document,localStorage,console,Date:FixedDate,Math,JSON,Set,Map,Intl,requestAnimationFrame:()=>{},structuredClone});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','daily.js'),'utf8').replace(/\}\)\(\);\s*$/, 'window.checkInTest={companionPhase,companionPresent,companionForSavedDay,companionForDate,companionById,dialogueVariant,dialogueSpeaker,conversationReaction,conversationQuestion,companionDoneLine,buildPicks,intentExclusion,rememberReroll};})();'),ctx);
const api=window.LifeRPGDaily;
const open={mood:'good',sleep:'great',energy:'lots',stress:'calm',time:'plenty',obligations:'open'};
const low={mood:'rough',sleep:'bad',energy:'fumes',stress:'high',gentle:true,time:'none',obligations:'busy'};
const quest=(id,realm,effort,minutes,roles)=>({id,name:id,realm,planningEffort:effort,planningMinutes:minutes,units:minutes,unitLabel:'minutes',recommendationReady:true,plannerRoles:roles,priority:realm==='Work'?'Must Do':'Optional'});
catalog=[quest('work','Work','high',75,['anchor']),quest('tea','Recovery','low',5,['care','optional']),quest('drawing','Hobbies','low',5,['care','optional'])];
const a=api.previewPicks(low);assert(a.length>0);assert(a.every(p=>p.sourceId!=='work'));assert(a.every(p=>p.suggestedUnits<=12));
assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(api.previewPicks(low))),'deterministic generation');
holiday=true;const rest=api.previewPicks({...low,time:'little'});assert(rest.length>0);assert(rest.every(p=>p.sourceId!=='work'));
catalog=[{...quest('look','Hobbies','low',5,['care','optional']),systemRole:'new-hairstyle'}];
assert.equal(api.previewPicks(open).length,0,'no saved look, no recommendation');
window.LifeRPGSmartQuests={contextForQuest:()=>({label:'Saved look',inspirationId:'look-1'})};
assert(api.previewPicks(open).some(p=>p.sourceId==='look'),'saved look is actionable');
catalog=[];state.bookLibrary.items=[{id:'book',title:'Current book',status:'reading',role:'fun',preferredGoal:'chapter',currentPage:50,totalPages:300}];
let picks=api.previewPicks(open);assert.equal(picks[0].sourceId,'book');assert.equal(picks[0].bookGoal.type,'chapter');
series=[{id:'show',title:'Current show',status:'watching',motivation:'high',episode:{id:'e3',minutes:24},activeCycleId:'c1'}];state.bookLibrary.items=[];
picks=api.previewPicks(open);assert.equal(picks[0].seriesEpisodeId,'e3');assert.equal(picks[0].seriesCycleId,'c1');
series=[];state.gameLibrary.items=[{id:'game',title:'Favorite',status:'playing',motivation:'very_high',trackingMode:'minutes',sessionMinutes:20}];
picks=api.previewPicks(open);assert(picks.some(p=>p.sourceType==='game'));
state.dailyPlanner.days['2026-12-26']={picks:[{sourceType:'game',sourceId:'game'}]};assert(api.previewPicks(open).some(p=>p.sourceId==='game'),'favorite continuity');
state.gameLibrary.items=[];state.sideAdventures.items=[{id:'paper',name:'Paper craft',status:'active',realm:'Hobbies',energy:'low',sessionMinutes:5,nextAction:'Find a paper-doll template',roadmap:[{id:'step1',status:'pending'}],roadmapManaged:true}];
picks=api.previewPicks({...open,time:'little'});const adventure=picks.find(p=>p.sourceId==='paper');assert(adventure);assert.equal(adventure.roadmapStepId,'step1');assert.equal(adventure.adventureGoal.label,'Find a paper-doll template');
state.dailyPlanner.days[DAY]={date:DAY,checkIn:open,picks:[adventure],batchHistory:[],batchIndex:1};
api.render();assert.equal(awards,0);
state.sideAdventures.logs.push({adventureId:'paper',roadmapStepId:'wrong',at:NOW});api.render();assert.equal(awards,0);
state.sideAdventures.logs.push({adventureId:'paper',roadmapStepId:'step1',at:NOW});api.render();assert.equal(awards,1);assert.equal(state.coins,23);
api.render();assert.equal(awards,1);assert.equal(state.rewardLedger.events[0].xp,0);assert.equal(state.rewardLedger.events[0].storyEnergyBase,0);
delete state.dailyPlanner.days[DAY].individualBonuses;api.render();assert.equal(awards,1,'ledger fallback on recovered save');
state.dailyPlanner.days[DAY].batchReward={eventId:'legacy-keep',coins:10};
api.render();assert.equal(awards,1);assert.equal(state.dailyPlanner.days[DAY].batchReward.eventId,'legacy-keep');
// A paid legacy batch is preserved, and an individual bonus is capped independent of set size.
delete state.dailyPlanner.days[DAY].batchReward;
state.dailyPlanner.days[DAY].picks=Array.from({length:4},(_,i)=>({sourceType:'quest',sourceId:'q'+i,slot:'joy',pickedAt:NOW,individualBonus:true,suggestedUnits:1}));
for(let i=0;i<4;i++)state.completionLog.push({questId:'q'+i,units:1,at:NOW});
api.render();assert.equal(awards,3);assert.equal(state.coins,29);
api.render();assert.equal(awards,3);
console.log('P3a Daily Plan: capacity, holiday, current media, exact project step and bonus dedupe.');

// P3c: story-phase gates, schedule and privacy. No private health or relationship bridge may be read.
const ci=window.checkInTest;
state.flags={};
let schedule={locationKey:"sharedApartment",unlocked:true,working:false,talkReachable:true,roomId:"living"};
window.LifeRPGStoryUI={getPersonScheduleStatus:()=>schedule};
window.LifeRPGHealthStoryContext={get(){throw Error("private health bridge must not be read");},isEnabled(){throw Error("consent must not be repurposed");}};
window.LifeRPGRelationshipEngine={getHiddenLevel(){throw Error("do not use affection scores");}};
assert.equal(ci.companionPhase("bakugo"),0);
assert.equal(ci.companionForSavedDay({companion:{id:"bakugo"}}).id,"luca");
state.flags.DYNARIOT_MOVE_IN_COMPLETE=true;
assert.equal(ci.companionPhase("bakugo"),1);
assert.equal(ci.companionPhase("kirishima"),1);
state.flags.SHARED_APARTMENT_EMOTIONAL_HOME_STARTED=true;
assert.equal(ci.companionPhase("kirishima"),3);
const speaker=ci.companionById("bakugo");
for(const key of ["mood","sleep","energy","stress","physicalImpact","symptoms","illness","sickLeave","sickLeaveWhy"]){
  assert.equal(ci.dialogueSpeaker(speaker,key).id,"bakugo");
  assert.notEqual(ci.conversationQuestion(speaker,key),ci.conversationQuestion(ci.companionById("luca"),key));
  assert.notEqual(ci.conversationReaction(speaker,key,"yes"),ci.conversationReaction(ci.companionById("luca"),key,"yes"));
}
assert.equal(ci.dialogueSpeaker(speaker,"time").id,"bakugo");
schedule={...schedule,working:true};assert.equal(ci.dialogueSpeaker(speaker,"time").id,"bakugo");assert.equal(ci.companionForDate().id,"guide");
schedule={...schedule,working:false};
state.dailyPlanner.days={"2026-12-25":{date:"2026-12-25",companion:{id:"bakugo",variant:1,phase:1}}};
const variant=ci.dialogueVariant("bakugo",DAY);assert.equal(variant,2);assert.equal(ci.dialogueVariant("bakugo",DAY),variant);
const phase1={date:DAY,companion:{id:"bakugo",variant,phase:1},checkIn:{gentle:true,health:{symptoms:["periodCramps"]},stress:"high",mood:"rough",loadNote:"SYNTHETIC PRIVATE"}};
state.dailyPlanner.days[DAY]=phase1;
const line=ci.companionDoneLine(speaker,phase1);
assert.equal(line,ci.companionDoneLine(speaker,{...phase1,checkIn:{gentle:true,health:{illness:"no"},stress:"calm",mood:"great"}}));
assert(!line.includes("SYNTHETIC"));assert(!line.includes("cramps"));
assert.notEqual(line,ci.companionDoneLine(speaker,{...phase1,checkIn:{gentle:false}}));
assert.notEqual(line,ci.companionDoneLine(speaker,{...phase1,companion:{...phase1.companion,phase:3}}));
assert.equal(awards,3,"dialogue is read-only");
console.log("P3c privacy: phase/schedule gates, stable rotating variants, one companion in the local check-in, no health/relationship access or rewards.");
// P4a: a completely new day receives individual and whole-plan bonuses once.
state.dailyPlanner.days[DAY]={date:DAY,checkIn:open,economyPlanVersion:1,
  picks:[{sourceType:'quest',sourceId:'econ-q',slot:'joy',pickedAt:NOW,individualBonus:true,suggestedUnits:1}],batchHistory:[],batchIndex:1};
state.completionLog.push({questId:'econ-q',units:1,at:NOW});
const prevCoins=state.coins,prevAwards=awards;
api.render();assert.equal(state.coins,prevCoins+39);assert.equal(awards,prevAwards+2);
api.render();assert.equal(awards,prevAwards+2);assert.equal(state.dailyPlanner.days[DAY].planClearBonus.coins,30);
console.log("P4a Daily plan: +9 individual and +30 voluntary clear, idempotent.");


// D1: stable day/session, rotate eligible companions, vary questions between visits.
state.flags.STORY_MINA_FRIENDSHIP_STARTED=true;
state.dailyPlanner.companionHistory=[{date:"2026-12-25",id:"mina"},{date:"2026-12-26",id:"bakugo"}];
assert.equal(ci.companionForDate().id,"kirishima");
state.dailyPlanner.days={};
state.dailyPlanner.checkInDraft={date:DAY,companion:{id:"bakugo",variant:0}};
const q0=ci.conversationQuestion(speaker,"mood");
assert.equal(q0,ci.conversationQuestion(speaker,"mood"));
state.dailyPlanner.checkInDraft.companion.variant=1;
assert.notEqual(q0,ci.conversationQuestion(speaker,"mood"));
delete state.dailyPlanner.checkInDraft;

// D2: all fixtures use real, executable catalog items and existing plan pipeline.
state.completionLog=[];state.sideAdventures.items=[];state.sideAdventures.logs=[];
state.bookLibrary.items=[];state.gameLibrary.items=[];state.dailyPlanner.rerollMemory={};
const clean=quest("clean","Home","low",10,["anchor","optional"]);
const mobility={...quest("mobility","Health","low",5,["care","optional"]),systemRole:"mobility-break"};
const lie={...quest("lie","Recovery","low",15,["care","optional"]),systemRole:"recovery-lie-down"};
const creative=quest("drawing","Hobbies","low",5,["care","optional"]);
catalog=[clean,mobility,lie,creative];
const intent=(style,interests,detail={})=>({style,mode:"selected",interests,detail});
let cozy={...open,health:{impact:"moderate",symptoms:["periodCramps"]},intent:intent("cozy",["creative"])};
assert(api.previewPicks(cozy).some(p=>p.sourceId==="drawing"));assert(api.previewPicks(cozy).every(p=>p.sourceId==="drawing"));
const neck={...open,health:{impact:"mild",symptoms:["neckShoulderPain"]},intent:intent("mixed",["bodyCare"],{bodyCare:{kind:"gentle-movement"}})};
assert(api.previewPicks(neck).some(p=>p.sourceId==="mobility"&&p.reason.includes("pain-free")));
assert(!api.previewPicks({...open,intent:intent("active",["creative"])}).some(p=>p.sourceId==="clean"));
assert(!api.previewPicks({...open,intent:intent("mixed",["home"],{home:{clutter:"a-lot",willing:"no"}})}).length);
assert(!api.previewPicks({...open,intent:{mode:"none"}}).length);
assert(api.previewPicks({...open,intent:{mode:"unknown"}}).length>0);
assert(!api.previewPicks({...neck,time:"none"}).some(p=>p.suggestedUnits>12));
state.habits={items:[{id:"h",linkedQuestId:"mobility",active:true}]};
assert(!api.previewPicks(neck).length);
assert(api.auditCandidates(neck).find(x=>x.id==="mobility").slots.every(x=>x.reason.includes("habit")));
state.habits.items=[];
state.dailyPlanner.days={"2026-12-26":{date:"2026-12-26",picks:[{sourceType:"quest",sourceId:"lie"}]}};
assert(!api.previewPicks({...open,intent:intent("mixed",["bodyCare"])}).find(p=>p.slot==="joy"&&p.sourceId==="lie"));
ci.rememberReroll("quest:mobility","joy","not-today",neck);
assert(!api.previewPicks(neck).length);
const prev={sourceType:"quest",sourceId:"drawing",slot:"joy",pickedAt:NOW-1000,suggestedUnits:5};
state.completionLog.push({questId:"drawing",at:NOW,units:5});
assert.equal(ci.buildPicks({...open,intent:{mode:"none"}},[prev])[0],prev);
console.log("D1/D2: companion continuity/rotation, intents, symptoms, time, linked habits, variety, temporary swaps and completed picks.");
