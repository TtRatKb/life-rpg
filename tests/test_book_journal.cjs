"use strict";
// Synthetic fixtures and a mocked award boundary, plus real source wiring.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,".."), read=name=>fs.readFileSync(path.join(root,name),"utf8");
const source=read("book-journal.js");
const state={bookLibrary:{items:[
  {id:"b-1",title:"A Glass Forest",kind:"manga",source:"physical",status:"finished",finishedAt:new Date(2026,10,5).getTime(),notes:"original tracker note",currentVolume:4},
  {id:"b-2",title:"A Sound",kind:"book",source:"audio",status:"reading",currentPage:0}
],logs:[
  {bookId:"b-1",at:new Date(2026,10,4).getTime(),volumes:2,pages:0},
  {bookId:"b-1",at:new Date(2025,9,4).getTime(),volumes:4},
  {bookId:"b-2",date:"2026-09-11",minutes:35}
]},rewardLedger:{events:[]},characterXP:0,coins:0};
const app={getState:()=>state,awardActivity(spec){const event={...spec,id:"e-"+(state.characterXP+1),duplicate:false};state.rewardLedger.events.push(event);state.characterXP+=spec.xp;state.coins+=spec.coins;return {eventId:event.id,xp:spec.xp,coins:spec.coins};}};
const window={LifeRPGApp:app};const document={addEventListener(){}};
const injected=source.replace(/\n\}\)\(\);\s*$/,"\nwindow.__bookJournalTest={blank,normalized,awardMilestones,ratingKeys,cover,sourceId,milestoneDisplay,importPrompt,activePrompts,suggestedReflection};\n})();");
assert.notEqual(injected,source);
vm.runInNewContext(injected,{window,document,console,Date,JSON,Math});
const api=window.LifeRPGBookJournal,t=window.__bookJournalTest,b=state.bookLibrary.items[0];
assert.ok(t.ratingKeys(b).includes("art"));assert.ok(!t.ratingKeys(b).includes("narration"));
assert.ok(t.ratingKeys(state.bookLibrary.items[1]).includes("narration"));
const sourceSnapshot=JSON.stringify(state);
assert.equal(api.journalVisible(b,{}),false);
assert.equal(api.journalVisible(b,{manga:true}),true);
assert.equal(api.journalVisible({kind:"manga",role:"japanese"},{manga:true}),false);
assert.equal(api.journalVisible({kind:"manga",role:"japanese"},{manga:true,japanese:true}),true);
assert.equal(api.journalVisible({kind:"book",role:"growth"},{knowledge:true}),true);
assert.equal(api.journalVisible({kind:"book"},{}),true);
assert.equal(api.journalRows(state).length,1);
assert.equal(JSON.stringify(state),sourceSnapshot);
const r=t.blank(b.id,b);
assert.equal(api.effort(r).characters,0);
assert.equal(api.milestones(r).filter(m=>m.earned).length,0);
r.ratings={overall:4.5,plot:4,characters:5,writing:5,world:4,pacing:3.5,narration:5};
const longReflection=Array.from({length:60},(_,i)=>"Chapter "+i+" made me reconsider the choices and relationships between the protagonists").join(" ");
r.prompts.review=longReflection;
r.prompts.first="At first I imagined a completely different kind of story";
r.prompts.thoughts="I kept wondering why the characters were so afraid to be honest";
r.prompts.characters="The protagonist showed a kindness that made her decisions feel real";
r.prompts.moments="A quiet conversation in the kitchen made the relationship believable";
r.prompts.final="Looking back I appreciated the emotional development more than the plot";
r.notes.push({text:longReflection}); // identical text doesn't pay twice
r.quotes.push({text:"copied passage ".repeat(1000)});
const totalReflection=Object.values(r.prompts).reduce((sum,text)=>sum+text.length,0);
assert.ok(totalReflection>=2000);
assert.equal(api.effort(r,b).characters,totalReflection);
assert.equal(api.effort(r,b).ratingCount,6);
assert.equal(api.effort(r,b).fields,6);
const beforeSummary=JSON.stringify(r),summary=api.summary(r,b);
assert.equal(summary.characters,totalReflection);assert.equal(summary.notes,1);
assert.equal(summary.reflections,6);assert.equal(summary.quotes,1);
assert.equal(summary.overall,4.5);assert.equal(summary.ratingCount,6);
assert.equal(JSON.stringify(r),beforeSummary);
assert.equal(api.summary(null,b).characters,0);
assert.equal(api.milestones(r,b).filter(m=>m.earned).length,12);
state.bookJournalV1={schemaVersion:1,entries:[r]};
let paid=t.awardMilestones(state,r,b);
assert.equal(paid.xp,75);assert.equal(paid.coins,75);assert.equal(paid.count,12);
assert.equal(state.rewardLedger.events.length,12);assert.equal(state.characterXP,75);
assert.equal(state.rewardLedger.events[0].source,"book-journal");
assert.equal(state.rewardLedger.events.some(x=>x.dedupeFamily==="reading"),false);
assert.ok(!JSON.stringify(state.rewardLedger.events).includes("copied passage"));
assert.equal(api.skillReceipts(state).reduce((s,x)=>s+x.xp,0),31);
assert.equal(t.awardMilestones(state,r,b).count,0);
r.prompts={};r.notes=[];r.ratings={};assert.equal(t.awardMilestones(state,r,b).count,0);
assert.equal(api.skillReceipts(state).reduce((s,x)=>s+x.xp,0),31);
r.prompts.review=longReflection;r.ratings={overall:5};
assert.equal(t.awardMilestones(state,r,b).count,0);
const reloaded=JSON.parse(JSON.stringify(state)),rr=reloaded.bookJournalV1.entries[0];
assert.equal(api.skillReceipts(reloaded).length,9);
assert.equal(api.skillReceipts({...reloaded,rewardLedger:{events:[]}}).length,9,"receipts survive aged-out ledger");
assert.equal(api.skillReceipts({...reloaded,bookJournalV1:{entries:[rr,rr]}}).length,9,"duplicate record cannot double skills");
delete r.receipts["overall"];assert.equal(t.awardMilestones(state,r,b).count,0,"ledger receipt recovery does not pay");
assert.ok(r.receipts.overall.eventId);
assert.equal(b.notes,"original tracker note");
r.tags=["Fantasy","Found Family"];r.ratings.overall=4.5;
const wrap=api.wrap(state,2026);assert.equal(wrap.finished.length,1);assert.equal(wrap.volumes,2);assert.equal(wrap.minutes,35);assert.equal(wrap.average,4.5);assert.equal(wrap.tags.length,2);
assert.equal(api.effort({prompts:{review:"copied"},quotes:[{text:"copied"}],notes:[],ratings:{}}).characters,0);
// R3: exclude padding, duplicate passages, quote text and non-reflection metadata.
const reaction=t.blank("reaction",b);
reaction.tags=["Very long automated tag ".repeat(100)];
reaction.characters=[{name:"Character",personality:"Description ".repeat(100),quotes:"A quoted sentence.",tags:["Favourite"],rating:5}];
reaction.quotes=[{text:"A copied passage.",comment:"A copied passage."}];
reaction.prompts={review:"A copied passage.\nA quoted sentence.",first:"a".repeat(4000),thoughts:"padding ".repeat(1000),final:"✨".repeat(100)};
assert.ok(api.effort(reaction,b).characters<50);
assert.equal(api.milestones(reaction,b).filter(m=>m.earned).length,0);
const ownThought="I loved how the character worked through her fears instead of running away.";
reaction.characters[0].whyILoveThem=ownThought;
reaction.prompts.review=ownThought+"\n"+ownThought;
reaction.prompts.final=ownThought;
assert.equal(api.effort(reaction,b).final,0,"copied reflection cannot trigger the final bonus");
reaction.prompts.final="After closing the book I felt unusually hopeful about the value of honest conversations.";
assert.ok(api.milestones(reaction,b).find(m=>m.key==="final").earned);
const reflectionImport={schema:"life-rpg-book-notes-v1",bookId:"reaction",prompts:{loved:"I admired the way these imperfect people learned to show up for one another."}};
const preview=api.prepareImport(JSON.stringify(reflectionImport),reaction,b);
assert.equal(reaction.prompts.loved,undefined);
const saved=preview.next;
assert.ok(t.awardMilestones(state,saved,b).count>0);
const receiptSnapshot=JSON.stringify(saved.receipts);
const repeated=api.prepareImport(JSON.stringify(reflectionImport),JSON.parse(JSON.stringify(saved)),b);
assert.equal(repeated.changes.length,0);
assert.equal(t.awardMilestones(state,repeated.next,b).count,0);
assert.equal(JSON.stringify(repeated.next.receipts),receiptSnapshot);
assert.equal(t.awardMilestones(state,{...repeated.next,prompts:{}},b).count,0);
const economy=require("../economy.js");window.LifeRPGEconomy=economy;
const finalMilestone=api.milestones(reaction,b).find(m=>m.key==="final");
assert.equal(t.milestoneDisplay(reaction,finalMilestone).coins,15,"P4a preview uses actual coin multiplier");
assert.equal(t.milestoneDisplay(saved,finalMilestone).coins,saved.receipts.final.coins,"historical receipt is not repriced");
delete window.LifeRPGEconomy;
assert.ok(!t.cover({coverUrl:"javascript:alert(1)"}).includes("javascript:"));
assert.ok(t.cover({coverUrl:"https://example.test/a.jpg"}).includes("https://example.test/a.jpg"));
const normal=t.normalized({...r,decorations:[{id:"d",key:"clip"}]},b.id,b);
assert.equal(normal.decorations[0].id,"d");assert.equal(normal.bookId,b.id);
const original=JSON.stringify(normal);
const payload=JSON.stringify({schema:"life-rpg-book-notes-v1",bookId:b.id,ratings:{overall:1,plot:4},feels:{spice:0},tagGroups:{character:["Golden Retriever","golden retriever"],relationship:["He Falls First"]},tags:["fantasy"],prompts:{review:"An additional personal thought"},notes:[{text:"My original diary note",position:"Page 12"}],quotes:[{text:"Synthetic quote"}],receipts:{evil:{eventId:"fake"}}});
const imported=api.prepareImport(payload,normal,b);
assert.equal(JSON.stringify(normal),original,"preview is read-only");
assert.equal(imported.next.ratings.overall,4.5);
assert.equal(imported.next.feels.spice,0);
assert.ok(imported.skipped.some(x=>x.includes("overall")));
assert.equal(imported.next.notes.length,1);
assert.deepEqual(JSON.parse(JSON.stringify(api.allTags(imported.next))),["Fantasy","Found Family","Golden Retriever","He Falls First"]);
assert.equal(imported.next.receipts.evil,undefined);
assert.equal(api.prepareImport(payload,imported.next,b).changes.length,0,"repeat import is idempotent");
assert.throws(()=>api.prepareImport(payload.replace('"b-1"','"other"'),normal,b),/another book/);
assert.throws(()=>api.prepareImport("not json",normal,b),/Invalid JSON/);
// R1/R2: synthetic 27k+ review reproduces the formerly silent 20k limit.
const allFields=Object.fromEntries(["review","first","thoughts","characters","moments","theories","loved","disliked","impact","final"].map(k=>[k,k+' — “quoted” ✨\nSecond line {with braces}.']));
allFields.review=("A long personal reflection.\n“Quote” ✨\n").repeat(850)+"END";
const whole={schema:"life-rpg-book-notes-v1",bookId:b.id,prompts:allFields,ratings:{overall:1},feels:{spice:0},notes:[{text:"Diary ✨\nSecond line",date:"2026-01-02",position:"Chapter 4"}],quotes:[{text:"“A synthetic quote.”",comment:"Why it stayed with me",favorite:true,position:"Page 1"}],characters:[{name:"A",personality:"Funny\nCalm",whyILoveThem:"Kind",moments:"A funny scene",quotes:"Exact fictional sample",favorite:true,rating:4.5,tags:["Witty"]}]};
const longRaw=JSON.stringify(whole), target=t.blank(b.id,b);
target.ratings.overall=4.5;target.receipts={original:{eventId:"unchanged"}};
for(const wrapper of [s=>s,s=>"\uFEFF\u200B"+s+"\u2060",s=>"Here is your export:\n```json\n"+s+"\n```",s=>"JSON\n"+s,s=>JSON.stringify(s),s=>"~~~json\n"+s+"\n~~~"]){
  const result=api.prepareImport(wrapper(longRaw),target,b);
  assert.equal(result.next.prompts.review,allFields.review);
  assert.equal(result.next.ratings.overall,4.5);
  assert.equal(result.next.quotes[0].comment,whole.quotes[0].comment);
  assert.equal(result.next.notes[0].date,"2026-01-02");
  assert.equal(result.next.receipts.original.eventId,"unchanged");
  assert.equal(JSON.stringify(result.next.prompts),JSON.stringify(allFields));
  const reload=t.normalized(JSON.parse(JSON.stringify(result.next)),b.id,b);
  const repeat=api.prepareImport(longRaw,reload,b);
  assert.equal(repeat.changes.length,0);
  assert.equal(JSON.stringify(repeat.next),JSON.stringify(reload));
}
assert.deepEqual(Object.keys(target.prompts),[]);
for(const malformed of [longRaw+"\n"+longRaw,longRaw.slice(0,-1),"```json\n"+longRaw+"\n```\n```json\n"+longRaw+"\n```"]){
  assert.throws(()=>api.prepareImport(malformed,target,b),/Invalid JSON/);
}
assert.throws(()=>api.prepareImport(longRaw.replace('"review":','"review":"first","review":'),target,b),/duplicate field/);
assert.throws(()=>api.prepareImport(JSON.stringify({...whole,prompts:{review:42}}),target,b),/Invalid prompts.review/);
const sparse=api.prepareImport(JSON.stringify({schema:whole.schema,bookId:b.id,prompts:{disliked:"I stopped because of the pacing."}}),target,{...b,status:"dnf"});
assert.equal(sparse.next.prompts.disliked,"I stopped because of the pacing.");
assert.equal(sparse.next.ratings.overall,4.5);
const tagOnly=api.prepareImport(JSON.stringify({schema:whole.schema,bookId:b.id,tags:["Fantasy"]}),target,{...b,status:"want"});
assert.deepEqual(Object.keys(tagOnly.next.prompts),[]);
assert.equal(api.prepareImport(JSON.stringify({...whole,unrecognized:"Not silently ignored"}),target,b).warnings.length,1);
const characterPayload={schema:"life-rpg-book-characters-v1",bookId:b.id,characters:[
  {name:" Synthetic hero ",personality:"Playful",whyILoveThem:"Always makes me laugh.",rating:4.5,tags:["Witty"],favorite:true}
]};
const characterResult=api.prepareImport(JSON.stringify(characterPayload),normal,b);
assert.equal(JSON.stringify(normal),original);
const profile=characterResult.next.characters[0];
assert.ok(profile.id);
assert.equal(profile.rating,4.5);
assert.equal(api.effort(characterResult.next,b).characters,api.effort(normal,b).characters+profile.whyILoveThem.length);
assert.equal(api.prepareImport(JSON.stringify(characterPayload),characterResult.next,b).changes.length,0);
characterPayload.characters=[{name:"synthetic  HERO",personality:"Different",rating:1,moments:"A funny scene"}];
const followup=api.prepareImport(JSON.stringify(characterPayload),characterResult.next,b);
assert.equal(followup.next.characters.length,1);
assert.equal(followup.next.characters[0].id,profile.id);
assert.equal(followup.next.characters[0].personality,"Playful");
assert.equal(followup.next.characters[0].rating,4.5);
assert.equal(followup.next.characters[0].moments,"A funny scene");
assert.equal(followup.skipped.length,2);
assert.throws(()=>api.prepareImport(JSON.stringify({...characterPayload,bookId:"wrong"}),normal,b),/another book/);
const priorRecord=JSON.parse(JSON.stringify(state.bookJournalV1.entries[0]));
assert.equal(api.mergeCatalogTags(state,b,{tags:["Fantasy"],tagGroups:{character:["Golden Retriever"]}}),true);
const tagged=state.bookJournalV1.entries[0];
assert.equal(tagged.bookId,priorRecord.bookId);
assert.equal(JSON.stringify(tagged.receipts),JSON.stringify(priorRecord.receipts));
assert.equal(JSON.stringify(tagged.ratings),JSON.stringify(priorRecord.ratings));
assert.equal(api.mergeCatalogTags(state,b,{tags:["Fantasy"],tagGroups:{character:["golden retriever"]}}),false);
const seriesFixture={bookLibrary:{items:[
  {id:"one",title:"One",author:"A",series:"Saga",seriesNumber:"1",seriesTotal:3,status:"finished"},
  {id:"two",title:"Two",author:"A",series:"Saga",seriesNumber:"2",status:"want",ownership:"unowned"},
  {id:"other",title:"Other One",author:"B",series:"Saga",seriesNumber:"1",status:"want"}
]}};
const groups=api.seriesGroups(seriesFixture);
assert.equal(groups.length,2);
assert.equal(groups[0].finished,1);
assert.equal(groups[0].total,3);
assert.equal(groups[0].next.id,"two");
assert.equal(groups[0].unowned,1);
const stats=api.readingStats(state,2026,11);
assert.equal(stats.finished.length,1);assert.equal(stats.volumes,2);assert.equal(stats.minutes,0);
assert.equal(api.readingStats(state,2026,9).minutes,35);
assert.equal(api.readingStats(state,2025).volumes,4);
assert.equal(stats.characters[0].label,"Golden Retriever");
assert.equal(stats.ratingBins.find(x=>x.label==="4.5").count,1);
assert.equal(api.awardCandidates(state,2026,"book")[0].bookId,b.id);
assert.equal(api.awardCandidates(state,2026,"month-9").length,0);
tagged.characters=[{id:"hero",name:"Synthetic Hero",rating:5}];
const hero=api.awardCandidates(state,2026,"boyfriend")[0];
assert.equal(hero.characterId,"hero");
state.bookJournalV1.bookAwards=[{year:2026,category:"boyfriend",winner:hero}];
assert.equal(api.awardsForBook(state,b)[0].label,"Best Book Boyfriend");
assert.equal(api.awardsForBook(state,state.bookLibrary.items[1]).length,0);
assert.equal(api.awardsForBook(JSON.parse(JSON.stringify(state)),b)[0].year,2026);
const rawClippings="\uFEFFExample Title (Writer)\r\n- Your Highlight on page 12 | Location 42-43 | Added on January 1\r\n\r\nA synthetic passage.\r\n==========\r\nExample Title (Writer)\r\n- Your Note on page 12 | Added on January 1\r\n\r\nA note, not a quotation.\r\n==========\r\nAnderes Buch (Autor)\r\n- Ihre Markierung auf Seite 4 | Position 30-31 | Hinzugefügt am 1. Januar\r\n\r\nAndere Textstelle.\r\n==========";
const clippings=api.parseClippings(rawClippings);
assert.equal(clippings.groups.length,2);
assert.equal(clippings.skipped,1);
assert.equal(clippings.groups[0].quotes[0].position,"Page 12 · Location 42-43");
assert.equal(clippings.groups[1].quotes[0].position,"Page 4 · Location 30-31");
assert.equal(clippings.groups[0].quotes[0].date,"");
assert.equal(clippings.groups[0].quotes[0].sourceMeta.includes("January 1"),true);
const clipped=api.mergeClippings(t.blank("b-1",b),clippings.groups[0]);
assert.equal(clipped.added,1);
assert.equal(clipped.next.quotes[0].text,"A synthetic passage.");
assert.equal(api.effort(clipped.next,b).characters,0);
clipped.next.quotes[0].comment="My margin note";
clipped.next.quotes[0].stickers=["heart"];
clipped.next.quotes[0].color="rose";
const clipBefore=JSON.stringify(clipped.next);
const again=api.mergeClippings(clipped.next,clippings.groups[0]);
assert.equal(again.added,0);assert.equal(again.duplicates,1);
assert.equal(JSON.stringify(again.next),clipBefore);
assert.equal(api.effort(again.next,b).characters,14);
assert.equal(api.mergeClippings(t.normalized({quotes:[{id:"old",text:"A synthetic passage."}]},"b-1",b),clippings.groups[0]).duplicates,1);
assert.equal(api.parseClippings("not a supported format").groups.length,0);
const historyBook={id:"repeat",title:"Favourite",author:"Author",status:"reading",readingHistory:[
  {id:"first",reread:false,finishedAt:new Date(2025,5,12).getTime()},
  {id:"second",reread:true,finishedAt:new Date(2026,0,10).getTime()},
  {id:"third",reread:true,finishedAt:new Date(2026,5,10).getTime()}
]};
const historical={bookLibrary:{items:[historyBook],logs:[]}};
assert.equal(api.readingStats(historical,2025).completedReads,1);
assert.equal(api.readingStats(historical,2026).completedReads,2);
assert.equal(api.readingStats(historical,2026).rereads,2);
assert.equal(api.readingStats(historical,2026).finished.length,1);
assert.equal(api.readingStats(historical,2026,6).completedReads,1);
assert.equal(api.awardCandidates(historical,2026,"book").length,1);
assert.equal(api.wrap(historical,2025).finished.length,1);
const html=read("index.html"),sw=read("service-worker.js");
// Verify current versioned references and exact matching precache entries, not old release tags.
for(const name of ["book-journal.js","book-journal.css","skills.js","library.js","cloud-save.js","activity-log.js"]) {
  const pattern=new RegExp('(?:src|href)="('+name.replace(".","\\.")+'\\?v=[^"]+)"');
  const asset=html.match(pattern)?.[1];
  assert.ok(asset,name+" versioned reference missing");
  assert.ok(sw.includes('"./'+asset+'"'),asset+" precache mismatch");
}
assert.ok(html.indexOf("book-journal.js?v=0.31.4-qol3")<html.indexOf("skills.js?v="));
assert.ok(read("skills.js").includes("bookJournalRewardIds.has(reward.id)"));
assert.ok(read("bullet-journal-collections.js").includes("data-open-book-journal"));
console.log("Book Journal: 12 milestones, 75 XP/coins, 31 distinct Skill XP, receipt recovery, no repeat awards, no quote rewards, Wrapped and PWA wiring passed.");

