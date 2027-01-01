const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../cloud-save.js'),'utf8');
const appSource=fs.readFileSync(require.resolve('../app.js'),'utf8');
function fixture(){
 let time=1000,id=0,uploads=0,pending=null;
 const timers=new Map(),events={},statuses=[];
 const clock={now:()=>time};
 const app={hasPendingLocalSave:()=>false};
 const document={hidden:false,addEventListener:(k,fn)=>events[k]=fn};
 const window={setTimeout:(fn,delay)=>{timers.set(++id,{fn,at:time+delay});return id;},addEventListener:(k,fn)=>events[k]=fn};
 const context={window,document,Date:clock,clearTimeout:i=>timers.delete(i),app,navigator:{onLine:true},isLocalOnly:()=>false,requireLocalPersistence:()=>{},setStatus:(...args)=>statuses.push(args),console,
 performCloudSave:()=>{uploads++;return pending||Promise.resolve(true);}};
 vm.createContext(context);
 const block=source.slice(source.indexOf('function cancelQueuedSave()'),source.indexOf('async function performCloudSave('));
 const listener=source.slice(source.indexOf('  window.addEventListener("life-rpg:state-persisted"'),source.indexOf('  window.addEventListener("life-rpg:local-save-error"'));
 vm.runInContext(source.match(/const SAVE_DEBOUNCE_MS =[^\n]+/)[0]+'\n'+source.match(/const SAVE_MAX_WAIT_MS =[^\n]+/)[0]+'\nlet currentUser={uid:"u"},cloudReady=true,conflictOpen=false,applyingRemote=false,saveTimer=null,saveQueuedAt=null,cloudDirty=false,cloudSaveInFlight=null,cloudChangedDuringUpload=false;\n'+block+'\n'+listener+'\nthis.api={saveToCloud,dirty:()=>cloudDirty};',context);
 const edit=(changed=true)=>events['life-rpg:state-persisted']({detail:{contentChanged:changed}});
 const advance=async(ms)=>{const end=time+ms;while(true){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;time=next[1].at;timers.delete(next[0]);next[1].fn();await Promise.resolve();await Promise.resolve();}time=end;};
 return {edit,advance,uploads:()=>uploads,timers,document,events,context,hold:p=>pending=p};
}
test('unchanged local saves never schedule cloud work; burst of edits batches one write',async()=>{
 const x=fixture();x.edit(false);await x.advance(60000);assert.equal(x.uploads(),0);
 x.edit();await x.advance(5000);x.edit();await x.advance(11999);assert.equal(x.uploads(),0);
 await x.advance(1);assert.equal(x.uploads(),1);assert.equal(x.context.api.dirty(),false);
 x.edit(false);await x.advance(60000);assert.equal(x.uploads(),1);
});
test('frequent real edits still upload after bounded max wait',async()=>{
 const x=fixture();x.edit();
 for(let i=0;i<8;i++){await x.advance(5000);x.edit();}
 await x.advance(4999);assert.equal(x.uploads(),0);
 await x.advance(1);assert.equal(x.uploads(),1);
});
test('explicit Todoist commit bypasses debounce and cancels redundant timer',async()=>{
 const x=fixture();x.edit();await x.context.api.saveToCloud({reason:'todoist-reward-sync'});
 assert.equal(x.uploads(),1);await x.advance(60000);assert.equal(x.uploads(),1);
});
test('only actual edits during upload cause a single trailing upload',async()=>{
 const x=fixture();let done;x.hold(new Promise(r=>done=r));
 x.edit();await x.advance(12000);assert.equal(x.uploads(),1);
 x.edit(false);x.edit();x.edit();done(true);x.hold(null);await Promise.resolve();await Promise.resolve();
 await x.advance(11999);assert.equal(x.uploads(),1);await x.advance(1);assert.equal(x.uploads(),2);
});
test('hidden page flushes real edits, not clean state',async()=>{
 const x=fixture();x.document.hidden=true;x.events.visibilitychange();await x.advance(0);assert.equal(x.uploads(),0);
 x.edit();x.events.visibilitychange();await x.advance(0);assert.equal(x.uploads(),1);
});
test('local save reports content changes without suppressing canonical persistence',()=>{
 assert.match(appSource,/previousRaw = lastPersistedRaw, wasPending = localSavePending/);
 assert.match(appSource,/contentChanged: wasPending \|\| raw !== previousRaw/);
 assert.match(appSource,/localStorage\.setItem\(STORAGE_KEY, raw\)/);
});
