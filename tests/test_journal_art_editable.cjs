'use strict';
// Verifies that the artistic page is a *live editor*, not a static screenshot.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const index=read('index.html'),book=read('bullet-journal-book.js'),art=read('journal-art-editable.js');
const css=read('journal-art-editable.css'),background=read('journal-art-background-v2.css');
const sw=read('service-worker.js');
for(const file of ['bullet-journal-book.js','journal-art-editable.js','journal.js','pwa.js','service-worker.js']){
 const run=spawnSync(process.execPath,['--check',path.join(root,file)],{encoding:'utf8'});
 assert.equal(run.status,0,file+': '+run.stderr);
}
assert.match(background,/data:image\/webp;base64,/);
assert.ok(background.length>200000,'Illustrated page background is unexpectedly missing');
assert.match(index,/journal-art-background-v2\.css\?v=0\.31\.4-artpaper1/);
assert.match(index,/journal-art-editable\.css\?v=0\.31\.4-artpaper1/);
assert.match(index,/journal-art-editable\.js\?v=0\.31\.4-journalpaper2/);
assert.match(sw,/journal-art-background-v2\.css\?v=0\.31\.4-artpaper1/);
assert.match(sw,/journal-art-editable\.css\?v=0\.31\.4-artpaper1/);
assert.match(sw,/journal-art-editable\.js\?v=0\.31\.4-journalpaper2/);
assert.match(book,/window\.LifeRPGJournalArtSpread\.init\(bookView\)/);
assert.match(book,/let illustrated=false/);
assert.match(art,/function destroy\(\)/);
assert.match(book,/window\.LifeRPGJournalArtSpread\?\.render\?\.\(activeDay,view\)/);
assert.match(art,/target\.replaceChildren\(input\)/);
assert.match(art,/field==="gratitude" \? \(\$\(more,selector\)\|\|\$\(view,selector\)\)/);
assert.match(art,/data-bj-art="gratitude"|gratitude:"#bjBookPrompt-gratitude"/);
assert.match(art,/bookNote:"#bjBookText"/);
assert.match(art,/focusText:"#bjExtra-focusText"/);
assert.match(art,/intentionText:"#bjExtra-intentionText"/);
assert.match(art,/happyMomentsText:"#bjExtra-happyMomentsText"/);
assert.doesNotMatch(art,/awardActivity|awardPendingReflectionRewards/,'Art module must not pay rewards');
assert.match(art,/getReflectionRewardPreview/,'Only canonical read-only reward preview is allowed');
assert.match(css,/overflow-x:auto/,'Small screens must be horizontally scrollable');
assert.match(css,/\.bj-art-enabled > \.bj-book-page/,'Native book remains a fallback');
console.log('Art journal: image-backed genuine editors, canonical saved fields, PWA and fallback verified.');