// The collected journal includes real reviews and completed/DNF entries, not a tags-only TBR.
const collected={bookLibrary:{items:[
  {id:"done",title:"A finished book",status:"finished"},
  {id:"dnf",title:"A DNF",status:"dnf"},
  {id:"tbr",title:"Tagged only",status:"want"},
  {id:"rated",title:"In progress",status:"reading"},
  {id:"blank",title:"No journal",status:"want"}
]},bookJournalV1:{entries:[
  {bookId:"tbr",tags:["Fantasy"]},{bookId:"rated",ratings:{overall:4}},
  {bookId:"archived",book:{title:"Archived",status:"finished"},prompts:{review:"Keep"}}
]}};
assert.deepEqual(Array.from(api.reviewIndexRows(collected),r=>r.bookId).sort(),["archived","dnf","done","rated"]);

const trackerFixture={bookLibrary:{items:[
  {id:"b",title:"Example",createdAt:"2026-02-01",status:"finished",finishedAt:"2026-02-03"}
],logs:[
  {bookId:"b",date:"2026-02-02",pages:20},{bookId:"b",date:"2026-02-02",pages:31},{bookId:"b",date:"2026-02-03",volumes:1},
  {bookId:"b",date:"2025-12-31",pages:500},{bookId:"b",date:"2026-02-30",pages:99}
]},bookJournalV1:{entries:[{bookId:"b",updatedAt:"2026-02-05",notes:[{date:"2026-02-04",text:"A note"}]}]}};
const tracker=api.readingActivity(trackerFixture,2026);
assert.equal(tracker.size,5);
assert.equal(tracker.get("2026-02-02").pages,51);
assert.equal(tracker.get("2026-02-02").sessions,2);
assert.equal(api.pageTone(51),3);
assert.equal(tracker.get("2026-02-03").volumes,1);
assert.equal(tracker.get("2026-02-03").finished.length,1);
assert.equal(tracker.get("2026-02-04").diary.length,1);
assert.equal(tracker.get("2026-02-05").journal.length,1);
assert.equal(tracker.get("2026-02-01").added.length,1);
assert.equal(tracker.has("2026-03-02"),false);

