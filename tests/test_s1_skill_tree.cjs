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
load("talent-tree-v2-graph.js","  window.migrateContent=ensureState;");
win.migrateContent();
const v2=win.LifeRPGTalentV2,g=win.LifeRPGTalentTreeGraph,points=r=>win.LifeRPGSkills.getRealmPoints(r);
const json=x=>JSON.stringify(x);
for(const realm of v2.realms){
 const nodes=g.graphNodes(realm),ids=new Set(nodes.map(n=>n.id));
 assert.equal(ids.size,nodes.length);
 const {positions,width,height}=g.graphLayout(nodes);
 for(const n of nodes){
  assert(positions.has(n.id));
  for(const p of n.parents){assert(ids.has(p));assert(positions.get(p).x<positions.get(n.id).x);}
 }
 const pos=[...positions.values()];
 for(let i=0;i<pos.length;i++)for(let j=i+1;j<pos.length;j++)assert(Math.abs(pos[i].x-pos[j].x)>=width||Math.abs(pos[i].y-pos[j].y)>=height,"nodes overlap");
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
