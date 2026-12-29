/* J1 · independent daily paper preferences; never writes journal content. */
(() => {
  "use strict";
  const app=window.LifeRPGApp;
  if(!app?.getState||!app?.saveState)return;
  const THEMES={
    rose:{name:"Rose & Linen",paper:"#fcf8f2",accent:"#b97887",art:"jasmine-bouquet-v2"},
    botanical:{name:"Botanical",paper:"#f7f8ee",accent:"#74916c",art:"flower-teacup-v2"},
    dream:{name:"Dreamscape",paper:"#f8f4fc",accent:"#8b7aac",art:"moon-window-v2"}
  };
  const collections=()=>window.LifeRPGJournalCosmetics;
  const paid=id=>collections()?.owns(id)?collections().pack(id):null;
  const themePack=id=>typeof id==="string"&&id.startsWith("s4-")?paid(id.slice(3)):null;
  const themeDef=id=>Object.hasOwn(THEMES,id)?THEMES[id]:themePack(id);
  const BLOCKS={
    left:{checkin:"Daily check-in",symptoms:"Symptoms",health:"Health",habit:"Habits",time:"Focus & Time",book:"Reading",game:"Games",creative:"Creative Studio",sound:"Sound Garden",quest:"Quests & adventures",task:"Tasks",other:"Other moments"},
    right:{reflection:"Personal reflection",prompts:"Daily prompts",thought:"Thought Untangler",extras:"Little moments & intentions",writing:"Guided writing & imported reflections"}
  };
  const SIZES=["compact","normal","roomy"], esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const obj=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
  const color=(x,fallback)=>/^#[0-9a-f]{6}$/i.test(x||"")?x:fallback;
  function normalizeTheme(v){
    v=obj(v);const base=themeDef(v.preset)?v.preset:"rose",t=themeDef(base);
    return {preset:base,paper:color(v.paper,t.paper),accent:color(v.accent,t.accent),illustrations:v.illustrations!==false,
      ...(paid(v.background)?{background:v.background}:{})};
  }
  function normalizeLayout(v){
    const result={};
    for(const side of Object.keys(BLOCKS)){
      const rows=Array.isArray(v?.[side])?v[side]:[],seen=new Set();
      result[side]=[];
      for(const row of [...rows,...Object.keys(BLOCKS[side]).map(id=>({id}))]){
        if(!row||!Object.hasOwn(BLOCKS[side],row.id)||seen.has(row.id))continue;
        seen.add(row.id);result[side].push({id:row.id,visible:row.visible!==false,size:SIZES.includes(row.size)?row.size:"normal"});
      }
    }
    return result;
  }
  const store=()=>obj(app.getState().journal?.pageDesignV1);
  function get(date){
    const data=store(),day=obj(data.days?.[date]),defaults=obj(data.defaults);
    return {theme:normalizeTheme(day.theme??defaults.theme),layout:normalizeLayout(day.layout??defaults.layout)};
  }
  function persist(data){
    const journal=app.getState().journal;
    if(!journal)return false;
    const old=journal.pageDesignV1;
    journal.pageDesignV1={...data,schemaVersion:1};
    try{if(app.saveState({source:"journal-page-design",recoverOnFailure:false,suppressUiRefresh:true})!==false)return true;}catch{}
    if(old===undefined)delete journal.pageDesignV1;else journal.pageDesignV1=old;
    return false;
  }
  function update(date,patch){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
    if(patch.theme?.preset&&!themeDef(patch.theme.preset))return false;
    if(patch.theme?.background&&!paid(patch.theme.background))return false;
    const data=store(),old=obj(data.days?.[date]),current=get(date);
    return persist({...data,days:{...obj(data.days),[date]:{...old,
      ...(patch.theme?{theme:normalizeTheme({...current.theme,...patch.theme})}:{}),
      ...(patch.layout?{layout:normalizeLayout(patch.layout)}:{})}}});
  }
  function savePreset(date,kind,name){
    name=String(name||"").trim().slice(0,60);
    if(!name||!["themes","layouts"].includes(kind))return false;
    const data=store(),id=window.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
    return persist({...data,[kind]:{...obj(data[kind]),[id]:{name,value:get(date)[kind==="themes"?"theme":"layout"]}}});
  }
  function applyPreset(date,kind,id){
    const saved=obj(store()[kind])[id];
    if(!saved||!["themes","layouts"].includes(kind))return false;
    return update(date,kind==="themes"?{theme:{...saved.value,background:saved.value.background||""}}:{layout:saved.value});
  }
  function applyCollection(date,key,kind){
    const p=paid(key);if(!p)return false;
    if(kind==="theme")return update(date,{theme:{preset:"s4-"+key,paper:p.paper,accent:p.accent}});
    if(kind==="background")return update(date,{theme:{background:key}});
    if(kind!=="layout")return false;
    const current=get(date).layout;
    const layout=Object.fromEntries(["left","right"].map(side=>{
      const priority=p[side],rows=current[side],ids=new Set(priority);
      return [side,[...priority.map((id,i)=>({...rows.find(r=>r.id===id),size:i===0?"roomy":"normal"})),...rows.filter(r=>!ids.has(r.id)).map(r=>({...r,size:"compact"}))]];
    }));
    return update(date,{layout});
  }
  function defaults(date){
    const data=store();return persist({...data,defaults:get(date)});
  }
  function ordered(date,side,items,key=x=>x.id){
    const rows=get(date).layout[side]||[];
    return rows.filter(r=>r.visible).flatMap(r=>items.filter(x=>key(x)===r.id));
  }
  const size=(date,side,id)=>get(date).layout[side]?.find(x=>x.id===id)?.size||"normal";
  const visible=(date,side,id)=>get(date).layout[side]?.find(x=>x.id===id)?.visible!==false;
  function luminance(hex){
    const c=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
    return .2126*c[0]+.7152*c[1]+.0722*c[2];
  }
  function inkOn(paper){
    const l=luminance(paper),brown=luminance("#403735");
    if((l+.05)/(brown+.05)>=4.5)return "#403735";
    return (l+.05)/.05>=4.5?"#000000":"#ffffff";
  }
  function apply(date,spread){
    if(!spread)return;
    const {theme}=get(date),ink=inkOn(theme.paper),t=themeDef(theme.preset),bg=paid(theme.background);
    spread.dataset.bjJ1=theme.preset;spread.dataset.bjJ1Art=String(theme.illustrations);
    spread.dataset.s4Theme=String(Boolean(themePack(theme.preset)));
    spread.dataset.s4Background=String(Boolean(bg));
    for(const [key,value] of Object.entries({"--bj-paper":theme.paper,"--bj-ink":ink,"--bj-muted":ink,"--bj-rose-ink":ink,"--bj-j1-accent":theme.accent,"--bj-j1-art":themePack(theme.preset)?'url("'+t.art+'")':'url("assets/journal/illustrations/'+t.art+'.webp")',
      "--s4-pattern":bg?'url("'+bg.background+'")':"none"}))spread.style.setProperty(key,value);
    const panel=spread.querySelector(".bj-j1-customize");
    if(panel?.open&&panel.dataset.date!==date)render(panel,date);
  }
  function render(panel,date,message=""){
    panel.dataset.date=date;
    const {theme,layout}=get(date),data=store();
    const options=(kind)=>Object.entries(obj(data[kind])).map(([id,p])=>'<option value="'+esc(id)+'">'+esc(p.name)+'</option>').join("");
    const packs=collections()?.owned()||[];
    const collectionOptions=(selected)=>packs.map(p=>'<option value="'+esc(p.key)+'" '+(p.key===selected?"selected":"")+'>'+esc(p.name)+'</option>').join("");
    const collectionThemes=packs.map(p=>'<button type="button" data-j1="collection-theme" data-preset="'+esc(p.key)+'" aria-pressed="'+(theme.preset==="s4-"+p.key)+'"><span style="background:'+p.paper+';border-color:'+p.accent+'"></span>'+esc(p.name)+'</button>').join("");
    const list=side=>layout[side].map((r,i)=>'<div class="bj-j1-row" data-side="'+side+'" data-id="'+r.id+'"><label><input data-j1="visible" type="checkbox" '+(r.visible?"checked":"")+'> '+esc(BLOCKS[side][r.id])+'</label><select data-j1="size" aria-label="Size of '+esc(BLOCKS[side][r.id])+'">'+SIZES.map(s=>'<option '+(s===r.size?"selected":"")+'>'+s+'</option>').join("")+'</select><button type="button" data-j1="up" aria-label="Move '+esc(BLOCKS[side][r.id])+' up" '+(i===0?"disabled":"")+'>↑</button><button type="button" data-j1="down" aria-label="Move '+esc(BLOCKS[side][r.id])+' down" '+(i===layout[side].length-1?"disabled":"")+'>↓</button></div>').join("");
    panel.querySelector(".bj-j1-panel").innerHTML=
      '<div class="bj-j1-settings"><section><h3>Paper & theme</h3><div class="bj-j1-themes">'+Object.entries(THEMES).map(([id,t])=>'<button type="button" data-j1="theme" data-preset="'+id+'" aria-pressed="'+(theme.preset===id)+'"><span style="background:'+t.paper+';border-color:'+t.accent+'"></span>'+esc(t.name)+'</button>').join("")+collectionThemes+'</div>'+
      (packs.length?'<label>Collection background <select data-j1="collection-background"><option value="">Classic paper</option>'+collectionOptions(theme.background)+'</select></label>':"")+
      '<div class="bj-j1-colors"><label>Paper <input type="color" data-j1="paper" value="'+theme.paper+'"></label><label>Accent <input type="color" data-j1="accent" value="'+theme.accent+'"></label><label><input type="checkbox" data-j1="illustrations" '+(theme.illustrations?"checked":"")+'> Automatic illustrations</label></div>'+
      '<label>Saved themes <select data-j1="themes"><option value="">Choose theme</option>'+options("themes")+'</select></label><div class="bj-j1-save"><input maxlength="60" placeholder="Theme name" aria-label="Theme name" data-name="themes"><button type="button" data-j1="save-theme">Save theme</button></div>'+
      '<button type="button" data-j1="decorate">Decorate page ✦</button></section>'+
      '<section><h3>Page layout</h3>'+(packs.length?'<label>Collection layout <select data-j1="collection-layout"><option value="">Choose layout</option>'+collectionOptions()+'</select></label>':"")+'<label>Saved layouts <select data-j1="layouts"><option value="">Choose layout</option>'+options("layouts")+'</select></label><div class="bj-j1-save"><input maxlength="60" placeholder="Layout name" aria-label="Layout name" data-name="layouts"><button type="button" data-j1="save-layout">Save layout</button></div><button type="button" data-j1="reset">Classic layout</button> <button type="button" data-j1="default">Use as default</button><p class="bj-j1-hint">Only the reading layout is hidden or resized; all writing fields stay available. Defaults apply to days without individual settings.</p></section></div>'+
      '<div class="bj-j1-settings"><section><h3>Daily record · left</h3>'+list("left")+'</section><section><h3>Reflection · right</h3>'+list("right")+'</section></div><span class="bj-j1-status" role="status">'+esc(message)+'</span>';
  }
  function mount(toolbar){
    if(!toolbar||toolbar.querySelector(".bj-j1-customize"))return;
    const p=document.createElement("details");p.className="bj-j1-customize";
    p.innerHTML='<summary>✦ Customize</summary><div class="bj-j1-panel"></div>';
    toolbar.append(p);
    const book=()=>window.LifeRPGBulletJournalBook;
    p.addEventListener("toggle",()=>{if(p.open)render(p,book().getDate());});
    function action(e){
      const el=e.target.closest?.("[data-j1]");if(!el)return;
      const a=el.dataset.j1,date=book().getDate();
      if(a==="decorate"){p.open=false;book().openAtelier?.();return;}
      let ok=false;
      const day=get(date),row=el.closest("[data-side]");
      if(row){
        const {side,id}=row.dataset,rows=day.layout[side],i=rows.findIndex(x=>x.id===id);
        if(i<0)return;
        if(a==="visible")rows[i].visible=el.checked;
        else if(a==="size")rows[i].size=el.value;
        else if(a==="up"&&i>0)[rows[i-1],rows[i]]=[rows[i],rows[i-1]];
        else if(a==="down"&&i<rows.length-1)[rows[i+1],rows[i]]=[rows[i],rows[i+1]];
        else return;
        ok=update(date,{layout:day.layout});
      }else if(a==="collection-theme")ok=applyCollection(date,el.dataset.preset,"theme");
      else if(a==="collection-background")ok=el.value?applyCollection(date,el.value,"background"):update(date,{theme:{background:""}});
      else if(a==="collection-layout"){if(!el.value)return;ok=applyCollection(date,el.value,"layout");}
      else if(a==="theme"){
        const base=THEMES[el.dataset.preset];if(!base)return;
        ok=update(date,{theme:{preset:el.dataset.preset,paper:base.paper,accent:base.accent}});
      }else if(["paper","accent","illustrations"].includes(a))ok=update(date,{theme:{[a]:a==="illustrations"?el.checked:el.value}});
      else if(a==="themes"||a==="layouts"){if(!el.value)return;ok=applyPreset(date,a,el.value);}
      else if(a==="save-theme"||a==="save-layout"){
        const kind=a==="save-theme"?"themes":"layouts",input=p.querySelector('[data-name="'+kind+'"]');
        if(!input.value.trim()){input.focus();return;}ok=savePreset(date,kind,input.value);
      }else if(a==="reset")ok=update(date,{layout:normalizeLayout()});
      else if(a==="default")ok=defaults(date);
      else return;
      render(p,date,ok?"Saved ✓":"Could not save. Your previous design is unchanged.");
      if(ok)book().refreshDesign?.();
      if(row)p.querySelector('[data-side="'+row.dataset.side+'"][data-id="'+row.dataset.id+'"] [data-j1="'+a+'"]')?.focus();
    }
    p.addEventListener("click",e=>{if(e.target.closest?.("button[data-j1]"))action(e);});
    p.addEventListener("change",action);
  }
  function openCollection(key){
    if(!paid(key)||!window.LifeRPGBulletJournalBook?.open?.())return false;
    const panel=document.querySelector("#bjBookDailySpread .bj-j1-customize");
    if(panel){panel.open=true;render(panel,window.LifeRPGBulletJournalBook.getDate());panel.scrollIntoView?.({block:"center"});}
    return Boolean(panel);
  }
  window.LifeRPGJournalDesign={get,update,savePreset,applyPreset,applyCollection,openCollection,defaults,ordered,size,visible,apply,mount};
})();
