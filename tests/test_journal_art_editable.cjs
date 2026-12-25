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
