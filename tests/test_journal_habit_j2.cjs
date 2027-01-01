"use strict";
process.env.TZ="Europe/Berlin";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const fixed=Date.parse("2026-04-03T22:30:00Z");
class TestDate extends Date{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}}
const habit=(id,schedule={type:"daily"},extra={})=>({id,name:id,active:true,realm:"Health",daypart:"anytime",effort:"low",createdDate:"2024-01-01",scheduleStartDate:"2024-01-01",trackingFrom:1,schedule,...extra});
let state={habits:{schemaVersion:4,items:[habit("daily"),habit("weekly",{type:"weekly",target:2}),habit("interval",{type:"interval",every:2}),habit("linked",{type:"daily"},{linkedQuestId:"q"}),habit("archive",{type:"daily"},{active:false})],completions:[{id:"old",habitId:"daily",date:"2026-03-26",timestamp:1,periodKey:"D:2026-03-26",reward:1,coins:1}],reminders:{}},journal:{entries:{"2024-02-29":{mood:"good",bookNote:"keep"}}},completionLog:[{questId:"q",at:"2026-03-31T12:00:00+02:00",units:1}],rewardLedger:{events:[]},unlocks:["keep"]};
let saves=0,fail=false;
const app={getState:()=>state,saveState:()=>{saves++;return !fail;},getQuestById:id=>id==="q"?{id,units:1}:null,awardActivity:info=>{const event={...info,id:"e"+state.rewardLedger.events.length,storyEnergy:info.storyEnergyBase};state.rewardLedger.events.push(event);return {...event,eventId:event.id};}};
const document={getElementById:()=>null,addEventListener:()=>{},readyState:"loading"};
function boot(){
 const window={LifeRPGApp:app,LifeRPGBulletJournalBook:{getMonth:()=>"2024-02-01"},setInterval:()=>{},addEventListener:()=>{},dispatchEvent:()=>{}};
 const context={window,document,Date:TestDate,console,localStorage:{removeItem:()=>{}},CustomEvent:class{}};
 vm.runInNewContext(fs.readFileSync("habits.js","utf8").replace(/\}\)\(\);\s*$/, "window.addJournalHabitsTest=addJournalHabits;})();"),context);
 vm.runInNewContext(fs.readFileSync("bullet-journal-monthly.js","utf8"),context);
 return window;
}
let w=boot(),h=w.LifeRPGHabits;
const cell=(id,date)=>{const month=h.getJournalTrackerMonth(date);return month.habits.find(r=>r.id===id)?.cells[month.days.indexOf(date)];};
const s0=saves;
assert.equal(cell("daily","2026-03-29"),"open");
assert.equal(cell("daily","2026-03-26"),"done");
assert.equal(cell("linked","2026-03-31"),"done");
assert.equal(saves,s0,"tracker rendering must not write");
assert(h.setDayStatus("daily","2026-03-29","incomplete"));assert.equal(cell("daily","2026-03-29"),"incomplete");assert.equal(state.rewardLedger.events.length,0);
assert(h.setDayStatus("daily","2026-03-29","missing"));assert.equal(cell("daily","2026-03-29"),"open");
assert(h.complete("daily","2026-03-29"));assert.equal(cell("daily","2026-03-29"),"done");
const receipt=state.habits.completions.find(c=>c.date==="2026-03-29"),event=state.rewardLedger.events.find(e=>e.sourceId==="daily:2026-03-29");
assert(receipt.backfilled);assert.equal(event.at,"2026-03-29T10:00:00.000Z");
const before=JSON.stringify([state.habits.completions,state.rewardLedger.events,state.unlocks,state.journal]);
assert(h.setDayStatus("daily","2026-03-29","incomplete"));assert.equal(cell("daily","2026-03-29"),"incomplete");
assert(h.setDayStatus("daily","2026-03-29","missing"));assert.equal(cell("daily","2026-03-29"),"open");
assert(h.complete("daily","2026-03-29"));assert.equal(cell("daily","2026-03-29"),"done");
assert(h.setDayStatus("daily","2026-03-29","done"));
assert.equal(JSON.stringify([state.habits.completions,state.rewardLedger.events,state.unlocks,state.journal]),before);
assert(h.setDayStatus("daily","2026-03-26","missing"));assert.equal(cell("daily","2026-03-26"),"open");
assert(h.setDayStatus("daily","2026-03-26","done"));assert.equal(state.habits.completions[0].id,"old");
assert(h.setDayStatus("linked","2026-03-31","incomplete"));assert.equal(cell("linked","2026-03-31"),"incomplete");assert(h.setDayStatus("linked","2026-03-31","done"));assert.equal(cell("linked","2026-03-31"),"done");assert(!h.setDayStatus("archive","2026-03-31","done"));
assert(!h.setDayStatus("daily","2026-04-05","done"));assert(!h.setDayStatus("daily","2026-02-30","done"));
const off=h.getJournalTrackerMonth("2026-03-01").habits.find(x=>x.id==="interval").cells.indexOf("off");
assert(off>=0);assert(!h.setDayStatus("interval","2026-03-"+String(off+1).padStart(2,"0"),"done"));
assert(h.setDayStatus("weekly","2026-03-31","done"));assert(h.setDayStatus("weekly","2026-04-01","done"));
const week=h.getJournalTrackerWeek("2026-04-01");assert.equal(week.start,"2026-03-30");assert.equal(week.end,"2026-04-05");assert.equal(week.habits.find(x=>x.id==="weekly").checkIns,2);
assert(h.setDayStatus("weekly","2026-03-31","incomplete"));assert.equal(h.getJournalTrackerWeek("2026-04-01").habits.find(x=>x.id==="weekly").checkIns,1);
fail=true;const rollback=JSON.stringify(state);assert(!h.setDayStatus("weekly","2026-04-01","missing"));assert.equal(JSON.stringify(state),rollback);fail=false;
state=JSON.parse(JSON.stringify(state));w=boot();h=w.LifeRPGHabits;assert.equal(cell("weekly","2026-03-31"),"incomplete");assert.equal(cell("daily","2026-03-29"),"done");
assert.equal(h.getJournalTrackerMonth("2024-02-01").days.length,29);assert.equal(h.getJournalTrackerMonth("2026-02-01").days.length,28);
const year=w.LifeRPGBulletJournalMonthly.moodYearData(2024);assert.equal(year[1].length,29);assert.equal(year[1][28].mood,"good");assert.equal(year[1][27].mood,"");
assert.deepEqual(state.unlocks,["keep"]);assert.equal(state.journal.entries["2024-02-29"].bookNote,"keep");
// UX4: both native controls dispatch through the same safe toggle, never a new ledger.
const nowDate="2026-04-04",pastDate="2026-04-01";
assert(h.toggleDayStatus("daily",nowDate));assert.equal(cell("daily",nowDate),"done");
const toggleReceipt=state.habits.completions.find(c=>c.habitId==="daily"&&c.date===nowDate).id;
const toggleLedger=JSON.stringify(state.rewardLedger.events);
assert(h.toggleDayStatus("daily",nowDate));assert.equal(cell("daily",nowDate),"open");
assert(h.toggleDayStatus("daily",nowDate));assert.equal(cell("daily",nowDate),"done");
assert.equal(state.habits.completions.find(c=>c.habitId==="daily"&&c.date===nowDate).id,toggleReceipt);
assert.equal(JSON.stringify(state.rewardLedger.events),toggleLedger);
assert(h.toggleDayStatus("linked","2026-03-31"));assert.equal(cell("linked","2026-03-31"),"open");assert(h.toggleDayStatus("linked","2026-03-31"));assert.equal(cell("linked","2026-03-31"),"done");
assert(!h.toggleDayStatus("archive",pastDate));assert(!h.toggleDayStatus("daily","2026-04-05"));
assert(h.setDayStatus("weekly",pastDate,"incomplete"));assert.equal(cell("weekly",pastDate),"incomplete");
assert(h.toggleDayStatus("weekly",pastDate));assert.equal(cell("weekly",pastDate),"done");
fail=true;const toggleRollback=JSON.stringify(state);assert(!h.toggleDayStatus("daily",nowDate));assert.equal(JSON.stringify(state),toggleRollback);fail=false;
console.log("J2: canonical backfill, explicit incomplete/blank, restore without reward duplication, linked/archived protection, rollback/reload, DST/week/month/leap-year boundaries.");