const annual={bookLibrary:{items:[
  {id:"a",title:"The Amber Book",author:"Writer",status:"finished",finishedAt:"2027-01-03"},
  {id:"b",title:"Blue Book",author:"Writer",status:"finished",finishedAt:"2026-12-30"},
  {id:"c",title:"Cedar Book",author:"Writer",status:"finished",finishedAt:"2027-06-02",readingHistory:[{id:"first",finishedAt:"2027-01-05"},{id:"again",reread:true,finishedAt:"2027-06-02"}]},
  {id:"u",title:"Unknown",status:"finished"}
]},bookJournalV1:{entries:[{bookId:"a",tags:["Golden Retriever"]}]}};
const challengeState={custom:[],hidden:[],completed:{}};
assert.equal(api.challengeReadRows(annual).length,3);
assert.equal(api.challengeLetter("The Amber Book"),"A");
assert.equal(api.challengeLetter("Die Ära"),"A");
assert.equal(api.challengeLetter("123"),"");
const golden=api.challengeTasks(challengeState,"romance")[0];
assert.deepEqual(Array.from(api.challengeBooks(annual,"romance",golden),b=>b.id),["a"]);
assert.deepEqual(Array.from(api.challengeBooks(annual,"romance",golden,"",true),b=>b.id),["a","c"]);
const letter=api.challengeTasks(challengeState,"alphabet")[0];
assert.deepEqual(Array.from(api.challengeBooks(annual,"alphabet",letter),b=>b.id),["a"]);
assert.equal(api.challengeProgress(challengeState,"alphabet").total,26);
for(const key of ["dragon","cover","heart","short"])challengeState.completed["bingo:"+key]={title:"Read"};
assert.equal(api.bingoLines(challengeState),1);
// The corrected 4x4 board preserves the old across-spread arrangement.
const bingoRows=[
  ["dragon","cover","heart","short"],
  ["friend","reread","surprise","manga"],
  ["magic","newauthor","winter","series"],
  ["shelf","laugh","quote","world"]
];
const bingoPatterns=[...bingoRows,...bingoRows[0].map((_,c)=>bingoRows.map(r=>r[c])),bingoRows.map((r,i)=>r[i]),bingoRows.map((r,i)=>r[3-i])];
const bingoState=keys=>({completed:Object.fromEntries(keys.map(k=>["bingo:"+k,{title:"Read"}]))});
for(const pattern of bingoPatterns){
  assert.equal(api.bingoLines(bingoState(pattern)),1);
  assert.equal(api.bingoLines(bingoState(pattern.slice(0,3))),0);
}
assert.equal(api.bingoLines(bingoState(bingoRows.flat())),10);


