/* J5 · independent personal collections. Reading & Media and Reading Bingo remain canonical elsewhere. */
(() => {
  "use strict";
  const app=window.LifeRPGApp;
  if(!app?.getState||!app?.saveState)return;
  const $=id=>document.getElementById(id), esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const obj=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{}, arr=v=>Array.isArray(v)?v:[];
  let serial=0,selected="home";
  const uid=()=>window.crypto?.randomUUID?.()||Date.now()+"-"+(++serial)+"-"+Math.random().toString(36).slice(2);
  const ROOT=()=>app.getState(), data=()=>arr(ROOT().journalCollectionsV1?.customV1?.collections);
  const find=id=>data().find(x=>x?.id===id);
  const allowedTypes=["text","quote","checklist","bingo"];
  const themes={rose:{name:"Rose & Linen",paper:"#fcf8f2",accent:"#b97887",asset:"j1-heart"},botanical:{name:"Botanical",paper:"#f7f8ee",accent:"#74916c",asset:"j1-divider"},dream:{name:"Dreamscape",paper:"#f8f4fc",accent:"#8b7aac",asset:"j1-washi"}};
  const assets={"j1-heart":"Heart sticker","j1-washi":"Linen washi","j1-divider":"Botanical divider","j1-frame":"Rose frame","paperclip-ink":"Ink paperclip"};
  const zones={"top-left":"Top left","top-right":"Top right","bottom-left":"Bottom left","bottom-right":"Bottom right"};
  const suggestions=["Try a new café","Make something with my hands","Visit a new place","Have a cozy no-plan afternoon","Read in a lovely new spot","Try a new creative hobby","Explore a museum or exhibition","Cook a new recipe","Spend a day in nature","Discover a new game","Have a movie night","Write a letter to my future self","Try a new language experience","Make a little photo memory","Visit a local event","Revisit a childhood favourite"];
  const templates={blank:{title:"Untitled collection",blocks:[]},brain:{title:"Brain dump",blocks:[["text","Thoughts"]]},memories:{title:"Little memories",blocks:[["text","Moments worth keeping"],["quote","Words to remember"]]},adventures:{title:"Creative adventures",blocks:[["checklist","Things to try"]]},bingo:{title:"Personal Bingo",blocks:[["bingo","Things to try"]]},bingo2027:{title:"My 2027 Bingo",blocks:[["bingo","Things to try",suggestions]]}};
  const clean=(v,max=120)=>String(v??"").slice(0,max);
  const row=label=>({id:uid(),label:clean(label,250),done:false});
  function block(type,title,size=4,labels=[]){
    if(!allowedTypes.includes(type))throw Error("Unknown block.");
    const b={id:uid(),type,title:clean(title||({text:"Notes",quote:"Quote",checklist:"Checklist",bingo:"Bingo"}[type]))};
    if(type==="bingo"){if(![3,4,5].includes(size))throw Error("Choose a 3, 4 or 5 square board.");b.size=size;b.items=Array.from({length:size*size},(_,i)=>row(labels[i]||""));}
    else if(type==="checklist")b.items=[];
    else b.text="";
    return b;
  }
  function persist(next){
    const root=ROOT(),old=root.journalCollectionsV1;
    root.journalCollectionsV1={...obj(old),schemaVersion:Math.max(1,Number(old?.schemaVersion)||1),customV1:{...obj(old?.customV1),collections:next}};
    try{if(app.saveState({source:"journal-custom-collections",recoverOnFailure:false,suppressUiRefresh:true})!==false)return true;}catch{}
    if(old===undefined)delete root.journalCollectionsV1;else root.journalCollectionsV1=old;
    return false;
  }
  function create(template="blank",title){
    if(!Object.hasOwn(templates,template))throw Error("Unknown template.");
    const t=templates[template],page={id:uid(),title:clean(title||t.title).trim()||t.title,theme:{preset:"rose"},auto:true,blocks:t.blocks.map(([type,name,labels])=>block(type,name,4,labels)),decorations:[]};
    return persist([...data(),page])?page.id:null;
  }
  function update(id,fn,expected){
    const current=find(id);if(!current||expected&&JSON.stringify(current)!==expected)return false;
    const copy=JSON.parse(JSON.stringify(current));fn(copy);
    return persist(data().map(p=>p.id===id?copy:p));
  }
  function changeBlock(id,bid,fn,expected){return update(id,p=>{const b=p.blocks.find(b=>b.id===bid);if(!b)throw Error("Block no longer exists.");fn(b,p);},expected);}
  function setItem(id,bid,itemId,label){return changeBlock(id,bid,b=>{const item=b.items.find(x=>x.id===itemId);if(!item)throw Error("Item no longer exists.");item.label=clean(label,250);});}
  function toggle(id,bid,itemId){return changeBlock(id,bid,b=>{const item=b.items.find(x=>x.id===itemId);if(!item||!item.label.trim())throw Error("Add a goal first.");item.done=!item.done;});}
  function lines(b){const n=b.size,items=arr(b.items);if(![3,4,5].includes(n)||items.length!==n*n)return 0;
    const grid=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i*n+j));
    return [...grid,...grid.map((_,c)=>grid.map(r=>r[c])),grid.map((r,i)=>r[i]),grid.map((r,i)=>r[n-i-1])].filter(l=>l.every(i=>items[i]?.done&&items[i]?.label?.trim())).length;
  }
  function themeFor(page){
    const ref=page.theme||{},saved=ROOT().journal?.pageDesignV1?.themes?.[ref.savedId]?.value;
    const preset=Object.hasOwn(themes,saved?.preset||ref.preset)?saved?.preset||ref.preset:"rose",base=themes[preset];
    const valid=(v,f)=>/^#[0-9a-f]{6}$/i.test(v||"")?v:f;
    return {...base,paper:valid(saved?.paper,base.paper),accent:valid(saved?.accent,base.accent)};
  }
  function decoration(id,asset,zone){
    if(!Object.hasOwn(assets,asset)||!Object.hasOwn(zones,zone))return false;
    return update(id,p=>{p.decorations=arr(p.decorations);p.decorations.push({id:uid(),assetKey:asset,zone});});
  }
  const action=(a,label,attrs="")=>'<button type="button" data-j5="'+a+'" '+attrs+'>'+label+'</button>';
  const idAttr=(key,id)=>' data-'+key+'="'+esc(id)+'"';
  const picture=key=>Object.hasOwn(assets,key)?'<img alt="" aria-hidden="true" loading="lazy" src="assets/journal/'+key+'.svg">':"";
  function decorations(page,theme,where){
    const d=arr(page.decorations).filter(x=>Object.hasOwn(zones,x.zone)&&x.zone.startsWith(where));
    const side=s=>d.filter(x=>x.zone.endsWith(s)).map(x=>picture(x.assetKey)).join("");
    return '<div class="bj-j5-decor-row" aria-hidden="true"><div>'+side("left")+(page.auto&&where==="top"?picture(theme.asset):"")+'</div><div>'+side("right")+'</div></div>';
  }
  const markdown=text=>window.LifeRPGJournalMarkdown?.render(String(text||""))||esc(text||"");
  function blockMarkup(b){
    const id=idAttr("block",b.id),tools=action("edit-block","Edit",id)+action("up","↑",id+' aria-label="Move block up"')+action("down","↓",id+' aria-label="Move block down"');
    let body="";
    if(b.type==="text"||b.type==="quote")body='<div class="bj-j5-writing'+(b.type==="quote"?" bj-j5-quote":"")+'">'+(b.text?markdown(b.text):'<p>Space for your words.</p>')+'</div>';
    else if(b.type==="checklist")body='<div class="bj-j5-checklist">'+arr(b.items).map(i=>'<div>'+action("toggle",(i.done?"✓":"○")+" "+esc(i.label),id+idAttr("item",i.id)+' aria-pressed="'+Boolean(i.done)+'"')+action("edit-item","Edit",id+idAttr("item",i.id))+'</div>').join("")+action("new-item","+ Add item",id)+'</div>';
    else if(b.type==="bingo")body='<div class="bj-j5-bingo" style="--j5-grid:'+([3,4,5].includes(b.size)?b.size:4)+'">'+arr(b.items).map(i=>'<div class="bj-j5-square'+(i.done&&i.label?" is-done":"")+'">'+action("toggle",i.label?esc(i.label):"Add goal",id+idAttr("item",i.id)+' aria-pressed="'+Boolean(i.done&&i.label)+'"')+action("edit-item","✎",id+idAttr("item",i.id)+' aria-label="Edit goal"')+'</div>').join("")+'</div><small>'+arr(b.items).filter(i=>i.done&&i.label?.trim()).length+' little adventures tried · '+lines(b)+' completed lines</small>';
    else return "";
    return '<section class="bj-j5-block"><header><h3>'+esc(b.title)+'</h3><div>'+tools+'</div></header>'+body+'</section>';
  }
  function render(){
    const nav=$("bjJ5Navigator"),content=$("bjJ5Content"),index=$("bjBookCollectionsIndex"),legacy=$("bjBookCollectionsContent");if(!nav||!content)return;
    const page=find(selected);if(selected!=="home"&&selected!=="media"&&!page)selected="home";
    const media=selected==="media";index.hidden=!media;legacy.hidden=!media;content.hidden=media;
    $("bjCollectionLegacyHeading").hidden=!media;document.querySelector(".bj-j5-legacy-title").hidden=!media;
    nav.innerHTML='<div class="bj-j5-index">'+action("home","Collection desk",'aria-current="'+(selected==="home"?"page":"false")+'"')+action("media","Reading & Media",'aria-current="'+(media?"page":"false")+'"')+
      data().map(p=>action("select",esc(p.title),idAttr("page",p.id)+' aria-current="'+(selected===p.id?"page":"false")+'"')).join("")+action("new","+ New collection")+'</div>';
    if(media)return;
    if(!page){content.innerHTML='<div class="bj-j5-home"><h2>Make a little corner of your own</h2><div class="bj-j5-templates">'+Object.entries(templates).map(([id,t])=>action("template",esc(id==="blank"?"Blank collection":t.title),idAttr("template",id))).join("")+'</div><p>Choose a starting page, then make it yours. Your existing media shelves and Reading Bingo are separate.</p></div>';return;}
    const th=themeFor(page),rgb=th.paper.slice(1).match(/../g).map(x=>parseInt(x,16)/255),l=rgb.map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4),ink=(.2126*l[0]+.7152*l[1]+.0722*l[2]+.05)/.05>=4.5?"#000000":"#ffffff";
    content.innerHTML='<article class="bj-j5-paper" style="--j5-paper:'+th.paper+';--j5-accent:'+th.accent+';--j5-ink:'+ink+'">'+decorations(page,th,"top")+
      '<header class="bj-j5-heading"><h2>'+esc(page.title)+'</h2><div>'+action("settings","Customize")+action("add-block","+ Block")+'</div></header>'+arr(page.blocks).map(blockMarkup).join("")+
      (!arr(page.blocks).length?'<p>Add a note, checklist, quote or bingo to begin.</p>':"")+decorations(page,th,"bottom")+'</article>';
  }
  function selectMedia(){selected="media";render();}
  function dialog(title,markup,save){
    const old=$("bjJ5Dialog");if(old?.open)return;old?.remove();
    const root=ROOT(),account=window.LifeRPGCloudStatus?.snapshot()?.uid||null,d=document.createElement("dialog");d.id="bjJ5Dialog";d.className="bj-writing-dialog";
    d.setAttribute("aria-label",title);d.innerHTML='<div class="bj-writing-header"><h2>'+esc(title)+'</h2></div><div class="bj-writing-body">'+markup+'<button type="button" data-save>Save</button><button type="button" data-cancel>Cancel</button><p role="status"></p></div>';
    d.querySelector("[data-cancel]").onclick=()=>d.close();
    d.querySelector("[data-save]").onclick=()=>{try{if(ROOT()!==root||(window.LifeRPGCloudStatus?.snapshot()?.uid||null)!==account)throw Error("Account changed. Copy your draft before closing.");
      if(!save(d))throw Error("Could not save or the page changed elsewhere. Your draft is still here.");
      d.close();render();}catch(e){d.querySelector("[role=status]").textContent=e.message;}};
    d.addEventListener("close",()=>d.remove(),{once:true});document.body.append(d);d.showModal();
  }
  const field=(label,key,value="",long=false)=>'<label class="bj-writing-field">'+esc(label)+(long?'<textarea data-field="'+key+'" rows="8" maxlength="60000">'+esc(value)+'</textarea>':'<input data-field="'+key+'" maxlength="250" value="'+esc(value)+'">')+'</label>';
  const value=(d,key)=>[...d.querySelectorAll("[data-field]")].find(x=>x.dataset.field===key)?.value||"";
  const options=(list,current)=>Object.entries(list).map(([k,v])=>'<option value="'+esc(k)+'" '+(k===current?"selected":"")+'>'+esc(v)+'</option>').join("");
  const pick=(label,key,list,current)=>'<label class="bj-writing-field">'+label+'<select data-field="'+key+'">'+options(list,current)+'</select></label>';
  function newPage(t="blank"){
    dialog("New collection",field("Collection name","title",templates[t].title)+pick("Starting template","template",Object.fromEntries(Object.entries(templates).map(([id,v])=>[id,v.title])),t),d=>{const id=create(value(d,"template"),value(d,"title"));if(id)selected=id;return !!id;});
  }
  function settings(p){
    const expected=JSON.stringify(p),saved=obj(ROOT().journal?.pageDesignV1?.themes),choices={...Object.fromEntries(Object.entries(themes).map(([id,t])=>["preset:"+id,t.name])),...Object.fromEntries(Object.entries(saved).map(([id,t])=>["saved:"+id,t.name]))};
    const current=p.theme?.savedId?"saved:"+p.theme.savedId:"preset:"+(p.theme?.preset||"rose");
    const placed=arr(p.decorations);
    dialog("Customize collection",field("Collection name","title",p.title)+pick("Paper theme","theme",choices,current)+
      '<label><input type="checkbox" data-field="auto" '+(p.auto?"checked":"")+'> Automatic decoration</label>'+
      '<h3>Manual decorations</h3>'+placed.map(x=>'<div class="bj-j5-decor-edit">'+picture(x.assetKey)+pick(assets[x.assetKey]||"Decoration","zone-"+x.id,{...zones,remove:"Remove decoration"},x.zone)+'</div>').join("")+
      pick("Add decoration","asset",{"":"None",...assets},"")+pick("Placement","zone",zones,"top-right"),d=>update(p.id,page=>{
        const title=value(d,"title").trim();if(!title)throw Error("Name your collection.");page.title=clean(title);const ref=value(d,"theme");
        page.theme=ref.startsWith("saved:")?{savedId:ref.slice(6),preset:p.theme?.preset||"rose"}:{preset:ref.slice(7)};page.auto=d.querySelector('[data-field="auto"]').checked;
        page.decorations=arr(page.decorations).map(x=>({...x,zone:value(d,"zone-"+x.id)})).filter(x=>x.zone!=="remove");
        const asset=value(d,"asset"),zone=value(d,"zone");if(asset&&Object.hasOwn(assets,asset)&&Object.hasOwn(zones,zone))page.decorations.push({id:uid(),assetKey:asset,zone});
      },expected));
  }
  function bind(){
    const view=$("view-bullet-journal");if(!view)return;
    view.addEventListener("click",e=>{
      const btn=e.target.closest?.("[data-j5]");if(!btn)return;
      const a=btn.dataset.j5,p=find(selected),b=arr(p?.blocks).find(x=>x.id===btn.dataset.block),item=arr(b?.items).find(x=>x.id===btn.dataset.item);
      try{
        if(a==="home"||a==="media"){selected=a;render();return;}
        if(a==="select"){selected=btn.dataset.page;render();return;}
        if(a==="new"||a==="template"){newPage(btn.dataset.template||"blank");return;}
        if(!p)return;
        if(a==="settings"){settings(p);return;}
        const expected=JSON.stringify(p);
        if(a==="add-block"){dialog("Add block",pick("Block type","type",{text:"Text",quote:"Quote",checklist:"Checklist",bingo:"Bingo"},"text")+field("Block title","title")+pick("Bingo grid size","size",{3:"3 × 3",4:"4 × 4",5:"5 × 5"},"4"),d=>update(p.id,x=>x.blocks.push(block(value(d,"type"),value(d,"title"),Number(value(d,"size")))),expected));return;}
        if(!b)return;
        if(a==="edit-block"){dialog("Edit block",field("Block title","title",b.title)+(["text","quote"].includes(b.type)?field("Text (Markdown)","text",b.text,true):""),d=>changeBlock(p.id,b.id,x=>{x.title=clean(value(d,"title"));if(["text","quote"].includes(x.type))x.text=clean(value(d,"text"),60000);},expected));return;}
        if(a==="edit-item"||a==="new-item"||a==="toggle"&&!item?.label?.trim()){
          dialog(item?"Edit goal":"New item",field("Goal or item","label",item?.label||""),d=>changeBlock(p.id,b.id,x=>{const label=clean(value(d,"label"),250);if(item)x.items.find(i=>i.id===item.id).label=label;else if(label.trim())x.items.push(row(label));},expected));return;
        }
        let ok=false;
        if(a==="toggle"&&item)ok=toggle(p.id,b.id,item.id);
        else if(a==="up"||a==="down")ok=update(p.id,x=>{const i=x.blocks.findIndex(y=>y.id===b.id),j=i+(a==="up"?-1:1);if(j>=0&&j<x.blocks.length)[x.blocks[i],x.blocks[j]]=[x.blocks[j],x.blocks[i]];});
        if(ok)render();else app.showToast?.("Could not save the collection. Previous data is safe.");
      }catch(err){app.showToast?.(err.message);}
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
  window.LifeRPGCustomCollections={render,selectMedia,create,update,changeBlock,setItem,toggle,lines,themeFor,decoration,block,list:data};
})();
