const test=require('node:test');
const assert=require('node:assert/strict');
const api=require('../todoist-integration.js');
const reward=require('../todoist-reward-bridge.js');
const core=require('../todoist-read-core.js');
const date=()=>new Date().toISOString();
const actor={uid:'uid',deviceId:'mac',ready:true};
function fixture({bound=true,lock=true,failCommit=false}={}){
 const state={rewardLedger:{events:[]}}, trace=[];
 const start=new Date(Date.now()-60000).toISOString();
 if(bound)reward.initialize(state,{...actor,accountId:'42',at:start});
 const body={app:{getState:()=>state,saveState:()=>{trace.push('save');return true;},awardActivity:s=>{trace.push('award');state.rewardLedger.events.push({...s,id:'reward-1'});return {eventId:'reward-1'};}},
  skills:{registry:[{id:'home-tidying',realm:'Home',label:'Tidying'}]},rewards:reward,
  guard:{prepare:async()=>{trace.push('prepare');return actor;},commit:async()=>{trace.push('commit');if(failCommit)throw Error('Cloud not confirmed');return true;}},
  locks:{request:async(n,o,fn)=>fn(lock?{}:null)},
  client:{account:async()=>({accountId:'42',activityLog:true}),activities:async({since,until})=>({accountId:'42',since,until,events:[{eventId:'todoist:42:activity:1',taskId:'a',kind:'completed',at:new Date(Date.now()-2000).toISOString(),projectId:'p'}]}),
  task:async()=>({id:'a',labels:[],due:null,content:'Wohnung aufräumen'}),completedTasks:async()=>[]}};
 return {state,trace,body};
}
test('first opt-in binds active cloud account before any payout',async()=>{
 const x=fixture({bound:false});const r=await api.runSync({...x.body,connect:true});
 assert.equal(r.connected,true);assert.equal(x.state.todoistRewardBridgeV2.deviceId,'mac');assert.ok(!x.trace.includes('award'));assert.deepEqual(x.trace.slice(-2),['save','commit']);
});
test('existing import checks cloud and confirms new receipt after award',async()=>{
 const x=fixture();const r=await api.runSync(x.body);assert.equal(r.paid,1);
 assert.ok(x.trace.indexOf('commit')<x.trace.indexOf('award'));assert.equal(x.trace.at(-1),'commit');
 assert.equal((await api.runSync(x.body)).paid,0);
});
test('lock unavailable, cloud commit failure and different device cannot award',async()=>{
 for(const fixtureArgs of [{lock:false},{failCommit:true}]){
  const x=fixture(fixtureArgs);await assert.rejects(api.runSync(x.body));assert.ok(!x.trace.includes('award'));
 }
 const x=fixture();x.state.todoistRewardBridgeV2.deviceId='iphone';
 await assert.rejects(api.runSync(x.body),/another/);assert.ok(!x.trace.includes('award'));
});
test('missing active task falls back to actual completed items; missing recurrence is not guessed',async()=>{
 const now=date(),at=new Date(Date.now()-10000).toISOString();
 const events=[{taskId:'a',kind:'completed',at},{taskId:'b',kind:'completed',at}];
 const details=await api.collectDetails({task:async()=>{const err=Error();err.status=404;throw err;},
 completedTasks:async()=>[{id:'a',labels:[],due:null,content:'Test'},{id:'b',labels:[]}]},events,now,{a:'home-tidying'});
 assert.equal(details.a.isRecurring,false);assert.equal(details.a.skillId,'home-tidying');assert.equal(details.b,undefined);
});
test('archive pagination uses items and only GET',async()=>{
 let n=0;
 const client=core.createClient({authorization:{access_token:'test',scope:'data:read',token_type:'Bearer'},fetchImpl:async(url,opts)=>{
  assert.equal(new URL(url).pathname,'/api/v1/tasks/completed/by_completion_date');assert.equal(opts.method,'GET');
  return {ok:true,json:async()=>({items:[{id:String(++n)}],next_cursor:n===1?'next':null})};
 }});
 const items=await client.completedTasks({since:new Date(Date.now()-60000).toISOString(),until:date()});assert.equal(items.length,2);
});
test('metadata lookup error stops processing, preserving watermark',async()=>{
 const x=fixture(), before=x.state.todoistRewardBridgeV2.through;
 x.body.client.task=async()=>{const err=Error('rate limited');err.status=429;throw err;};
 await assert.rejects(api.runSync(x.body),/rate limited/);assert.equal(x.state.todoistRewardBridgeV2.through,before);assert.ok(!x.trace.includes('award'));
});
test('published OAuth callback, versioned PWA assets and settings wiring agree',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
 const index=read('index.html'),sw=read('service-worker.js'),meta=JSON.parse(read('todoist-oauth-client.json'));
 assert.equal(meta.token_endpoint_auth_method,'none');
 assert.equal(meta.redirect_uris[0],'https://ttratkb.github.io/life-rpg/todoist-oauth-callback.html');
 assert.ok(read('todoist-oauth-callback.html').includes('location.replace'));
 assert.ok(index.includes('history.replaceState'));
 for(const file of ['todoist-read-core.js','todoist-reward-bridge.js','todoist-integration.js','skills.js','cloud-save.js','pwa.js']){
  const asset=index.match(new RegExp('src="('+file.replace(".","\\.")+'\\?v=[^"]+)"'))?.[1];assert.ok(asset,file);assert.ok(sw.includes('"./'+asset+'"'),asset);
 }
 assert.ok(sw.includes('url.pathname.endsWith("/todoist-oauth-callback.html")'));
 assert.ok(index.includes('id="todoistRewardSettings"'));
});
test('header shortcut opens the same authorization flow and remembers Base Camp return',async()=>{
 const nodes=new Map();
 function node(id){if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,dataset:{},handlers:{},setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this.handlers[k]=fn;},replaceChildren(){}});return nodes.get(id);}
 let stored,assigned,toast;
 const state={};
 const w={document:{getElementById:node,addEventListener(){}},addEventListener(){},
  LifeRPGApp:{getState:()=>state,showToast:s=>toast=s},
  LifeRPGTodoistRead:{beginAuthorization:async()=>({attempt:{state:'expected'},url:'https://app.todoist.com/oauth/authorize'})},
  LifeRPGTodoistRewards:{},LifeRPGSkills:{registry:[]},
  LifeRPGTodoistSyncGuard:{prepare:async()=>({uid:'uid',deviceId:'mac'})},
  navigator:{locks:{request(){}}},location:{origin:'https://ttratkb.github.io',pathname:'/life-rpg/',assign:v=>assigned=v},
  sessionStorage:{setItem:(k,v)=>stored=JSON.parse(v)}};
 api.mount(w);
 const quick=node('todoistQuickButton');
 assert.equal(quick['aria-label'],'Connect Todoist');
 await quick.handlers.click();
 assert.equal(stored.returnTo,'basecamp');assert.equal(assigned,'https://app.todoist.com/oauth/authorize');assert.equal(quick.disabled,true);
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 assert.ok(html.indexOf('id="todoistQuickButton"')>html.indexOf('id="cloudStatusButton"'));
});

