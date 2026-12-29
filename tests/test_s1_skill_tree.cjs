"use strict";
const assert=require("node:assert/strict"),fs=require("fs"),vm=require("vm"),path=require("path");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const root={coins:100,characterXP:77,storyEnergy:9,story:{completedSceneIds:["SC_011"]},journal:{entries:[{id:"keep"}]},skills:{events:[],realmBonusPoints:{Work:40,Recovery:30},migrations:{economyPracticeV1:1,activityCoverageDZ50At:1,homeRecoverySkillSplitV1At:1,japaneseSkillSplitV1At:1}},rewardLedger:{events:[]},timeTracking:{entries:[]},completionLog:[],pointExchangeV1:{transactions:[{id:"tx",from:"Work",to:"Recovery",fromCost:2,toCredit:1}]}};
let fail=false,confirm=true,pending=false;
const win={LifeRPGApp:{getState:()=>root,saveState:()=>!fail,hasPendingLocalSave:()=>pending,getQuestById:()=>null},LifeRPGEconomy:require("../economy.js"),confirm:()=>confirm,setTimeout(){},clearTimeout(){},dispatchEvent(){}};
const ctx=vm.createContext({window:win,console,document:{getElementById:()=>null},CustomEvent:class{}});
const load=(file,replacement="")=>vm.runInContext(read(file).replace("  init();",replacement),ctx);
load("skills.js");
load("talent-v2.js","  window.migrateCore=ensureState;");
win.migrateCore();
load("journal-cosmetics.js");
load("world-outings.js");
load("talent-tree-v2-graph.js","  window.migrateContent=ensureState;");
win.migrateContent();
const v2=win.LifeRPGTalentV2,g=win.LifeRPGTalentTreeGraph,points=r=>win.LifeRPGSkills.getRealmPoints(r);
const json=x=>JSON.stringify(x);
for(const realm of v2.realms){
 const nodes=g.graphNodes(realm),ids=new Set(nodes.map(n=>n.id));
 assert.equal(ids.size,nodes.length);
 const {positions,canvasWidth,canvasHeight,complete}=g.graphLayout(nodes,realm);
 assert(complete,realm+" must fit");assert.equal(positions.size,nodes.length+1);
 for(const n of nodes){
  assert(positions.has(n.id));
  const pos=positions.get(n.id);assert(pos.x>=26&&pos.x<=canvasWidth-26&&pos.y>=23&&pos.y<=canvasHeight-23);
  for(const p of n.parents)assert(ids.has(p));
 }
 const pos=[...positions.entries()].filter(([id])=>id!=="$root").map(([,p])=>p);
 for(let i=0;i<pos.length;i++)for(let j=i+1;j<pos.length;j++)assert(Math.hypot(pos[i].x-pos[j].x,pos[i].y-pos[j].y)>=42-1e-8,realm+" nodes overlap");
 assert.deepEqual([...g.graphLayout(nodes,realm).positions],[...positions],"layout deterministic");
 assert.equal(canvasWidth,1080);assert.equal(canvasHeight,480);
}
assert.equal(g.graphNodes("Work").find(n=>n.id==="momentum").status,"locked");
assert(!v2.purchase("Work","momentum"));
assert(v2.purchase("Work","reward-cache"));
assert.equal(root.coins,125);
assert(v2.purchase("Work","resonance"));
assert(v2.purchase("Work","momentum"));
assert(v2.purchase("Work","deep-work"));
assert(v2.purchase("Work","deep-work"));
assert(g.purchaseContent("Work","work-debrief"));
assert(g.purchaseDreamThread("Work"));
assert(g.purchaseMastery("Work",1));
assert(!g.purchaseMastery("Work",1));
const before=points("Work"),keep=json({expansion:root.talentTreeExpansion,claims:root.talentV2.permanentClaims,permanent:root.talentV2.realms.Work.permanent,ledger:root.rewardLedger,coins:root.coins,xp:root.characterXP,energy:root.storyEnergy,story:root.story,journal:root.journal,exchange:root.pointExchangeV1});
const snapshot=json(root);win.migrateCore();win.migrateContent();assert.equal(json(root),snapshot);
assert.equal(v2.getBuildRefund("Work"),4);
confirm=false;assert(!v2.resetBuild("Work"));confirm=true;
pending=true;assert(!v2.resetBuild("Work"));pending=false;
fail=true;assert(!v2.resetBuild("Work"));assert.equal(points("Work").spent,before.spent);assert.equal(v2.getBuildRefund("Work"),4);fail=false;
assert(v2.resetBuild("Work"));assert(!v2.resetBuild("Work"));
const after=points("Work");assert.equal(after.earned,before.earned);assert.equal(after.spent,before.spent-4);assert.equal(after.available,before.available+4);
assert.equal(json({expansion:root.talentTreeExpansion,claims:root.talentV2.permanentClaims,permanent:root.talentV2.realms.Work.permanent,ledger:root.rewardLedger,coins:root.coins,xp:root.characterXP,energy:root.storyEnergy,story:root.story,journal:root.journal,exchange:root.pointExchangeV1}),keep);
assert.equal(g.graphNodes("Work").find(n=>n.id==="dream-1").status,"bought");
assert.equal(g.graphNodes("Work").find(n=>n.id==="dream-2").status,"locked");
assert.equal(root.coins,125);assert.equal(v2.getRank("Work","reward-cache"),1);
assert(v2.purchase("Work","reward-cache"));assert.equal(root.coins,165);
assert(v2.getRankEffect("Work","resonance",3).includes("30%"));
console.log("S1: stable IDs, actual dependencies, no node overlaps, old save normalization idempotent, canonical points, voluntary reset/rollback, claims, permanent ownership and rewards preserved.");

