/* Explicit duplicate review, archive and undo UI. Uses the library's existing
 * modal, neutral paper styling and canonical save API. */
(() => {
  "use strict";
  const core=window.LifeRPGLibraryDuplicates,app=window.LifeRPGApp;if(!core||!app)return;
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const label=b=>b.title+" — "+(b.author||"Unknown author")+(b.seriesNumber?" · #"+b.seriesNumber:"");
  const desc=v=>typeof v==="object"?JSON.stringify(v,null,2):String(v??"");
  let dialog,owner,mode="scan",selected="",source="",query="",preview=null,choices={},importCallback=null,importBook=null;
  const root=()=>app.getState(),items=()=>root().bookLibrary?.items||[];
  function mount(){
    if(dialog)return;
    dialog=document.createElement("dialog");dialog.id="libraryMaintenanceDialog";dialog.className="rpg-dialog library-maintenance-dialog";
    dialog.innerHTML='<header><h2>Manage books</h2><button type="button" class="close-button" data-lm-close aria-label="Close">×</button></header><main data-lm-body></main><p data-lm-status role="status"></p>';
    document.body.append(dialog);
    dialog.addEventListener("click",click);dialog.addEventListener("input",input);
    dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
  }
  function close(){importCallback=null;importBook=null;dialog?.close();}
  function show(next="scan",id=""){mount();owner=root();mode=next;selected=id;source="";query="";preview=null;choices={};render();if(!dialog.open)dialog.showModal();}
  const status=msg=>{const el=dialog?.querySelector("[data-lm-status]");if(el)el.textContent=msg;};
  const button=(action,text,id="")=>`<button type="button" class="secondary-button" data-lm-action="${action}" data-lm-id="${esc(id)}">${esc(text)}</button>`;
  function options(books,value){return '<option value="">Choose book</option>'+books.map(b=>`<option value="${esc(b.id)}" ${b.id===value?"selected":""}>${esc(label(b))}</option>`).join("");}
  function render(){
    if(!dialog)return;
    const target=core.active(root(),selected),body=dialog.querySelector("[data-lm-body]");
    const nav=mode==="import"?"":`<nav class="lm-nav">${button("scan","Duplicate scan")}${button("manual","Manual merge")}${button("archive","Archive & trash")}${root().libraryMaintenanceUndo?button("undo","Undo last maintenance"):""}</nav>`;
    if(mode==="scan"){
      const pairs=core.scan(items());body.innerHTML=nav+`<p>${pairs.length} possible pair${pairs.length===1?"":"s"}. No books are merged automatically.</p>`+pairs.map(p=>`<article class="lm-pair"><strong>${esc(label(p.a))}</strong><strong>${esc(label(p.b))}</strong><small>${p.score>=85?"High confidence":p.score>=55?"Possible match":"Check edition"} · ${esc(p.reasons.join(" · "))}</small><button type="button" data-lm-pair="${esc(p.a.id)}" data-lm-source="${esc(p.b.id)}">Compare & merge</button></article>`).join("");
    }else if(mode==="manual"){
      body.innerHTML=nav+`<p>Keep the target book ID. All conflicting fields are reviewed before saving.</p><label>Keep this book<select data-lm-target>${options(items(),selected)}</select></label><label>Merge into it<select data-lm-source-select>${options(items().filter(b=>b.id!==selected),source)}</select></label>${button("compare","Compare books")}`;
    }else if(mode==="menu"&&target){
      body.innerHTML=nav+`<h3>${esc(label(target))}</h3><div class="lm-actions">${button("edit","Edit",target.id)}${button("manual-from","Merge with another book",target.id)}${button("archive-book","Archive",target.id)}${button("delete-book","Delete (recoverable)",target.id)}</div>`;
    }else if(mode==="merge"&&preview){
      const p=preview;
      body.innerHTML=nav+`<h3>Merge into ${esc(label(p.target))}</h3><p>Source: ${esc(label(p.source))}. Transfer ${p.counts.logs} reading logs, ${p.counts.notes} notes, ${p.counts.quotes} highlights, ${p.counts.characters} character profiles and recorded reading rounds. No rewards will be awarded.</p><p>Missing values are filled; conflicting values must be chosen. Unselected values and the original source journal remain in the merge archive.</p>`+
      p.fields.map((f,i)=>`<fieldset class="lm-conflict"><legend>${esc(f.label)}</legend>${["target","source"].map(side=>`<label><input type="radio" name="lm-choice-${i}" value="${side}" data-lm-field="${i}" ${choices[f.path]===side?"checked":""}><span><b>${side==="target"?"Keep target":"Use source"}</b><pre>${esc(desc(f[side]))}</pre></span></label>`).join("")}</fieldset>`).join("")+
      `<label class="lm-confirm"><input type="checkbox" data-lm-confirm> I have checked the books and their editions and want to merge them.</label><button type="button" class="primary-button" data-lm-action="apply">Merge books</button>`;
    }else if(mode==="archive"){
      body.innerHTML=nav+`<p>Archived and deleted books are excluded from the active Library. Reading logs, journals and earned rewards remain. Merged sources retain their original data for reference.</p>`+core.retired(root()).map(row=>`<article class="lm-pair"><strong>${esc(label(row.book))}</strong><small>${esc(row.kind)}${row.targetId?" → "+esc(core.historical(root(),core.resolve(root(),row.targetId))?.title||row.targetId):""}</small>${row.targetId?button("merged-details","View retained data",row.book.id):button("restore","Restore",row.book.id)}${!row.targetId&&(root().bookJournalV1?.entries||[]).some(r=>r.bookId===row.book.id)?button("journal","Open saved journal",row.book.id):""}</article>`).join("");
    }else if(mode==="retained"){
      const row=core.retired(root()).find(r=>r.book.id===selected);
      body.innerHTML=nav+(row?`<h3>${esc(label(row.book))}</h3><p>Original source data and conflicting values were retained. Undo is available only while later changes have not modified the affected stores.</p><details open><summary>Original metadata</summary><pre>${esc(desc(Object.fromEntries(Object.entries(row.book).filter(([k])=>!["coverUrl","coverLookup"].includes(k)))))}</pre></details>${row.originalJournal?`<details><summary>Original journal · ratings, reflections, notes, highlights, characters</summary><pre>${esc(desc(Object.fromEntries(Object.entries(row.originalJournal).filter(([k])=>!["book","decorations","receipts"].includes(k)))))}</pre></details>`:""}<details><summary>Conflicting values retained</summary>${Object.values(row.alternatives||{}).map(f=>`<p><b>${esc(f.label)}</b> · Selected: ${esc(f.selected)}</p><pre>${esc(desc(f.target))}</pre><pre>${esc(desc(f.source))}</pre>`).join("")}</details>`:"");
    }else if(mode==="import"){
      const matching=core.candidates(importBook,items());
      body.innerHTML=`<h3>Possible duplicate: ${esc(label(importBook))}</h3><p>Choose an existing entry to fill missing details, or explicitly create a separate book.</p>${matching.map(m=>`<article class="lm-pair"><strong>${esc(label(m.book))}</strong><small>${esc(m.reasons.join(" · "))}</small>${button("import-existing","Fill missing details",m.book.id)}</article>`).join("")}${button("import-new","Add as a different book")}${button("import-skip","Skip")}`;
    }
    status("");
  }
  function refreshed(){window.LifeRPGLibrary?.refreshMaintenance?.();}
  function compare(){preview=core.mergePreview(root(),selected,source);choices={};mode="merge";render();}
  function click(e){
    const b=e.target.closest("button");if(!b)return;
    if(b.dataset.lmClose!==undefined){close();return;}
    if(root()!==owner){status("Account changed. Close and reopen.");return;}
    const action=b.dataset.lmAction,id=b.dataset.lmId;
    try{
      if(b.dataset.lmPair!==undefined){selected=b.dataset.lmPair;source=b.dataset.lmSource;compare();return;}
      if(["scan","manual","archive"].includes(action)){mode=action;preview=null;render();return;}
      if(action==="manual-from"){selected=id;mode="manual";render();return;}
      if(action==="compare"){compare();return;}
      if(action==="apply"){
        if(!dialog.querySelector("[data-lm-confirm]")?.checked)throw Error("Confirm the merge after checking the fields.");
        const next=core.merge(root(),selected,source,choices,preview.guard);
        core.commit(root(),next,"book-library-merge",app);refreshed();mode="archive";render();status("Merged. Original data retained; no rewards granted.");return;
      }
      if(action==="archive-book"||action==="delete-book"){
        const book=core.active(root(),id),logs=(root().bookLibrary.logs||[]).filter(l=>l.bookId===id).length,rec=(root().bookJournalV1?.entries||[]).find(r=>r.bookId===id);
        const text=(action==="archive-book"?"Archive":"Move to recoverable trash")+" “"+book.title+"”? "+logs+" reading logs, "+(rec?"its journal and ":"")+"all historical rewards will remain. Restore from Archive & trash.";
        if(!window.confirm(text))return;
        core.commit(root(),core.removal(root(),id,action==="archive-book"?"archived":"deleted"),"book-library-remove",app);refreshed();mode="archive";render();status("Book retained outside the active Library.");return;
      }
      if(action==="restore"){core.commit(root(),core.restore(root(),id),"book-library-restore",app);refreshed();render();status("Book restored.");return;}
      if(action==="undo"){if(!window.confirm("Undo the last maintenance action? Newer changes are protected."))return;core.undo(root(),app);refreshed();mode="scan";render();status("Previous state restored.");return;}
      if(action==="merged-details"){selected=id;mode="retained";render();return;}
      if(action==="edit"){close();window.LifeRPGLibrary?.openBook(id);return;}
      if(action==="journal"){close();window.LifeRPGBookJournal?.open(id,"memory");return;}
      if(action?.startsWith("import-")){const cb=importCallback;close();cb?.(action==="import-existing"?id:action==="import-new"?"new":"skip");}
    }catch(error){status(error.message||String(error));}
  }
  function input(e){
    const d=e.target.dataset;if(d.lmTarget!==undefined){selected=e.target.value;if(source===selected)source="";render();}
    else if(d.lmSourceSelect!==undefined)source=e.target.value;
    else if(d.lmField!==undefined&&preview){const field=preview.fields[Number(d.lmField)];if(field)choices[field.path]=e.target.value;}
  }
  document.addEventListener("click",e=>{const b=e.target.closest?.("[data-library-maintenance],[data-book-manage]");if(!b)return;e.preventDefault();show(b.dataset.bookManage!==undefined?"menu":"scan",b.dataset.bookManage||"");});
  window.LifeRPGLibraryMaintenance={open:show,chooseImport(book,callback){mount();owner=root();mode="import";importBook=book;importCallback=callback;render();if(!dialog.open)dialog.showModal();}};
})();
