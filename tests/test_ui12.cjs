'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const listeners={};
const doc={baseURI:'https://example.test/life-rpg/',addEventListener:(name,fn)=>listeners[name]=fn,createElement:()=>({setAttribute(k,v){this[k]=v;}})};
const context={window:{},document:doc,location:{origin:'https://example.test'},URL,Map,WeakMap,Set};
vm.runInNewContext(read('visual-performance.js'),context);
function image(src,game=false){return {tagName:'IMG',getAttribute:()=>src, get src(){return new URL(src,doc.baseURI).href;},set src(v){src=v;},closest:()=>game, classList:{contains:()=>false,add(){this.failed=true;}},replaceWith(x){this.replaced=x;},alt:''};}
let img=image('assets/ui/thumbs/characters/bakugo-neutral.webp');
listeners.error({target:img});
assert.match(img.src,/assets\/story\/characters\/bakugo-neutral\.webp$/);
listeners.error({target:img});assert.equal(img.classList.failed,true);
img=image('https://cdn.akamai.steamstatic.com/steam/apps/1234/header.jpg',true);
listeners.error({target:img});assert.match(img.src,/shared\.akamai\.steamstatic\.com/);
listeners.error({target:img});assert.equal(img.replaced['aria-label'],'Game cover unavailable');
assert.equal(context.window.LifeRPGVisuals.thumbnail('other.png'),'other.png');

const workerListeners={};let requests=0,lastOptions;
const coreResponse={ok:true,clone(){return this;}};
const assetCache={match:async()=>undefined,put:async()=>{},keys:async()=>[]};
const coreCache={match:async req=>typeof req==='object'&&req.url.endsWith('bakugo-neutral.webp')?coreResponse:undefined,put:async()=>{}};
const sw={self:{location:{origin:'https://example.test'},addEventListener:(name,fn)=>workerListeners[name]=fn},URL,caches:{open:async name=>name.includes('-assets-')?assetCache:coreCache},fetch:async(req,options)=>{requests++;lastOptions=options;return coreResponse;}};
vm.createContext(sw);vm.runInContext(read('service-worker.js'),sw);
const request=(url,destination)=>new Promise(resolve=>workerListeners.fetch({request:{url,method:'GET',destination,mode:destination==='document'?'navigate':'cors'},respondWith:resolve}));
(async()=>{
 await request('https://example.test/assets/story/characters/bakugo-neutral.webp','image');
 assert.equal(requests,0,'Precached portrait must not request network a second time');
 await request('https://example.test/ui-chrome.js?v=0.31.4-ui12','script');
 assert.equal(lastOptions.cache,'default');
 await request('https://example.test/index.html','document');assert.equal(lastOptions.cache,'no-store');
 const index=read('index.html'),worker=read('service-worker.js');
 for(const f of ['ui-chrome.css','ui-chrome.js','visual-performance.js','games.js']){
   assert(index.includes(f+'?v=0.31.4-ui12'));assert(worker.includes(f+'?v=0.31.4-ui12'));
 }
 for(const f of ['nonogram.js','data/nonogram-levels-chapter3.js']){assert(index.includes(f+'?v=0.31.4-qol4'));assert(worker.includes(f+'?v=0.31.4-qol4'));}
 const version=read('pwa.js').match(/const VERSION = "([^"]+)"/)?.[1];
 assert.ok(version);
 assert(index.includes('pwa.js?v='+version));assert(worker.includes('pwa.js?v='+version));assert(worker.includes('life-rpg-v'+version));
 console.log('U2: portrait fallback, bounded game CDN fallback, precached asset reuse (zero duplicate network calls), revision and navigation cache policy.');
})().catch(err=>{console.error(err);process.exitCode=1;});