// S2: every old talent belongs to one theme; no theme is exclusive.
for(const realm of v2.realms){
 const nodes=g.graphNodes(realm),paths=g.getPaths(realm);
 assert.equal(paths.length,3);
 for(const n of nodes.filter(n=>!n.synergy))assert(Number.isInteger(n.path)&&n.path>=0&&n.path<3,n.id+" missing specialization");
 assert.equal(new Set(nodes.filter(n=>!n.synergy).map(n=>n.path)).size,3);
 assert(nodes.some(n=>n.stage==="Foundation")&&nodes.some(n=>n.stage==="Mastery"));
 for(const n of nodes.filter(n=>n.synergy))assert(["locked","short","available","bought"].includes(n.status));
}
const ids=g.getSynergyIds();assert.equal(ids.length,6);
assert.equal(g.synergyStatus("creative-bloom").totalCost,4);
assert.equal(g.synergyStatus("a-life-well-lived").totalCost,7);
assert.equal(g.synergyStatus("unknown"),null);
for(const realm of v2.realms)root.skills.realmBonusPoints[realm]=100;
const viewBefore=json(root);
const hidden=g.synergyStatus("cultural-explorer");
assert(!hidden.revealed&&!hidden.requirementsMet&&hidden.affordable&&!hidden.purchasable);
assert(g.graphNodes("Knowledge").some(n=>n.id==="synergy-cultural-explorer"&&n.title==="Hidden synergy"));
assert(!g.purchaseContent("Knowledge","synergy-cultural-explorer"));
assert(!v2.purchase("Knowledge","synergy-cultural-explorer"));
assert.equal(json(root),viewBefore,"synergy preview or buy attempt must not mutate progress");
assert(g.purchaseContent("Knowledge","journal-reading-media-collection"));
const half=g.synergyStatus("cultural-explorer");
assert(half.revealed&&!half.requirementsMet);
assert(g.purchaseContent("Japanese","japanese-atlas-reading"));
const ready=g.synergyStatus("cultural-explorer");
assert(ready.eligible&&ready.purchasable&&ready.requirementsMet);
const japaneseBonus=root.skills.realmBonusPoints.Japanese;
root.skills.realmBonusPoints.Japanese=0;
assert(!g.synergyStatus("cultural-explorer").eligible,"points checked per realm");
assert(!g.purchaseSynergy("cultural-explorer"));
root.skills.realmBonusPoints.Japanese=japaneseBonus;
for(const realm of v2.realms)if(!g.getMasteryRank(realm))assert(g.purchaseMastery(realm,1));
assert(g.synergyStatus("a-life-well-lived").eligible);
const views=json(root);
for(const id of ids)g.synergyStatus(id);
for(const realm of v2.realms)g.graphNodes(realm);
assert.equal(json(root),views,"all previews are read-only");
console.log("S2: seven complete nonexclusive path catalogs, six cross-Realm gates, per-Realm costs, hidden reveal, permanent prerequisites, mastery gate and read-only previews.");