const favoritesFixture={bookLibrary:{items:[
  {id:"a",title:"A book",author:"Writer A",status:"finished"},
  {id:"b",title:"B book",author:" writer  a ",status:"want"}
]},bookJournalV1:{entries:[
  {bookId:"a",characters:[{id:"hero",name:"Hero A"}],quotes:[{id:"q1",text:"A quote",favorite:true},{id:"q2",text:"Another quote"}]},
  {bookId:"b",characters:[{id:"hero",name:"Hero B",favorite:true}]}
],personalFavorites:{books:[{bookId:"a"},{bookId:"missing",title:"Lost book"}],authors:[{key:"writer a",name:"Writer A"}],boyfriends:[{bookId:"a",characterId:"hero",name:"Hero A"}]}}};
const selectedFavorites=kind=>Array.from(api.favoriteRows(favoritesFixture,kind).filter(r=>r.selected),r=>r.title);
assert.deepEqual(selectedFavorites("books"),["A book","Lost book"]);
assert.equal(api.favoriteRows(favoritesFixture,"authors").length,1);
assert.equal(api.favoriteRows(favoritesFixture,"authors")[0].books.length,2);
assert.deepEqual(selectedFavorites("boyfriends"),["Hero A"]);
assert.deepEqual(selectedFavorites("quotes"),["A quote"]);
assert.notEqual(api.characterKey("a","hero"),api.characterKey("b","hero"));
assert.equal(api.personalFavorites({}).books.length,0);

