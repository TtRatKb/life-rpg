"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
let root={journal:{entries:{"2020-02-29":{id:"old-day",mood:"Happy",bookNote:"Keep daily"}},
  periodReflectionsV1:{monthly:{"2020-02-01":{text:"Keep monthly",updatedAt:123}},weekly:{"2020-02-24":{text:"Keep weekly"}}},
  weeklyReviews:{"2020-W09":{rewardEventId:"keep",answers:{good:"Legacy"}}},
  dailyOverviewModulesV1:{game:false}},rewardLedger:{events:[
    {id:"game-a",at:"2020-02-28T12:00:00",source:"game",label:"Game A"},
    {id:"game-b",at:"2020-03-01T12:00:00",source:"game",label:"Game B"},
    {id:"future",at:"2020-03-02T12:00:00",source:"game",label:"Future"}]},
  bookLibrary:{items:[{id:"book-a",title:"A book"}],logs:[
    {id:"read-a",bookId:"book-a",date:"2020-02-29",at:Date.parse("2020-03-05T12:00:00"),pages:20,minutes:15,chapters:1,volumes:0},
    {id:"read-a",bookId:"book-a",date:"2020-02-29",pages:99},
    {id:"read-b",bookId:"book-a",at:"2020-03-01T12:00:00",pages:8,minutes:5},
    {id:"read-c",bookId:"book-a",date:"2020-03-02",pages:30}]},habits:{items:[{id:"h",name:"Habit"}]},unlocks:["keep"]};
let saves=0,fail=false,health=false,habitCell="done";
const app={getState:()=>root,saveState:opts=>{assert.equal(opts.recoverOnFailure,false);saves++;return !fail;}};
function boot(){
  const tracker=()=>({days:["2020-02-27","2020-02-28","2020-02-29","2020-03-01","2020-03-02"],habits:[{id:"h",name:"Habit",cells:["off","open",habitCell,"incomplete","done"]}]});
  const window={LifeRPGApp:app,LifeRPGJournal:{getEntry:()=>{}},LifeRPGHabits:{getJournalTrackerWeek:tracker,getJournalTrackerMonth:tracker},
    LifeRPGHealthJournalDays:{isEnabled:id=>health&&id==="health",get:date=>date==="2020-02-29"?{steps:3500}:{}},addEventListener(){}};
  const document={readyState:"loading",addEventListener(){}};
  vm.runInNewContext(fs.readFileSync("bullet-journal-book.js","utf8"),{window,document,Date,console});
  return window.LifeRPGBulletJournalBook;
}
let book=boot();
const initial=JSON.stringify(root);
let month=book.projectPeriod("monthly","2020-02-29","2020-02-29");
assert.equal(month.start,"2020-02-01");assert.equal(month.end,"2020-02-29");assert.equal(month.timeline.length,29);
assert.equal(month.reading.pages,20);assert.equal(month.reading.sessions,1);assert.equal(month.reading.minutes,15);
assert.equal(month.habits.done,1);assert.equal(month.habits.open,1);assert.equal(month.habits.incomplete,0);
assert.equal(month.days.join(","),"2020-02-29");
assert(!month.groups.some(g=>g.id==="health"||g.id==="game"));
assert.equal(JSON.stringify(root),initial);assert.equal(saves,0);
let week=book.projectPeriod("weekly","2020-03-01","2020-02-29");assert.equal(week.start,"2020-02-24");assert.equal(week.end,"2020-03-01");
assert.equal(week.timeline.filter(d=>d.future).length,1);assert.equal(week.reading.pages,20);assert.equal(week.habits.incomplete,0);
assert(book.setPeriodModule("weekly","game",true));assert(book.setPeriodModule("weekly","book",false));
assert(!book.setPeriodModule("weekly","health",true));
week=book.projectPeriod("weekly","2020-03-01","2020-03-01");assert.equal(week.reading,null);assert.equal(week.groups.find(g=>g.id==="game").records,2);
assert.equal(week.habits.incomplete,1);assert.equal(week.days.join(","),"2020-02-28,2020-02-29,2020-03-01");
assert(!book.projectDay("2020-02-28").some(g=>g.id==="game"));
assert.equal(book.projectPeriod("monthly","2020-02-01").reading.pages,20);
assert(!book.projectPeriod("monthly","2020-02-01").groups.some(g=>g.id==="game"));
health=true;assert(book.setPeriodModule("monthly","health",true));assert(book.projectPeriod("monthly","2020-02-01").groups.some(g=>g.id==="health"));
health=false;assert(!book.projectPeriod("monthly","2020-02-01").groups.some(g=>g.id==="health"));
habitCell="incomplete";root.bookLibrary.logs[0].pages=7; // history correction (remove duplicate separately)
month=book.projectPeriod("monthly","2020-02-29");assert.equal(month.habits.done,0);assert.equal(month.habits.incomplete,1);assert.equal(month.reading.pages,7);
assert.equal(root.journal.periodReflectionsV1.monthly["2020-02-01"].text,"Keep monthly");
assert.equal(root.journal.weeklyReviews["2020-W09"].rewardEventId,"keep");
assert.equal(root.journal.entries["2020-02-29"].bookNote,"Keep daily");
assert.equal(root.rewardLedger.events.length,3);assert.equal(root.unlocks[0],"keep");
const before=JSON.stringify(root);fail=true;assert(!book.setPeriodModule("weekly","book",true));assert.equal(JSON.stringify(root),before);fail=false;
root=JSON.parse(JSON.stringify(root));book=boot();assert.equal(book.projectPeriod("weekly","2020-03-01").reading,null);
assert.equal(book.projectPeriod("monthly","2020-02-01").reading.pages,7);
const empty=book.projectPeriod("monthly","2019-12-01");assert.equal(empty.days.length,0);assert.equal(empty.timeline.length,31);
assert.equal(book.projectPeriod("monthly","2021-02-01").timeline.length,28);
const boundary=book.projectPeriod("weekly","2021-01-01");assert.equal(boundary.start,"2020-12-28");assert.equal(boundary.end,"2021-01-03");
assert.equal(book.projectPeriod("weekly","invalid"),null);
for(const file of ["index.html","service-worker.js"]){const s=fs.readFileSync(file,"utf8");assert(s.includes("bullet-journal-book.js?v=0.31.4-ny4c"));assert(s.includes("journal-paper-notebook.css?v=0.31.4-ny4b"));}
console.log("J4: canonical recaps, local dates/leap and partial periods, independent and private modules, correction/reload and preserved data.");