// S3: atomic, multi-wallet synergy purchases, distinct global payers and
// permanent mastery; only local passive rank spending joins the old respec.
const kp=points("Knowledge").available,jp=points("Japanese").available;
fail=true;assert(!g.purchaseSynergy("cultural-explorer"));fail=false;
assert.equal(points("Knowledge").available,kp);
assert(g.purchaseSynergy("cultural-explorer"));assert(!g.purchaseSynergy("cultural-explorer"));
assert.equal(points("Knowledge").available,kp-1);assert.equal(points("Japanese").available,jp-1);
assert(g.synergyStatus("cultural-explorer").owned);
const beforeAll=Object.fromEntries(v2.realms.map(r=>[r,points(r).available]));
assert(g.purchaseSynergy("a-life-well-lived"));
for(const realm of v2.realms)assert.equal(points(realm).available,beforeAll[realm]-1);
const w=points("Work").available,h=points("Hobbies").available;
assert(g.purchaseRewardSkill("Work","wishkeeper",1));
assert(!g.purchaseRewardSkill("Hobbies","wishkeeper",1));
assert(g.purchaseRewardSkill("Hobbies","wishkeeper",2));
assert.equal(points("Work").available,w-3);assert.equal(points("Hobbies").available,h-5);
assert(!g.purchaseRewardSkill("Work","fortune",2));
assert(g.purchaseRewardSkill("Work","fortune",1));assert(g.purchaseRewardSkill("Work","fortune",2));
assert(g.purchaseRewardSkill("Work","ascension",1));
assert(g.purchaseRewardSkill("Work","ascension-mastery",1));
assert(g.purchaseRewardSkill("Work","story-mastery",1));
assert(g.purchaseRewardSkill("Work","serendipity",1));
const spentBeforeReset=points("Work").spent;
assert.equal(v2.getBuildRefund("Work"),4);
fail=true;assert(!v2.resetBuild("Work"));fail=false;assert.equal(points("Work").spent,spentBeforeReset);
assert(v2.resetBuild("Work"));assert.equal(points("Work").spent,spentBeforeReset-4);
assert.equal(win.LifeRPGEconomy.globalRank(root,"wishkeeper"),2);
assert.equal(win.LifeRPGEconomy.localRank(root,"Work","story-mastery"),1);
assert.equal(win.LifeRPGEconomy.localRank(root,"Work","fortune"),0);
assert(g.synergyStatus("a-life-well-lived").owned);
assert.equal(win.LifeRPGEconomy.globalRank(root,"serendipity"),1);
console.log("S3: atomic multi-Realm purchases, global payer ledger, stale click rejection, passive reset and saved permanent rewards.");

// S4a: cosmetic purchases use the same permanent content wallet, never reward money or XP.
const catalog=win.LifeRPGJournalCosmetics;
assert.equal(catalog.packs.length,6);
assert.equal(new Set(catalog.packs.flatMap(p=>p.assets.map(a=>a.key))).size,54);
const history=json({coins:root.coins,xp:root.characterXP,story:root.story,ledger:root.rewardLedger,journal:root.journal});
for(const p of catalog.packs){
 assert.equal(p.assets.length,9);
 assert(p.assets.every(a=>a.src.startsWith("data:image/svg+xml,")));
 assert.equal(catalog.owns(p.key),false);
 assert.equal(catalog.asset(p.assets[0].key),null);
 assert(catalog.preview(p.key).includes("6 stickers"));
 const initial=points(p.realm).available, before=json(root);
 const n=g.graphNodes(p.realm).find(n=>n.id===p.id);
 assert.equal(n.cost,2);
 assert(n.path>=0);
 fail=true;assert(!g.purchaseContent(p.realm,p.id));fail=false;
 assert.equal(json(root),before);
 pending=true;assert(!g.purchaseContent(p.realm,p.id));pending=false;
 assert(g.purchaseContent(p.realm,p.id));
 assert(!g.purchaseContent(p.realm,p.id));
 assert.equal(points(p.realm).available,initial-2);
 assert.equal(catalog.owns(p.key),true);
 assert.equal(catalog.asset(p.assets[0].key).key,p.assets[0].key);
 const spent=points(p.realm).spent,refund=v2.getBuildRefund(p.realm);
 if(refund)assert(v2.resetBuild(p.realm));
 assert.equal(points(p.realm).spent,spent-refund);
 assert(catalog.owns(p.key));
}
assert.equal(json({coins:root.coins,xp:root.characterXP,story:root.story,ledger:root.rewardLedger,journal:root.journal}),history);
console.log("S4a: six real content nodes, 54 independent decorations, preview, locks, 2-SP atomic unlock, replay/cloud protection, permanent respec retention, unchanged ledger and journal.");

