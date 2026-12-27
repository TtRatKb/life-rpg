/* Shared, bounded, transparent creative artwork. Placements own geometry, never image bytes. */
(() => {
  "use strict";
  const app=window.LifeRPGApp;if(!app?.getState||!app?.saveState)return;
  const MAX_ASSET=180000,MAX_TOTAL=1200000,MAX_FILE=12*1024*1024;
  const SVG_NS="http://www.w3.org/2000/svg";
  const SVG_TAGS=new Set("svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask title desc".split(" "));
  const SVG_ATTRS=new Set("id viewBox width height x y x1 y1 x2 y2 cx cy r rx ry fx fy fr d points transform opacity fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity clip-rule clip-path mask gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity preserveAspectRatio maskUnits maskContentUnits clipPathUnits".split(" "));
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const arr=x=>Array.isArray(x)?x:[];
  let cachedRows=null,cachedList=[],cachedMap=new Map();
  function list(root){const rows=arr(root?.creativeAssetsV1?.assets);if(rows!==cachedRows){cachedRows=rows;cachedList=rows.filter(a=>a&&typeof a.id==="string"&&validImage(a.data));cachedMap=new Map(cachedList.map(a=>[a.id,a]));}return cachedList;}
  function get(id){list(app.getState());return cachedMap.get(id);}
  const urls=new Map();
  let dialog=null,pick=null,protect=[],selected="",query="",collection="",busy=false,generation=0;
  function validImage(v){return typeof v==="string"&&v.length<=MAX_ASSET&&/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);}
  function assetId(){return "asset-"+(window.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));}
  function assetDataUrl(data){
    if(urls.has(data))return urls.get(data);
    if(!validImage(data))return "";
    if(!window.URL?.createObjectURL||!window.atob)return data;
    if(!urls.has(data)){const [prefix,encoded]=data.split(","),bytes=Uint8Array.from(window.atob(encoded),c=>c.charCodeAt(0));urls.set(data,URL.createObjectURL(new Blob([bytes],{type:prefix.slice(5,-7)})));}
    return urls.get(data);
  }
  function prune(){const live=new Set(list(app.getState()).map(a=>a.data));for(const [data,url] of urls)if(!live.has(data)){URL.revokeObjectURL(url);urls.delete(data);}}
  function src(id){const a=get(id);return a?assetDataUrl(a.data):"";}
  function tags(value){return [...new Set(String(value||"").split(",").map(x=>x.trim().slice(0,40)).filter(Boolean))].slice(0,25);}
  function metadata(a,fields){return {...a,name:String(fields.name||a.name||"Sticker").trim().slice(0,100)||"Sticker",collection:String(fields.collection??a.collection??"").trim().slice(0,80),tags:tags(Array.isArray(fields.tags)?fields.tags.join(","):fields.tags??arr(a.tags).join(","))};}
  function svgSanitize(raw){
    if(typeof raw!=="string"||raw.length>1000000||/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error("Unsupported or unsafe SVG.");
    const doc=new DOMParser().parseFromString(raw,"image/svg+xml"),root=doc.documentElement;
    if(root.localName!=="svg"||root.namespaceURI!==SVG_NS||doc.querySelector("parsererror"))throw Error("Invalid SVG.");
    let count=0;
    const clean=document.implementation.createDocument(SVG_NS,"svg",null);
    function copy(from,to,depth){
      if(++count>3000||depth>50||from.namespaceURI!==SVG_NS||!SVG_TAGS.has(from.localName))throw Error("SVG contains unsupported elements.");
      for(const a of from.attributes){
        if(!SVG_ATTRS.has(a.name)||a.namespaceURI)continue;
        const v=a.value.trim();
        if(v.length>100000||/(?:javascript:|data:|https?:|@import|expression\s*\()/i.test(v)||(/url\s*\(/i.test(v)&&!/^url\(\s*#[\w.-]+\s*\)$/.test(v)))throw Error("SVG contains an unsafe reference.");
        to.setAttribute(a.name,v);
      }
      for(const child of from.children){if(!SVG_TAGS.has(child.localName))throw Error("SVG contains unsupported elements.");const el=clean.createElementNS(SVG_NS,child.localName);to.appendChild(el);copy(child,el,depth+1);}
      if(["title","desc"].includes(from.localName))to.textContent=from.textContent.slice(0,200);
    }
    copy(root,clean.documentElement,0);
    // Rasterization has a fixed pixel bound even if SVG declares enormous dimensions.
    const view=clean.documentElement.getAttribute("viewBox")?.trim().split(/[ ,]+/).map(Number);
    const w=view?.length===4&&view[2]>0?view[2]:parseFloat(root.getAttribute("width"))||512,h=view?.length===4&&view[3]>0?view[3]:parseFloat(root.getAttribute("height"))||512;
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Invalid SVG dimensions.");
    if(!view||view.length!==4||!view.every(Number.isFinite)||view[2]<=0||view[3]<=0)clean.documentElement.setAttribute("viewBox",`0 0 ${w} ${h}`);
    const scale=512/Math.max(w,h);clean.documentElement.setAttribute("width",String(Math.max(1,Math.round(w*scale))));clean.documentElement.setAttribute("height",String(Math.max(1,Math.round(h*scale))));
    return new XMLSerializer().serializeToString(clean);
  }
  async function prepare(file){
    const type=file?.type||"";if(!file||file.size>MAX_FILE||!["image/png","image/webp","image/jpeg","image/svg+xml"].includes(type))throw Error("Choose PNG, WebP, JPEG or SVG under 12 MB.");
    let bitmap,url;
    try{
      if(type==="image/svg+xml"){
        const safe=svgSanitize(await file.text());url=URL.createObjectURL(new Blob([safe],{type:"image/svg+xml"}));
        bitmap=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error("SVG cannot be decoded."));image.src=url;});
      }else bitmap=await createImageBitmap(file);
      if(!bitmap.width||!bitmap.height)throw Error("Invalid image.");
      const canvas=document.createElement("canvas");
      for(const limit of [512,384,256,160]){
        const scale=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
        for(const format of ["image/webp","image/png"]){const data=canvas.toDataURL(format,.8);if(validImage(data))return {data,width:canvas.width,height:canvas.height};}
      }
      throw Error("Graphic is too large for shared storage.");
    }finally{bitmap?.close?.();if(url)URL.revokeObjectURL(url);}
  }
  function legacyImages(root){return arr(root.bookLibrary?.shelfCustomization?.templates).flatMap(t=>arr(t?.layers).map(l=>l?.image).filter(validImage));}
  function bytes(rows,legacy=[]){return [...new Set([...rows.map(a=>a.data),...legacy])].reduce((n,d)=>n+d.length,0);}
  function save(root,rows,source){
    if(root!==app.getState())throw Error("Your save changed. Reopen the library.");
    const old=root.creativeAssetsV1;root.creativeAssetsV1={...(old||{}),schemaVersion:1,assets:[...rows,...arr(old?.assets).filter(a=>!a||typeof a.id!=="string"||!validImage(a.data))]};
    if(app.saveState({source,suppressUiRefresh:true,recoverOnFailure:false})===false){if(old===undefined)delete root.creativeAssetsV1;else root.creativeAssetsV1=old;throw Error("Save failed; artwork was not changed.");}
    prune();return true;
  }
  async function importBlob(file,name){
    const root=app.getState(),image=await prepare(file);
    if(root!==app.getState())throw Error("Your save changed. Try again.");
    const rows=list(root),existing=rows.find(a=>a.data===image.data);if(existing)return existing;
    const a=metadata({id:assetId(),...image,name:name||file.name?.replace(/\.[^.]+$/,"")||"Drawing",collection:"",tags:[],createdAt:Date.now()},{});
    if(bytes([...rows,a],legacyImages(root))>MAX_TOTAL)throw Error("Creative asset storage is full. Remove unused graphics first.");
    save(root,[...rows,a],"creative-asset-import");return a;
  }
  // Existing template-local graphics move to shared IDs on a shelf save. Caller
  // persists both sections together; a failed migration never strips the image.
  function migrateSpines(root,custom){
    const rows=list(root).slice(),byImage=new Map(rows.map(a=>[a.data,a]));
    const work=[];for(const t of custom.templates||[])for(const l of t.layers||[])if(validImage(l.image)){
      let a=byImage.get(l.image);if(!a){a=metadata({id:assetId(),name:t.name+" graphic",data:l.image,collection:"Spines",tags:[],createdAt:Date.now()},{});rows.push(a);byImage.set(a.data,a);}work.push([l,a.id]);
    }
    if(!work.length||bytes(rows)>MAX_TOTAL)return false;
    for(const [l,id] of work){l.assetId=id;delete l.image;}
    root.creativeAssetsV1={...(root.creativeAssetsV1||{}),schemaVersion:1,assets:[...rows,...arr(root.creativeAssetsV1?.assets).filter(a=>!a||typeof a.id!=="string"||!validImage(a.data))]};return true;
  }
  function fitsSpines(custom){return bytes(list(app.getState()),arr(custom.templates).flatMap(t=>arr(t.layers).map(l=>l.image).filter(validImage)))<=MAX_TOTAL;}
  function used(root,id){
    const spines=arr(root.bookLibrary?.shelfCustomization?.templates).some(t=>arr(t?.layers).some(l=>l?.assetId===id));
    const journal=root.bookJournalV1||{},daily=root.journalAtelierV1?.daily||{};
    const shelfProps=arr(root.bookLibrary?.shelfCustomization?.arrangements).some(a=>arr(a?.decorations).some(d=>d?.assetId===id));
    const retained=arr(root.bookLibrary?.removedBooks).some(row=>arr(row.originalJournal?.decorations).some(d=>d?.assetId===id)||arr(row.originalMood?.items).some(d=>d?.assetId===id));
    return retained||spines||shelfProps||arr(journal.entries).some(r=>arr(r?.decorations).some(d=>d?.assetId===id))||arr(journal.moodBoards).some(b=>arr(b?.items).some(d=>d?.assetId===id))||Object.values(daily).some(rows=>Array.isArray(rows)&&rows.some(d=>d?.assetKey===id))||protect.includes(id);
  }
  function remove(id){const root=app.getState();if(used(root,id))throw Error("This sticker is used in a design, shelf or journal. Remove its placements first.");return save(root,list(root).filter(a=>a.id!==id),"creative-asset-delete");}
  function update(id,fields){const root=app.getState();return save(root,list(root).map(a=>a.id===id?metadata(a,fields):a),"creative-asset-metadata");}
  function status(message){const node=dialog?.querySelector("[data-ca-status]");if(node)node.textContent=message;}
  function filtered(){const q=query.trim().toLowerCase();return list(app.getState()).filter(a=>(!collection||a.collection===collection)&&[a.name,a.collection,...(Array.isArray(a.tags)?a.tags:[])].join(" ").toLowerCase().includes(q));}
  function render(){
    const rows=list(app.getState()),a=rows.find(a=>a.id===selected),collections=[...new Set(rows.map(a=>a.collection).filter(Boolean))].sort();
    dialog.innerHTML=`<header><h2>Creative Assets</h2><button type="button" data-ca-close aria-label="Close">✕</button></header><div class="ca-tools"><label>Upload graphic<input type="file" data-ca-file accept="image/png,image/webp,image/jpeg,image/svg+xml" ${busy?"disabled":""}></label><label>Search<input type="search" data-ca-search value="${esc(query)}" placeholder="Name, collection or tag"></label><label>Collection<select data-ca-filter><option value="">All collections</option>${collections.map(c=>`<option value="${esc(c)}" ${collection===c?"selected":""}>${esc(c)}</option>`).join("")}</select></label></div><div class="ca-grid" data-ca-grid></div>${a?`<div class="ca-detail"><img alt="" src="${esc(src(a.id))}"><div><label>Name<input maxlength="100" data-ca-name value="${esc(a.name)}"></label><label>Collection<input maxlength="80" data-ca-collection value="${esc(a.collection||"")}"></label><label>Tags<input data-ca-tags value="${esc(arr(a.tags).join(", "))}" placeholder="botanical, flower"></label><button type="button" data-ca-save>Save details</button> ${pick?'<button type="button" data-ca-use>Use sticker</button> ':""}<button type="button" data-ca-delete>Delete</button></div></div>`:""}<small>${Math.round(bytes(rows,legacyImages(app.getState()))/1000)} / ${MAX_TOTAL/1000} KB artwork limit. SVGs are sanitized and rasterized; originals are unchanged.</small><p data-ca-status role="status">${busy?"Preparing graphic…":""}</p>`;
    renderGrid();
  }
  function renderGrid(){const node=dialog?.querySelector("[data-ca-grid]");if(!node)return;const rows=filtered();node.innerHTML=rows.length?rows.map(a=>`<button type="button" class="ca-card" data-ca-select="${esc(a.id)}" aria-pressed="${a.id===selected}"><img src="${esc(src(a.id))}" alt="" loading="lazy"><span>${esc(a.name)}</span></button>`).join(""):"<p>No matching stickers. Upload a graphic to get started.</p>";}
  function open(options={}){
    if(!dialog){
      dialog=document.createElement("dialog");dialog.id="creativeAssetDialog";dialog.className="ca-dialog";dialog.setAttribute("aria-label","Creative Assets");document.body.append(dialog);
      dialog.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;
        try{
          if(d.caClose!==undefined)dialog.close();
          else if(d.caSelect!==undefined){selected=d.caSelect;render();}
          else if(d.caSave!==undefined){update(selected,{name:dialog.querySelector("[data-ca-name]").value,collection:dialog.querySelector("[data-ca-collection]").value,tags:dialog.querySelector("[data-ca-tags]").value});render();status("Saved.");}
          else if(d.caDelete!==undefined&&window.confirm("Delete this unused sticker?")){remove(selected);selected="";render();}
          else if(d.caUse!==undefined&&get(selected)&&pick){const cb=pick,id=selected;dialog.close();cb(id);}
        }catch(error){status(error.message);}
      });
      dialog.addEventListener("input",e=>{if(e.target.dataset.caSearch!==undefined){query=e.target.value;renderGrid();}});
      dialog.addEventListener("change",async e=>{if(e.target.dataset.caFilter!==undefined){collection=e.target.value;renderGrid();return;}if(e.target.dataset.caFile===undefined||busy)return;const file=e.target.files?.[0];if(!file)return;const token=generation;busy=true;render();try{const a=await importBlob(file);if(token===generation&&dialog.open){selected=a.id;busy=false;render();status("Sticker saved.");}}catch(error){if(token===generation&&dialog.open){busy=false;render();status(error.message);}}finally{busy=false;}});
      dialog.addEventListener("close",()=>{generation++;pick=null;protect=[];busy=false;});
    }
    if(dialog.open)return;generation++;query="";collection="";selected="";pick=typeof options.onSelect==="function"?options.onSelect:null;protect=Array.isArray(options.protect)?options.protect:[];render();
    if(window.LifeRPGModalManager?.show)window.LifeRPGModalManager.show(dialog);else dialog.showModal();
  }
  window.LifeRPGCreativeAssets={open,src,get,list:()=>list(app.getState()),importBlob,migrateSpines,fitsSpines,prepare,used,svgSanitize,validImage};
})();