// NY4c: canonical yearly habits, strictly explicit evening scores, gaps and weighted monthly counts.
const savesBeforeViews=saves;
state.journal.entries["2024-02-28"]={mood:"rough",personalJournalV1:{evening:{mood:1,stress:5,energy:"4",joy:0}}};
state.journal.entries["2024-02-29"].personalJournalV1={evening:{mood:5,stress:1,joy:4}};
const monthly=w.LifeRPGBulletJournalMonthly, yearRange=h.getJournalTrackerYear(2024), snapshot=JSON.stringify(state);
assert.equal(yearRange.days.length,366);
let trends=monthly.trendData(state,["2024-02-27","2024-02-28","2024-02-29","2024-03-01"],true,"2024-02-29");
let mood=trends.find(x=>x.id==="mood");assert.equal(mood.count,2);assert.equal(mood.value,3);assert.equal(mood.points[1].count,2);assert.equal(mood.points[1].value,3);assert.equal(mood.points[2].value,null);
assert.equal(trends.find(x=>x.id==="energy").count,0);assert.equal(trends.find(x=>x.id==="joy").count,1);
assert.equal(mood.points[1].morning.value,2.5);
let pixels=monthly.pixelData(state,2024,"evening:mood",yearRange,"2024-02-29");
assert.equal(pixels.find(x=>x.date==="2024-02-27").tone,null);assert.equal(pixels.find(x=>x.date==="2024-02-29").tone,4);assert(pixels.find(x=>x.date==="2024-03-01").future);
let hr=h.getJournalTrackerYear(2026),hp=monthly.pixelData(state,2026,"habit:daily",hr,"2026-04-04");
assert.equal(hp.find(x=>x.date==="2026-03-26").tone,1);assert.equal(hp.find(x=>x.date==="2026-03-27").tone,null);
w.LifeRPGBookJournal={readingActivity:()=>new Map([["2024-02-28",{sessions:1,pages:0}],["2024-02-29",{sessions:2,pages:1}]]),pageTone:n=>n<=0?0:1};
let rp=monthly.pixelData(state,2024,"reading:pages",yearRange,"2024-02-29");
assert.equal(rp.find(x=>x.date==="2024-02-27").tone,null);assert.equal(rp.find(x=>x.date==="2024-02-28").tone,0);assert.equal(rp.find(x=>x.date==="2024-02-29").tone,1);
assert.equal(JSON.stringify(state),snapshot);assert.equal(saves,savesBeforeViews);
console.log("NY4c: six explicit scales, missing/future gaps, recorded counts, annual leap dates, canonical habit/reading projections, no writes.");

