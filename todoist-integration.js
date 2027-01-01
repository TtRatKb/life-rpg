/* T3: opt-in, single-device Todoist rewards. OAuth tokens are memory-only. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.LifeRPGTodoistIntegration=api;api.mount(root);}
})(globalThis,function(){
  'use strict';
  const KEY='todoistRewardBridgeV2', ATTEMPT='life-rpg:todoist:pkce:v1';
  const SITE='https://ttratkb.github.io/life-rpg/';
  const CLIENT=SITE+'todoist-oauth-client.json', CALLBACK=SITE+'todoist-oauth-callback.html';
  const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]+$/.test(v);
  function detailsOf(task,taskId){
    if(!task||String(task.id)!==taskId||!Array.isArray(task.labels)||!Object.hasOwn(task,'due'))return null;
    const recurring=task.due===null?false:task.due?.is_recurring;
    if(typeof recurring!=='boolean')return null;
    return {taskId,isRecurring:recurring,labels:task.labels.filter(x=>typeof x==='string'),
      content:typeof task.content==='string'?task.content.slice(0,120):null,
      projectId:task.project_id==null?null:String(task.project_id)};
  }
  async function collectDetails(client,events,now,taskSkills={}){
    const tasks=[...new Set(events.filter(e=>e.kind==='completed').map(e=>e.taskId))],details=Object.create(null);
    if(!tasks.length)return details;
    const missing=[];
    for(const taskId of tasks){
      try{const value=detailsOf(await client.task(taskId),taskId);if(value)details[taskId]=value;else missing.push(taskId);}
      catch(err){if(err.status!==404)throw err;missing.push(taskId);}
    }
    if(missing.length){
      const ids=new Set(missing),times=events.filter(e=>ids.has(e.taskId)&&e.kind==='completed').map(e=>Date.parse(e.at));
      const from=Math.max(Math.min(...times)-86400000,Date.parse(now)-88*86400000);
      if(from<Date.parse(now)){
        try{
          const archived=await client.completedTasks({since:new Date(from).toISOString(),until:now});
          for(const row of archived){const id=String(row.id);if(ids.has(id)){const value=detailsOf(row,id);if(value)details[id]=value;}}
        }catch(err){if(![403,404].includes(err.status))throw err;}
      }
    }
    for(const taskId of Object.keys(details))if(Object.hasOwn(taskSkills,taskId))details[taskId].skillId=taskSkills[taskId];
    return details;
  }
  function sameOwner(a,b){return a.uid===b.uid&&a.deviceId===b.deviceId;}
  function checkBinding(m,context,accountId){
    if(!m||m.uid!==context.uid||m.deviceId!==context.deviceId||m.accountId!==accountId)
      throw Error('This Todoist connection belongs to another account or import device.');
  }
  async function runSync({app,skills,rewards,guard,client,locks,connect=false,mapping=null,onDetails=()=>{}}){
    if(!locks?.request)throw Error('This browser does not support safe import locking; use an updated browser.');
    return locks.request('life-rpg:todoist:import', {ifAvailable:true},async lock=>{
      if(!lock)throw Error('Another tab is importing Todoist rewards.');
      if(mapping&&(!['taskSkills','projectSkills'].includes(mapping.key)||!validId(mapping.id)||
        (mapping.skill&&!skills.registry.some(s=>!s.legacy&&s.id===mapping.skill))))throw Error('Invalid Todoist skill mapping.');
      const before=await guard.prepare(), info=await client.account();
      if(info.activityLog===false)throw Error('Todoist Activity Log is unavailable for this account.');
      const fresh=await guard.prepare();
      if(!sameOwner(before,fresh))throw Error('Cloud account changed.');
      const context={...fresh,accountId:info.accountId};
      let m=app.getState()[KEY];
      if(!m){
        if(!connect)throw Error('Connect Todoist first.');
        rewards.initialize(app.getState(),{...context,at:new Date().toISOString()});
        if(app.saveState({source:'todoist-connect',suppressUiRefresh:true})===false)throw Error('Could not save Todoist connection locally.');
        await guard.commit(context);
        return {paid:0,blocked:0,pending:0,connected:true};
      }
      checkBinding(m,context,info.accountId);
      // Confirm any already-local receipts before processing new ones.
      await guard.commit(context);
      const until=new Date().toISOString(),since=new Date(Math.max(Date.parse(m.startedAt),Date.parse(m.through)-30000)).toISOString();
      if(since>=until)return {paid:0,blocked:0,pending:Object.keys(m.pending||{}).length};
      const batch=await client.activities({since,until,expectedAccountId:m.accountId});
      const events=[...Object.values(m.pending||{}),...batch.events.filter(e=>!Object.hasOwn(m.receipts,e.eventId))];
      const taskSkills={...m.taskSkills},projectSkills={...m.projectSkills};
      if(mapping){
        const target=mapping.key==='taskSkills'?taskSkills:projectSkills;
        if(mapping.skill)Object.defineProperty(target,mapping.id,{value:mapping.skill,enumerable:true,writable:true,configurable:true});
        else delete target[mapping.id];
      }
      const details=await collectDetails(client,events,until,taskSkills);
      const after=await guard.prepare();
      if(!sameOwner(context,after)||app.getState()[KEY]!==m)throw Error('Save changed during Todoist import.');
      checkBinding(m,after,batch.accountId);
      if(mapping)m[mapping.key]=mapping.key==='taskSkills'?taskSkills:projectSkills;
      const result=rewards.ingest({app,skills,batch,context,details,projectSkills});
      if(mapping&&!result.changed&&app.saveState({source:'todoist-skill-mapping',suppressUiRefresh:true})===false)throw Error('Save failed.');
      if(result.changed||mapping)await guard.commit(context);
      if(result.paid)app.renderAll?.();
      onDetails(details);
      return result;
    });
  }
  function mount(w){
    const doc=w.document;
    if(!doc)return;
    const panel=doc.getElementById('todoistRewardSettings');
    if(!panel)return;
    const app=w.LifeRPGApp, read=w.LifeRPGTodoistRead, rewards=w.LifeRPGTodoistRewards, skills=w.LifeRPGSkills;
    if(!app||!read||!rewards||!skills)return;
    const byId=id=>doc.getElementById(id);
    const quick=byId('todoistQuickButton'),quickLabel=byId('todoistQuickLabel');
    const status=byId('todoistRewardStatus'),connectButton=byId('todoistRewardConnect'),syncButton=byId('todoistRewardSync'),
      disconnectButton=byId('todoistRewardDisconnect'),pendingBox=byId('todoistRewardPending'),projectsBox=byId('todoistRewardProjects');
    let client=null,busy=false,lastAttempt=0,detailCache=Object.create(null),projects=[];
    const guard=()=>w.LifeRPGTodoistSyncGuard;
    const say=message=>{status.textContent=message;};
    const notifyQuick=message=>app.showToast?.(message);
    const m=()=>app.getState()[KEY];
    function option(value,label){const o=doc.createElement('option');o.value=value;o.textContent=label;return o;}
    function chooser(value){
      const s=doc.createElement('select');s.append(option('','Choose skill…'));
      for(const skill of skills.registry.filter(s=>!s.legacy))s.append(option(skill.id,skill.realm+' · '+skill.label));
      s.value=value||'';return s;
    }
    function render(){
      const model=m();
      connectButton.disabled=busy||!!client;
      syncButton.disabled=busy||!client;
      disconnectButton.disabled=busy||!client;
      if(quick){
        const action=busy?'Syncing Todoist…':client?'Sync Todoist rewards':'Connect Todoist';
        quick.disabled=busy;quick.dataset.state=busy?'busy':client?'connected':'disconnected';
        quick.setAttribute('aria-label',action);quick.title=action;
        if(quickLabel)quickLabel.textContent=busy?'Sync…':'Todoist';
      }
      pendingBox.replaceChildren();projectsBox.replaceChildren();
      if(!model||!client)return;
      const taskIds=[...new Set(Object.values(model.pending||{}).map(e=>e.taskId))];
      for(const taskId of taskIds){
        const row=doc.createElement('p'),label=doc.createElement('span');
        label.textContent=detailCache[taskId]?.content||'Todoist task '+taskId;
        if(!detailCache[taskId])label.textContent+=' · task details unavailable';
        row.append(label);
        const select=chooser(model.taskSkills?.[taskId]);select.setAttribute('aria-label','Skill for '+label.textContent);
        const button=doc.createElement('button');button.type='button';button.className='secondary-button';button.textContent='Apply';
        button.addEventListener('click',()=>setMapping('taskSkills',taskId,select.value));
        row.append(select,button);pendingBox.append(row);
      }
      if(taskIds.length){const p=doc.createElement('p');p.className='muted';p.textContent='Tasks without verified details or clear skills remain pending. A skill choice cannot replace missing completion evidence.';pendingBox.prepend(p);}
      for(const project of projects){
        const id=String(project.id);if(!validId(id))continue;
        const row=doc.createElement('p'),label=doc.createElement('span');label.textContent=String(project.name||'Todoist project');
        const select=chooser(model.projectSkills?.[id]);select.setAttribute('aria-label','Skill for '+label.textContent);
        const button=doc.createElement('button');button.type='button';button.className='secondary-button';button.textContent='Save';
        button.addEventListener('click',()=>setMapping('projectSkills',id,select.value));
        row.append(label,select,button);projectsBox.append(row);
      }
    }
    async function setMapping(key,id,skill){
      if(busy||!client||!validId(id)||skill&&!skills.registry.some(s=>!s.legacy&&s.id===skill))return;
      return sync(false,true,{key,id,skill});
    }
    async function sync(connect=false,fromQuick=false,mapping=null){
      if(busy||!client)return;
      busy=true;lastAttempt=Date.now();render();say('Checking Todoist and cloud save…');
      try{
        if(!guard())throw Error('Wait for your Life RPG cloud save to finish loading.');
        const result=await runSync({app,skills,rewards,guard:guard(),client,locks:w.navigator.locks,connect,mapping,onDetails:d=>{detailCache=d;}});
        say(result.connected?'Connected. New completions count from now on.':`${mapping?'Mapping applied · ':''}${result.paid} new rewards · ${result.blocked} excluded · ${result.pending} pending.${mapping&&result.pending&&!result.paid?' Check pending task details.':''}`);
        try{projects=await client.projects();}catch{projects=[];}
      }catch(err){
        if(err.status===401){client=null;projects=[];detailCache=Object.create(null);say('Todoist authorization expired. Connect again.');}
        else say(String(err.message||'Todoist sync failed.'));
      }finally{busy=false;render();if(fromQuick)notifyQuick(status.textContent);}
    }
    async function authorize(fromQuick=false){
      if(busy)return;
      if(w.location.origin!==new URL(SITE).origin||!w.location.pathname.startsWith(new URL(SITE).pathname)){say('Connect from the published Life RPG app.');if(fromQuick)notifyQuick(status.textContent);return;}
      if(!w.navigator.locks?.request){say('Use a current browser with safe import locking.');if(fromQuick)notifyQuick(status.textContent);return;}
      busy=true;render();
      try{
        if(!guard())throw Error('Wait for your cloud save to finish loading.');
        const ctx=await guard().prepare();
        if(m()&&(m().uid!==ctx.uid||m().deviceId!==ctx.deviceId))throw Error('Todoist imports are assigned to another device.');
        const auth=await read.beginAuthorization({clientId:CLIENT,redirectUri:CALLBACK});
        w.sessionStorage.setItem(ATTEMPT,JSON.stringify({...auth.attempt,returnTo:fromQuick?'basecamp':'settings'}));
        w.location.assign(auth.url);
      }catch(err){say(String(err.message||'Could not connect.'));busy=false;render();if(fromQuick)notifyQuick(status.textContent);}
    }
    connectButton.addEventListener('click',()=>authorize(false));
    quick?.addEventListener('click',()=>client?sync(!m(),true):authorize(true));
    syncButton.addEventListener('click',()=>sync(!m()));
    disconnectButton.addEventListener('click',()=>{client=null;projects=[];detailCache=Object.create(null);say('Disconnected on this device. Existing progress and receipts are kept.');render();});
    function auto(){if(!doc.hidden&&client&&Date.now()-lastAttempt>300000)sync(false);}
    doc.addEventListener('visibilitychange',auto);w.addEventListener('pageshow',auto);w.addEventListener('online',auto);
    render();
    const returned=w.LifeRPGTodoistOAuthReturn;delete w.LifeRPGTodoistOAuthReturn;
    if(returned){
      busy=true;render();say('Checking Todoist authorization…');
      (async()=>{
        let fromQuick=false;
        try{
          const attempt=JSON.parse(w.sessionStorage.getItem(ATTEMPT)||'null');
          w.sessionStorage.removeItem(ATTEMPT);
          if(!attempt)throw Error('Authorization session expired. Connect again.');
          fromQuick=attempt.returnTo==='basecamp';
          const auth=await read.finishAuthorization({attempt,callbackUrl:returned});
          client=read.createClient({authorization:auth});
          // Wait briefly for Firebase's existing reconciliation; never bypass it.
          for(let i=0;i<30&&!w.LifeRPGCloudStatus?.snapshot?.().ready;i++)await new Promise(r=>w.setTimeout(r,500));
          busy=false;app.showView?.(fromQuick?'basecamp':'settings');await sync(!m(),fromQuick);
        }catch{client=null;busy=false;say('Read-only OAuth could not be completed. Retry; no rewards or tokens were saved.');app.showView?.(fromQuick?'basecamp':'settings');render();if(fromQuick)notifyQuick(status.textContent);}
      })();
    }else if(m())say('Reconnect Todoist for this session. Previous rewards and import history are preserved.');
  }
  return Object.freeze({detailsOf,collectDetails,runSync,mount});
});
