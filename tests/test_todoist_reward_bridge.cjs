const test=require('node:test');
const assert=require('node:assert/strict');
const bridge=require('../todoist-reward-bridge.js');
const start='2026-12-30T00:00:00.000Z', end='2026-12-31T23:59:59.000Z';
const context={accountId:'42',uid:'firebase-user',deviceId:'mac',ready:true};
const e=(n,taskId='A',kind='completed',hour='09')=>({eventId:'todoist:42:activity:'+n,taskId,kind,at:'2026-12-31T'+hour+':00:00.000Z',projectId:'P'});
const batch=(events)=>({accountId:'42',since:start,until:end,events});
const info=(taskId,extra={})=>({taskId,isRecurring:true,labels:[],content:'Wohnung aufräumen',...extra});
const registry=[{id:'home-tidying',realm:'Home',label:'Tidying'},{id:'assessment-feedback',realm:'Work',label:'Assessment'}];
function setup(legacy={}){
  const state={characterXP:100,coins:40,rewardLedger:{events:[]},todoistBridgeV1:legacy};
  bridge.initialize(state,{...context,at:start});
  const specs=[];let saves=0,fail=false;
  const app={getState:()=>state,awardActivity(spec){specs.push(spec);state.characterXP+=spec.xp;state.coins+=spec.coins;
    const eventId='reward-'+specs.length;state.rewardLedger.events.push({...spec,id:eventId});return {eventId};},
    saveState(){saves++;return !fail;}};
  const run=(events,details={},extra={})=>bridge.ingest({app,skills:{registry},context,batch:batch(events),details,...extra});
  return {state,specs,run,fail:()=>{fail=true;},saves:()=>saves};
}
test('distinct recurring completions, undo and recompletion, durable receipts after ledger pruning',()=>{
  const x=setup(), events=[e(1),e(2,'A','completed','10'),e(3,'A','uncompleted','11'),e(4,'A','completed','12'),e(5,'A','completed','13')];
  assert.equal(x.run(events,{A:info('A')}).paid,3);
  assert.equal(x.specs.length,3); assert.equal(x.state.characterXP,118);
  assert.equal(x.specs[0].metadata.skillId,'home-tidying');assert.equal(x.specs[0].metadata.skillXP,6);
  x.state.rewardLedger.events=[];
  assert.equal(x.run(events,{A:info('A')}).paid,0);
});
test('nonrecurring task never rewarded twice; reopen before first import blocks recompletion',()=>{
  const x=setup();
  const events=[e(1,'A'),e(2,'A','completed','10'),e(3,'B','uncompleted','09'),e(4,'B','completed','10')];
  assert.equal(x.run(events,{A:info('A',{isRecurring:false}),B:info('B')}).paid,1);
});
test('legacy receipts, native and school links, labels block without changing old data',()=>{
  const legacy={receipts:{'todoist:A:2026-12-31':{blocked:false}},schoolLinks:{school:{taskId:'B'}},nativeCompletions:{C:{status:'done'}}};
  const x=setup(legacy);
  const old=JSON.stringify(legacy);
  assert.equal(x.run([e(1,'A'),e(2,'B'),e(3,'C'),e(4,'D')],{D:info('D',{labels:['already-rewarded']})}).blocked,4);
  assert.equal(x.specs.length,0); assert.equal(JSON.stringify(legacy),old);
});
test('unmapped or missing details wait durably without advancing past work; later skill selection works',()=>{
  const x=setup();const events=[e(1,'A'),e(2,'A','completed','10'),e(3,'B')];
  const r=x.run(events,{B:info('B')});assert.equal(r.paid,1);assert.equal(r.pending,2);
  assert.equal(x.state.todoistRewardBridgeV2.pending[events[0].eventId].content,undefined);
  assert.equal(x.run([],{A:info('A',{content:'Unclear',skillId:'assessment-feedback'})}).paid,2);
  assert.equal(x.specs[1].realm,'Work');
});
test('wrong device, wrong account, invalid event and history gap cannot mutate',()=>{
  const x=setup(),old=JSON.stringify(x.state);
  assert.throws(()=>x.run([e(1)],{A:info('A')},{context:{...context,deviceId:'iphone'}}),/bound device/);
  assert.throws(()=>x.run([e(1)],{}, {batch:{...batch([e(1)]),accountId:'43'}}),/Invalid/);
  assert.throws(()=>x.run([e(1),{...e(2),eventId:'invalid'}],{A:info('A')}),/Invalid/);
  assert.throws(()=>x.run([],{}, {batch:{...batch([]),since:'2026-12-31T00:00:00.000Z'}}),/non-contiguous/);
  assert.equal(JSON.stringify(x.state),old);assert.equal(x.saves(),0);
});
test('failed save preserves receipts for recovery, no repeat award in memory',()=>{
  const x=setup();x.fail();
  assert.throws(()=>x.run([e(1)],{A:info('A')}),/save failed/);
  x.run([e(1)],{A:info('A')});assert.equal(x.specs.length,1);
});
test('simultaneous opposite transitions defer rather than guess ordering',()=>{
  const x=setup();assert.equal(x.run([e(1),e(2,'A','uncompleted')],{A:info('A')}).pending,2);
  assert.equal(x.specs.length,0);
});
test('explicit labels and project mapping use only valid active registry skills',()=>{
  const x=setup();const details={A:info('A',{labels:['skill:assessment-feedback']}),B:info('B',{content:'unknown'})};
  assert.equal(x.run([e(1,'A'),e(2,'B')],details,{projectSkills:{P:'home-tidying'}}).paid,2);
  assert.equal(x.specs[0].metadata.skillId,'assessment-feedback');
});
test('real skills projection recognizes V2 explicit skill and leaves legacy classifier intact',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const src=fs.readFileSync(require.resolve('../skills.js'),'utf8');
  const start=src.indexOf('  function skillForRewardEvent('),finish=src.indexOf('  function japaneseSkillForKotobaReward(',start);
  assert.ok(start>=0&&finish>start);
  const scope={SKILL_BY_ID:{'home-tidying':registry[0],'assessment-feedback':registry[1]},
    skillForActivityText:()=> 'assessment-feedback',defaultSkillForRealm:()=>null};
  vm.createContext(scope);
  const projection=vm.runInContext(src.slice(start,finish)+'\n(skillForRewardEvent)',scope);
  const row={source:'todoist-completion',realm:'Home',metadata:{todoistRewardVersion:2,skillId:'home-tidying'}};
  assert.equal(projection(row).skillId,'home-tidying');assert.equal(projection(row).xp,3);
  for(const [tier,xp] of [['quick',3],['normal',6],['large',12],['boss',20]])assert.equal(projection({...row,metadata:{...row.metadata,todoistEffort:tier,skillXP:xp}}).xp,xp);
  assert.equal(projection({...row,metadata:{...row.metadata,todoistEffort:'boss',skillXP:999}}).xp,3);
  assert.equal(projection({...row,realm:'Work'}),null);
  assert.equal(projection({...row,metadata:{}}).skillId,'assessment-feedback');
});

test('effort labels award exact base amounts once; no-reward wins and conflicts choose the smaller tier',()=>{
 const x=setup(), rows=[['A',['quick'],3,2],['B',[],6,4],['C',['large'],12,8],['D',['boss'],20,14],['E',['@BOSS','quick'],3,2],['F',['boss','no-reward'],0,0]];
 const events=rows.map(([id],i)=>e(i+1,id));
 const details=Object.fromEntries(rows.map(([id,labels])=>[id,info(id,{labels})]));
 const r=x.run(events,details);assert.equal(r.paid,5);assert.equal(r.blocked,1);
 for(let i=0;i<5;i++){const [, ,xp,coins]=rows[i],spec=x.specs[i];assert.equal(spec.xp,xp);assert.equal(spec.realmXP,xp);assert.equal(spec.coins,coins);assert.equal(spec.metadata.skillXP,xp);}
 assert.equal(x.run(events,details).paid,0);
});