// NY4d: voluntary intentions, canonical evidence, partial periods and rollback.
const project=monthly.goalProjection,goalRoot=state;
goalRoot.journal.entries["2027-01-03"]={mood:"good",energy:"low",personalJournalV1:{taskSuggestions:[{title:"task"}]}};
goalRoot.journal.entries["2027-01-04"]={personalJournalV1:{evening:{mood:2,stress:5},sections:{lifeBeyondWork:["Walk"]}}};
goalRoot.journal.entries["2027-01-05"]={personalJournalV1:{sections:{selfCare:["Tea"]}}};
goalRoot.journal.entries["2027-01-06"]={personalJournalV1:{evening:{mood:"4",joy:0},sections:{lifeBeyondWork:[" "]}}};
goalRoot.journal.entries["2027-01-07"]={personalJournalV1:{evening:{stress:1}}};
goalRoot.journal.entries["2026-12-31"]={personalJournalV1:{evening:{mood:5}}};
goalRoot.journal.periodReflectionsV1={weekly:{"2026-12-28":{text:"A note"},"2027-01-04":{text:"I am leaving work at work."}}};
w.LifeRPGBookJournal={readingActivity:()=>new Map([["2027-01-04",{pages:3,sessions:2}],["2027-01-05",{pages:0,sessions:1}],["2027-01-07",{pages:1,sessions:1}]])};
const unchanged=JSON.stringify(goalRoot);assert.equal(project(goalRoot,"weekly","2027-01-04",2027,"2027-01-06").plan,null);assert.equal(JSON.stringify(goalRoot),unchanged);
assert(monthly.saveGoalPlan(goalRoot,2027,"null",{evening:5,life:4,weekly:true,reading:true,pausedWeeks:[],pausedMonths:[]}));
const plan=goalRoot.journal.personalGoalsV1[2027],beforeProjection=JSON.stringify(goalRoot),beforeGoalSaves=saves;
let goals=project(goalRoot,"weekly","2027-01-04",2027,"2027-01-06");
assert.equal(goals.evidence.evening.join(","),"2027-01-04,2027-01-05");
assert.equal(goals.evidence.life.join(","),"2027-01-04");
assert.equal(goals.evidence.reading.join(","),"2027-01-04");assert.equal(goals.evidence.weekly.length,1);
assert.equal(project(goalRoot,"weekly","2026-12-28",2027,"2027-01-03").evidence.evening.length,0);
assert.equal(project(goalRoot,"monthly","2027-01-01",2027,"2027-01-06").evidence.weekly.length,2);
assert.equal(JSON.stringify(goalRoot),beforeProjection);assert.equal(saves,beforeGoalSaves);
assert(monthly.saveGoalPlan(goalRoot,2027,JSON.stringify(plan),{...plan,pausedWeeks:["2027-01-04"]}));
goals=project(goalRoot,"weekly","2027-01-04",2027,"2027-01-06");assert(goals.paused);assert.equal(goals.evidence.evening.length,2);
assert(project(goalRoot,"monthly","2027-01-01",2027,"2027-01-06").partialPause);
const snapshotPause=JSON.stringify(goalRoot);
assert(!monthly.saveGoalPlan(goalRoot,2027,JSON.stringify(plan),plan),"stale edits rejected");
fail=true;assert(!monthly.saveGoalPlan(goalRoot,2027,JSON.stringify(goalRoot.journal.personalGoalsV1[2027]),plan));assert.equal(JSON.stringify(goalRoot),snapshotPause);fail=false;
assert(monthly.saveGoalPlan(goalRoot,2027,JSON.stringify(goalRoot.journal.personalGoalsV1[2027]),{...plan,pausedMonths:["2027-01-01"]}));
assert(project(goalRoot,"weekly","2027-01-04",2027,"2027-01-06").paused);
assert.equal(project(goalRoot,"monthly","2027-01-01",2027,"2027-01-06").evidence.reading.length,1);
state=JSON.parse(JSON.stringify(goalRoot));w=boot();
assert.equal(state.journal.personalGoalsV1[2027].evening,5);assert(w.LifeRPGBulletJournalMonthly.goalProjection(state,"monthly","2027-01-01",2027,"2027-01-06").paused);
console.log("NY4d: opt-in, explicit source evidence, no future counts, cross-year weeks, pauses, stale edits, rollback and canonical state roundtrip.");


