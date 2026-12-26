/* Separate, effect-free Novel Edition preview. Original Story retains canon and entitlement. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LifeRPGNovel=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const PACK='life-rpg-novel-pack-v1', IMPORT='life-rpg-novel-import-v1', EDITION='novel-v1', URL='content/NOVEL_001.dat?v=1';
const ID=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const backgrounds=new Set(['homeMorning','schoolHallway','sharedApartment','gym','cityCafe','stationEvening','cityDusk','agency','konbini','grocery','park','sharedApartmentKitchen']);
const emotions={mina:new Set(['neutral','curious','surprised','excited','happy','warm','friendly','teasing','playful','cheerful','sassy','concerned','worried','embarrassed','shy','flustered','annoyed','pouty','sad','soft','melancholic']),luca:new Set(['neutral']),bakugo:new Set(['neutral','angry','annoyed','proud','flustered','surprised','worried']),kirishima:new Set(['neutral','soft','happy','teasing','flustered','serious','surprised','laughing','excited'])};
const clone=x=>JSON.parse(JSON.stringify(x));
function check(ok,msg){if(!ok)throw new Error(msg)}
function obj(x){return x&&typeof x==='object'&&!Array.isArray(x)}
function id(x){return typeof x==='string'&&ID.test(x)&&!Object.prototype.hasOwnProperty.call(Object.prototype,x)}
function str(x,max=60000){return typeof x==='string'&&x.trim().length>0&&x.length<=max}
function validateVisual(v){
 check(obj(v)&&Object.keys(v).every(k=>['background','daypart','characters','portrait'].includes(k)),'Unsupported visual fields');
 check(backgrounds.has(v.background),'Unknown background');check(['dawn','day','sunset','night'].includes(v.daypart),'Invalid daypart');
 check(Array.isArray(v.characters)&&v.characters.length<=3,'Invalid stage characters');
 const seen=new Set();
 for(const x of v.characters){check(obj(x)&&Object.keys(x).every(k=>['id','outfit','expression'].includes(k))&&['mina','bakugo','kirishima'].includes(x.id)&&!seen.has(x.id),'Invalid stage character');seen.add(x.id);check(emotions[x.id].has(x.expression),'Unknown expression');check(x.id==='mina'?x.outfit==='outreach':['offduty','hero'].includes(x.outfit),'Unknown outfit');}
 if(v.portrait)check(obj(v.portrait)&&v.portrait.id==='luca'&&v.portrait.expression==='neutral'&&Object.keys(v.portrait).every(k=>['id','expression'].includes(k)),'Unsupported portrait');
}
function validateBlock(b){check(obj(b)&&['prose','thought','dialogue'].includes(b.kind)&&str(b.text)&&Object.keys(b).every(k=>['kind','text','speaker','callback'].includes(k)),'Invalid content block');if(b.kind==='dialogue')check(str(b.speaker,80),'Dialogue needs speaker');if(b.callback){const c=b.callback;check(obj(c)&&Object.keys(c).every(k=>['key','variants','fallback'].includes(k))&&typeof c.key==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}:[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(c.key)&&obj(c.variants)&&str(c.fallback)&&Object.entries(c.variants).every(([k,v])=>id(k)&&str(v)),'Invalid callback');}}
function validateNode(n,seen,depth=0,trusted=false){
 check(obj(n)&&id(n.id)&&!seen.has(n.id),'Missing or duplicate section ID');seen.add(n.id);
 if(n.visual)validateVisual(n.visual);
 if(n.type==='beat'){check(Object.keys(n).every(k=>['id','type','content','visual'].includes(k))&&Array.isArray(n.content)&&n.content.length&&n.content.length<=100,'Invalid prose section');n.content.forEach(validateBlock);return}
 check(n.type==='choice'&&depth===0&&str(n.prompt,1000)&&Array.isArray(n.options)&&n.options.length>=2&&n.options.length<=6,'Invalid choice');
 check(Object.keys(n).every(k=>['id','type','prompt','options','visual',...(trusted?['legacyKey']:[])].includes(k)),'Unsupported choice fields');
 if(n.legacyKey)check(/^V2_[0-9]{3}B?:[A-Za-z0-9_-]+$/.test(n.legacyKey),'Invalid legacy reference');
 const options=new Set();for(const o of n.options){check(obj(o)&&id(o.id)&&!options.has(o.id)&&str(o.text,1000)&&Object.keys(o).every(k=>['id','text','after'].includes(k)),'Invalid option');options.add(o.id);if(o.after){check(Array.isArray(o.after)&&o.after.length<=8,'Invalid branch');o.after.forEach(a=>validateNode(a,seen,1,trusted));}}
}
function validateChapter(c,{trusted=false}={}){
 check(obj(c)&&id(c.id)&&str(c.title,150)&&Array.isArray(c.nodes)&&c.nodes.length>=1&&c.nodes.length<=150,'Invalid chapter');
 check(Object.keys(c).every(k=>['id','title','order','revision','nodes','location','chapterLabel','readingMinutes','wordCount',...(trusted?['sourceSceneId']:[])].includes(k)),'Unsupported chapter fields');
 check(Number.isSafeInteger(c.revision)&&c.revision>=1,'Invalid revision');if(c.order!=null)check(Number.isSafeInteger(c.order)&&c.order>=1,'Invalid chapter order');if(c.location!=null)check(str(c.location,100),'Invalid location');
 if(c.chapterLabel!=null)check(str(c.chapterLabel,100),'Invalid label');if(c.readingMinutes!=null)check(Number.isFinite(c.readingMinutes)&&c.readingMinutes>=0&&c.readingMinutes<=600,'Invalid reading time');if(c.wordCount!=null)check(Number.isSafeInteger(c.wordCount)&&c.wordCount>=0,'Invalid word count');
 if(trusted)check(/^V2_[0-9]{3}B?$/.test(c.sourceSceneId),'Missing coverage source');
 const seen=new Set();c.nodes.forEach(n=>validateNode(n,seen,0,trusted));return c;
}
function validatePack(p){check(obj(p)&&p.schema===PACK&&p.editionId===EDITION&&Number.isSafeInteger(p.revision)&&Array.isArray(p.chapters)&&p.chapters.length,'Unsupported novel pack');const seen=new Set();for(const c of p.chapters){validateChapter(c,{trusted:true});check(!seen.has(c.id),'Duplicate chapter');seen.add(c.id)}return p}
let cached=null;
async function loadPublished(){if(cached)return cached;const r=await fetch(URL,{cache:'no-store'});check(r.ok,'Novel unavailable');const bytes=Uint8Array.from(atob((await r.text()).trim()),c=>c.charCodeAt(0));cached=validatePack(JSON.parse(new TextDecoder().decode(bytes)));return cached}
const empty=()=>({version:1,editionId:EDITION,entitlements:{},choices:{},cursors:{},completed:[]});
function view(story){const n=story?.novel;if(!n)return empty();check(n.version===1&&n.editionId===EDITION&&obj(n.entitlements)&&obj(n.choices)&&obj(n.cursors)&&Array.isArray(n.completed),'Unsupported novel save; original story remains available');return n}
function ensure(story){const n=view(story);if(!story.novel)story.novel=n;return n}
function entitled(story,chapter,covered=false){return Boolean(view(story).entitlements[chapter.id]||(story.unlockedSceneIds||[]).includes(chapter.sourceSceneId)||(story.completedSceneIds||[]).includes(chapter.sourceSceneId)||covered)}
function grant(story,chapter,covered=false){check(entitled(story,chapter,covered),'Chapter not earned');const n=ensure(story);if(!n.entitlements[chapter.id])n.entitlements[chapter.id]={sourcePack:'SP_004',sourceSceneId:chapter.sourceSceneId,reason:'legacy-coverage'};return n}
function selections(story,chapters){const n=view(story),out={...n.choices};for(const c of chapters||[])for(const node of c.nodes)if(node.type==='choice'&&node.legacyKey){const old=story.choiceSelections?.[node.legacyKey];if(old&&node.options.some(o=>o.id===old))out[c.id+':'+node.id]=old;}return out}
function select(story,chapter,node,option,chapters){const key=chapter.id+':'+node.id;check(node.options.some(o=>o.id===option),'Unknown option');if(selections(story,chapters)[key])return false;ensure(story).choices[key]=option;return true}
function setCursor(story,chapter,node){const n=ensure(story);if(node)n.cursors[chapter.id]={revision:chapter.revision,nodeId:node.id};else delete n.cursors[chapter.id]}
function resume(story,chapter,sequence){const cursor=view(story).cursors[chapter.id];if(!cursor||cursor.revision!==chapter.revision)return 0;const i=sequence.findIndex(x=>x.id===cursor.nodeId);return Math.max(0,i)}
function finish(story,chapter){const n=ensure(story);if(!n.completed.includes(chapter.id))n.completed.push(chapter.id);delete n.cursors[chapter.id]}
function textFor(block,sel){const c=block.callback;return c?(c.variants[sel?.[c.key]]||c.fallback):block.text}
function emptyDraft(){return {version:1,revision:0,chapters:{},history:[]}}
function parseDraft(raw){if(!raw)return emptyDraft();const d=JSON.parse(raw);check(d.version===1&&Number.isSafeInteger(d.revision)&&obj(d.chapters)&&Array.isArray(d.history),'Draft storage is invalid; export before changing');Object.values(d.chapters).forEach(c=>validateChapter(c));return d}
function copyAsDraft(c){const out=clone(c);delete out.sourceSceneId;for(const n of out.nodes)delete n.legacyKey;return out}
function previewImport(raw,operation,draft,published){
 check(typeof raw==='string'&&raw.length<=500000,'Import too large');check(['append','replace'].includes(operation),'Choose append or replace');
 const x=JSON.parse(raw);check(obj(x)&&x.schema===IMPORT&&['chapter','section'].includes(x.kind),'Unsupported import schema');
 const next=clone(draft),idValue=x.kind==='chapter'?x.chapter?.id:x.chapterId;check(id(idValue),'Invalid chapter ID');
 const existing=draft.chapters[idValue]||published?.chapters?.find(c=>c.id===idValue);let candidate;
 if(x.kind==='chapter'){check(Object.keys(x).every(k=>['schema','kind','chapter'].includes(k)),'Unsupported import fields');candidate=clone(validateChapter(x.chapter));check(operation==='append'?!existing:!!existing,'Use append for a new ID, replace for an existing ID');}
 else {check(Object.keys(x).every(k=>['schema','kind','chapterId','section'].includes(k))&&existing,'Section needs an existing chapter');candidate=copyAsDraft(existing);const index=candidate.nodes.findIndex(n=>n.id===x.section?.id);check(operation==='append'?index<0:index>=0,'Append needs a new section ID; replace needs the same ID');if(index<0)candidate.nodes.push(clone(x.section));else candidate.nodes[index]=clone(x.section);}
 candidate.revision=(existing?.revision||0)+1;delete candidate.wordCount;delete candidate.readingMinutes;validateChapter(candidate);
 if(draft.chapters[idValue])next.history.push({id:idValue,chapter:clone(draft.chapters[idValue])});
 next.chapters[idValue]=candidate;next.revision=draft.revision+1;
 return {expectedRevision:draft.revision,next,id:idValue,title:candidate.title,sectionCount:candidate.nodes.length,operation,sampleNode:x.kind==='section'?candidate.nodes.find(n=>n.id===x.section.id):candidate.nodes[0],wasPublished:!!published?.chapters?.find(c=>c.id===idValue)};
}
function scope(){const cloud=globalThis.LifeRPGCloudStatus?.snapshot?.();if(cloud?.uid&&!cloud.ready)throw new Error('Wait until your account is ready before editing local drafts');if(cloud&&!cloud.settled&&!globalThis.LifeRPGCloudLocalOnly)throw new Error('Wait until sign-in is settled');return 'life-rpg-novel-drafts-v1:'+encodeURIComponent(cloud?.uid||'local')}
function readLocal(storage=localStorage){const key=scope();const raw=storage.getItem(key);return {key,raw,draft:parseDraft(raw)}}
function commitLocal(plan,snapshot,storage=localStorage){check(snapshot.key===scope()&&storage.getItem(snapshot.key)===snapshot.raw&&snapshot.draft.revision===plan.expectedRevision,'Draft/account changed. Preview again.');const raw=JSON.stringify(plan.next);storage.setItem(snapshot.key,raw);return plan.next}
return Object.freeze({loadPublished,validatePack,validateChapter,view,ensure,entitled,grant,selections,select,setCursor,resume,finish,textFor,parseDraft,previewImport,readLocal,commitLocal});
});
