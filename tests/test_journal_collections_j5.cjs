"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
let root={journalCollectionsV1:{schemaVersion:1,pages:{readingMedia:{note:"Keep media note",pinned:{books:["book-1"]}}}},bookJournalV1:{readingAdventure2027:{completed:{"bingo:dragon":{bookId:"book-1"}}}},journal:{entries:{"2020-01-01":{id:"old",bookNote:"Keep"}},pageDesignV1:{themes:{saved:{name:"Custom",value:{preset:"dream",paper:"#abc123",accent:"#aabbcc"}}}}},rewardLedger:{events:[{id:"reward"}]},unlocks:["keep"]};
let saves=0,fail=false;
const app={getState:()=>root,saveState:opts=>{assert.equal(opts.recoverOnFailure,false);saves++;return !fail;}};
function boot(){const window={LifeRPGApp:app};vm.runInNewContext(fs.readFileSync("journal-custom-collections.js","utf8"),{window,document:{readyState:"loading",addEventListener(){}},console});return window.LifeRPGCustomCollections;}
let api=boot();const original=JSON.stringify(root);assert.equal(api.list().length,0);assert.equal(saves,0);assert.equal(JSON.stringify(root),original);
const bingo=api.create("bingo2027");const page=()=>api.list().find(p=>p.id===bingo);const b=page().blocks[0];assert.equal(b.items.length,16);assert.equal(new Set(b.items.map(i=>i.id)).size,16);
for(const i of b.items.slice(0,4))assert(api.toggle(bingo,b.id,i.id));
assert.equal(api.lines(page().blocks[0]),1);assert(api.setItem(bingo,b.id,b.items[0].id,"My exact goal"));
assert.equal(page().blocks[0].items[0].id,b.items[0].id);assert(page().blocks[0].items[0].done);
assert(api.toggle(bingo,b.id,b.items[0].id));assert.equal(api.lines(page().blocks[0]),0);
const own=api.create("blank","My collection");assert(api.update(own,p=>{p.blocks.push(api.block("text","Notes"),api.block("bingo","Other",3));p.theme={savedId:"saved"};}));
const custom=()=>api.list().find(p=>p.id===own);assert.equal(custom().blocks[1].items.length,9);assert.equal(api.themeFor(custom()).paper,"#abc123");
root.journal.pageDesignV1.themes.saved.value.paper="#ffffff";assert.equal(api.themeFor(custom()).paper,"#ffffff");
assert(api.decoration(own,"j1-heart","top-left"));assert(!api.decoration(own,"sakura-branch","top-left"));
const deco=custom().decorations[0].id;assert(api.update(own,p=>{p.decorations[0].zone="bottom-right";p.auto=false;}));
assert.equal(custom().decorations[0].id,deco);assert.equal(custom().decorations[0].zone,"bottom-right");
const snapshot=JSON.stringify(root);fail=true;assert(!api.update(own,p=>p.title="not saved"));assert.equal(JSON.stringify(root),snapshot);fail=false;
assert(!api.update(own,p=>p.title="stale","wrong expected"));
root=JSON.parse(JSON.stringify(root));api=boot();assert.equal(custom().decorations[0].zone,"bottom-right");assert.equal(page().blocks[0].items[0].label,"My exact goal");assert.equal(custom().auto,false);
assert.equal(root.journalCollectionsV1.pages.readingMedia.note,"Keep media note");assert.equal(root.bookJournalV1.readingAdventure2027.completed["bingo:dragon"].bookId,"book-1");assert.equal(root.journal.entries["2020-01-01"].id,"old");assert.equal(root.rewardLedger.events[0].id,"reward");assert.equal(root.unlocks[0],"keep");
for(const file of ["index.html","service-worker.js"]){const s=fs.readFileSync(file,"utf8");assert(s.includes("journal-custom-collections.js?v=1"));assert(s.includes("health-bridge-dz44.js?v=0.31.4-j5"));}
console.log("J5 collections, independent Bingo, stable IDs, editing, decoration placements, theme references, rollback and Reading Bingo preservation.");