const moodFixture={bookJournalV1:{moodBoards:[{bookId:null,paper:"rose",items:[{id:"note",kind:"note",text:"Keep me"}]},{bookId:"b",paper:"sage",items:[]}]}};
assert.equal(api.moodBoard(moodFixture).items[0].text,"Keep me");
assert.equal(api.moodBoard(moodFixture,"b").paper,"sage");
assert.equal(api.moodBoard(moodFixture,"unknown").items.length,0);
assert.equal(api.moodBoard({}).paper,"linen");
assert.equal(api.moodGeometry({x:-10,y:110,width:300,angle:500}).width,85);
assert.equal(api.moodGeometry({x:-10,y:110,width:300,angle:500}).angle,180);

const combined={schema:"life-rpg-book-notes-v1",bookId:normal.bookId,prompts:{review:"My review",loved:"The setting"},tagGroups:{character:["Grumpy MMC","Grumpy (MMC)","grumpy"]},characters:[{name:"Example",whyILoveThem:"Kind"}]};
const unified=api.prepareImport("Here is your export:\n```json\n"+JSON.stringify(combined)+"\n```",{...normal,prompts:{},tags:[],tagGroups:{},characters:[]},b);
assert.equal(unified.next.prompts.review,"My review");
assert.equal(unified.next.characters[0].whyILoveThem,"Kind");
assert.deepEqual(Array.from(unified.next.tagGroups.character),["Grumpy (MMC)","Grumpy"]);
assert.equal(api.prepareImport(JSON.stringify(combined),unified.next,b).changes.length,0);
assert.equal(api.canonicalTag("MMC Grumpy","character"),"Grumpy (MMC)");
assert.equal(api.canonicalTag("slow-burn","relationship"),"Slow Burn");