// QOL1: dated source-derived habits and manually corrected linked check-ins.
state.habits.items.push(habit("three",{type:"daily"},{linkedActivity:"three-year"}),habit("evening",{type:"daily"},{linkedActivity:"evening"}),habit("read",{type:"daily"},{linkedActivity:"reading"}));
state.journal.entries["2026-04-03"]={yearQuestion:"A real answer",personalJournalV1:{eveningCompletedV1:true}};
state.bookLibrary={logs:[{date:"2026-04-03",at:fixed,pages:12},{date:"2026-04-04",at:fixed,pages:0}]};
const ledgerBefore=JSON.stringify(state.rewardLedger.events),questBefore=JSON.stringify(state.completionLog);
for(const id of ["three","evening","read"]){assert.equal(cell(id,"2026-04-03"),"done");assert.equal(cell(id,"2026-04-04"),"open");}
assert(h.toggleDayStatus("linked","2026-04-03"));assert.equal(cell("linked","2026-04-03"),"done");assert.equal(cell("linked","2026-04-04"),"open");
assert(h.setDayStatus("evening","2026-04-03","incomplete"));assert.equal(cell("evening","2026-04-03"),"incomplete");
assert(h.setDayStatus("evening","2026-04-03","done"));assert.equal(cell("evening","2026-04-03"),"done");
assert(h.setDayStatus("read","2026-04-02","done"));assert.equal(cell("read","2026-04-02"),"done");
assert.equal(JSON.stringify(state.rewardLedger.events),ledgerBefore);assert.equal(JSON.stringify(state.completionLog),questBefore);
fail=true;const rollbackLinked=JSON.stringify(state);assert(!h.setDayStatus("linked","2026-04-02","done"));assert.equal(JSON.stringify(state),rollbackLinked);fail=false;
state=JSON.parse(JSON.stringify(state));w=boot();h=w.LifeRPGHabits;
assert.equal(cell("linked","2026-04-03"),"done");assert.equal(cell("read","2026-04-02"),"done");
console.log("QOL1: dated journal/reading sources, linked manual backfill, correction and reload without duplicate rewards.");

// Journal preset: link a matching manual habit without replacing its ID; add the other only once.
state.habits.items=state.habits.items.filter(x=>!["three","evening"].includes(x.id));
state.habits.items.push(habit("existing-journal",{type:"daily"},{name:"3-Year Journal"}));
const beforePreset=JSON.stringify(state);fail=true;w.addJournalHabitsTest();assert.equal(JSON.stringify(state),beforePreset);fail=false;
w.addJournalHabitsTest();assert.equal(state.habits.items.find(x=>x.id==="existing-journal").linkedActivity,"three-year");
assert.equal(state.habits.items.filter(x=>x.linkedActivity==="evening").length,1);
const preset=JSON.stringify(state);w.addJournalHabitsTest();assert.equal(JSON.stringify(state),preset);
console.log("QOL1: journal presets preserve matching IDs, rollback and idempotence.");
