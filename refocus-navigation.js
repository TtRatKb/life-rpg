/* Life RPG P2a — unified navigation and a compact Today hub. */
(() => {
  "use strict";
  const app = window.LifeRPGApp;
  if (!app || window.LifeRPGRefocusNavigation) return;
  const groups = [
    ["today","⌂","Today",[["basecamp","Today"],["habits","Habits"],["dailies","Daily check-in"]]],
    ["story","♡","Story World",[["story","Story"],["people","People"],["phone","Phone"],["world","World"],["memories","Memories"]]],
    ["journal","✿","Journal",[["journal","Journal"],["healthsync","Health Journal"],["book-journal","Book Journal"]]],
    ["library","▤","Library",[["library","Books"],["games","Games"],["series","Series & Anime"],["soundgarden","Sound Garden"]]],
    ["adventures","✧","Adventures",[["adventures","Adventures"],["quests","Quests"]]],
    ["week","▦","My Week",[["week","My Week"],["breaks","Life Chapters"]]],
    ["progression","✦","Progression",[["growth","Growth"],["skills","Skills"],["achievements","Achievements"],["shop","Reward Shop"]]],
    ["more","•••","More",[["training","Training Grounds"],["kotoba","Kotoba Quest"],["knowledge-workshop","Knowledge Workshop"],["coloring","Coloring Studio"],["drawing","Drawing Studio"],["quick","Quick Log"],["rhythm","Focus & Time"],["home-stats","Home statistics"],["activity","Activity"],["settings","Settings"]]]
  ];
  const defaults = ["today","story","journal","library"];
  const key = "refocusNavigationV1";
  const mobile = matchMedia("(max-width: 720px)");
  const byId = id => document.getElementById(id);
  const getPins = () => {
    const saved = app.getState()[key]?.mobileFavorites;
    return Array.isArray(saved) ? [...new Set(saved.filter(id => groups.slice(0,-1).some(g => g[0] === id)))].slice(0,4) : defaults.slice();
  };
  const current = () => document.querySelector(".view.active")?.id?.slice(5) || "basecamp";
  const mapped = id => id === "bullet-journal" ? "journal" : id;
  const groupOf = route => groups.find(g => g[3].some(r => r[0] === mapped(route))) || groups[7];
  const button = (label, action, cls = "") => {
    const b = document.createElement("button");
    b.type = "button"; b.className = cls; b.textContent = label;
    b.addEventListener("click",action); return b;
  };
  let root, sub, dialog, moreButton, todayHeader, details;
  let lastRoute, lastPins, lastMobile;
  function go(id) {
    if (dialog.open) dialog.close();
    if (id === "dailies") {
      app.showView("basecamp");
      byId("heroDailyBriefingButton")?.click();
    } else if (id === "book-journal") {
      const journal = window.LifeRPGBulletJournalBook;
      if (current() === "bullet-journal" && journal?.prepareLeave?.() === false) return;
      if (groupOf(current())[0] !== "journal" && journal?.open?.() === false) return;
      window.LifeRPGBookJournal?.open();
    } else if (id === "healthsync" && current() === "bullet-journal" && window.LifeRPGBulletJournalBook?.prepareLeave?.() === false) {
      return;
    } else if (id === "journal" && window.LifeRPGBulletJournalBook?.open) {
      window.LifeRPGBulletJournalBook.open();
    } else if (id === "skills" && window.LifeRPGSkills?.open) {
      window.LifeRPGSkills.open();
    } else if (id === "quick" && window.LifeRPGLifeHub?.open) {
      window.LifeRPGLifeHub.open();
    } else {
      const legacy = document.querySelector('.bottom-nav [data-life-route="'+id+'"], .bottom-nav .nav-button[data-view="'+id+'"]');
      if (legacy && id !== "journal") legacy.click();
      else if (byId("view-"+id)) app.showView(id);
    }
    refresh();
  }
  function savePins(pins) {
    const state = app.getState(), previous = state[key];
    state[key] = {...previous, mobileFavorites:pins};
    if (!app.saveState({source:"refocus-navigation",recoverOnFailure:false,suppressUiRefresh:true})) {
      if (previous === undefined) delete state[key]; else state[key] = previous;
      return false;
    }
    refresh(true);
    return true;
  }
  function renderMenu() {
    const pins = getPins(), list = byId("p2aMenuGroups"), options = byId("p2aFavoriteOptions");
    list.replaceChildren(); options.replaceChildren();
    for (const [id,icon,label,routes] of groups) {
      const section = document.createElement("section");
      const heading = document.createElement("h3"); heading.textContent = icon+"  "+label;
      section.append(heading);
      const links = document.createElement("div"); links.className = "p2a-menu-links";
      routes.forEach(([route,name])=> links.append(button(name,()=>go(route))));
      section.append(links); list.append(section);
      if (id === "more") continue;
      const option = document.createElement("label");
      const check = document.createElement("input"); check.type = "checkbox"; check.checked = pins.includes(id);
      check.disabled = !check.checked && pins.length >= 4;
      check.addEventListener("change",()=>{
        const next = getPins().filter(p => p !== id);
        if (check.checked) next.push(id);
        savePins(next.slice(0,4));
        renderMenu();
        options.querySelector('[data-favorite="'+id+'"]')?.focus();
      });
      check.dataset.favorite = id; option.append(check,document.createTextNode(label)); options.append(option);
    }
    byId("p2aFavoriteCount").textContent = pins.length+" / 4 favorites · More is always available";
  }
  function openMenu() { renderMenu(); dialog.showModal(); moreButton?.setAttribute("aria-expanded","true"); }
  function refresh(force = false) {
    if (!root) return;
    const route = current(), group = groupOf(route), pins = getPins(), signature = pins.join(",");
    if (force || route !== lastRoute || signature !== lastPins || mobile.matches !== lastMobile) {
      lastRoute = route; lastPins = signature; lastMobile = mobile.matches;
      const visible = mobile.matches ? [...groups.filter(g=>pins.includes(g[0])),groups[7]] : groups;
      root.replaceChildren();
      visible.forEach(([id,icon,label,routes])=>{
        const isActive = id === group[0] || (id === "more" && !visible.some(g=>g[0]===group[0]));
        const b = button("",()=>id==="more" ? openMenu() : go(routes[0][0]),"p2a-nav-button");
        b.dataset.group = id; b.classList.toggle("is-active",isActive);
        if (isActive) b.setAttribute("aria-current","true");
        const mark=document.createElement("span"); mark.className="p2a-nav-icon"; mark.textContent=icon; mark.setAttribute("aria-hidden","true");
        const name=document.createElement("span"); name.textContent=label;
        b.append(mark,name); root.append(b);
        if(id==="more"){moreButton=b;b.setAttribute("aria-haspopup","dialog");b.setAttribute("aria-expanded",String(dialog.open));}
      });
      sub.replaceChildren();
      const links = group[0]==="more" ? [] : group[3];
      links.forEach(([id,label])=>{
        const b=button(label,()=>go(id),"p2a-sub-button");
        b.dataset.route=id;
        if(mapped(route)===id){b.classList.add("is-active");b.setAttribute("aria-current","page");}
        sub.append(b);
      });
      sub.hidden = !links.length || route==="basecamp";
    }
    const story=byId("navStoryPulse"), inbox=byId("navPhoneUnread");
    const hasUpdates=[story,inbox].some(n=>n&&!n.classList.contains("hidden")&&n.textContent.trim()!=="0");
    root.querySelector('[data-group="story"]')?.classList.toggle("has-updates",hasUpdates);
    sub.querySelector('[data-route="phone"]')?.classList.toggle("has-updates",!!inbox&&!inbox.classList.contains("hidden")&&inbox.textContent.trim()!=="0");
    if (mobile.matches && !pins.includes("story")) moreButton?.classList.toggle("has-updates",hasUpdates);
    else moreButton?.classList.remove("has-updates");
  }
  function mountReadingQuickLog(card) {
    const section=document.createElement("section");
    section.className="p2a-reading-log";section.setAttribute("aria-labelledby","todayReadingTitle");
    section.innerHTML='<div class="p2a-reading-heading"><div><h2 id="todayReadingTitle">Today’s reading</h2><p data-reading-summary aria-live="polite"></p></div><button type="button" data-reading-tracker>Reading Tracker ›</button></div><form class="p2a-reading-form"><label class="p2a-reading-book">Currently Reading<select aria-label="Currently Reading"></select></label><label class="p2a-reading-amount"><span>Pages read</span><input type="number" min="1" step="1" value="1" required></label><button class="p2a-reading-submit" type="submit">Log reading</button></form><div class="p2a-reading-empty" hidden><span>No books currently reading.</span><button type="button" data-reading-library>Open Library ›</button></div><p class="p2a-reading-feedback" role="status" hidden></p>';
    const form=section.querySelector("form"), picker=form.querySelector("select"), amount=form.querySelector("input"), unitLabel=form.querySelector(".p2a-reading-amount span"), submit=form.querySelector("[type=submit]");
    const summary=section.querySelector("[data-reading-summary]"), empty=section.querySelector(".p2a-reading-empty"), feedback=section.querySelector(".p2a-reading-feedback");
    let options=[], selectedId="", selectedUnit="", signature="", busy=false;
    const showFeedback=text=>{feedback.textContent=text;feedback.hidden=!text;};
    function configure(reset=false){
      const option=options.find(b=>b.id===picker.value);
      if(!option)return;
      if(reset||selectedId!==option.id||selectedUnit!==option.unit){amount.value="1";selectedId=option.id;selectedUnit=option.unit;}
      unitLabel.textContent={pages:"Pages read",minutes:"Minutes listened",chapters:"Chapters read",volumes:"Volumes read"}[option.unit];
      if(option.max!==null)amount.max=String(option.max);else amount.removeAttribute("max");
      const unavailable=option.max===0;
      amount.disabled=submit.disabled=unavailable||busy;
      submit.textContent=unavailable?"Caught up":"Log reading";
      submit.title=unavailable?"Update the book’s available progress in the Library.":"";
    }
    function refreshReading(){
      const library=window.LifeRPGLibrary;
      if(!library?.quickReadingOptions)return;
      const stats=library.todayReadingSummary();
      const parts=["pages","chapters","volumes","minutes"].filter(k=>stats[k]>0).map(k=>{
        const labels={pages:["page","pages"],chapters:["chapter","chapters"],volumes:["volume","volumes"],minutes:["listening minute","listening minutes"]};
        return stats[k].toLocaleString()+" "+labels[k][stats[k]===1?0:1];
      });
      const done=stats.pages>=1;
      summary.textContent=done?"✓ "+parts.join(" · ")+" today · one-page goal reached":parts.length||stats.sessions?"✓ "+(parts.join(" · ")||"Reading logged")+" today · one-page goal optional":"One page is enough for today.";
      section.classList.toggle("is-read",done);
      options=library.quickReadingOptions();
      const nextSignature=JSON.stringify(options.map(b=>[b.id,b.title]));
      if(signature!==nextSignature){
        signature=nextSignature;const previous=picker.value;
        picker.replaceChildren(...options.map(b=>new Option(b.title,b.id)));
        if(options.some(b=>b.id===previous))picker.value=previous;
      }
      form.hidden=!options.length;empty.hidden=!!options.length;
      configure();
    }
    picker.addEventListener("change",()=>{showFeedback("");configure(true);});
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if(busy||!form.reportValidity())return;
      const option=options.find(b=>b.id===picker.value), count=Number(amount.value);
      if(!option)return;
      busy=true;configure();
      try{
        const result=window.LifeRPGLibrary.logTodayReading(option.id,option.unit,count);
        if(result?.skipped||!result){showFeedback("Nothing logged. Check the book and amount.");return;}
        amount.value="1";
        showFeedback(result.saved===false?"Reading recorded in this session. Saving needs attention.":result.book.status==="finished"?"Finished: "+option.title+"!":"Saved · "+option.title);
      }finally{busy=false;refreshReading();}
    });
    section.querySelector("[data-reading-tracker]").addEventListener("click",()=>window.LifeRPGBookJournal?.openTracker?.());
    section.querySelector("[data-reading-library]").addEventListener("click",()=>go("library"));
    card.append(section);
    if(!window.LifeRPGLibrary?.quickReadingOptions)section.hidden=true;
    const update=()=>{if(window.LifeRPGLibrary?.quickReadingOptions){section.hidden=false;refreshReading();}};
    ["life-rpg:render","life-rpg:state-saved","life-rpg:library-change","life-rpg:view-changed","focus"].forEach(name=>window.addEventListener(name,update));
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)update();});
    update();
  }
  function mountToday(base) {
    const card = document.createElement("div"); card.className="p2a-today";
    const hero=base.querySelector(".dashboard-hero-v3");
    const quick=document.createElement("div");quick.className="p2a-quick";
    quick.append(button("✿ Quick Log",()=>go("quick")),button("◷ Focus",()=>go("rhythm")),button("▦ My Week",()=>go("week")));
    hero.querySelector(".dashboard-hero-copy-v3").append(quick);
    card.append(hero);
    const actions=document.createElement("div"); actions.className="p2a-actions";
    for(const [icon,title,description,action] of [
      ["✦","Daily Check-in","Take a moment for yourself",()=>go("dailies")],
      ["♫","Discover a Song","A little music discovery",()=>window.LifeRPGSoundGarden?.open?.()],
      ["◩","Nonogram","A small puzzle break",()=>window.LifeRPGNonogram?.open?.()]
    ]){
      const b=button("",action,"p2a-action");
      const mark=document.createElement("span");mark.textContent=icon;mark.setAttribute("aria-hidden","true");
      const copy=document.createElement("span");const strong=document.createElement("strong");strong.textContent=title;
      const small=document.createElement("small");small.textContent=description;copy.append(strong,small);b.append(mark,copy);actions.append(b);
    }
    card.append(actions);
    mountReadingQuickLog(card);
    const priority=base.querySelector(".daily-life-priority-v314cv");
    const habits=base.querySelector(".dashboard-habits-preview");
    const rewards=byId("dailyRewardsPanel");
    const briefing=byId("dailyBriefingPanel"), plan=byId("dailyPicksPanel");
    if (priority) card.append(priority);
    if (habits && !priority?.contains(habits)) card.append(habits);
    if (briefing) card.append(briefing);
    if (plan) card.append(plan);
    details=document.createElement("details");details.className="p2a-today-details";
    const summary=document.createElement("summary");summary.textContent="More about today"; details.append(summary);
    const content=document.createElement("div");content.className="p2a-today-details-content";details.append(content);
    // Keep every original card, anchor and handler; existing renderers may move cards inside this wrapper.
    [...base.children].forEach(node=>content.append(node));
    if(rewards) content.prepend(rewards);
    base.append(card,details);base.classList.add("p2a-today-active");
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes)
        if(node.nodeType===1&&node.parentElement===base&&node!==card&&node!==details)content.append(node);
    }).observe(base,{childList:true});
  }
  function init() {
    const nav=document.querySelector(".bottom-nav"), base=byId("view-basecamp"), main=document.querySelector(".app-shell > main")||document.querySelector("main");
    if(!nav||!base||!main)return;
    root=document.createElement("div");root.className="p2a-nav-root";
    sub=document.createElement("nav");sub.className="p2a-subnav";sub.setAttribute("aria-label","Section navigation");
    main.prepend(sub);
    dialog=document.createElement("dialog");dialog.id="p2aMoreDialog";dialog.className="p2a-more-dialog";dialog.setAttribute("aria-labelledby","p2aMoreTitle");
    dialog.innerHTML='<div class="p2a-more-head"><h2 id="p2aMoreTitle">More</h2><button type="button" aria-label="Close More">×</button></div><details class="p2a-favorites"><summary>Customize mobile favorites</summary><p id="p2aFavoriteCount"></p><div id="p2aFavoriteOptions"></div></details><div id="p2aMenuGroups"></div>';
    dialog.querySelector(".p2a-more-head button").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("close",()=>{moreButton?.setAttribute("aria-expanded","false");});
    dialog.addEventListener("click",e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
    document.body.append(dialog);
    nav.prepend(root); nav.classList.add("p2a-nav-active");
    document.body.classList.add("p2a-active");
    mountToday(base);
    refresh(true);
    mobile.addEventListener("change",()=>refresh(true));
    ["life-rpg:view-changed","life-rpg:render","life-rpg:state-saved"].forEach(name=>window.addEventListener(name,()=>refresh()));
    // A few older views switch active classes without the app's view-changed event.
    const obs=new MutationObserver(()=>refresh());
    document.querySelectorAll(".view").forEach(view=>obs.observe(view,{attributes:true,attributeFilter:["class"]}));
    [byId("navStoryPulse"),byId("navPhoneUnread")].filter(Boolean).forEach(n=>obs.observe(n,{attributes:true,childList:true,subtree:true}));
    window.LifeRPGRefocusNavigation={getFavorites:getPins,navigate:go};
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