// C1/C2: explicit context independent of catalogue status and safe Markdown.
const completed={...b,status:"finished",readingHistory:[{id:"reread",reread:true}]};
const ctx={stage:"finished",reread:true}, fresh=t.blank(b.id,completed);
const generated=t.importPrompt({...fresh,reflectionContext:ctx},completed);
assert.ok(generated.includes('"reread": true'));
assert.ok(!generated.includes('"first": ""'));
assert.ok(!generated.includes('"theories": ""'));
assert.ok(generated.includes('"rereadDiscoveries": ""'));
assert.ok(t.importPrompt({...fresh,reflectionContext:{stage:"reading",reread:false}},completed).includes('"theories": ""'));
const dnfPrompt=t.importPrompt({...fresh,reflectionContext:{stage:"dnf",reread:false}},completed);
assert.ok(dnfPrompt.includes('"stopped": ""'));assert.ok(!dnfPrompt.includes('"final": ""'));
const structured={schema:"life-rpg-book-notes-v1",bookId:b.id,reflectionContext:ctx,prompts:{first:"Expected a slow beginning.",thoughts:"I enjoyed the growth.",characters:"The caring lead stayed with me.",moments:"A funny scene.",review:"An unrelated observation.",rereadReason:"I wanted to revisit this story."}};
const previewC=api.prepareImport(JSON.stringify(structured),fresh,completed);
assert.equal(JSON.stringify(previewC.next.reflectionContext),JSON.stringify(ctx));
for(const [k,v] of Object.entries(structured.prompts))assert.equal(previewC.next.prompts[k],v);
assert.equal(api.prepareImport(JSON.stringify(structured),JSON.parse(JSON.stringify(previewC.next)),{...completed,status:"reading"}).changes.length,0);
assert.equal(fresh.reflectionContext,undefined);
assert.throws(()=>api.prepareImport(JSON.stringify({...structured,reflectionContext:{stage:"bad",reread:true}}),fresh,completed),/Invalid reflectionContext/);
// UX3 — real prompt checklist and targeted, additive completion.
const ux3book={...completed,readingHistory:[{id:"round-first",reread:false},{id:"round-second",reread:true}]};
const ux3record={...t.blank(b.id,ux3book),reflectionContext:ctx,prompts:{rereadReason:"I wanted comfort.",review:"Private existing review."},ratings:{overall:4.5},rereadNotes:[{readId:"round-first",text:"Older note",rating:4},{readId:"round-second",text:"Existing round note",prompts:{rereadReason:"I wanted to revisit the ending."},interviewStatus:{rereadPerspective:"skipped"}}],characters:[{id:"c",name:"Hero"}]};
const originalUX3=JSON.stringify(ux3record);
const ux3whole=t.importPrompt(ux3record,ux3book);
for(const expected of ["FIRST wait","Ask ALL still relevant open questions","WAIT for my reply","NEVER output final JSON","rereadReason | answered","rereadDiscoveries | open","rereadFavorites | open","first | not_applicable","theories | not_applicable"])assert.ok(ux3whole.includes(expected),expected);
assert.ok(!ux3whole.includes("Private existing review."));
const completeUX3=t.importPrompt(ux3record,ux3book,{complete:true,readId:"round-second"});
for(const expected of ['"readId": "round-second"','"interviewMode": "complete"',"rereadReason | answered","rereadPerspective | skipped","rereadDiscoveries | open"])assert.ok(completeUX3.includes(expected),expected);
assert.ok(!completeUX3.includes('"rereadReason": ""'));assert.ok(!completeUX3.includes("Existing round note"));
assert.ok(t.importPrompt(ux3record,ux3book,{complete:true,readId:"round-second",includeText:true}).includes("Existing round note"));
assert.ok(!t.importPrompt(ux3record,ux3book,{complete:true,readId:"round-second",includeText:true}).includes("Private existing review."));
const ux3payload={schema:"life-rpg-book-notes-v1",bookId:b.id,reflectionContext:ctx,readId:"round-second",interviewMode:"complete",prompts:{rereadReason:"Must not overwrite",rereadDiscoveries:"I noticed the early hints.",rereadFavorites:""},interviewStatus:{rereadFavorites:"skipped"}};
const completedUX3=api.prepareImport(JSON.stringify(ux3payload),ux3record,ux3book);
assert.equal(JSON.stringify(ux3record),originalUX3);
assert.equal(completedUX3.next.rereadNotes[1].prompts.rereadReason,ux3record.rereadNotes[1].prompts.rereadReason);
assert.equal(completedUX3.next.rereadNotes[1].prompts.rereadDiscoveries,"I noticed the early hints.");
assert.equal(completedUX3.next.rereadNotes[1].interviewStatus.rereadFavorites,"skipped");
assert.equal(JSON.stringify(completedUX3.next.prompts),JSON.stringify(ux3record.prompts));
assert.equal(JSON.stringify(completedUX3.next.ratings),JSON.stringify(ux3record.ratings));
assert.equal(JSON.stringify(completedUX3.next.rereadNotes[0]),JSON.stringify(ux3record.rereadNotes[0]));
assert.equal(api.prepareImport(JSON.stringify(ux3payload),JSON.parse(JSON.stringify(completedUX3.next)),ux3book).changes.length,0);
for(const invalid of [{readId:"no-such-round"},{ratings:{overall:1}},{interviewStatus:{rereadFavorites:"answered"}},{reflectionContext:{stage:"dnf",reread:true}}])assert.throws(()=>api.prepareImport(JSON.stringify({...ux3payload,...invalid}),ux3record,ux3book));
const oldComplete={schema:"life-rpg-book-notes-v1",bookId:b.id,reflectionContext:ctx,interviewMode:"complete",prompts:{rereadReason:"",rereadDiscoveries:"New detail.",first:"Not relevant."}};
const oldResult=api.prepareImport(JSON.stringify(oldComplete),ux3record,ux3book);
assert.equal(oldResult.next.prompts.rereadReason,ux3record.prompts.rereadReason);
assert.equal(oldResult.next.prompts.rereadDiscoveries,"New detail.");assert.equal(oldResult.next.prompts.first,undefined);
assert.ok(dnfPrompt.includes("stopped | open"));assert.ok(dnfPrompt.includes("final | not_applicable"));
assert.ok(t.importPrompt({...fresh,reflectionContext:{stage:"reading",reread:false}},completed).includes("theories | open"));
const mdWindow={};vm.runInNewContext(read("journal-markdown.js"),{window:mdWindow});
const md=mdWindow.LifeRPGJournalMarkdown,markdown="# Heading\n**bold** and *italic* and ~~old~~\n> quote\n---\n1. item\n- bullet\n- [x] done\n<script>alert(1)</script>";
const marked=md.render(markdown);
for(const tag of ["h1","strong","em","del","blockquote","hr","ol","ul","input"])assert.ok(marked.includes("<"+tag),tag);
assert.ok(marked.includes("&lt;script&gt;"));assert.ok(!marked.includes("<script>"));
const block=md.blocks("**abcdef**")[0];
assert.ok(md.fragment(block,0,3).includes("<strong>abc</strong>"));
assert.ok(md.fragment(block,3,6).includes("<strong>def</strong>"));
assert.equal(md.blocks("old plain text\nsecond line")[0].chars.join(""),"old plain text\nsecond line");


// Retaining two receipts for the same milestone does not lose either Skill event.
{
  const a={bookId:"merge-target",receipts:{writing50:{eventId:"target-event",at:"2026-12-01",skillXP:2,skillId:"language-expression"}}};
  a.mergedReceiptHistory=[{bookId:"merge-source",key:"writing50",receipt:{eventId:"source-event",at:"2026-12-02",skillXP:2,skillId:"language-expression"}}];
  assert.equal(api.skillReceipts({bookJournalV1:{entries:[a]}}).length,2);
}
{
  const input="# One\n## Two\n### Three\n#### Four\n##### Five\n###### Six\n**Paragraph**\n\nAnother paragraph\n- [x] done\n";
  const blocks=md.blocks(input,true);
  assert.deepEqual(Array.from(blocks.slice(0,6),b=>b.kind),["h1","h2","h3","h4","h5","h6"]);
  assert.equal(Array.from(blocks,b=>input.slice(b.sourceStart,b.sourceEnd)).join(""),input);
  assert.equal(input.slice(blocks[6].sourceStart,blocks[6].sourceEnd),"**Paragraph**\n\n");
  assert.ok(md.render(input).includes("<h6"));
}