// S4b: the visit itself is the reward, never a canonical activity or story grant.
const outings=win.LifeRPGWorldOutings;
assert.equal(outings.outings.length,3);
root.locations={park:false,cafe:false};root.flags={DYNARIOT_MOVE_IN_COMPLETE:false};
root.livingWorldV3={completed:{old:true},pending:{id:"old"}};
root.relationshipMemoryV1={keep:"old"};
const protectedOutingData=()=>json({coins:root.coins,xp:root.characterXP,energy:root.storyEnergy,story:root.story,flags:root.flags,locations:root.locations,journal:root.journal,ledger:root.rewardLedger,world:root.livingWorldV3,memory:root.relationshipMemoryV1,cosmetics:root.talentTreeExpansion.unlocks.Health});
const beforeOutings=protectedOutingData();
for(const item of outings.outings){
 assert.equal(item.cost,3);assert.equal(item.routes.length,2);
 const initial=points(item.realm).available, before=json(root);
 const n=g.graphNodes(item.realm).find(n=>n.id===item.id);
 assert.equal(n.cost,3);assert.equal(n.stage,"Milestone");assert(n.path>=0);
 assert(!outings.owned(item.key));assert(!outings.open(item.key));
 assert(!outings.select(item.key,item.routes[0].key,0,0));assert.equal(json(root),before);
 fail=true;assert(!g.purchaseContent(item.realm,item.id));fail=false;assert.equal(json(root),before);
 pending=true;assert(!g.purchaseContent(item.realm,item.id));pending=false;
 assert(g.purchaseContent(item.realm,item.id));assert(!g.purchaseContent(item.realm,item.id));
 assert.equal(points(item.realm).available,initial-3);
 for(const route of item.routes){
  assert.equal(route.stops.length,3);assert(route.stops.every(s=>s.choices.length===2));
  assert.equal(outings.record(item.key,route.key).last,null);
  assert(!outings.select(item.key,route.key,1,0));
  const snapshot=json(root);
  fail=true;assert(!outings.select(item.key,route.key,0,0));fail=false;assert.equal(json(root),snapshot);
  pending=true;assert(!outings.select(item.key,route.key,0,0));pending=false;
  assert(outings.select(item.key,route.key,0,0));assert(!outings.select(item.key,route.key,0,1));
  assert(outings.back(item.key,route.key,1));assert(!outings.back(item.key,route.key,1));
  assert(outings.select(item.key,route.key,0,1));
  assert(outings.select(item.key,route.key,1,0));
  assert(outings.select(item.key,route.key,2,1));
  assert.deepEqual(Array.from(outings.record(item.key,route.key).last),[1,0,1]);
  assert(!outings.select(item.key,route.key,2,1));
  assert(outings.select(item.key,route.key,0,0));assert(outings.select(item.key,route.key,1,1));
  assert.deepEqual(Array.from(outings.record(item.key,route.key).last),[1,0,1]);
  assert(outings.select(item.key,route.key,2,0));
  assert.deepEqual(Array.from(outings.record(item.key,route.key).last),[0,1,0]);
  assert.deepEqual(Array.from(outings.record(item.key,route.key).tickets),["101","010"]);
  for(const [step,index] of [0,1,0].entries())assert(outings.select(item.key,route.key,step,index));
  assert.deepEqual(Array.from(outings.record(item.key,route.key).tickets),["101","010"]);
 }
 assert.equal(points(item.realm).available,initial-3);
 const refund=v2.getBuildRefund(item.realm),spent=points(item.realm).spent;
 if(refund)assert(v2.resetBuild(item.realm));
 assert.equal(points(item.realm).spent,spent-refund);
 assert(outings.owned(item.key));assert(outings.status(item.key).routes.every(r=>r.last));
}
assert.equal(protectedOutingData(),beforeOutings);
const serialized=json(root.talentTreeExpansion.worldOutingsV1);
root.talentTreeExpansion.worldOutingsV1=JSON.parse(serialized);
assert(outings.outings.every(item=>outings.status(item.key).routes.every(r=>r.last)));
const html=read("index.html"),sw=read("service-worker.js");
for(const asset of ["world-outings.js?v=1","world-outings.css?v=1"]){assert(html.includes(asset));assert(sw.includes(asset));}
console.log("S4b: 3 permanent 3-SP unlocks, six routes with choice-dependent responses and tickets, locked access, rollback, stale choice rejection, undo/replay, save roundtrip and unchanged story/locations/rewards/cosmetics.");