test('Apply imports an existing pending completion immediately, saves mapping and never pays twice',async()=>{
 const x=fixture();x.body.client.task=async()=>({id:'a',labels:[],due:null,content:'Krankmeldung abholen'});
 assert.equal((await api.runSync(x.body)).pending,1);
 x.body.client.activities=async({since,until})=>({accountId:'42',since,until,events:[]});
 let refreshed=0;x.body.app.renderAll=()=>refreshed++;
 const r=await api.runSync({...x.body,mapping:{key:'taskSkills',id:'a',skill:'home-tidying'}});
 assert.equal(r.paid,1);assert.equal(r.pending,0);assert.equal(refreshed,1);
 assert.equal(x.state.todoistRewardBridgeV2.taskSkills.a,'home-tidying');
 assert.equal(x.trace.at(-1),'commit');
 assert.equal((await api.runSync(x.body)).paid,0);
});
test('project mapping immediately resolves pending tasks and applies to subsequent tasks',async()=>{
 const x=fixture();x.body.client.task=async(id)=>({id,labels:[],due:null,content:'Unknown',project_id:'p'});
 assert.equal((await api.runSync(x.body)).pending,1);
 x.body.client.activities=async({since,until})=>({accountId:'42',since,until,events:[]});
 const r=await api.runSync({...x.body,mapping:{key:'projectSkills',id:'p',skill:'home-tidying'}});
 assert.equal(r.paid,1);assert.equal(r.pending,0);
 x.body.client.activities=async({since,until})=>({accountId:'42',since,until,events:[{eventId:'todoist:42:activity:2',taskId:'b',kind:'completed',at:new Date(Date.now()-1000).toISOString(),projectId:'p'}]});
 assert.equal((await api.runSync(x.body)).paid,1);
});
test('Apply never awards a pending event without verified task metadata',async()=>{
 const x=fixture();x.body.client.task=async()=>({id:'a',labels:[]});
 assert.equal((await api.runSync(x.body)).pending,1);
 x.body.client.activities=async({since,until})=>({accountId:'42',since,until,events:[]});
 const r=await api.runSync({...x.body,mapping:{key:'taskSkills',id:'a',skill:'home-tidying'}});
 assert.equal(r.paid,0);assert.equal(r.pending,1);
 assert.equal(x.state.todoistRewardBridgeV2.taskSkills.a,'home-tidying');
});
