(() => {
  "use strict";
  const app=window.LifeRPGApp;
  const categories={
    affirmation:{label:"Affirmations",hint:"Words I want to remember",field:"Affirmation"},
    quote:{label:"Inspiring quotes",hint:"Words that stay with me",field:"Quote"},
    song:{label:"Good-mood songs",hint:"Music that lifts my spirits",field:"Song title"},
    care:{label:"Self-care activities",hint:"Little things that help me feel better",field:"Activity"},
    person:{label:"People who make me feel good",hint:"People and the reasons I treasure them",field:"Name"}
  };
  const obj=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
  const text=v=>typeof v==="string"?v:"";
  const root=()=>app.getState();
  const records=()=>obj(root().journal?.feelGoodV1?.entries);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const validCategory=v=>Object.prototype.hasOwnProperty.call(categories,v);
  const answers=()=>Object.entries(obj(root().journal?.entries)).filter(([d,e])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&text(e?.yearQuestion).trim()).sort(([a],[b])=>b.localeCompare(a)).map(([date,e])=>({date,text:e.yearQuestion}));
  const songs=()=>Object.entries(obj(root().soundGarden?.tracks)).filter(([,t])=>text(t?.title).trim()).map(([key,t])=>({key,title:t.title,artist:text(t.artist)})).sort((a,b)=>a.title.localeCompare(b.title));
  function save(id,value,expected=JSON.stringify(records()[id])){
    const journal=root().journal;
    if(!journal)throw Error("Journal is unavailable.");
    const old=journal.feelGoodV1,data=obj(old),entries={...records()},prior=entries[id];
    if(JSON.stringify(prior)!==expected)throw Error("This entry changed. Reopen it before saving.");
    if(value===null){if(!prior)return false;delete entries[id];}
    else{
      const category=value.category,body=text(value.text).trim(),note=text(value.note).trim();
      if(!validCategory(category)||!body||body.length>12000||note.length>12000)throw Error("Enter a title or text of up to 12,000 characters.");
      if(category==="person"&&!note)throw Error("Add why this person makes you feel good.");
      if(prior&&prior.category!==category)throw Error("The category cannot be changed.");
      const source=value.source;
      const clean={category,text:body,note};
      if(source?.kind==="journal"&&["affirmation","quote"].includes(category)&&/^\d{4}-\d{2}-\d{2}$/.test(source.date)){
        if(prior?.source?.date!==source.date&&!answers().some(a=>a.date===source.date))throw Error("The original answer is no longer available.");
        clean.source={kind:"journal",date:source.date};
      }else if(source?.kind==="song"&&category==="song"&&typeof source.key==="string"){
        if(prior?.source?.key!==source.key&&!songs().some(s=>s.key===source.key))throw Error("This song is no longer available.");
        clean.source={kind:"song",key:source.key};
      }
      if(prior&&JSON.stringify({...prior,createdAt:undefined,updatedAt:undefined})===JSON.stringify(clean))return false;
      entries[id]={...clean,createdAt:prior?.createdAt??Date.now(),updatedAt:Date.now()};
    }
    journal.feelGoodV1={...data,schemaVersion:1,entries};
    try{if(app.saveState({source:"journal-feel-good",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Could not save. Your previous collection is unchanged.");}
    catch(error){if(old===undefined)delete journal.feelGoodV1;else journal.feelGoodV1=old;throw error;}
    return true;
  }
  const id=()=>window.crypto?.randomUUID?.()||"feel-"+Date.now()+"-"+Math.random().toString(36).slice(2);
  const $=id=>document.getElementById(id);
  function section(category){
    const c=categories[category],items=Object.entries(records()).filter(([,r])=>r?.category===category).sort(([,a],[,b])=>a.createdAt-b.createdAt);
    return '<section class="bj-fg-section"><header><h2>'+c.label+'</h2><button type="button" data-fg-add="'+category+'">+ Add</button></header>'+
      (items.length?items.map(([key,r])=>'<article class="bj-fg-item"><p class="bj-fg-text">'+esc(r.text)+'</p>'+(r.note?'<p class="bj-fg-note">'+esc(r.note)+'</p>':"")+
        '<div class="bj-fg-actions">'+(r.source?.kind==="journal"?'<button type="button" data-fg-original="'+esc(key)+'">Journal · '+esc(r.source.date)+' ↗</button>':r.source?.kind==="song"?'<button type="button" data-fg-original="'+esc(key)+'">Sound Garden ↗</button>':"")+
        '<button type="button" data-fg-edit="'+esc(key)+'">Edit</button><button type="button" data-fg-delete="'+esc(key)+'">Remove</button></div></article>').join(""):'<p class="bj-fg-empty">'+c.hint+'</p>')+'</section>';
  }
  function render(){
    const left=$("bjFeelGoodLeft"),right=$("bjFeelGoodRight");
    if(!left||!right)return;
    left.innerHTML=["affirmation","quote"].map(section).join("");
    right.innerHTML=["song","care","person"].map(section).join("");
  }
  function edit(category,key,sourceDate){
    if(!validCategory(category))return;
    const owner=root(),prior=key?records()[key]:null,expected=JSON.stringify(prior??undefined),newKey=key||id();
    const c=categories[category],initial=sourceDate?answers().find(a=>a.date===sourceDate):null;
    if(sourceDate&&!initial)return;
    $("bjFeelGoodDialog")?.remove();
    const dialog=document.createElement("dialog");dialog.id="bjFeelGoodDialog";dialog.className="bj-fg-dialog";
    const sourceOptions=category==="song"?songs():["affirmation","quote"].includes(category)?answers():[];
    dialog.innerHTML='<form><h2>'+ (prior?"Edit ":"Add ")+c.field.toLowerCase()+'</h2>'+
      (sourceDate?'<label>Save as <select name="category"><option value="affirmation">Affirmation</option><option value="quote">Inspiring quote</option></select></label>':"")+
      (sourceOptions.length?'<label>'+ (category==="song"?"Choose from Sound Garden":"Use a journal answer")+' <select name="source"><option value="">Choose…</option>'+sourceOptions.map((s,i)=>'<option value="'+i+'">'+esc(category==="song"?s.title+(s.artist?" — "+s.artist:""):s.date+" — "+s.text.slice(0,80))+'</option>').join("")+'</select></label>':"")+
      '<label>'+c.field+'<textarea name="body" rows="4" maxlength="12000" required></textarea></label>'+
      '<label>'+ (category==="person"?"Why they make me feel good":category==="song"?"Artist / personal note":category==="quote"?"Author / personal note":"Personal note (optional)")+'<textarea name="note" rows="3" maxlength="12000" '+(category==="person"?"required":"")+'></textarea></label>'+
      '<p class="bj-fg-source-note"></p><p role="status"></p><div class="bj-fg-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save entry</button></div></form>';
    const form=dialog.querySelector("form"),body=form.elements.body,note=form.elements.note;
    let source=initial?{kind:"journal",date:initial.date}:prior?.source;
    body.value=prior?.text||initial?.text||"";note.value=prior?.note||"";
    const sourceLabel=()=>{dialog.querySelector(".bj-fg-source-note").textContent=source?.kind==="journal"?"From "+source.date+" · edit or keep the parts you want.":source?.kind==="song"?"Linked to your Sound Garden.":"";};
    sourceLabel();
    form.elements.source?.addEventListener("change",e=>{
      if(e.target.value==="")return;
      const s=sourceOptions[Number(e.target.value)];if(!s)return;
      if(body.value.trim()&&!window.confirm("Replace the current draft text with this selection?")){e.target.value="";return;}
      if(category==="song"){body.value=s.title;note.value=s.artist;source={kind:"song",key:s.key};}
      else{body.value=s.text;source={kind:"journal",date:s.date};}
      sourceLabel();
    });
    dialog.querySelector("[data-cancel]").onclick=()=>dialog.close();
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    form.addEventListener("submit",e=>{
      e.preventDefault();
      try{
        if(root()!==owner)throw Error("Your journal changed. Reopen the form before saving.");
        const chosen=form.elements.category?.value||category;
        save(newKey,{category:chosen,text:body.value,note:note.value,source},expected);
        render();dialog.close();app.showToast?.("Saved to Feel-Good Pages.");
      }catch(error){dialog.querySelector("[role=status]").textContent=error.message;}
    });
    document.body.append(dialog);dialog.showModal();
  }
  function bind(){
    const view=$("bjBookFeelGoodSpread");if(!view||view.dataset.fgBound)return;
    view.dataset.fgBound="true";
    view.addEventListener("click",e=>{
      const b=e.target.closest?.("button");if(!b)return;
      if(b.dataset.fgAdd)edit(b.dataset.fgAdd);
      else if(b.dataset.fgEdit){const r=records()[b.dataset.fgEdit];if(r)edit(r.category,b.dataset.fgEdit);}
      else if(b.dataset.fgDelete){const key=b.dataset.fgDelete,r=records()[key];if(r&&window.confirm("Remove this Feel-Good entry? The original journal or song stays unchanged.")){try{save(key,null,JSON.stringify(r));render();}catch(err){app.showToast?.(err.message);}}}
      else if(b.dataset.fgOriginal){
        const s=records()[b.dataset.fgOriginal]?.source;
        if(s?.kind==="journal"){window.LifeRPGBulletJournalBook?.openThreeYear?.(s.date);window.LifeRPGThreeYearJournal?.setDate?.(s.date);}
        if(s?.kind==="song")window.LifeRPGSoundGarden?.open?.();
      }
    });
  }
  window.LifeRPGFeelGood={categories,records,answers,songs,save,render,bind,fromAnswer:date=>edit("affirmation",null,date)};
})();
