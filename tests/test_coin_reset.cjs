const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('app.js','utf8'),cloud=fs.readFileSync('cloud-save.js','utf8');
const code=app.slice(app.indexOf('  const COIN_RESET_ID ='),app.indexOf('  function replaceState('));
const initial={coins:2300,storyEnergy:31,characterXP:450,rewardLedger:{events:[{id:'earned',coins:100}]},shop:{transactions:[{id:'purchase'}],currentWishId:'wish'},story:{completedSceneIds:['abc']}};
function fixture({fail=false,blocked=false,stale=false,storageFail=false}={}){
 const state=structuredClone(initial),data=new Map([['save',stale?'other':'base']]);
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(storageFail)throw Error('quota');data.set(k,v)}};
 const c={state,localStorage:storage,window:{localStorage:storage,sessionStorage:storage,LifeRPGCloudStatus:{snapshot:()=>({uid:'uid',ready:!blocked,settled:true})}},STORAGE_KEY:'save',lastPersistedRaw:'base',localSavePending:false,localSaveDecodeFailure:false,
  persistenceStateSnapshot:()=>structuredClone(state),serializeLocalState:JSON.stringify,
  saveState:()=>{if(fail)return false;data.set('save',JSON.stringify(state));return true},
  console,Blob,URL:{createObjectURL:()=>'',revokeObjectURL:()=>{}},document:{createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}},setTimeout:()=>0};
 vm.createContext(c);vm.runInContext(code,c);return {c,state,data,reset:()=>c.resetCoinsOnce({uid:'uid',coins:2300})};
}
let f=fixture();assert.equal(f.reset().status,'applied');assert.equal(f.state.coins,0);assert.equal(f.state.rewardLedger.coinBalanceAdjustment.before,2300);assert.deepEqual(JSON.parse(f.data.get('lifeRpgCoinResetBackupV1:uid')),initial);
let copy=structuredClone(f.state);delete copy.rewardLedger.coinBalanceAdjustment;copy.coins=2300;assert.deepEqual(copy,initial);
f.state.coins=55;assert.equal(f.reset().status,'already-applied');assert.equal(f.state.coins,55);
f=fixture({fail:true});assert.equal(f.reset().status,'save-failed');assert.deepEqual(f.state,initial);assert.equal(f.data.get('save'),'base');
for(const opt of ['blocked','stale','storageFail']){f=fixture({[opt]:true});assert.throws(f.reset);assert.deepEqual(f.state,initial)}
f=fixture();assert.throws(()=>f.c.resetCoinsOnce({uid:'different',coins:2300}));assert.throws(()=>f.c.resetCoinsOnce({uid:'uid',coins:22}));assert.deepEqual(f.state,initial);
// Cloud preflight must check the actual remote revision; the regular sync remains revision guarded.
assert.ok(cloud.includes('await getDocFromServer(currentSaveRef())'));assert.ok(cloud.includes('remoteRevision !== knownRemoteRevision'));assert.ok(cloud.includes('backupRemote || firstCoinReset'));assert.ok(cloud.includes('remoteData?.coinResetId !== coinResetId'));
console.log('P1d: exact adjustment, idempotency, backup, rollback, stale revision, account and storage guards passed');
const preflightCode=cloud.slice(cloud.indexOf('window.LifeRPGCoinResetSync ='),cloud.indexOf('const els = {'));
async function cloudScenario(remote,extra={}){
 const c={window:{},cloudAuthSettled:true,isLocalOnly:()=>false,conflictOpen:false,currentUser:{uid:'uid'},cloudReady:true,navigator:{onLine:true},app:{hasPendingLocalSave:()=>false},cloudSaveInFlight:null,knownRemoteRevision:7,currentSaveRef:()=>({}),getDocFromServer:async()=>({exists:()=>true,data:()=>({revision:remote})}),...extra};
 vm.createContext(c);vm.runInContext(preflightCode,c);return c.window.LifeRPGCoinResetSync.prepare();
}
(async()=>{
 assert.equal((await cloudScenario(7)).uid,'uid');
 await assert.rejects(cloudScenario(8));await assert.rejects(cloudScenario(7,{conflictOpen:true}));await assert.rejects(cloudScenario(7,{navigator:{onLine:false}}));
 assert.equal((await cloudScenario(7,{currentUser:null})).uid,null);
 console.log('P1d: cloud preflight allows matching revision and blocks divergent, conflict and offline states');
})().catch(error=>{console.error(error);process.exitCode=1;});
