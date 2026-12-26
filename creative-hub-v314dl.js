/* Life RPG V0.31.4dz19: creative studios + canvas focus chrome controls. */
(() => {
  "use strict";
  if (window.LifeRPGCreativeHub) return;
  const app=window.LifeRPGApp;
  if (!app?.showView) return;
  const E=value=>app.escapeHtml(String(value??""));
  const PaintingStore=window.LifeRPGColoringStorage||null;
  const coloringPreviewUrls=new Map();
  const ID={coloring:"LifeRPGColoringStudioBridge",drawing:"LifeRPGDrawingStudioBridge"};
  const FRAMES={coloring:"coloring-studio.html?embedded=1&v=0.31.4-refocus-data1",drawing:"drawing-studio.html?embedded=1&v=0.31.4dl"};
  const modes={coloring:"gallery",drawing:"gallery"};
  const selected={coloring:null,drawing:null};
  let drawingFilter="all";
  let coloringFilter="owned";
  function unlocked(){const graph=window.LifeRPGTalentTreeGraph;return Boolean(graph?.isContentUnlocked?.("Hobbies","coloring-studio")||Number(graph?.getContentRank?.("Hobbies","coloring-studio")||0)>0);}
  function cardOwned(card){if(!unlocked())return false;return card.unlockId==="coloring-studio" || Boolean(window.LifeRPGTalentTreeGraph?.isContentUnlocked?.("Hobbies",card.unlockId));}
  function view(kind){return document.getElementById(`view-${kind}`);}
  function frame(kind){return view(kind)?.querySelector("iframe[data-creative-frame]")||null;}
  function bridge(kind){try{return frame(kind)?.contentWindow?.[ID[kind]]||null;}catch{return null;}}
  function build(){const main=document.querySelector(".app-shell > main");if(!main)return;
    for(const [kind,title,sub] of [["coloring","Coloring Studio","Your unlocked collectible cards · choose a card before coloring"],["drawing","Drawing Studio","Your practice library · choose what to draw or resume"]]){
      if(view(kind))continue;
      const section=document.createElement("section");section.id=`view-${kind}`;section.className="view creative-hub-view";section.innerHTML=`<div class="creative-hub-head"><div><p class="eyebrow">HOBBIES · CREATIVE STUDIO</p><h1>${title}</h1><p>${sub}</p></div><button type="button" class="secondary-button" data-creative-to-play>← Spielen & Lernen</button></div><div data-creative-gallery><div class="creative-loading" role="status">Studio-Galerie wird geladen…</div></div><div data-creative-editor hidden><div class="creative-editor-head"><div class="creative-editor-actions-v314dz19"><button type="button" class="secondary-button" data-creative-back>← Zur Galerie</button><button type="button" class="secondary-button creative-focus-button-v314dz19" data-creative-focus aria-pressed="false">⛶ Canvas-Fokus</button></div><strong data-creative-title>${title}</strong><span>Dein Fortschritt wird lokal gespeichert</span></div></div><iframe data-creative-frame title="${title} Editor" loading="eager" hidden></iframe>`;
      main.appendChild(section);
    }
  }
  function load(kind){const f=frame(kind);if(!f)return;
    if(f.dataset.creativeLoading)return;
    f.dataset.creativeLoading="true";
    f.addEventListener("load",()=>{f.dataset.creativeReady="true";render(kind);if(modes[kind]==="editor" && selected[kind])openItem(kind,selected[kind],true);});
    f.addEventListener("error",()=>{const box=view(kind)?.querySelector("[data-creative-gallery]");if(box)box.innerHTML='<p role="alert">Das Studio konnte nicht geladen werden. Bitte die Studio-Dateien des aktuellen Updates hochladen und die Seite neu laden.</p>';});
    f.src=FRAMES[kind];
  }
  function enter(kind){if(!ID[kind])return false;build();app.showView(kind);if(!bridge(kind))load(kind);else render(kind);return true;}
  const completedDrawing=()=>{try{const meta=JSON.parse(localStorage.getItem("lifeRpgDrawingStudioMetaV2")||"{}");return {completed:new Set((meta.history||[]).map(x=>x.challengeId)),continueId:meta.continueChallengeId||null,history:meta.history||[]};}catch{return{completed:new Set(),continueId:null,history:[]};}};
  function coloringMeta(id){if(PaintingStore?.readMetaSync)return PaintingStore.readMetaSync(id);try{const s=JSON.parse(localStorage.getItem(`lifeRpgColoringStudio:${id}`)||"null");return{finished:!!s?.finished,started:!!(s?.started||s?.painting),storage:s?.storage||null};}catch{return{finished:false,started:false,storage:null};}}
  function clearColoringPreviewUrls(){for(const value of coloringPreviewUrls.values())if(value?.revoke&&value.url)try{URL.revokeObjectURL(value.url);}catch{} coloringPreviewUrls.clear();}
  async function hydrateColoringPreviews(gallery){if(!PaintingStore?.createPaintingUrl||!gallery)return;clearColoringPreviewUrls();const nodes=[...gallery.querySelectorAll("img[data-coloring-preview-id]")];for(const node of nodes){const id=node.dataset.coloringPreviewId;if(!id)continue;try{const ref=await PaintingStore.createPaintingUrl(id);if(!ref?.url||!node.isConnected)continue;node.src=ref.url;node.hidden=false;coloringPreviewUrls.set(id,ref);}catch(error){console.warn("Could not load coloring preview",id,error);}}}
  function render(kind){const root=view(kind),b=bridge(kind),gallery=root?.querySelector("[data-creative-gallery]");if(!gallery||!b)return;
    if(kind!=="coloring"&&!unlocked()){gallery.innerHTML='<div class="creative-locked"><span>🔒</span><strong>Creative Studios</strong><p>Unlock Coloring Studio in the Hobbies Talent Tree to open Coloring and Drawing. Your previous artworks stay saved.</p><button class="primary-button" type="button" data-creative-skills>Hobbies Talent Tree →</button></div>';return;}
    if(kind==="coloring"){
      const cards=b.catalog();const count=cards.filter(cardOwned).length;
      const shown=cards.filter(c=>coloringFilter==="all"||(coloringFilter==="owned"?cardOwned(c):c.series?.toLowerCase()===coloringFilter));
      gallery.innerHTML=`<div class="creative-gallery-intro"><strong>Collectible Coloring Cards</strong><span>${count}/${cards.length} unlocked · choose the cards you want</span></div><div class="creative-gallery-filters" role="group" aria-label="Filter coloring cards">${[["owned","My cards"],["all","All cards"],["luca","Luca"],["luca & katsuki","Luca + Katsuki"],["luca & eijirou","Luca + Eijirou"],["trio","Luca + Katsuki + Eijirou"],["bakugo","Bakugo"],["kirishima","Kirishima"],["duo","Duo"]].map(([filter,label])=>`<button type="button" data-creative-color-filter="${filter}" aria-pressed="${String(coloringFilter===filter)}">${label} · ${filter==="all"?cards.length:filter==="owned"?count:cards.filter(c=>c.series?.toLowerCase()===filter).length}</button>`).join("")}</div>${!unlocked()?`<div class="creative-locked creative-locked-studio"><span>🔒</span><strong>Coloring Studio</strong><p>Unlock the Studio in the Hobbies Skill Tree to color the first card and purchase the others.</p><button class="primary-button" type="button" data-creative-skills>Unlock Coloring Studio →</button></div>`:""}<div class="creative-gallery-grid">${shown.map(c=>{const owned=cardOwned(c),m=owned?coloringMeta(c.id):null;return `<div class="creative-card ${owned?"is-unlocked":"is-locked"}" data-card-preview="${E(c.id)}"><div class="creative-card-image">${owned||coloringFilter!=="owned"?`<img src="${E(c.src)}" alt="${E(c.title)} line art" loading="lazy" decoding="async">`:""}${owned&&m.started?`<img class="creative-paint-preview" data-coloring-preview-id="${E(c.id)}" alt="Your saved coloring" loading="lazy" hidden>`:""}${!owned?`<span class="creative-card-lock" aria-label="Locked">🔒</span>`:""}</div><div class="creative-card-info"><small>${owned?(m.finished?"FINISHED ✓":m.started?"IN PROGRESS":"UNLOCKED"):(unlocked()?"AVAILABLE · 1 HOBBIES POINT":"LOCKED · COLORING STUDIO")}</small><strong>${E(c.title)}</strong><span>${owned?(m.finished?"View / continue":m.started?"Continue coloring":"Start coloring"):(unlocked()?"Preview · choose any card first":"Unlock the studio once, then choose freely")}</span><button type="button" class="${owned?"primary-button":"secondary-button"} creative-card-action" ${owned?`data-creative-item="${E(c.id)}"`:`data-creative-unlock="${E(c.id)}"`}>${owned?"Open card →":unlocked()?"🪙 Buy · 1 Hobbies point":"🔒 Unlock Coloring Studio first"}</button></div></div>`;}).join("")}</div><p class="creative-storage-note">Open All cards to browse and unlock the full catalog. Locked previews cannot be opened in the coloring editor. Paintings are stored outside the small localStorage save quota in IndexedDB on this device.</p>`;
      hydrateColoringPreviews(gallery);
    }else{
      const list=b.catalog(),meta=completedDrawing(),tracks=["all",...new Set(list.map(c=>c.track))];
      const cards=list.filter(c=>drawingFilter==="all"||c.track===drawingFilter);
      gallery.innerHTML=`<div class="creative-gallery-intro"><strong>Your Drawing Projects</strong><span>${meta.completed.size}/${list.length} practiced · sketches remain on this device</span></div><div class="creative-gallery-filters">${tracks.map(t=>`<button type="button" data-creative-filter="${E(t)}" aria-pressed="${String(t===drawingFilter)}">${E(t==="all"?"All":t[0].toUpperCase()+t.slice(1))}</button>`).join("")}</div><div class="creative-gallery-grid">${cards.map(c=>{const done=meta.completed.has(c.id),ongoing=meta.continueId===c.id;return `<button type="button" class="creative-card creative-drawing-card" data-creative-item="${E(c.id)}"><span class="creative-drawing-illustration" aria-hidden="true">${E(c.icon)}</span><div class="creative-card-info"><small>${ongoing?"CONTINUE PROJECT":done?"PRACTICED ✓":E(c.track.toUpperCase())}</small><strong>${E(c.title)}</strong><p>${E(c.summary)}</p><span>${E(c.minutes)} min · ${E(c.difficulty)} · ${ongoing?"Continue":done?"View / redraw":"Open project"} →</span></div></button>`;}).join("")}</div><p class="creative-storage-note">Each project uses the existing Drawing Studio save, references and reward queue; no duplicate challenge or reset is created.</p>`;
    }
  }
  function syncFocusButtons(){
    const active=Boolean(window.LifeRPGChrome?.isCreativeFocus?.()||document.body.classList.contains("creative-canvas-focus-v314dz19"));
    document.querySelectorAll("[data-creative-focus]").forEach(button=>{
      button.setAttribute("aria-pressed",String(active));
      button.textContent=active?"☰ Navigation zeigen":"⛶ Canvas-Fokus";
      button.title=active?"Life RPG Navigation wieder einblenden":"Mehr Platz zum Malen / Zeichnen";
    });
  }
  function setCreativeFocus(next){
    if(window.LifeRPGChrome?.setCreativeFocus)window.LifeRPGChrome.setCreativeFocus(Boolean(next));
    else document.body.classList.toggle("creative-canvas-focus-v314dz19",Boolean(next));
    syncFocusButtons();
  }
  function mode(kind,next){const root=view(kind);if(!root)return;modes[kind]=next;root.classList.toggle("is-editor-mode",next==="editor");root.querySelector("[data-creative-gallery]").hidden=next==="editor";root.querySelector("[data-creative-editor]").hidden=next!=="editor";const f=frame(kind);if(f)f.hidden=next!=="editor";if(next!=="editor")setCreativeFocus(false);syncFocusButtons();}
  function openItem(kind,id,fromLoad=false){const b=bridge(kind);if(!b){selected[kind]=id;load(kind);return;}if(!unlocked())return;
    const card=b.catalog().find(x=>x.id===id);if(!card)return;
    if(kind==="coloring"&&!cardOwned(card)){window.LifeRPGTalentTreeGraph?.focusContent?.("Hobbies",card.unlockId);return false;}
    selected[kind]=id;mode(kind,"editor");setCreativeFocus(true);view(kind)?.querySelector("[data-creative-title]").replaceChildren(document.createTextNode(card.title));
    if(kind==="coloring")b.openCard(id).catch(error=>{console.warn("Coloring card could not open",error);app.showToast?.("Painting not loaded. Existing data retained.");});else{const meta=completedDrawing();b.openChallenge(id,meta.continueId===id);}
    if(!fromLoad)requestAnimationFrame(()=>{try{frame(kind)?.contentWindow?.dispatchEvent(new Event("resize"));}catch{}});
  }
  async function gallery(kind){if(!ID[kind])return;const b=bridge(kind);if(b){try{const result=await (kind==="coloring"?b.flush():b.gallery());if(kind==="coloring"&&result===false){app.showToast?.("Painting not saved. Retry or export PNG before leaving.");return;}}catch(e){console.warn("Creative Studio could not flush in-app gallery",e);if(kind==="coloring")return;}}
    selected[kind]=null;mode(kind,"gallery");render(kind);
  }
  function suspend(kind){const b=bridge(kind);if(!b)return;try{const p=b.flush();if(p?.catch)p.catch(e=>console.warn("Creative Studio save failed",e));}catch(e){console.warn("Creative Studio save failed",e);}}
  document.addEventListener("click",event=>{
    const home=event.target.closest("[data-creative-to-play]");if(home){app.showView("hub-play");return;}
    const back=event.target.closest("[data-creative-back]");if(back){gallery(back.closest(".creative-hub-view")?.id?.replace("view-",""));return;}
    const focus=event.target.closest("[data-creative-focus]");if(focus){const active=Boolean(window.LifeRPGChrome?.isCreativeFocus?.()||document.body.classList.contains("creative-canvas-focus-v314dz19"));setCreativeFocus(!active);return;}
    const talents=event.target.closest("[data-creative-skills]");if(talents){window.LifeRPGTalentTreeGraph?.focusContent?.("Hobbies","coloring-studio");return;}
    const unlock=event.target.closest("[data-creative-unlock]");if(unlock){
      const card=bridge("coloring")?.catalog?.().find?.(entry=>entry.id===unlock.dataset.creativeUnlock);
      if(!unlocked()){window.LifeRPGTalentTreeGraph?.focusContent?.("Hobbies","coloring-studio");return;}
      if(card?.unlockId){
        const bought=window.LifeRPGTalentTreeGraph?.purchaseContent?.("Hobbies",card.unlockId);
        if(bought)render("coloring");
      }
      return;
    }
    const colorFilter=event.target.closest("[data-creative-color-filter]");if(colorFilter){coloringFilter=colorFilter.dataset.creativeColorFilter;render("coloring");return;}
    const filter=event.target.closest("[data-creative-filter]");if(filter){drawingFilter=filter.dataset.creativeFilter;render("drawing");return;}
    const item=event.target.closest("[data-creative-item]");if(item){const kind=item.closest(".creative-hub-view")?.id?.replace("view-","");if(kind)openItem(kind,item.dataset.creativeItem);}
  });
  window.addEventListener("life-rpg:view-changed",e=>{const id=e.detail?.view;if(ID[id]){if(!frame(id)?.dataset.creativeLoading)load(id);if(modes[id]==="gallery")render(id);else if(modes[id]==="editor")setCreativeFocus(true);}else{setCreativeFocus(false);for(const kind of Object.keys(ID))if(modes[kind]==="editor")suspend(kind);}});
  // DZ34: Accept only activity intervals emitted by OUR same-origin Coloring iframe.
  // Never award on the existence of a picture or mere open time.
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin || event.source!==frame('coloring')?.contentWindow) return;
    const msg=event.data;
    if(msg?.type!=='life-rpg:coloring-active-dz34')return;
    const result=window.LifeRPGTime?.logActiveIntervals?.(msg);
    if(result?.ok && !result.alreadyLogged){
      const mins=Math.round(Number(result.entry?.durationSeconds||0)/6)/10;
      app.showToast?.(`🎨 ${mins} Min. aktives Ausmalen · Recovery-Skill trainiert`);
    }else if(result?.reason){
      console.warn('Coloring activity not logged:',result.reason);
      app.showToast?.(`Ausmalzeit nicht geloggt: ${result.reason}`);
    }
  });
  window.addEventListener("life-rpg:chrome-change",syncFocusButtons);
  window.addEventListener("focus",()=>{for(const kind of Object.keys(ID))if(modes[kind]==="gallery")render(kind);});
  window.addEventListener("life-rpg:talent-content-v2-change",()=>{if(modes.coloring==="gallery")render("coloring");});
  window.addEventListener("life-rpg:state-saved",()=>{if(modes.coloring==="gallery")render("coloring");});
  window.addEventListener("pagehide",()=>{for(const kind of Object.keys(ID))suspend(kind);});
  function init(){build();for(const kind of Object.keys(ID))if(document.getElementById(`view-${kind}`)?.classList.contains("active"))load(kind);}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
  window.LifeRPGCreativeHub={version:"0.31.4dz34",enter,gallery,render,openItem,_test:{unlocked,cardOwned,coloringMeta,completedDrawing,modes}};
})();
