const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../todoist-read-core.js');
const auth = {access_token:'test-token', token_type:'bearer', scope:'data:read'};
const since = '2026-12-30T00:00:00Z', until = '2027-01-01T00:00:00Z';
const activity = (eventId, type='completed', actor=null, time='2026-12-31T12:00:00Z') =>
  ({id:eventId, object_type:'item', object_id:'TaskA', event_type:type, event_date:time,
    initiator_id:actor, parent_project_id:'proj', extra_data:{content:'Example'}});
const response = body => ({ok:true, json:async()=>body, text:async()=>JSON.stringify(body)});
const account = response({user:{id:'42'},user_plan_limits:{current:{activity_log:true,activity_log_limit:-1}}});
function fixture(pages) {
  const calls = [];
  const client = core.createClient({authorization:auth, fetchImpl:async(url, options)=>{
    calls.push({url,options});
    if (url.endsWith('/sync')) return account;
    return pages.shift();
  }});
  return {client,calls};
}
test('only explicit OAuth read scope accepted',()=>{
  for (const scope of [undefined,'data:read_write','data:read,task:add','data:read data:delete'])
    assert.throws(()=>core.createClient({authorization:{...auth,scope}}),/read-only/);
});
test('paginated own completions, same-task same-day recurrence, undo, duplicate event, collaborator exclusion',async()=>{
  const a=activity(11), b=activity(12,'completed','42','2026-12-31T14:00:00Z'), undo=activity(13,'uncompleted',null,'2026-12-31T15:00:00Z');
  const {client,calls}=fixture([response({results:[undo,b,activity(99,'completed','other')],next_cursor:'page2'}),
    response({results:[a,b,activity(100,'completed',null,until)],next_cursor:null})]);
  const result=await client.activities({since,until,expectedAccountId:'42'});
  assert.deepEqual(result.events.map(e=>[e.eventId,e.kind]),[['todoist:42:activity:11','completed'],['todoist:42:activity:12','completed'],['todoist:42:activity:13','uncompleted']]);
  assert.equal(calls.length,3);
  assert.equal(calls[0].options.body.has('commands'),false);
  assert.equal(calls[0].options.body.get('resource_types'),'["user","user_plan_limits"]');
  assert.equal(calls[1].options.method,'GET');
  assert.equal(new URL(calls[2].url).searchParams.get('cursor'),'page2');
  assert.equal(new URL(calls[1].url).searchParams.get('date_to'),'2027-01-01T00:00:00.000Z');
});
test('failed or incomplete pagination never returns partial batch',async()=>{
  for (const tail of [{ok:false,status:429,headers:new Headers({'Retry-After':'4'})},response({results:[]}),response({results:[],next_cursor:'again'})]) {
    const {client}=fixture([response({results:[activity(11)],next_cursor:'again'}),tail]);
    await assert.rejects(client.activities({since,until}));
  }
});
test('reject account mismatch and malformed identities',async()=>{
  const {client,calls}=fixture([]);
  await assert.rejects(client.activities({since,until,expectedAccountId:'other'}),/account changed/);
  assert.equal(calls.length,1);
  assert.throws(()=>core.normalizeActivity(activity(Number.MAX_SAFE_INTEGER+1),'42'),/identity/);
  assert.equal(core.normalizeActivity({...activity(1),initiator_id:undefined},'42'),null);
});
test('PKCE requests only data:read and validates callback before token exchange',async()=>{
  const {url,attempt}=await core.beginAuthorization({clientId:'https://example.com/client.json',redirectUri:'https://example.com/callback'});
  assert.equal(new URL(url).searchParams.get('scope'),'data:read');
  assert.equal(new URL(url).searchParams.get('code_challenge_method'),'S256');
  const never=()=>{throw Error('must not fetch')};
  await assert.rejects(core.finishAuthorization({attempt,callbackUrl:'https://example.com/callback?state=bad&code=x',fetchImpl:never}),/Invalid/);
  const token=await core.finishAuthorization({attempt, callbackUrl:'https://example.com/callback?state='+attempt.state+'&code=x',fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://api.todoist.com/oauth/access_token');
    assert.equal(opts.body.get('code_verifier'),attempt.verifier);
    assert.equal(opts.body.has('client_secret'),false);
    return response(auth);
  }});
  assert.equal(token,auth);
});
test('task id cannot select a mutation endpoint',()=>{
  const {client}=fixture([]);
  assert.throws(()=>client.task('../tasks/x/close'),/Invalid/);
});
test('realistic 37-digit raw numeric activity IDs remain exact and distinct',async()=>{
  const first='1234567890123456789012345678901234561', second='1234567890123456789012345678901234562';
  const a={...activity('FIRST'),extra_data:{content:'Preserve "quoted" 1234567890123456789012345678901234561'}};
  const b=activity('SECOND');
  const raw=JSON.stringify({results:[a,b,a],next_cursor:null}).replaceAll('"FIRST"',first).replaceAll('"SECOND"',second);
  const {client}=fixture([{ok:true,text:async()=>raw,json:async()=>{throw Error('lossy reader used');}}]);
  const result=await client.activities({since,until,expectedAccountId:'42'});
  assert.deepEqual(result.events.map(e=>e.eventId),['todoist:42:activity:'+first,'todoist:42:activity:'+second]);
  assert.equal(result.events[0].content,a.extra_data.content);
});
