/* T2: isolated Todoist reward bridge. Activation and network orchestration belong to T3. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.LifeRPGTodoistRewards=api;
})(globalThis,function(){
  'use strict';
  const KEY='todoistRewardBridgeV2', SOURCE='todoist-completion';
  const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]+$/.test(v);
  const own=(o,k)=>!!o&&Object.hasOwn(o,k);
  const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
  const day=v=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
  const excluded=new Set(['schulcockpit','already-rewarded','life-rpg-logged','lrpg:external-reward','kotoba-quest','no-reward']);
  function initialize(state,{accountId,uid,deviceId,at}){
    if(!validId(accountId)||!uid||!deviceId||!iso(at))throw Error('Invalid Todoist binding');
    if(own(state,KEY))throw Error('Existing Todoist binding must be preserved');
    state[KEY]={version:2,accountId,uid,deviceId,startedAt:at,through:at,receipts:{},pending:{},tasks:{}};
    return state[KEY];
  }
  function model(state,context){
    const m=state[KEY];
    if(!m||m.version!==2||!context?.ready||!context.uid||!context.deviceId||
      m.uid!==context.uid||m.deviceId!==context.deviceId||m.accountId!==context.accountId||
      !iso(m.startedAt)||!iso(m.through)||!m.receipts||!m.pending||!m.tasks)
      throw Error('Todoist reward sync requires the bound device and reconciled account');
    return m;
  }
  function validEvent(e,account){
    return e&&validId(e.taskId)&&iso(e.at)&&['completed','uncompleted'].includes(e.kind)&&
      typeof e.eventId==='string'&&e.eventId.startsWith('todoist:'+account+':activity:')&&
      validId(e.eventId.slice(('todoist:'+account+':activity:').length));
  }
  function legacyBlocked(state,e){
    const old=state.todoistBridgeV1||{}, key='todoist:'+e.taskId;
    if(own(old.receipts,key)||own(old.receipts,key+':'+day(e.at))||
      own(old.nativeCompletions,e.taskId)||Object.values(old.schoolLinks||{}).some(x=>String(x?.taskId)===e.taskId))return true;
    return (state.rewardLedger?.events||[]).some(r=>r.source===SOURCE&&!r.duplicate&&
      [key,key+':'+day(e.at)].includes(r.sourceId));
  }
  const effortRewards=Object.freeze({quick:{xp:3,coins:2},normal:{xp:6,coins:4},large:{xp:12,coins:8},boss:{xp:20,coins:14}});
  function effortOf(labels){
    const normalized=new Set(labels.map(s=>String(s).trim().toLowerCase().replace(/^@/,'')));
    // In case of conflicting labels, use the smaller reward, never stack.
    return ['quick','large','boss'].find(t=>normalized.has(t))||'normal';
  }
  function classify(e,detail,registry,projectSkills){
    const byId=new Map(registry.filter(s=>!s.legacy).map(s=>[s.id,s]));
    const labels=detail.labels.map(s=>String(s).toLowerCase().replace(/^@/,''));
    if(labels.some(l=>excluded.has(l)))return {blocked:true};
    if(detail.skillId!=null)return byId.has(detail.skillId)?{skill:byId.get(detail.skillId)}:null;
    const explicit=labels.filter(l=>l.startsWith('skill:')).map(l=>l.slice(6));
    if(explicit.length)return explicit.length===1&&byId.has(explicit[0])?{skill:byId.get(explicit[0])}:null;
    const project=detail.projectId||e.projectId;
    if(project&&own(projectSkills,project))return byId.has(projectSkills[project])?{skill:byId.get(projectSkills[project])}:null;
    const text=String(detail.content||e.content||'').toLowerCase();
    const patterns=[
      [/klassenarbeit|klausur|prüfung|assessment|grading/,'assessment-feedback',/korrig|bewert|analys|grading|marking/],
      [/unterricht|lektion|lesson|mathearbeit|religion/,'lesson-design-preparation',/vorbereit|plan|erstell|prep/],
      [/elternabend|konferenz|schuladmin|elterngespräch|drucken|dienstbesprech/,'professional-organization'],
      [/vokabel|kanji|wortschatz|vocabulary/,'japanese-vocabulary-kanji',/japan|kanji|kotoba/],
      [/aufräum|staubsaug|zimmer putz|declutter|tidy/,'home-tidying'],
      [/wäsche|geschirr|einkauf|müll|laundry|spül/,'home-routines'],
      [/steuer|bürokratie|termin vereinbar|rechnung zahl/,'life-management']
    ];
    const matches=patterns.filter(([p,k,q])=>p.test(text)&&(!q||q.test(text))).map(x=>x[1]);
    return matches.length===1&&byId.has(matches[0])?{skill:byId.get(matches[0])}:null;
  }
  // Synchronous application after caller's fresh server-revision preflight.
  // T3 must hold the per-device browser lock through the durable cloud commit.
  function ingest({app,skills,batch,context,details={},projectSkills={}}){
    const state=app.getState(),m=model(state,context);
    if(batch.accountId!==m.accountId||!iso(batch.since)||!iso(batch.until)||batch.since>m.through||
      batch.until<batch.since||batch.until>new Date().toISOString()||!Array.isArray(batch.events))
      throw Error('Invalid or non-contiguous Todoist batch');
    for(const e of batch.events)if(!validEvent(e,m.accountId)||e.at<batch.since||e.at>=batch.until)throw Error('Invalid Todoist event');
    const all=new Map();
    for(const e of [...Object.values(m.pending),...batch.events]){
      if(!validEvent(e,m.accountId))throw Error('Invalid stored Todoist event');
      if(e.at<m.startedAt||own(m.receipts,e.eventId))continue;
      const previous=all.get(e.eventId);
      if(previous&&(previous.taskId!==e.taskId||previous.kind!==e.kind||previous.at!==e.at))throw Error('Conflicting Todoist event');
      all.set(e.eventId,e);
    }
    const ordered=Array.from(all.values()).sort((a,b)=>a.at.localeCompare(b.at)||a.eventId.localeCompare(b.eventId));
    let paid=0,blocked=0,changed=false;
    const waiting=new Set(), simultaneous=new Map();
    for(const e of ordered){const k=e.taskId+'|'+e.at;const kinds=simultaneous.get(k)||new Set();kinds.add(e.kind);simultaneous.set(k,kinds);}
    function receipt(e,status,rewardId=null){
      m.receipts[e.eventId]={at:e.at,taskId:e.taskId,kind:e.kind,status,rewardId};
      delete m.pending[e.eventId];changed=true;
    }
    function defer(e){
      // Persist only opaque identifiers and dates, not task descriptions or titles.
      m.pending[e.eventId]={eventId:e.eventId,taskId:e.taskId,kind:e.kind,at:e.at,projectId:e.projectId||null};
      waiting.add(e.taskId);changed=true;
    }
    for(const e of ordered){
      if(waiting.has(e.taskId)){defer(e);continue;}
      // Same instant with opposite transitions cannot be ordered reliably.
      if(simultaneous.get(e.taskId+'|'+e.at).size>1){defer(e);continue;}
      const taskKey='task:'+e.taskId;
      const t=own(m.tasks,taskKey)?m.tasks[taskKey]:{completed:false,undoPending:false};
      if(e.kind==='uncompleted'){
        t.undoPending=true;m.tasks[taskKey]=t;receipt(e,'reopened');continue;
      }
      const d=own(details,e.taskId)?details[e.taskId]:null;
      const prior=(state.rewardLedger?.events||[]).find(r=>r.source===SOURCE&&r.sourceId===e.eventId&&!r.duplicate);
      if(prior){t.completed=true;m.tasks[taskKey]=t;receipt(e,'already-rewarded',prior.id);continue;}
      if(legacyBlocked(state,e)){
        t.completed=true;t.undoPending=false;m.tasks[taskKey]=t;receipt(e,'legacy-or-linked');blocked++;continue;
      }
      if(t.undoPending){t.undoPending=false;t.completed=true;m.tasks[taskKey]=t;receipt(e,'recompletion');blocked++;continue;}
      // Recurrence must be proven by task metadata; missing metadata never guesses.
      if(!d||d.taskId!==e.taskId||typeof d.isRecurring!=='boolean'||!Array.isArray(d.labels)){defer(e);continue;}
      if(t.completed&&!d.isRecurring){receipt(e,'recompletion');blocked++;continue;}
      const mapped=classify(e,d,skills.registry,projectSkills);
      if(mapped?.blocked){t.completed=true;m.tasks[taskKey]=t;receipt(e,'excluded');blocked++;continue;}
      if(!mapped?.skill){defer(e);continue;}
      const skill=mapped.skill,effort=effortOf(d.labels),base=effortRewards[effort];
      const result=app.awardActivity({source:SOURCE,sourceId:e.eventId,label:'Todoist · '+skill.label,
        realm:skill.realm,xp:base.xp,realmXP:base.xp,statXP:0,coins:base.coins,storyEnergyBase:.1,
        at:e.at,skipAddOnRewards:true,progressionRelevant:true,
        metadata:{bridge:'todoist',todoistRewardVersion:2,taskId:e.taskId,skillId:skill.id,skillXP:base.xp,todoistEffort:effort}});
      if(!result?.eventId)throw Error('Todoist reward receipt missing');
      t.completed=true;m.tasks[taskKey]=t;receipt(e,'rewarded',result.eventId);
      if(!result.deduped)paid++;
    }
    if(batch.until>m.through){m.through=batch.until;changed=true;}
    if(changed&&app.saveState({source:'todoist-reward-bridge',suppressUiRefresh:true})===false)
      throw Error('Todoist local save failed; preserve in-memory recovery and stop synchronization');
    if(paid)skills.rebuild?.();
    return {paid,blocked,pending:Object.keys(m.pending).length,through:m.through,changed};
  }
  return Object.freeze({initialize,ingest,classify});
});