// Phase 3: project the actual Activity Log without mutations or reward writes.
{
 const vm=require('node:vm'),day='2020-04-17',at=day+'T12:00:00',other='2020-04-16';
 const state={
   journal:{entries:{[day]:{mood:'Cozy',health:{symptoms:['headache']}}}},
   dailyPlanner:{days:{[day]:{checkIn:{energy:'Low'}},[other]:{checkIn:{stress:'High'}}}},
   habits:{items:[{id:'h',name:'Tea'}],completions:[{id:'h1',habitId:'h',date:day}]},
   timeTracking:{entries:[{id:'t',endAt:at,minutes:12,categoryId:'recovery',label:'Intentional unwind · coloring',taskLinks:[{taskId:'a',title:'Paint',status:'done'}]}]},
   bookLibrary:{items:[{id:'b',title:'My book'}],logs:[{id:'b1',bookId:'b',date:day,pages:12,rewardEventId:'r'}]},
   gameLibrary:{items:[{id:'g',title:'My game'}],logs:[{id:'g1',gameId:'g',date:day,amount:2,unitLabel:'levels'}]},
   completionLog:[{id:'q',questId:'q',questName:'Read quest',at,rewardEventId:'dupe'}],
   rewardLedger:{events:[{id:'r',source:'library',sourceId:'b',label:'Book reward',at},{id:'dupe',source:'quest',label:'Quest reward',at,duplicate:true,duplicateOf:'r'},{id:'finish',source:'book-finish',label:'Finish bonus',at},{id:'journal-overview-game',source:'game',label:'Synthetic game session',at},{id:'s',source:'sound-garden-reflection',label:'Sound reward',at}]},
   soundGarden:{history:[{key:'s',title:'Song title',artist:'Artist',status:'liked',at,rewardEventId:'s'}]},
   taskProjectsV1:{taskActivityV1:[{id:'x',at,status:'done',title:'Other task'}]}
 };
 const window={LifeRPGApp:{getState:()=>state,saveState:()=>{throw Error('Projection must not save');}},LifeRPGJournal:{getEntry:()=>({})},addEventListener(){}};
 const document={readyState:'loading',getElementById:()=>null,addEventListener(){}};
 const ctx=vm.createContext({window,document,console,Date});
 vm.runInContext(read('activity-log.js'),ctx);vm.runInContext(book,ctx);
 const project=key=>JSON.parse(JSON.stringify(window.LifeRPGBulletJournalBook.projectDay(key)));
 const before=JSON.stringify(state),groups=project(day),flat=JSON.stringify(groups);
 for(const value of ['Cozy','Low','Tea','coloring','My book','My game','Synthetic game session','Song title','Other task','Paint'])assert.ok(flat.includes(value),value);
 for(const value of ['High','Headache','Read quest','Finish bonus','Book reward','Sound reward'])assert.ok(!flat.includes(value),value);
 assert.equal(groups.filter(g=>g.id==='creative').length,1);assert.equal(groups.filter(g=>g.id==='time').length,0);
 assert.equal(groups.find(g=>g.id==='book').items.length,1);
 assert.ok(JSON.stringify(project(other)).includes('High'));
 assert.equal(JSON.stringify(state),before);
 state.journal.dailyOverviewModulesV1={book:false,symptoms:true};
 assert.ok(!JSON.stringify(project(day)).includes('My book'));
 assert.ok(JSON.stringify(project(day)).includes('Headache'));
 state.bookLibrary.logs[0].pages=24;state.journal.dailyOverviewModulesV1.book=true;
 assert.ok(JSON.stringify(project(day)).includes('24 pages'));
 assert.deepEqual(project('2020-04-15'),[]);
}
// Exercise the real consent/read functions in isolation, with synthetic auth.
{
 const vm=require('node:vm'),storage=new Map(),auth={currentUser:{uid:'A'}},cloud={uid:'A',ready:true};
 const window={LifeRPGHealthImportCore:{},LifeRPGCloudStatus:{snapshot:()=>cloud},dispatchEvent(){}};
 const ctx=vm.createContext({window,document:{getElementById:()=>null},navigator:{onLine:false},getApps:()=>[1],getApp:()=>1,getAuth:()=>auth,getFirestore:()=>({}),Event:class{},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
 vm.runInContext(read('health-bridge-dz44.js').replace(/^import .*$/gm,'')+"\nuser={uid:'A'};days.set('2020-04-17',{imported:{steps:0,sleepMinutes:420,activeKcal:200},wellbeing:{periodCramps:'mild'}});",ctx);
 const api=window.LifeRPGHealthJournalDays,plain=v=>JSON.parse(JSON.stringify(v));
 assert.deepEqual(plain(api.get('2020-04-17')),{});
 api.setEnabled('health',true);
 assert.deepEqual(plain(api.get('2020-04-17')),{sleepMinutes:420,steps:0});
 assert.deepEqual(plain(api.get('2020-04-16')),{});
 api.setEnabled('symptoms',true);assert.equal(api.get('2020-04-17').periodCramps,'mild');
 api.setEnabled('health',false);assert.equal(api.get('2020-04-17').steps,undefined);
 auth.currentUser={uid:'B'};cloud.uid='B';
 assert.deepEqual(plain(api.get('2020-04-17')),{});
 vm.runInContext("user={uid:'B'};days=new Map()",ctx);
 assert.equal(api.isEnabled('symptoms'),false);
}

// Phase 4: strict external contract and lossless preview/merge, without a save.
(async()=>{
 const vm=require('node:vm'),{webcrypto}=require('node:crypto'),window={};
 vm.runInNewContext(read('journal-personal-writing.js'),{window,crypto:webcrypto,TextEncoder});
 const api=window.LifeRPGPersonalWriting,plain=v=>JSON.parse(JSON.stringify(v));
 const schema='life-rpg-personal-journal-v1',date='2024-02-29',known=new Set(['builtin-checkout-1']);
 const raw={schema,date,reflection:'Meine Reflexion <script>literal</script> 🌸',sections:{highlights:['Tea','Tea'],ideas:['Idea'],ignored:['secret']},promptAnswers:[{question:'Question?',answer:'Answer',promptId:'unknown'}],taskSuggestions:[{title:'Finish',action:'complete',dueDate:'2024-03-01',durationMinutes:20,project:'Home'}],health:{steps:100},rewardLedger:{}};
 const checked=api.validate(JSON.stringify(raw),known),p=plain(checked.payload);
 assert.equal(checked.warnings.length,4);assert.ok(!('health' in p));assert.ok(!('promptId' in p.promptAnswers[0]));
 for(const invalid of ['{','[]',{...raw,schema:'bad'},{...raw,date:'2023-02-29'},{schema,date},{schema,date,reflection:10},{schema,date,sections:{ideas:'wrong'}},{schema,date,promptAnswers:[{question:'q',answer:2}]},{schema,date,taskSuggestions:[{title:'task',action:'delete'}]},{schema,date,taskSuggestions:[{title:'task',action:'create',durationMinutes:0}]},{schema,date,reflection:'x'.repeat(60001)}])assert.throws(()=>api.validate(invalid,known));
 assert.equal(api.validate({schema,date,reflection:'ä'.repeat(20000)},known).payload.reflection.length,20000);
 const entry={date,bookNote:'Old note',mood:'Cozy',gratitude:'Keep',dailySpreadV1:{focusText:'Keep'},personalJournalV1:{sections:{highlights:['Tea'],insights:['Keep insight']},promptAnswers:[{id:'a',question:'Question?',answer:'Old answer'}],taskSuggestions:[{id:'t',title:'Finish',action:'complete',durationMinutes:10}],importReceipts:['old']}};
 const old=JSON.stringify(entry);let n=0,id=()=>String(++n);
 const merge=api.makePlan(entry,p,'merge',{},id);assert.equal(merge.conflicts.length,3);
 const choices=Object.fromEntries(merge.conflicts.map(c=>[c.key,'both']));
 const combined=plain(api.makePlan(entry,p,'merge',choices,id));
 assert.equal(combined.next.sections.highlights.length,1);assert.equal(combined.next.promptAnswers.length,2);assert.equal(combined.next.taskSuggestions.length,2);
 assert.ok(combined.reflection.includes('Old note'));assert.equal(combined.next.sections.insights[0],'Keep insight');assert.equal(combined.next.importReceipts[0],'old');
 const replaced=plain(api.makePlan(entry,{schema,date,sections:{highlights:['New']}},'replace',{},id));
 assert.equal(replaced.reflection,'Old note');assert.deepEqual(replaced.next.sections.highlights,['New']);assert.equal(replaced.next.promptAnswers[0].id,'a');assert.equal(replaced.next.sections.insights[0],'Keep insight');
 const appended=api.makePlan(entry,{schema,date,reflection:'New'},'append',{},id);assert.equal(appended.reflection,'Old note\n\nNew');
 assert.equal(JSON.stringify(entry),old);
 const a=await api.fingerprint(p),b=await api.fingerprint({...p,date:p.date});assert.equal(a,b);assert.notEqual(a,await api.fingerprint({...p,date:'2024-03-01'}));
 assert.equal(api.BUILTINS.length,5);assert.equal(new Set(api.BUILTINS.flatMap(c=>c.questions.map(q=>q.id))).size,15);
 assert.ok(api.readingRows(entry).some(x=>x.text.includes('Old answer')));
 console.log('Personal Journal: strict import, merge modes, immutable source, stable fingerprints and prompt IDs verified.');
})().catch(error=>{console.error(error);process.exitCode=1;});

// Phase 5: calendar periods reuse the same filtered daily source data, without writes.
{
 const vm=require('node:vm');
 const event=(id,date)=>({id,source:'game',label:id,at:date+'T12:00:00'});
 const state={journal:{entries:{'2020-12-31':{mood:'Cozy'},'2021-01-01':{energy:'Low'},'2021-01-04':{mood:'Other week'},'2020-02-29':{mood:'Leap day'}}},
   rewardLedger:{events:[event('Old month','2020-12-27'),event('Week start','2020-12-28'),event('New year','2021-01-01'),event('Week end','2021-01-03'),event('Other week','2021-01-04'),event('Leap month','2020-02-29'),event('Not leap month','2020-03-01'),event('DST start','2024-03-31'),event('Next month','2024-04-01')]},
   dailyPlanner:{days:{}},habits:{items:[],completions:[]}};
 const window={LifeRPGApp:{getState:()=>state,saveState:()=>{throw Error('Period projection must not write');}},LifeRPGJournal:{getEntry:()=>({})},addEventListener(){}};
 const document={readyState:'loading',getElementById:()=>null,addEventListener(){}};
 const ctx=vm.createContext({window,document,console,Date});
 vm.runInContext(read('activity-log.js'),ctx);vm.runInContext(book,ctx);
 const api=window.LifeRPGBulletJournalBook,plain=x=>JSON.parse(JSON.stringify(x));
 const before=JSON.stringify(state);
 let week=plain(api.projectPeriod('weekly','2021-01-01','2021-01-03'));
 assert.equal(week.start,'2020-12-28');assert.equal(week.end,'2021-01-03');
 assert.equal(api.isoWeekKey('2020-12-28'),'2020-W53');assert.equal(api.isoWeekKey('2021-01-04'),'2021-W01');
 assert.deepEqual(week.days,['2020-12-28','2020-12-31','2021-01-01','2021-01-03']);
 assert.equal(week.groups.find(g=>g.id==='game').records,3);
 assert.ok(!JSON.stringify(week).includes('Other week'));
 const partial=plain(api.projectPeriod('weekly','2021-01-01','2021-01-01'));
 assert.ok(!JSON.stringify(partial).includes('Week end'));
 const leap=plain(api.projectPeriod('monthly','2020-02-12','2020-03-31'));
 assert.equal(leap.end,'2020-02-29');assert.ok(JSON.stringify(leap).includes('Leap month'));assert.ok(!JSON.stringify(leap).includes('Not leap month'));
 const dst=plain(api.projectPeriod('weekly','2024-03-31','2024-04-02'));
 assert.equal(dst.end,'2024-03-31');assert.ok(JSON.stringify(dst).includes('DST start'));assert.ok(!JSON.stringify(dst).includes('Next month'));
 assert.equal(JSON.stringify(state),before);
 state.journal.dailyOverviewModulesV1={game:false};
 week=plain(api.projectPeriod('weekly','2021-01-01','2021-01-03'));
 assert.deepEqual(week.days,['2020-12-31','2021-01-01']);
 assert.ok(!week.groups.some(g=>g.id==='game'));
 assert.deepEqual(plain(api.projectPeriod('monthly','2020-04-01','2021-01-01')).groups,[]);
 assert.equal(api.projectPeriod('weekly','invalid'),null);
 console.log('Journal period projections: ISO weeks, year rollover, leap day, DST, incomplete periods and module filters verified.');
}
