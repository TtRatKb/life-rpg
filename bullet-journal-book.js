/* Life RPG: free daily Bullet Journal book. Notes live in journal.entries[date].bookNote. */
(() => {
  "use strict";
  const app = window.LifeRPGApp;
  const journal = window.LifeRPGJournal;
  if (!app?.getState || !app?.saveState || !journal?.getEntry || window.LifeRPGBulletJournalBook) return;
  const VERSION = "0.31.4-jb1";
  const htmlEscape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const get = id => document.getElementById(id);
  const dateKey = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  const today = () => dateKey(new Date());
  function dayDate(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key||""));
    if (!m) return null;
    const date = new Date(+m[1], +m[2]-1, +m[3], 12);
    return dateKey(date)===key ? date : null;
  }
  const shifted = (key,by) => { const d=dayDate(key);d.setDate(d.getDate()+by);return dateKey(d); };
  const entryFor = key => app.getState().journal?.entries?.[key] || {};
  const noteFor = key => typeof entryFor(key).bookNote==="string" ? entryFor(key).bookNote : "";
  let bookView=null,activeDay="",activeWeek="",activeMonth="",chapter="daily",savedNote="",dirty=false,saveTimer=null;
  let illustrated=false, editing=false, editRoot=null, readPages=[], readPage=0, readFrame=0, saveFailed=false;
  const pendingPrompts=new Map();
  const pendingExtras=new Map();
  const EXTRA_FIELDS=["focusText","intentionText","happyMomentsText"];
  const PROMPTS=[
    ["gratitude","🌸","One thing I'm grateful for","Even the tiniest thing counts…"],
    ["smallWin","✦","Something that went well","A little win is still a win…"],
    ["hardThing","☁","Something that felt difficult","You don't have to solve it here…"],
    ["yearQuestion","☾","365 Question","Your answer, in your own words…"]
  ];
  const monday=key=>{const d=dayDate(key);if(!d)return null;d.setDate(d.getDate()-(d.getDay()+6)%7);return dateKey(d);};
  const weekDate=(key,offset)=>{const d=dayDate(monday(key));d.setDate(d.getDate()+offset);return dateKey(d);};
  const monthStart=key=>{const d=dayDate(key);return d?dateKey(new Date(d.getFullYear(),d.getMonth(),1,12)):null;};
  const shiftMonth=(key,by)=>{const d=dayDate(key);return d?dateKey(new Date(d.getFullYear(),d.getMonth()+by,1,12)):null;};
  const weekTitle=key=>{
    const start=dayDate(monday(key)),end=dayDate(weekDate(key,6));
    const opts={day:"numeric",month:"short"};
    return start.toLocaleDateString(undefined,start.getFullYear()===end.getFullYear()?opts:{...opts,year:"numeric"})+" – "+end.toLocaleDateString(undefined,{...opts,year:"numeric"});
  };
  function noteStatus(value) { const el=get("bjBookStatus");if(el)el.textContent=value;const status=get("bjPersonalStatus");if(status)status.textContent=value; }
  // Project dated source records only. Preferences are the only journal writes.
  const MODULES={checkin:"Daily check-in",symptoms:"Symptoms",health:"Health · sleep & movement",habit:"Habits",time:"Focus & Time",book:"Reading",game:"Games",creative:"Creative Studio",sound:"Sound Garden",quest:"Quests & adventures",task:"Tasks",other:"Other recorded moments"};
  const present=v=>v!==undefined&&v!==null&&String(v).trim()!=="";
  const onDay=(at,key)=>present(at)&&dateKey(new Date(at))===key;
  function moduleEnabled(id){
    if(id==="health"||id==="symptoms")return window.LifeRPGHealthJournalDays?.isEnabled(id)===true ||
      (id==="symptoms"&&(!window.LifeRPGCloudStatus||window.LifeRPGCloudLocalOnly===true)&&app.getState().journal?.dailyOverviewModulesV1?.symptoms===true);
    return app.getState().journal?.dailyOverviewModulesV1?.[id]!==false;
  }
  function projectDay(key,visual=false,enabled=moduleEnabled){
    const root=app.getState(),entry=entryFor(key),check=root.dailyPlanner?.days?.[key]?.checkIn||{};
    const groups=new Map(), visuals=new Map();
    const add=(id,text,cardItem)=>{
      if(!present(text)||!enabled(id))return;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(String(text));
      if(visual){
        if(!visuals.has(id))visuals.set(id,[]);
        visuals.get(id).push(cardItem||{title:String(text)});
      }
    };
    for(const [field,label] of Object.entries({mood:"Mood",energy:"Energy",stress:"Stress",sleep:"Sleep",sleepHours:"Sleep hours"})){
      const value=present(entry[field])?entry[field]:check[field];
      if(present(value))add("checkin",label+": "+value+" · "+(present(entry[field])?"Journal / check-in":"Daily Check-in"),{label,title:String(value)});
    }
    const body=entry.health||check.health;
    if(enabled("symptoms")&&body){
      const labels={headache:"Headache / migraine",backPain:"Back pain",stomachPain:"Stomach / abdominal pain",periodCramps:"Period cramps",muscleSoreness:"Muscle soreness",exhaustion:"Exhaustion",fatigue:"Fatigue",coldFlu:"Cold / flu symptoms",nausea:"Nausea",other:"Other"};
      const bits=[...(Array.isArray(body.symptoms)?body.symptoms.map(s=>labels[s]).filter(Boolean):[]),body.other,["mild","moderate","strong"].includes(body.impact)?body.impact+" physical impact":null,body.illness==="yes"?"Felt ill":null,body.sickLeave==="yes"?"Called in sick":null].filter(present);
      if(bits.length)add("symptoms",bits.join(" · ")+" · Daily Check-in",{title:bits.join(" · ")});
    }
    const health=window.LifeRPGHealthJournalDays?.get(key)||{};
    for(const [field,label,unit] of [["sleepMinutes","Sleep","min"],["steps","Steps",""],["exerciseMin","Exercise","min"],["standHours","Standing","h"],["workoutMin","Workout","min"]]){
      if(Number.isFinite(health[field]))add("health",label+": "+health[field]+(unit?" "+unit:"")+" · Health Journal",{label,title:String(health[field])+(unit?" "+unit:"")});
    }
    if(present(health.periodCramps))add("symptoms","Period cramps: "+health.periodCramps+" · Health Journal",{label:"Period cramps",title:String(health.periodCramps)});
    if(typeof health.periodActive==="boolean")add("symptoms","Menstruation: "+(health.periodActive?"logged":"not active")+" · Health Journal",{label:"Menstruation",title:health.periodActive?"logged":"not active"});
    if(present(health.mood)&&!present(entry.mood)&&!present(check.mood))add("symptoms","Mood: "+health.mood+" · Health Journal",{label:"Mood",title:String(health.mood)});
    const events=(root.rewardLedger?.events||[]).filter(e=>e&&onDay(e.at,key));
    const eventById=new Map(events.map(e=>[e.id,e]));
    // Corrected check-ins are not recorded as current Habit activity; keep the
    // original completion and reward receipt in the canonical save/ledger.
    const corrected=(root.habits?.completions||[]).filter(c=>c.date===key&&window.LifeRPGHabits?.isCompletionCorrected?.(c.habitId,key));
    const correctedIds=new Set(corrected.flatMap(c=>[c.rewardEventId,"habit-"+(c.id||c.habitId)+"-"+c.date]).filter(Boolean));
    const correctedSources=new Set(corrected.map(c=>c.habitId+":"+key));
    const fallback=events.map(e=>({id:e.id,rewardEventId:e.id,source:e.source,title:e.label,duplicate:e.duplicate}));
    const rows=(window.LifeRPGActivityLog?.collectRows?.(key)||fallback).slice().sort((a,b)=>Number(a.id===a.rewardEventId)-Number(b.id===b.rewardEventId));
    const nativeIds=new Set(rows.filter(r=>!r.source||r.id!==r.rewardEventId).map(r=>r.rewardEventId).filter(Boolean));
    const seen=new Set(),soundIds=new Set();
    for(const item of root.soundGarden?.history||[]){
      if(!onDay(item.at,key)||!["liked","maybe","disliked"].includes(item.status))continue;
      if(item.rewardEventId)soundIds.add(item.rewardEventId);
      add("sound",[item.title,item.artist,item.status].filter(present).join(" · ")+" · Sound Garden",{title:item.title||item.artist||item.status,detail:[item.title?item.artist:null,item.status].filter(present).join(" · ")});
    }
    const times=(root.timeTracking?.entries||[]).filter(t=>onDay(t.endAt||t.startAt,key));
    const linkedHome=new Map((root.homeQuickActionsV1?.entries||[]).map(x=>["home-quick-"+x.id,x.linkedRewardEventId]));
    const linkedCompletion=new Set();
    for(const log of root.completionLog||[]){
      if(!onDay(log.at,key))continue;
      if(times.some(t=>t.linkedQuestId===log.questId&&Math.abs(new Date(t.endAt||t.startAt)-new Date(log.at))<=5000))linkedCompletion.add("quest-"+(log.id||log.rewardEventId));
      if(log.nativeActionKey&&log.rewardEventId&&nativeIds.has(log.rewardEventId)&&rows.some(r=>r.rewardEventId===log.rewardEventId&&!String(r.id).startsWith("quest-")))linkedCompletion.add("quest-"+(log.id||log.rewardEventId));
    }
    for(const log of root.sideAdventures?.logs||[]){
      if(times.some(t=>t.linkedAdventureId===log.adventureId&&Math.abs(new Date(t.endAt||t.startAt)-new Date(log.at))<=5000))linkedCompletion.add("adventure-"+log.id);
    }
    for(const row of rows){
      const id=String(row.id||""),source=String(row.source||eventById.get(row.rewardEventId)?.source||""),event=eventById.get(row.rewardEventId);
      if(correctedIds.has(id)||correctedIds.has(row.rewardEventId)||(source==="habit"&&correctedSources.has(event?.sourceId)))continue;
      if(!present(row.title)||linkedCompletion.has(id)||soundIds.has(row.rewardEventId)||seen.has(id))continue;
      if(row.rewardEventId&&seen.has("reward:"+row.rewardEventId))continue;
      if(linkedHome.get(id)&&eventById.has(linkedHome.get(id)))continue;
      if(event?.duplicateOf&&eventById.has(event.duplicateOf)&&!eventById.get(event.duplicateOf).duplicate)continue;
      if(row.duplicate&&row.source&&id===row.rewardEventId)continue;
      if(/^(journal|stewardship|talent|achievement|daily-checkin|daily-batch|habit-daypart|habit-coin|gift-find|sound-garden-artist|knowledge-workshop-time)/.test(source)||row.category==="journal"||id.startsWith("stewardship-zero-")||/^(book|game|adventure)-finish$/.test(source))continue;
      let group="other";
      if(/^task-progress-|^legacy-task-/.test(id)||source==="schulcockpit-completion")group="task";
      else if(row.category==="time"||source==="time")group=/coloring|creative studio/i.test(row.title)?"creative":/music listening|sound garden/i.test(row.title)?"sound":"time";
      else if(row.category==="habit"||source==="habit")group="habit";
      else if(/^book-/.test(id)||["library","book","book-journal"].includes(source))group="book";
      else if(/^game-/.test(id)||/^(game|steam)/.test(source))group="game";
      else if(/coloring|creative|drawing|fanfiction/.test(source))group="creative";
      else if(source.startsWith("sound-garden"))group="sound";
      else if(row.category==="quest"||row.category==="adventure"||["quest","external","adventure"].includes(source))group="quest";
      if(row.source&&id===row.rewardEventId&&nativeIds.has(row.rewardEventId))continue;
      seen.add(id);if(row.rewardEventId)seen.add("reward:"+row.rewardEventId);
      // Do not surface reward accounting details or repeat task names inside time.
      const nativeDetail=(!row.source||id!==row.rewardEventId)?String(row.detail||"").split(" · Aufgaben:")[0].replace(/ · \+[^·]*Skill XP/g,"").replace(/ · \d+ day reward streak/g,""):"";
      add(group,[row.title,nativeDetail,row.sourceLabel||source].filter(present).join(" · "),{title:String(row.title),detail:nativeDetail,source:row.sourceLabel||source});
    }
    for(const time of times)for(const link of time.taskLinks||[]){
      if(link?.taskId)add("task",(link.status==="done"?"✓ ":"↳ ")+(link.title||link.taskId)+" · linked time log");
    }
    return Object.keys(MODULES).filter(id=>groups.has(id)).map(id=>({id,label:MODULES[id],items:groups.get(id),...(visual?{visualItems:visuals.get(id)}:{})}));
  }
  // Preferences affect only the recap. Sensitive Health data always follows
  // the existing account/consent gate; the free tracker tools remain available.
  function periodModuleEnabled(kind,id){
    const value=app.getState().journal?.periodRecapModulesV1?.[kind]?.[id];
    if(id==="health"||id==="symptoms")return moduleEnabled(id)&&value!==false;
    return typeof value==="boolean"?value:moduleEnabled(id);
  }
  function setPeriodModule(kind,id,enabled){
    if(!["weekly","monthly"].includes(kind)||!Object.hasOwn(MODULES,id)||typeof enabled!=="boolean")return false;
    const root=app.getState(),old=root.journal?.periodRecapModulesV1;
    if(!root.journal)return false;
    if((id==="health"||id==="symptoms")&&enabled&&!moduleEnabled(id))return false;
    root.journal.periodRecapModulesV1={...old,[kind]:{...old?.[kind],[id]:enabled}};
    try{
      if(app.saveState({source:"journal-recap-modules",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Could not save recap settings.");
    }catch{
      if(old===undefined)delete root.journal.periodRecapModulesV1;else root.journal.periodRecapModulesV1=old;
      return false;
    }
    return true;
  }
  function recapOptions(kind){
    return '<details class="bj-recap-options"><summary>Recap modules</summary><div>'+Object.entries(MODULES).map(([id,label])=>
      '<label><input type="checkbox" data-bj-recap-kind="'+kind+'" data-bj-recap-module="'+id+'"> '+htmlEscape(label)+'</label>').join("")+
      '</div><small>Weekly and monthly choices are independent. Health and symptoms also require their usual daily overview permissions.</small><span role="status"></span></details>';
  }
  // Aggregate canonical data, never create daily entries or alter rewards.
  // Local calendar dates (including backdated reading logs) are authoritative.
  function projectPeriod(kind,key,asOf=today()){
    const start=kind==="weekly"?monday(key):kind==="monthly"?monthStart(key):null;
    if(!start||!dayDate(asOf))return null;
    const end=kind==="weekly"?weekDate(start,6):shifted(shiftMonth(start,1),-1);
    const enabled=id=>periodModuleEnabled(kind,id),root=app.getState();
    const groups=new Map(),timeline=[],activeDays=new Set();
    for(let date=start;date<=end;date=shifted(date,1)){
      const day={date,future:date>asOf,modules:[]};timeline.push(day);
      if(day.future)continue;
      for(const group of projectDay(date,false,enabled)){
        activeDays.add(date);day.modules.push(group.id);
        if(!groups.has(group.id))groups.set(group.id,{id:group.id,label:group.label,days:[],records:0});
        const item=groups.get(group.id);
        item.days.push({date,items:group.items});
        item.records+=group.items.length;
      }
    }
    const byDay=new Map(timeline.map(d=>[d.date,d]));
    const mark=(date,id)=>{const d=byDay.get(date);if(d&&!d.future){activeDays.add(date);if(!d.modules.includes(id))d.modules.push(id);}};
    let habits=null,reading=null;
    if(enabled("habit")){
      const tracker=window.LifeRPGHabits?.[kind==="weekly"?"getJournalTrackerWeek":"getJournalTrackerMonth"]?.(start);
      if(tracker){
        const counts={done:0,incomplete:0,open:0},rows=[];
        for(const h of tracker.habits||[]){
          const row={id:h.id,name:h.name,done:0,incomplete:0,open:0};
          (tracker.days||[]).forEach((date,i)=>{
            const cell=h.cells?.[i];
            if(date<start||date>end||date>asOf||!Object.hasOwn(counts,cell))return;
            row[cell]++;counts[cell]++;
            if(cell!=="open")mark(date,"habit");
          });
          if(row.done||row.incomplete||row.open)rows.push(row);
        }
        habits={...counts,rows};
      }
    }
    if(enabled("book")){
      const library=root.bookLibrary,books=new Map((library?.items||[]).map(b=>[b.id,b])),seen=new Set(),rows=new Map();
      const totals={sessions:0,pages:0,minutes:0,chapters:0,volumes:0};
      const nonNegative=value=>Number.isFinite(Number(value))?Math.max(0,Number(value)):0;
      for(const log of library?.logs||[]){
        if(!log||log.id&&seen.has(log.id))continue;
        const date=dayDate(log.date)?log.date:dateKey(new Date(log.at));
        if(!byDay.has(date)||date>asOf)continue;
        if(log.id)seen.add(log.id);
        const id=log.bookId||"",book=books.get(id);
        if(!rows.has(id))rows.set(id,{id,title:String(book?.title||log.title||"Reading log"),sessions:0,pages:0,minutes:0,chapters:0,volumes:0});
        const row=rows.get(id);
        const values={sessions:1,pages:nonNegative(log.pages),minutes:nonNegative(log.minutes),chapters:nonNegative(log.chapters),volumes:nonNegative(log.volumes)};
        for(const field of Object.keys(totals)){totals[field]+=values[field];row[field]+=values[field];}
        mark(date,"book");
      }
      reading={...totals,rows:[...rows.values()].sort((a,b)=>b.sessions-a.sessions||a.title.localeCompare(b.title))};
    }
    return {start,end,days:[...activeDays].sort(),timeline,habits,reading,groups:Object.keys(MODULES).filter(id=>groups.has(id)).map(id=>groups.get(id))};
  }
  function recapMarkup(data){
    const number=n=>Number(n.toFixed(1)).toLocaleString();
    const periodDays=data.timeline.filter(d=>!d.future);
    const timeline='<div class="bj-recap-timeline" aria-label="Recorded moments by date">'+data.timeline.map(d=>{
      const label=dayDate(d.date).toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"});
      const state=d.future?"Upcoming":d.modules.length?d.modules.map(id=>MODULES[id]).join(", "):"No recorded data";
      return '<button type="button" class="bj-recap-date'+(d.modules.length?' has-data':'')+'" '+(d.future?'disabled':'data-bj-period-day="'+d.date+'"')+' title="'+htmlEscape(label+": "+state)+'" aria-label="'+htmlEscape(label+": "+state)+'">'+dayDate(d.date).getDate()+'<span aria-hidden="true">'+(d.future?'–':d.modules.length?'●':'·')+'</span></button>';
    }).join("")+'</div>';
    const metric=(n,label)=>'<div class="bj-recap-metric"><strong>'+number(n)+'</strong><span>'+label+'</span></div>';
    const h=data.habits,r=data.reading;
    const habits=h&&(h.done||h.incomplete||h.open)?'<section class="bj-recap-feature" data-recap-feature="habit"><h3>Little rituals</h3><div class="bj-recap-metrics">'+metric(h.done,"Done")+metric(h.incomplete,"Not done")+metric(h.open,"No entry")+'</div>'+
      '<details data-period-group="habit-counts"><summary>By habit</summary><ul>'+h.rows.map(row=>'<li><span>'+htmlEscape(row.name)+'</span><span>'+row.done+' done · '+row.incomplete+' not done · '+row.open+' no entry</span></li>').join("")+'</ul></details></section>':"";
    const reading=r&&r.sessions?'<section class="bj-recap-feature" data-recap-feature="book"><h3>Between the pages</h3><div class="bj-recap-metrics">'+metric(r.sessions,"Reading sessions")+metric(r.pages,"Pages logged")+metric(r.minutes,"Minutes logged")+(r.chapters?metric(r.chapters,"Chapters"):"")+(r.volumes?metric(r.volumes,"Volumes"):"")+'</div><details data-period-group="reading-counts"><summary>Books in this period</summary><ul>'+r.rows.map(row=>'<li><span>'+htmlEscape(row.title)+'</span><span>'+number(row.sessions)+' sessions'+(row.pages?' · '+number(row.pages)+' pages':'')+(row.minutes?' · '+number(row.minutes)+' min':'')+(row.chapters?' · '+number(row.chapters)+' chapters':'')+(row.volumes?' · '+number(row.volumes)+' volumes':'')+'</span></li>').join("")+'</ul></details></section>':"";
    const max=Math.max(1,periodDays.length);
    const groups=data.groups.map(group=>'<details class="bj-period-group" data-period-group="'+htmlEscape(group.id)+'"><summary><strong>'+htmlEscape(group.label)+'</strong><span>'+group.days.length+' '+(group.days.length===1?'day':'days')+' · '+group.records+' recorded '+(group.records===1?'item':'items')+'</span><span class="bj-recap-bar" aria-hidden="true"><i style="width:'+Math.round(group.days.length/max*100)+'%"></i></span></summary>'+
      group.days.map(day=>'<div class="bj-period-day"><button type="button" data-bj-period-day="'+day.date+'">'+htmlEscape(dayDate(day.date).toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"}))+' ↗</button><ul>'+day.items.map(item=>'<li>'+htmlEscape(item)+'</li>').join("")+'</ul></div>').join("")+'</details>').join("");
    return '<p class="bj-period-caption">'+(data.days.length?data.days.length+' '+(data.days.length===1?'day':'days')+' with recorded data in your selected modules.':'No recorded data in the selected modules for this period. Missing days are not missed goals.')+'</p>'+
      timeline+'<small class="bj-recap-legend">● Recorded · · No entry'+(periodDays.length<data.timeline.length?' · – Upcoming':'')+'</small>'+habits+reading+(groups?'<h3 class="bj-recap-subtitle">Recorded moments</h3><small class="bj-recap-legend">Bars show days with recorded data, not goals.</small>'+groups:"");
  }
  function isoWeekKey(key){
    const local=dayDate(key);if(!local)return "";
    const d=new Date(Date.UTC(local.getFullYear(),local.getMonth(),local.getDate()));
    d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
    const week=Math.ceil(((d-new Date(Date.UTC(d.getUTCFullYear(),0,1)))/86400000+1)/7);
    return d.getUTCFullYear()+"-W"+String(week).padStart(2,"0");
  }
  const periodKey=kind=>kind==="weekly"?activeWeek:activeMonth;
  const periodPrefix=kind=>kind==="weekly"?"Week":"Month";
  const periodRecord=(root,kind,key)=>root.journal?.periodReflectionsV1?.[kind]?.[key];
  const periodText=(root,kind,key)=>typeof periodRecord(root,kind,key)?.text==="string"?periodRecord(root,kind,key).text:"";
  const periodCache=new WeakMap();
  function setPeriodMarkup(target,html,key){
    if(!target)return;
    const previous=periodCache.get(target);
    if(previous?.key===key&&previous.html===html)return;
    const expanded=previous?.key===key?new Set([...target.querySelectorAll("details[open]")].map(x=>x.dataset.periodGroup)):new Set();
    target.innerHTML=html;
    for(const detail of target.querySelectorAll("details"))if(expanded.has(detail.dataset.periodGroup))detail.open=true;
    periodCache.set(target,{key,html});
  }
  function renderPeriod(kind){
    const key=periodKey(kind);if(!key)return;
    const data=kind==="weekly"?null:projectPeriod(kind,key),prefix=periodPrefix(kind);
    if(kind!=="weekly"&&!data)return;
    if(data)setPeriodMarkup(get("bjBook"+prefix+"Recap"),recapMarkup(data),key);
    const spread=get(kind==="weekly"?"bjBookWeeklySpread":"bjBookMonthlySpread");
    for(const box of spread?.querySelectorAll("[data-bj-recap-module]")||[]){
      const id=box.dataset.bjRecapModule;
      box.checked=periodModuleEnabled(kind,id);
      box.disabled=(id==="health"||id==="symptoms")&&!moduleEnabled(id);
    }
    const note=periodText(app.getState(),kind,key),area=get("bjBook"+prefix+"ReflectionText");
    if(area)area.innerHTML=window.LifeRPGJournalMarkdown.render(note||"Space for your own reflection, whenever you want.");
    window.LifeRPGBulletJournalMonthly?.renderGoals?.(kind,key);
    if(kind==="weekly"){
      window.LifeRPGBulletJournalMonthly?.renderWeekTrends?.(key);
      const existing=app.getState().journal?.weeklyReviews?.[isoWeekKey(key)];
      const labels={good:"What felt good or helped",hard:"What was hard or draining",credit:"What I give myself credit for",more:"More of next week",lighter:"What could be easier"};
      const answers=Object.entries(labels).filter(([id])=>present(existing?.answers?.[id])).map(([id,label])=>'<p><strong>'+htmlEscape(label)+'</strong><br>'+htmlEscape(existing.answers[id])+'</p>').join("");
      setPeriodMarkup(get("bjBookClassicReview"),answers?'<details data-period-group="classic"><summary>Saved Weekly Review</summary>'+answers+'</details>':"",key);
      if(get("bjWeekDetail")?.open)setPeriodMarkup(get("bjBookWeekRecap"),recapMarkup(projectPeriod("weekly",key)),key);
      scheduleWeekly();
    }
  }
  let periodFrame=0;
  function refreshPeriod(){
    if(!bookView?.classList.contains("active")||!["weekly","monthly"].includes(chapter))return;
    cancelAnimationFrame(periodFrame);periodFrame=requestAnimationFrame(()=>{
      if(bookView?.classList.contains("active")&&["weekly","monthly"].includes(chapter))renderPeriod(chapter);
    });
  }
  function openClassicReview(){
    // The existing rewarded review remains its own free feature. Do not create a
    // new review for an unfinished week; its normal target logic is authoritative.
    const review=window.LifeRPGWeeklyReview;
    if(!review?.open){app.showView?.("journal");return;}
    if(weekDate(activeWeek,6)<=today())review.open(isoWeekKey(activeWeek));
    else review.open();
  }
  function editPeriodReflection(kind){
    const key=periodKey(kind),root=app.getState(),uid=window.LifeRPGCloudStatus?.snapshot()?.uid||null;
    if(!key||!root.journal)return;
    const previous=get("bjPeriodReflectionDialog");if(previous?.open)return;previous?.remove();
    const before=JSON.stringify(periodRecord(root,kind,key)),original=periodText(root,kind,key);
    const d=document.createElement("dialog");d.id="bjPeriodReflectionDialog";d.className="bj-writing-dialog";
    d.setAttribute("aria-label",kind==="weekly"?"Weekly reflection":"Monthly reflection");
    const title=kind==="weekly"?weekTitle(key):dayDate(key).toLocaleDateString(undefined,{month:"long",year:"numeric"});
    d.innerHTML='<div class="bj-writing-header"><h2>My '+(kind==="weekly"?"weekly":"monthly")+' reflection</h2><span>'+htmlEscape(title)+'</span></div>'+
      '<div class="bj-writing-body"><label class="bj-writing-field">My reflection<textarea rows="9" maxlength="60000" placeholder="What would I like to remember?"></textarea></label>'+
      '<small>Optional writing. No rewards or extra obligations.</small>'+
      '<button type="button" data-period-save>Save reflection</button><button type="button" data-period-cancel>Cancel</button><p role="status" class="bj-writing-status"></p></div>';
    const area=d.querySelector("textarea"),status=d.querySelector("[role=status]");area.value=original;
    d.querySelector("[data-period-cancel]").addEventListener("click",()=>d.close());
    d.querySelector("[data-period-save]").addEventListener("click",()=>{
      if(app.getState()!==root||(window.LifeRPGCloudStatus?.snapshot()?.uid||null)!==uid){
        status.textContent="Account changed. Copy your text before closing.";return;
      }
      if(JSON.stringify(periodRecord(root,kind,key))!==before){
        status.textContent="This reflection changed elsewhere. Copy your text and reopen the period.";return;
      }
      const text=area.value;
      if(text===original||(!text.trim()&&!original)){d.close();return;}
      if(text.length>60000){status.textContent="Reflection is too long.";return;}
      const old=root.journal.periodReflectionsV1;
      const record={...periodRecord(root,kind,key),text,updatedAt:Date.now()};
      root.journal.periodReflectionsV1={...old,[kind]:{...old?.[kind],[key]:record}};
      try{
        if(app.saveState({source:"journal-period-reflection",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Could not save your reflection.");
      }catch(error){
        if(old===undefined)delete root.journal.periodReflectionsV1;else root.journal.periodReflectionsV1=old;
        status.textContent=error.message+" Your draft is still here.";return;
      }
      d.close();renderPeriod(kind);
    });
    d.addEventListener("close",()=>d.remove(),{once:true});
    document.body.append(d);d.showModal();
  }
  // Presentation only: keep the original dated projection for recaps and callers.
  const design=()=>window.LifeRPGJournalDesign;
  const paperGroups=key=>{const groups=projectDay(key,true);return design()?.ordered(key,"left",groups)||groups;};
  function moduleCard(group,items=group.visualItems,continued=false){
    return '<section class="bj-day-module bj-module-'+group.id+' bj-j1-size-'+(design()?.size(activeDay,"left",group.id)||"normal")+'"><h3>'+htmlEscape(group.label)+(continued?' · continued':'')+'</h3><div class="bj-module-items">'+items.map(item=>
      '<div class="bj-module-item"'+(item.source?' title="'+htmlEscape(item.source)+'"':'')+'>'+
      (item.label?'<span class="bj-module-label">'+htmlEscape(item.label)+'</span>':'')+
      '<span class="bj-module-value">'+htmlEscape(item.title)+'</span>'+
      (item.detail?'<span class="bj-module-detail">'+htmlEscape(item.detail)+'</span>':'')+'</div>').join("")+'</div></section>';
  }
  function dayContents(key){
    if(illustrated){
      return projectDay(key).map(g=>'<section class="bj-book-events"><h4>'+htmlEscape(g.label)+'</h4><ul>'+g.items.map(text=>'<li>'+htmlEscape(text)+'</li>').join("")+'</ul></section>').join("")||'<p class="bj-book-quiet">No recorded data for the selected modules.</p>';
    }
    const groups=paperGroups(key);
    return groups.map(g=>moduleCard(g)).join("")||'<p class="bj-book-quiet">No recorded data for the selected modules.</p>';
  }
  function updateOverview(){
    if(!bookView?.classList.contains("active")||chapter!=="daily"||!activeDay)return;
    design()?.apply(activeDay,get("bjBookDailySpread"));
    get("bjBookRecorded").innerHTML=dayContents(activeDay);
    const mood=get("bjBookMoodText");if(mood)mood.hidden=!moduleEnabled("checkin")||(!illustrated&&design()?.visible(activeDay,"left","checkin")===false);
    for(const box of bookView.querySelectorAll("[data-bj-overview-module]"))box.checked=moduleEnabled(box.dataset.bjOverviewModule);
    if(!editing)scheduleReadLayout();
  }
  function setModule(id,enabled){
    if(!Object.hasOwn(MODULES,id))return;
    if(id==="health"||id==="symptoms"){
      const bridge=window.LifeRPGHealthJournalDays;
      if(bridge?.canConfigure()){bridge.setEnabled(id,enabled);updateOverview();return;}
      if(id==="health"||(window.LifeRPGCloudStatus&&window.LifeRPGCloudLocalOnly!==true))throw Error("Sign in and wait for Health to load.");
    }
    const root=app.getState(),old=root.journal.dailyOverviewModulesV1;
    root.journal.dailyOverviewModulesV1={...old,[id]:enabled};
    if(app.saveState({source:"journal-overview-settings",recoverOnFailure:false,suppressUiRefresh:true})===false){
      if(old===undefined)delete root.journal.dailyOverviewModulesV1;else root.journal.dailyOverviewModulesV1=old;
      throw Error("Could not save overview settings.");
    }
    updateOverview();
  }
  function ensureButton() {
    const parent=document.querySelector("#view-journal .journal-hero-actions-v302");
    if(!parent||get("bulletJournalBookOpen"))return;
    const button=document.createElement("button");
    button.type="button";button.id="bulletJournalBookOpen";button.className="primary-button bj-open-button";
    button.textContent="📖 Open my book";button.addEventListener("click",()=>open());
    parent.prepend(button);
  }
  function ensureView(){
    if(bookView?.isConnected)return bookView;
    // Real Life RPG view, not a modal: fills the app's available page space and
    // participates in the normal sidebar / back navigation.
    const main=document.querySelector(".app-shell > main");
    if(!main)return null;
    bookView=document.createElement("section");
    bookView.id="view-bullet-journal";
    bookView.className="view bj-book-view";
    bookView.setAttribute("aria-label","My Bullet Journal");
    bookView.innerHTML =
      '<div class="bj-book-shell">'+
        '<div class="bj-book-entry"><button type="button" data-bj-action="close" class="bj-book-back">← Journal overview</button>'+
        '<button type="button" class="bj-book-back" data-bj-action="layout">Illustrated layout</button></div>'+
        '<div class="bj-book-spread" id="bjBookDailySpread">'+
          '<section class="bj-book-page bj-book-writing bj-daily-left">'+
            '<div class="bj-book-page-inner">'+
              '<div class="bj-book-date-heading"><small>My journal</small>'+
                '<nav class="bj-book-chapter-tabs" aria-label="Notebook chapters">'+
                  '<button type="button" data-bj-chapter="daily" aria-current="page">Daily</button>'+
                  '<button type="button" data-bj-chapter="weekly">Weekly</button>'+
                  '<button type="button" data-bj-chapter="monthly">Monthly</button>'+
                  '<button type="button" data-bj-chapter="collections">Collections</button></nav>'+
                '<h1 id="bjBookDayTitle">daily journal</h1>'+
                '<nav class="bj-book-nav" aria-label="Turn journal pages">'+
                  '<button type="button" data-bj-action="prev" aria-label="Previous day">‹</button>'+
                  '<input id="bjBookDate" type="date" aria-label="Choose journal date">'+
                  '<button type="button" data-bj-action="next" aria-label="Next day">›</button>'+
                  '<button type="button" data-bj-action="today">Today</button></nav>'+
              '</div>'+
              '<div class="bj-daily-opening"><p class="bj-daily-intro">small steps · big dreams ♡</p>'+
                '<img class="bj-daily-illustration bj-illustration-bouquet" alt="" aria-hidden="true" src="assets/journal/illustrations/jasmine-bouquet-v2.webp" width="157" height="200" decoding="async"></div>'+
              '<div id="bjBookPrompts" class="bj-book-prompts" aria-label="Daily journal prompts"></div>'+
            '</div></section>'+
          '<section class="bj-book-page bj-book-recorded bj-daily-right">'+
            '<div class="bj-book-page-inner">'+
              '<div class="bj-daily-topline"><section class="bj-daily-mood" aria-label="Mood today"><h3>Mood today ♡</h3>'+
                '<p id="bjBookMoodText">However today feels, it belongs here.</p>'+
                '<button type="button" data-bj-action="mood">Update check-in ↗</button></section>'+
                '<img class="bj-daily-illustration bj-illustration-window" alt="" aria-hidden="true" src="assets/journal/illustrations/moon-window-v2.webp" width="154" height="200" decoding="async"></div>'+
              '<section class="bj-daily-note"><h2>My reflection</h2>'+
                '<label for="bjBookText" class="bj-book-reflection-intro">A little space for whatever is on your mind.</label>'+
                '<textarea id="bjBookText" spellcheck="true" placeholder="Write your day in your own words…"></textarea>'+
                '<div class="bj-book-actions"><span id="bjBookStatus" role="status" aria-live="polite"></span>'+
                  '<button type="button" class="secondary-button" data-bj-action="save">Save page</button></div>'+
              '</section>'+
              '<div class="bj-extra-grid" aria-label="Extra personal notes">'+
                '<section class="bj-extra-note"><label for="bjExtra-focusText">Focus for today</label><textarea id="bjExtra-focusText" data-bj-extra="focusText" placeholder="One gentle intention…"></textarea><small data-bj-extra-status="focusText">Just for you · no extra rewards</small></section>'+
                '<section class="bj-extra-note"><label for="bjExtra-intentionText">Today I will…</label><textarea id="bjExtra-intentionText" data-bj-extra="intentionText" placeholder="A little thing I would like to do…"></textarea><small data-bj-extra-status="intentionText">Personal note, not a task</small></section>'+
                '<section class="bj-extra-note"><label for="bjExtra-happyMomentsText">Little glimmers · happy moments</label><textarea id="bjExtra-happyMomentsText" data-bj-extra="happyMomentsText" placeholder="Tiny joys deserve a place, too…"></textarea><small data-bj-extra-status="happyMomentsText">No streaks or obligations</small></section>'+
              '</div>'+
              '<div class="bj-daily-teacup"><img class="bj-daily-illustration bj-illustration-teacup" alt="" aria-hidden="true" src="assets/journal/illustrations/flower-teacup-v2.webp" width="128" height="160" decoding="async"></div>'+
              '<div id="bjAtelierMount" class="bj-atelier-mount" aria-label="Journal decoration atelier"></div>'+
              '<div id="bjBookDailyMini" class="bj-book-daily-mini" aria-label="Daily Mini Habit Tracker"></div>'+
              '<details class="bj-book-recorded-details" open><summary>My day</summary>'+
                '<div id="bjBookRecorded" class="bj-book-records"></div></details>'+
              '<button type="button" class="bj-book-edit" data-bj-action="reflect">Edit check-in &amp; reflections ↗</button>'+
            '</div></section>'+
        '</div>'+
        '<div class="bj-book-spread bj-book-weekly-spread" id="bjBookWeeklySpread" hidden>'+
          '<nav class="bj-book-chapter-tabs" aria-label="Notebook chapters">'+
            '<button type="button" data-bj-chapter="daily">Days</button><button type="button" data-bj-chapter="weekly" aria-current="page">Weeks</button>'+
            '<button type="button" data-bj-chapter="monthly">Months</button><button type="button" data-bj-chapter="collections">Collections</button></nav>'+
          '<div class="bj-jb-toolbar"><nav class="bj-book-nav" aria-label="Change week">'+
            '<button type="button" data-bj-action="week-close">← Journal</button><button type="button" data-bj-action="week-prev" aria-label="Previous week">‹</button>'+
            '<strong id="bjBookWeekTitle"></strong><button type="button" data-bj-action="week-next" aria-label="Next week">›</button>'+
            '<button type="button" data-bj-action="week-today">This week</button></nav>'+
            '<label class="bj-period-archive">Archive <input type="date" id="bjBookWeekArchive"></label><div id="bjWeekPreview"></div>'+
            '<details class="bj-jb-options"><summary>Options</summary>'+recapOptions("weekly")+
              '<details id="bjWeekDetail"><summary>Detailed activity</summary><div id="bjBookWeekRecap"></div></details><div id="bjBookWeekGoals"></div><div id="bjBookWeekTrends"></div><div id="bjBookClassicReview"></div>'+
              '<button type="button" data-bj-action="classic-review">Classic Weekly Review ↗</button>'+
              '<div id="bjWeekHabitOptions"></div></details></div>'+
          '<div id="bjWeeklyReader" class="bj-jb-reader"><div class="bj-jb-book"></div>'+
            '<nav class="bj-jb-turn" aria-label="Turn weekly pages"><button type="button" data-bj-action="week-page-prev">‹ Previous page</button>'+
              '<span id="bjWeekPageNumber" role="status" aria-live="polite"></span><button type="button" data-bj-action="week-page-next">Next page ›</button></nav></div>'+
        '</div>'+
        '<div class="bj-book-spread bj-book-monthly-spread" id="bjBookMonthlySpread" hidden>'+
          '<section class="bj-book-page bj-book-writing">'+
            '<div class="bj-book-page-inner"><div class="bj-book-date-heading">'+
              '<small>MY BULLET JOURNAL · MONTHLY PAGES</small>'+
              '<nav class="bj-book-chapter-tabs" aria-label="Notebook chapters">'+
                '<button type="button" data-bj-chapter="daily">✦ Days</button>'+
                '<button type="button" data-bj-chapter="weekly">▦ Weeks</button>'+
                '<button type="button" data-bj-chapter="monthly" aria-current="page">☾ Months</button><button type="button" data-bj-chapter="collections">✧ Collections</button></nav>'+
              '<h1 id="bjBookMonthTitle"></h1>'+
              '<nav class="bj-book-nav" aria-label="Turn monthly pages">'+
                '<button type="button" data-bj-action="month-prev" aria-label="Previous month">‹</button>'+
                '<button type="button" data-bj-action="month-next" aria-label="Next month">›</button>'+
                '<button type="button" data-bj-action="month-today">This month</button></nav><label class="bj-period-archive">Month archive <input type="month" id="bjBookMonthArchive"></label>'+
              '</div>'+
              '<p class="bj-month-intro">Every day belongs in the story. Tap any date to open its page.</p>'+
              '<div id="bjBookMonthCalendar" class="bj-month-calendar" aria-label="Monthly calendar of existing Habit check-ins"></div>'+
              '<section class="bj-period-section"><h2>Monthly recap</h2>'+recapOptions("monthly")+'<div id="bjBookMonthRecap"></div></section><div id="bjBookMonthGoals"></div>'+
            '</div></section>'+
          '<section class="bj-book-page bj-book-recorded"><div class="bj-book-page-inner">'+
            '<small>THE LITTLE RITUALS OF THIS MONTH</small>'+
              '<section class="bj-period-section"><h2>My reflection</h2><div id="bjBookMonthReflectionText" class="bj-period-writing"></div><button type="button" data-bj-action="month-reflection">Edit monthly reflection</button></section>'+
            '<h2 class="bj-book-week-right-title">A month in bloom</h2>'+
            '<div id="bjBookMonthCollection" aria-label="Monthly Habit collection"></div>'+
          '</div></section>'+
        '</div>'+
        '<div class="bj-book-spread bj-book-collections-spread" id="bjBookCollectionsSpread" hidden>'+
          '<section class="bj-book-page bj-book-writing"><div class="bj-book-page-inner">'+
            '<div class="bj-book-date-heading"><small>MY BULLET JOURNAL · COLLECTIONS</small>'+
            '<nav class="bj-book-chapter-tabs" aria-label="Notebook chapters">'+
              '<button type="button" data-bj-chapter="daily">✦ Days</button>'+
              '<button type="button" data-bj-chapter="weekly">▦ Weeks</button>'+
              '<button type="button" data-bj-chapter="monthly">☾ Months</button>'+
              '<button type="button" data-bj-chapter="collections" aria-current="page">✧ Collections</button></nav>'+
              '<h1>The little things I keep</h1>'+
            '</div>'+
            '<p class="bj-collections-intro">A home for the things you love, with no deadlines or streaks.</p>'+
            '<div id="bjJ5Navigator"></div><div id="bjBookCollectionsIndex" class="bj-collections-index"></div>'+
          '</div></section>'+
          '<section class="bj-book-page bj-book-recorded"><div class="bj-book-page-inner">'+
            '<small id="bjCollectionLegacyHeading">COLLECTION · READING & MEDIA</small>'+
            '<h2 class="bj-book-week-right-title bj-j5-legacy-title">Stories on my shelves</h2>'+
            '<div id="bjBookCollectionsContent" class="bj-collections-content"></div><div id="bjJ5Content" hidden></div>'+
          '</div></section>'+
        '</div>'+
        '<footer class="bj-book-footer">Start with a simple book. Make it yours as you go. ♡</footer>'+
      '</div>';
    if(window.LifeRPGThreeYearJournal){
      bookView.querySelectorAll(".bj-book-chapter-tabs").forEach(nav=>nav.insertAdjacentHTML("beforeend",'<button type="button" data-bj-chapter="three-year">3 Years</button>'));
      const navigation='<nav class="bj-book-chapter-tabs" aria-label="Notebook chapters"><button type="button" data-bj-chapter="daily">Days</button><button type="button" data-bj-chapter="weekly">Weeks</button><button type="button" data-bj-chapter="monthly">Months</button><button type="button" data-bj-chapter="collections">Collections</button><button type="button" data-bj-chapter="three-year" aria-current="page">3 Years</button></nav>';
      bookView.querySelector("#bjBookCollectionsSpread").insertAdjacentHTML("afterend",'<div class="bj-book-spread bj-j3-spread" id="bjBookThreeYearSpread" hidden><section class="bj-book-page bj-book-writing"><div class="bj-book-page-inner">'+navigation+'<h1>Three-Year Journal</h1><div id="bjThreeYearQuestion"></div></div></section><section class="bj-book-page bj-book-recorded"><div class="bj-book-page-inner" id="bjThreeYearAnswers"></div></section></div>');
    }
    if(window.LifeRPGFeelGood){
      bookView.querySelectorAll(".bj-book-chapter-tabs").forEach(nav=>nav.insertAdjacentHTML("beforeend",'<button type="button" data-bj-chapter="feel-good">Feel Good</button>'));
      const navigation=bookView.querySelector(".bj-book-chapter-tabs").outerHTML;
      (bookView.querySelector("#bjBookThreeYearSpread")||bookView.querySelector("#bjBookCollectionsSpread"))?.insertAdjacentHTML("afterend",'<div class="bj-book-spread bj-fg-spread" id="bjBookFeelGoodSpread" hidden><section class="bj-book-page bj-book-writing"><div class="bj-book-page-inner">'+navigation+'<h1>Feel-Good Pages</h1><div id="bjFeelGoodLeft"></div></div></section><section class="bj-book-page bj-book-recorded"><div class="bj-book-page-inner" id="bjFeelGoodRight"></div></section></div>');
    }
    if(window.LifeRPGGrowthChallenge){
      bookView.querySelectorAll(".bj-book-chapter-tabs").forEach(nav=>nav.insertAdjacentHTML("beforeend",'<button type="button" data-bj-chapter="growth-challenge">30 Days</button>'));
      const navigation=bookView.querySelector(".bj-book-chapter-tabs").outerHTML;
      (bookView.querySelector("#bjBookFeelGoodSpread")||bookView.querySelector("#bjBookThreeYearSpread")||bookView.querySelector("#bjBookCollectionsSpread")).insertAdjacentHTML("afterend",'<div class="bj-book-spread bj-growth-spread" id="bjBookGrowthChallengeSpread" hidden><section class="bj-book-page bj-book-writing"><div class="bj-book-page-inner">'+navigation+'<h1>30-Day Growth Challenge</h1><div id="bjGrowthChallengeLeft"></div></div></section><section class="bj-book-page bj-book-recorded"><div class="bj-book-page-inner" id="bjGrowthChallengeRight"></div></section></div>');
    }
    // Arrange the real writable fields on paper, not on a fixed background.
    const daily=bookView.querySelector("#bjBookDailySpread"),left=daily.querySelector(".bj-daily-left .bj-book-page-inner"),right=daily.querySelector(".bj-daily-right .bj-book-page-inner");
    left.append(daily.querySelector(".bj-daily-note"));
    right.prepend(daily.querySelector(".bj-daily-opening"));
    right.insertBefore(daily.querySelector("#bjBookPrompts"),daily.querySelector(".bj-extra-grid"));
    // Keep the original editors, including paid content and illustrated layout.
    // The reading view is a projection of the same entries, never another save.
    const toolbar=document.createElement("div");
    toolbar.className="bj-personal-toolbar";
    toolbar.append(left.querySelector(".bj-book-date-heading"));
    toolbar.insertAdjacentHTML("beforeend",'<div class="bj-personal-controls"><label>Archive <select id="bjPersonalArchive"><option value="">Choose a day</option></select></label><button data-bj-action="edit" type="button">Edit entry</button><button data-bj-action="finish-edit" type="button">Save &amp; read</button><button data-bj-action="cancel-edit" type="button">Cancel</button><span id="bjPersonalStatus" role="status"></span></div>');
    if(window.LifeRPGPersonalWriting)toolbar.querySelector(".bj-personal-controls").insertAdjacentHTML("beforeend",'<button data-bj-action="evening" type="button">Evening check-out</button><button data-bj-action="guided" type="button">Guided reflection</button><button data-bj-action="import" type="button">ChatGPT import</button>');
    toolbar.insertAdjacentHTML("beforeend",'<details class="bj-overview-options"><summary>Modules</summary><div>'+Object.entries(MODULES).map(([id,label])=>'<label><input type="checkbox" data-bj-overview-module="'+id+'"> '+htmlEscape(label)+'</label>').join(" ")+'</div><small>Health and symptoms are optional; imported Health requires a signed-in account.</small><span id="bjOverviewStatus" role="status"></span></details>');
    toolbar.addEventListener("change",e=>{const box=e.target.closest?.("[data-bj-overview-module]");if(!box)return;try{setModule(box.dataset.bjOverviewModule,box.checked);get("bjOverviewStatus").textContent="Saved";}catch(error){box.checked=moduleEnabled(box.dataset.bjOverviewModule);get("bjOverviewStatus").textContent=error.message;}});
    design()?.mount(toolbar);
    daily.prepend(toolbar);
    // Keep chapter controls in their existing spread for all callers, but place
    // them on its outer edge rather than repeating them inside the paper.
    const labels={daily:"Daily",weekly:"Weekly",monthly:"Monthly",collections:"Collections","three-year":"3 Years","feel-good":"Feel Good","growth-challenge":"30 Days"};
    for(const spread of bookView.querySelectorAll(".bj-book-spread")){
      const register=spread.querySelector(".bj-book-chapter-tabs");
      if(!register)continue;
      register.classList.add("bj-edge-register");
      for(const button of register.querySelectorAll("[data-bj-chapter]"))button.textContent=labels[button.dataset.bjChapter];
      spread.prepend(register);
    }
    // Classic and illustrated modes remain available without a second header.
    toolbar.querySelector(".bj-personal-controls").append(bookView.querySelector(".bj-book-entry"));
    bookView.querySelector(".bj-book-footer").remove();
    bookView.querySelector(".bj-book-shell").classList.add("bj-ny1-shell");
    // Daily summary left, personal writing right in the original editor too.
    left.append(daily.querySelector(".bj-daily-topline"),daily.querySelector(".bj-book-recorded-details"),daily.querySelector("#bjBookDailyMini"));
    right.prepend(daily.querySelector(".bj-daily-note"));
    const reader=document.createElement("div");reader.id="bjPersonalReader";reader.className="bj-personal-reader";
    reader.innerHTML='<div class="bj-reading-book bj-personal-paper"></div><div class="bj-reading-turn"><button type="button" data-bj-action="read-prev">‹ Previous</button><span id="bjPersonalPageNumber" role="status" aria-live="polite"></span><button type="button" data-bj-action="read-next">Next ›</button></div>';
    daily.append(reader);
    if(window.ResizeObserver){
      let width=0;
      new ResizeObserver(entries=>{
        const current=entries[0].contentRect.width;
        if(current&&Math.abs(current-width)>1){width=current;scheduleReadLayout();}
      }).observe(reader);
    }
    const weeklyReader=bookView.querySelector("#bjWeeklyReader");
    if(window.ResizeObserver){
      let width=0;
      new ResizeObserver(entries=>{
        const current=entries[0].contentRect.width;
        if(current&&Math.abs(current-width)>1){width=current;scheduleWeekly();}
      }).observe(weeklyReader);
    }
    bookView.querySelector("#bjWeekDetail").addEventListener("toggle",e=>{if(e.target.open&&activeWeek)setPeriodMarkup(get("bjBookWeekRecap"),recapMarkup(projectPeriod("weekly",activeWeek)),activeWeek);});
    daily.classList.add("bj-responsive-notebook");
    bookView.querySelector("#bjPersonalArchive").addEventListener("change",e=>{if(e.target.value)changeDate(e.target.value);});

    bookView.addEventListener("change",e=>{
      const box=e.target.closest?.("[data-bj-recap-module]");if(!box)return;
      const {bjRecapKind:kind,bjRecapModule:id}=box.dataset;
      const saved=setPeriodModule(kind,id,box.checked);
      renderPeriod(kind);
      box.closest("details").querySelector("[role=status]").textContent=saved?"Saved":"Could not save recap settings.";
    });
    bookView.addEventListener("click",e=>{
      const chapterButton=e.target.closest?.("[data-bj-chapter]");
      if(chapterButton){showChapter(chapterButton.dataset.bjChapter);return;}
      const periodDay=e.target.closest?.("[data-bj-period-day]");
      if(periodDay){open(periodDay.dataset.bjPeriodDay);return;}
      const monthDay=e.target.closest?.("[data-bj-month-day]");
      if(monthDay){open(monthDay.dataset.bjMonthDay);return;}
      const dayButton=e.target.closest?.("[data-bj-week-day]");
      if(dayButton){open(dayButton.dataset.bjWeekDay);return;}
      const button=e.target.closest?.("[data-bj-action]");
      if(!button)return;
      const action=button.dataset.bjAction;
      if(action==="close"||action==="week-close")close();
      else if(action==="edit"){beginEdit();}
      else if(action==="guided"||action==="import"||action==="evening"){
        if(!leaveEdit())return;
        finishEdit();
        const writing=window.LifeRPGPersonalWriting;
        const method=action==="guided"?"openGuided":action==="evening"?"openEvening":"openImport";
        writing?.[method](activeDay,day=>{renderDay();noteStatus(day===activeDay?"Saved ✓":"Saved "+day+" ✓");});
      }
      else if(action==="finish-edit"){if(save(true)){finishEdit();}}
      else if(action==="cancel-edit"){cancelEdit();}
      else if(action==="read-prev"){readPage-=readStep();drawPersonalSpread();}
      else if(action==="read-next"){readPage+=readStep();drawPersonalSpread();}
      else if(action==="layout"){
        if(!editing)beginEdit();
        if(chapter!=="daily"&&!showChapter("daily"))return;
        if(!save())return;
        if(illustrated){window.LifeRPGJournalArtSpread?.destroy?.();illustrated=false;renderDay();}
        else if(window.LifeRPGJournalArtSpread?.init){illustrated=true;window.LifeRPGJournalArtSpread.init(bookView);renderDay();}
        button.textContent=illustrated?"Paper notebook":"Illustrated layout";
      }
      else if(action==="week-reflection")editWeeklyInline();
      else if(action==="week-page-prev"||action==="week-page-next"){if(leaveWeeklyDraft()){weeklyIndex+=(action==="week-page-next"?1:-1)*weeklyStep();drawWeekly();}}
      else if(action==="month-reflection")editPeriodReflection("monthly");
      else if(action==="wellbeing-trends"){if(openMonth(activeDay))window.LifeRPGBulletJournalMonthly?.openTrends?.();}
      else if(action==="classic-review")openClassicReview();
      else if(action==="week-prev")changeWeek(weekDate(activeWeek,-7));
      else if(action==="week-next")changeWeek(weekDate(activeWeek,7));
      else if(action==="week-today")changeWeek(monday(today()));
      else if(action==="month-prev")changeMonth(shiftMonth(activeMonth,-1));
      else if(action==="month-next")changeMonth(shiftMonth(activeMonth,1));
      else if(action==="month-today")changeMonth(monthStart(today()));
      else if(action==="save") {if(save(true)){finishEdit();}}
      else if(action==="prev")changeDate(shifted(activeDay,-1));
      else if(action==="next")changeDate(shifted(activeDay,1));
      else if(action==="today")changeDate(today());
      else if(action==="mood"){
        const selected=activeDay;
        if(save()){journal.openDayEditor?.(selected);document.querySelector("#journalDayDialog")?.addEventListener("close",()=>renderDay(),{once:true});}
      }
      else if(action==="reflect"){
        const selected=activeDay;
        if(save()){journal.openDayEditor?.(selected);document.querySelector("#journalDayDialog")?.addEventListener("close",()=>renderDay(),{once:true});}
      }
    });
    bookView.querySelector("#bjBookWeekArchive").addEventListener("change",e=>{if(!changeWeek(e.target.value))e.target.value=activeWeek;});
    bookView.querySelector("#bjBookMonthArchive").addEventListener("change",e=>{if(!changeMonth(e.target.value+"-01"))e.target.value=activeMonth.slice(0,7);});
    bookView.querySelector("#bjBookDate").addEventListener("change",e=>changeDate(e.target.value));
    bookView.addEventListener("input",event=>{
      const extraArea=event.target.closest?.("[data-bj-extra]");
      if(extraArea){queueExtra(extraArea.dataset.bjExtra,activeDay,extraArea.value);return;}
      const area=event.target.closest?.("[data-bj-prompt]");
      if(!area)return;
      const field=area.dataset.bjPrompt,day=activeDay;
      const prior=pendingPrompts.get(field);
      if(prior?.timer)clearTimeout(prior.timer);
      const status=bookView.querySelector('[data-bj-prompt-status="'+field+'"]');
      if(status)status.textContent="Writing…";
      updatePromptPreview(field,area.value,day);
      const timer=illustrated?setTimeout(()=>savePrompt(field),850):null;
      pendingPrompts.set(field,{day,value:area.value,timer});
    });
    bookView.addEventListener("focusout",event=>{
      const area=event.target.closest?.("[data-bj-prompt]");
      if(area&&illustrated)savePrompt(area.dataset.bjPrompt);
      const extraArea=event.target.closest?.("[data-bj-extra]");
      if(extraArea&&illustrated)saveExtra(extraArea.dataset.bjExtra);
    });
    bookView.querySelector("#bjBookText").addEventListener("input",()=>{
      dirty=true;noteStatus("Unsaved changes");
      clearTimeout(saveTimer);if(illustrated)saveTimer=setTimeout(()=>save(),800);
    });
    main.appendChild(bookView);
    window.LifeRPGThreeYearJournal?.bind?.();
    window.LifeRPGFeelGood?.bind?.();
    window.LifeRPGGrowthChallenge?.bind?.();
    // The historical illustrated layout remains opt-in.
    return bookView;
  }
  function extraValues(day) {
    const data=entryFor(day).dailySpreadV1;
    return data&&typeof data==="object"&&!Array.isArray(data)?data:{};
  }
  function renderExtras(day) {
    const values=extraValues(day);
    for(const field of EXTRA_FIELDS){
      const input=get("bjExtra-"+field);
      if(input)input.value=typeof values[field]==="string"?values[field]:"";
      const status=bookView?.querySelector('[data-bj-extra-status="'+field+'"]');
      if(status)status.textContent=(String(values[field]||"").trim().length)+" characters · personal note";
    }
  }
  function queueExtra(field,day,value) {
    if(!EXTRA_FIELDS.includes(field))return;
    const old=pendingExtras.get(field);
    if(old?.timer)clearTimeout(old.timer);
    const status=bookView?.querySelector('[data-bj-extra-status="'+field+'"]');
    if(status)status.textContent=value.trim().length+" characters · writing…";
    pendingExtras.set(field,{day,value,timer:illustrated?setTimeout(()=>saveExtra(field),900):null});
  }
  function saveExtra(field) {
    const pending=pendingExtras.get(field);
    if(!pending)return true;
    if(editRoot!==app.getState())return false;
    clearTimeout(pending.timer);
    const state=app.getState();
    const journalData=state.journal;
    if(!journalData?.entries)return false;
    const prior=journalData.entries[pending.day];
    const hadEntry=Boolean(prior);
    const entry=prior||{date:pending.day,createdAt:Date.now()};
    const oldValue=entry.dailySpreadV1?{...entry.dailySpreadV1}:null;
    const oldUpdatedAt=entry.updatedAt;
    const data=entry.dailySpreadV1||{};
    if(data[field]===pending.value){pendingExtras.delete(field);return true;}
    journalData.entries[pending.day]=entry;
    entry.dailySpreadV1={...data,[field]:pending.value};
    entry.updatedAt=Date.now();
    const status=bookView?.querySelector('[data-bj-extra-status="'+field+'"]');
    if(app.saveState({source:"journal-book-extra-"+field,suppressUiRefresh:true})===false){
      if(hadEntry){if(oldValue)entry.dailySpreadV1=oldValue;else delete entry.dailySpreadV1;entry.updatedAt=oldUpdatedAt;}
      else delete journalData.entries[pending.day];
      if(status)status.textContent="Save failed — your text is still here";
      pending.timer=null;
      return false;
    }
    pendingExtras.delete(field);
    if(status)status.textContent=pending.value.trim().length+" characters · saved ✓";
    return true;
  }
  function savePendingExtras() {
    let okay=true;
    for(const field of [...pendingExtras.keys()])if(!saveExtra(field))okay=false;
    return okay;
  }
  function previewMarkup(field,day,text){
    const p=journal.getReflectionRewardPreview?.(day,field,text);
    if(!p)return "";
    const next=p.historical?"Past-day writing · no backdated bonuses":
      p.remaining+" characters until next bonus · +"+p.nextReward.xp+" XP / "+p.nextReward.coins+" coins";
    return '<div class="bj-reward-preview" data-bj-preview="'+field+'">'+
      '<span><strong>'+p.chars+' characters</strong> · '+p.paid+' bonuses recorded</span>'+
      '<div class="bj-reward-meter" aria-hidden="true"><i style="width:'+p.progress+'%"></i></div>'+
      '<span>'+htmlEscape(next)+'</span></div>';
  }
  function updatePromptPreview(field,text,day){
    const status=bookView?.querySelector('[data-bj-preview="'+field+'"]');
    if(!status)return;
    const replacement=document.createElement("div");
    replacement.innerHTML=previewMarkup(field,day,text);
    const child=replacement.firstElementChild;
    if(child)status.replaceWith(child);
  }
  function renderPrompts(key) {
    const mount=get("bjBookPrompts");
    if(!mount)return;
    const entry=entryFor(key);
    mount.innerHTML=PROMPTS.map(([field,icon,label,hint])=>{
      const prompt=journal.reflectionPromptFor?.(field,key)||label;
      const value=typeof entry[field]==="string"?entry[field]:"";
      const locked=journal.isReflectionUnlocked?.(field)===false;
      // Older answers must remain readable even when an entitlement is missing.
      // Do not offer an editor which would then silently refuse to save.
      if(locked&&!value.trim())return "";
      const content=locked
        ? '<div class="bj-book-answer"><p>'+htmlEscape(value)+'</p></div><small>Saved previously · read only</small>'
        : '<textarea id="bjBookPrompt-'+field+'" data-bj-prompt="'+field+'" rows="3" maxlength="'+(field==="yearQuestion"?Math.max(12000,value.length):Math.max(2400,value.length))+'" spellcheck="true" placeholder="'+htmlEscape(hint)+'">'+htmlEscape(value)+'</textarea>'+
          '<small data-bj-prompt-status="'+field+'" aria-live="polite">'+(value?'Saved':'Optional · no pressure')+'</small>'+previewMarkup(field,key,value);
      return '<section class="bj-book-prompt-card" data-bj-field="'+field+'">'+
        '<label'+(locked?'':' for="bjBookPrompt-'+field+'"')+'><span aria-hidden="true">'+icon+'</span>'+
        '<span>'+htmlEscape(prompt)+'</span></label>'+content+'</section>';
    }).join("");
  }
  function savePrompt(field) {
    const pending=pendingPrompts.get(field);
    if(!pending)return true;
    if(editRoot!==app.getState())return false;
    if(pending.timer)clearTimeout(pending.timer);
    const result=journal.saveReflectionInBook?.(pending.day,field,pending.value);
    const status=bookView?.querySelector('[data-bj-prompt-status="'+field+'"]');
    if(result?.ok){
      pendingPrompts.delete(field);
      if(status){
        const rewards=result.rewards||{};
        const parts=[rewards.xp?("+"+rewards.xp+" XP"):"",rewards.coins?("+"+rewards.coins+" coins"):""].filter(Boolean);
        status.textContent=parts.length?"Saved ✓ · "+parts.join(" · "):"Saved ✓";
      }
      updatePromptPreview(field,pending.value,pending.day);
      return true;
    }
    pending.timer=null;
    if(status)status.textContent="Not saved — please retry";
    return false;
  }
  function savePendingPrompts(){
    let okay=true;
    for(const field of [...pendingPrompts.keys()])if(!savePrompt(field))okay=false;
    return okay;
  }
  function save(showToast=false) {
    clearTimeout(saveTimer);
    if((dirty||pendingPrompts.size||pendingExtras.size)&&editRoot!==app.getState()){
      noteStatus("Account changed — copy your draft before leaving.");return false;
    }
    saveFailed=true;
    if(!savePendingPrompts()||!savePendingExtras())return false;
    if(!dirty){saveFailed=false;return true;}
    const value=get("bjBookText")?.value;
    if(value===undefined)return false;
    if(value===savedNote){dirty=false;saveFailed=false;noteStatus("Saved");return true;}
    const root=app.getState();
    root.journal ||= {schemaVersion:2,entries:{},migrations:{}};
    root.journal.entries ||= {};
    const entry=root.journal.entries[activeDay] ||= {date:activeDay,createdAt:Date.now()};
    entry.bookNote=value;
    entry.updatedAt=Date.now();
    if(app.saveState({source:"bullet-journal-book-note",suppressUiRefresh:true})===false){
      noteStatus("Could not save. Please check your save status.");return false;
    }
    savedNote=value;dirty=false;saveFailed=false;noteStatus("Saved ✓");
    if(showToast)app.showToast?.("📖 Page saved");
    return true;
  }
  function beginEdit(){
    if(editing)return;
    editing=true;editRoot=app.getState();saveFailed=false;renderDay();
  }
  function finishEdit(){
    if(illustrated){window.LifeRPGJournalArtSpread?.destroy?.();illustrated=false;}
    const layout=bookView.querySelector('[data-bj-action="layout"]');if(layout)layout.textContent="Illustrated layout";
    editing=false;saveFailed=false;renderDay();
  }
  function cancelEdit(){
    if(saveFailed){noteStatus("Retry the failed save before discarding.");return;}
    clearTimeout(saveTimer);
    for(const pending of [...pendingPrompts.values(),...pendingExtras.values()])clearTimeout(pending.timer);
    pendingPrompts.clear();pendingExtras.clear();dirty=false;
    if(illustrated){window.LifeRPGJournalArtSpread?.destroy?.();illustrated=false;}
    finishEdit();
  }
  function leaveEdit(){
    if(!leaveWeeklyDraft())return false;
    if(!editing)return save();
    if((dirty||pendingPrompts.size||pendingExtras.size)&&!window.confirm("Save your journal changes before leaving? Cancel to keep editing."))return false;
    if(!save())return false;
    if(illustrated){window.LifeRPGJournalArtSpread?.destroy?.();illustrated=false;}
    editing=false;const layout=bookView.querySelector('[data-bj-action="layout"]');if(layout)layout.textContent="Illustrated layout";return true;
  }
  const personalPage=(html,n)=>'<section class="bj-reading-page"><div class="bj-reading-paper-content">'+html+'</div><span class="bj-reading-number">'+n+'</span></section>';
  const readStep=()=>get("bjPersonalReader")?.classList.contains("bj-single-page")?1:2;
  function drawPersonalSpread(){
    const book=get("bjPersonalReader")?.querySelector(".bj-reading-book");
    if(!book||!readPages.length)return;
    const step=readStep(),max=Math.floor((readPages.length-1)/step)*step;
    readPage=Math.max(0,Math.min(max,Math.floor(readPage/step)*step));
    const i=readPage;
    book.innerHTML=personalPage(readPages[i],i+1)+(step===2?(readPages[i+1]!==undefined?personalPage(readPages[i+1],i+2):personalPage("","")):"");
    [...book.children].forEach((page,offset)=>{if(i+offset<2)window.LifeRPGJournalAtelier?.decorateReadPage?.(page,activeDay,i+offset===0?"left":"right");});
    get("bjPersonalPageNumber").textContent=step===1?"Page "+(i+1)+" of "+readPages.length:"Pages "+(i+1)+"–"+Math.min(i+2,readPages.length)+" / "+readPages.length;
    bookView.querySelector('[data-bj-action="read-prev"]').disabled=i===0;
    bookView.querySelector('[data-bj-action="read-next"]').disabled=i===max;
  }
  function layoutPersonal(){
    if(editing||chapter!=="daily"||!activeDay||!bookView?.classList.contains("active"))return;
    const reader=get("bjPersonalReader"),book=reader.querySelector(".bj-reading-book");
    reader.classList.toggle("bj-single-page",reader.clientWidth<720);
    // Fit the real spread to the space left by navigation, not a fixed
    // percentage of the viewport. Existing pagination measures this paper.
    const top=reader.getBoundingClientRect().top+window.scrollY;
    reader.style.setProperty("--bj-ny1-page-height",Math.max(350,Math.min(780,window.innerHeight-top-62))+"px");
    book.innerHTML=personalPage("",1)+(readStep()===2?personalPage("",2):"");
    const probe=book.querySelector(".bj-reading-paper-content");
    if(!probe.clientHeight)return;
    const fits=html=>{probe.innerHTML=html;return probe.scrollHeight<=probe.clientHeight+1;};
    const heading=(title,continued)=>'<header class="bj-j1-heading'+(continued?"":" bj-j1-first")+'"><div class="bj-day-kicker">'+htmlEscape(continued?"Continued":title==="My day"?dayDate(activeDay).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"}):"Personal reflection")+'</div><h2>'+htmlEscape(title)+'</h2></header>';
    // Find the longest fitting prefix without cutting surrogate pairs or losing spaces.
    const fittingPrefix=(chars,render)=>{
      let lo=1,hi=chars.length,best=0;
      while(lo<=hi){const mid=(lo+hi)>>1;if(fits(render(chars.slice(0,mid).join("")))){best=mid;lo=mid+1;}else hi=mid-1;}
      if(!best)return 0;
      if(best===chars.length)return best;
      let boundary=best;
      while(boundary>Math.max(1,best-60)&&!/\s/u.test(chars[boundary-1]))boundary--;
      return boundary>Math.max(1,best-60)?boundary:best;
    };
    const writing=window.LifeRPGPersonalWriting,markdown=window.LifeRPGJournalMarkdown;
    const compactFields=new Set(["gratitude","smallWin","glimmers","selfCare","selfCompassion","energySources","energyDrains","hardThing","lookingForward","lettingGo"]);
    const fieldTone={gratitude:"rose",glimmers:"cream",smallWin:"sage",selfCare:"sage",selfCompassion:"rose",energySources:"sage",energyDrains:"cream",hardThing:"cream",lookingForward:"cream",lettingGo:"sage",protectingMyPeace:"rose",lifeBeyondWork:"sage",moodReflection:"cream"};
    const card=row=>{
      const tone=fieldTone[row.field]||"plain",cls="bj-ny4-note bj-tone-"+tone;
      return '<section class="'+cls+'" data-reflection-field="'+htmlEscape(row.field)+'"><h3>'+htmlEscape(row.label)+'</h3>'+markdown.render(row.text)+'</section>';
    };
    const ratingCard=row=>'<section class="bj-ny4-rating-card" aria-label="Evening check-out"><h3>Evening check-out <button type="button" class="bj-ny4-trend-link" data-bj-action="wellbeing-trends">Trends ↗</button></h3><div class="bj-ny4-rating-grid">'+Object.entries(writing?.EVENING||{}).filter(([id])=>Number.isInteger(row.ratings?.[id])&&row.ratings[id]>=1&&row.ratings[id]<=5).map(([id,meta])=>{
      const n=row.ratings[id];
      return '<div class="bj-ny4-rating" data-evening-metric="'+id+'"><div><strong>'+htmlEscape(meta[0])+'</strong><span>'+n+'/5</span></div><div class="bj-ny4-scale" role="img" aria-label="'+htmlEscape(meta[0]+": "+n+" of 5; "+meta[2]+" to "+meta[3])+'">'+Array.from({length:5},(_,i)=>'<i'+(i<n?' class="filled"':'')+'></i>').join("")+'</div></div>';
    }).join("")+'</div></section>';
    const paginate=(title,rows)=>{
      const pages=[],page={head:heading(title,false),html:heading(title,false)};
      const flush=()=>{pages.push(page.html);page.head=heading(title,true);page.html=page.head;};
      for(let index=0;index<rows.length;index++){
        const row=rows[index];
        // Small notes occupy a measured, two-column paper block. Long writing
        // falls back to the existing lossless Markdown pagination.
        if(row.ratings){
          const block=ratingCard(row);
          if(!fits(page.html+block)&&page.html!==page.head)flush();
          if(fits(page.html+block)){page.html+=block;continue;}
        }
        if(row.field&&row.field!=="evening"&&row.label&&row.text.length<=480){
          const second=rows[index+1],pair=compactFields.has(row.field)&&second?.field&&compactFields.has(second.field)&&second.text.length<=480;
          const one=card(row),both=pair?'<div class="bj-ny4-note-pair">'+one+card(second)+'</div>':one;
          if(fits(page.html+both)){page.html+=both;if(pair)index++;continue;}
          if(pair&&fits(page.html+one)){page.html+=one;continue;}
          // If it fits a fresh page, keep its card intact. Oversized content
          // remains a regular flowing reflection with no truncation.
          if(page.html!==page.head&&fits(heading(title,true)+both)){flush();page.html+=both;if(pair)index++;continue;}
        }
        const cls=row.id?"bj-j1-size-"+(design()?.size(activeDay,"right",row.id)||"normal"):"";
        const label=row.label?'<h3 class="'+cls+'">'+htmlEscape(row.label)+'</h3>':"";
        window.LifeRPGJournalMarkdown.append(row.text,label,cls,page,fits,flush,()=>"",true);
      }
      if(page.html!==page.head||!pages.length)pages.push(page.html);
      return pages;
    };
    const paginateOverview=groups=>{
      if(!groups.length)return paginate("My day",[{text:"No recorded data for the selected modules."}]);
      const pages=[];let head=heading("My day",false),html=head;
      const flush=()=>{pages.push(html);head=heading("My day",true);html=head;};
      for(const group of groups){
        let items=[],continued=false;
        for(const item of group.visualItems){
          if(fits(html+moduleCard(group,[...items,item],continued))){items.push(item);continue;}
          if(items.length){html+=moduleCard(group,items,continued);items=[];continued=true;}
          if(html!==head)flush();
          if(fits(html+moduleCard(group,[item],continued))){items.push(item);continue;}
          // Unusually large imported labels/records use the same accessible, wrapping paper.
          const text=[item.label,item.title,item.detail].filter(present).join("\n");
          let chars=Array.from(text);
          while(chars.length){
            const card=value=>moduleCard(group,[{title:value}],continued);
            const best=fittingPrefix(chars,value=>html+card(value))||Math.min(chars.length,1);
            html+=card(chars.slice(0,best).join(""));chars=chars.slice(best);continued=true;
            if(chars.length)flush();
          }
          if(html!==head)flush();
        }
        if(items.length)html+=moduleCard(group,items,continued);
      }
      if(html!==head||!pages.length)pages.push(html);
      return pages;
    };
    const entry=entryFor(activeDay), extras=extraValues(activeDay);
    const overview=paginateOverview(paperGroups(activeDay));
    const nativeLabels={gratitude:"Gratitude",smallWin:"Tiny wins & things I’m proud of",hardThing:"Something that felt difficult"};
    const hasEvening=Boolean(entry.personalJournalV1?.evening||Object.keys(entry.personalJournalV1?.sections||{}).length);
    const rows=[{id:"reflection",...(hasEvening?{field:"onMyMind",label:"Notes & thoughts"}:{}),text:noteFor(activeDay)},...PROMPTS.map(([field,,label])=>({id:"prompts",field:nativeLabels[field]?field:undefined,label:field==="yearQuestion"?(journal.reflectionPromptFor?.(field,activeDay)||entry.yearQuestionPrompt||label):(nativeLabels[field]||label),text:entry[field]})),{id:"thought",label:"Thought Untangler",text:entry.thoughtUntangler},...EXTRA_FIELDS.map((field,i)=>({id:"extras",field:field==="happyMomentsText"?"glimmers":undefined,label:["Focus for today","Today I will…","Little glimmers · happy moments"][i],text:extras[field]})),...(writing?.readingRows(entry)||[]).map(row=>({...row,id:"writing"}))].filter(row=>String(row.text||"").trim());
    let ordered=design()?.ordered(activeDay,"right",rows)||rows;
    const layout=design()?.get?.(activeDay)?.layout?.right;
    const defaultLayout=!layout||layout.every((r,i)=>r.id===["reflection","prompts","thought","extras","writing"][i]&&r.size==="normal");
    if(defaultLayout&&hasEvening){
      const order=["evening","gratitude","glimmers","smallWin","selfCare","selfCompassion","moodReflection","energySources","energyDrains","hardThing","lifeBeyondWork","protectingMyPeace","lettingGo","lookingForward","onMyMind"];
      const priority=row=>order.includes(row.field)?order.indexOf(row.field):order.length;
      ordered=ordered.slice().sort((a,b)=>priority(a)-priority(b));
    }
    const reflection=paginate("My reflection",ordered);
    if(!ordered.length)reflection[0]+='<div class="bj-ny4-empty">'+(design()?.get?.(activeDay)?.theme?.illustrations===false?'':'<img src="assets/journal/illustrations/moon-window-v2.webp" alt="">')+'<span>Space for your evening reflection.</span></div>';
    readPages=[overview[0],reflection[0],...overview.slice(1),...reflection.slice(1)];
    drawPersonalSpread();
  }
  function scheduleReadLayout(){cancelAnimationFrame(readFrame);readFrame=requestAnimationFrame(layoutPersonal);}
  function renderDay(){
    const view=ensureView();
    if(!view||!activeDay)return;
    view.querySelector("#bjBookDate").value=activeDay;
    const daily=get("bjBookDailySpread");daily.classList.toggle("bj-personal-editing",editing);
    daily.classList.toggle("bj-personal-reading",!editing);
    const recorded=daily.querySelector(".bj-book-recorded-details");
    recorded.open=!illustrated;
    recorded.querySelector("summary").textContent=illustrated?"✦ Recorded moments":"My day";
    const archive=get("bjPersonalArchive");archive.innerHTML='<option value="">Choose a day</option>'+Object.keys(app.getState().journal?.entries||{}).filter(key=>dayDate(key)).sort().reverse().map(key=>'<option value="'+key+'" '+(key===activeDay?"selected":"")+'>'+key+'</option>').join("");
    if(!editing){scheduleReadLayout();}
    view.querySelector("#bjBookDate").max=today();
    view.querySelector('[data-bj-action="next"]').disabled=activeDay===today();
    const day=dayDate(activeDay);
    view.querySelector("#bjBookDayTitle").textContent=day.toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"});
    view.querySelector("#bjBookDayTitle").setAttribute("aria-label","Daily journal · "+day.toLocaleDateString(undefined,{dateStyle:"full"}));
    const mood=entryFor(activeDay).mood;
    view.querySelector("#bjBookMoodText").textContent=mood ? "Today feels: "+mood+" ♡" : "However today feels, it belongs here. ♡";
    view.querySelector("#bjBookText").value=noteFor(activeDay);
    savedNote=noteFor(activeDay);dirty=false;
    noteStatus(savedNote?"Saved":"");
    renderPrompts(activeDay);
    renderExtras(activeDay);
    if(illustrated)window.LifeRPGJournalArtSpread?.render?.(activeDay,view);
    design()?.apply(activeDay,daily);
    updateOverview();
    window.LifeRPGBulletJournalDailyTracker?.render?.(activeDay);
    window.LifeRPGJournalAtelier?.render?.(activeDay);
    // Weekly collection renders only on its own spread, never inside a daily page.
  }
  // JB1: a measured reader, independent of the selected calendar week. Only the
  // currently visible paper is mounted; navigation itself never writes state.
  let weeklyPages=[],weeklyIndex=0,weeklyKey="",weeklyFrame=0,weeklyDraft=null;
  const weeklyStep=()=>get("bjWeeklyReader")?.classList.contains("bj-jb-single")?1:2;
  const weekPaper=(html,n)=>'<section class="bj-jb-paper"><div class="bj-jb-content">'+html+'</div><span class="bj-jb-page-num">'+(n||"")+'</span></section>';
  const weekHeading=(title,extra="")=>'<header class="bj-jb-heading"><h2>'+htmlEscape(title)+'</h2>'+extra+'</header>';
  const weekEditButton='<button type="button" class="bj-jb-edit" data-bj-action="week-reflection" aria-label="Edit weekly reflection">✎ Edit</button>';
  function weekDayMarkup(){
    return '<div class="bj-book-week-days" id="bjBookWeekDays" aria-label="Daily pages in this week">'+Array.from({length:7},(_,i)=>{
      const day=weekDate(activeWeek,i),date=dayDate(day),future=day>today();
      return '<button type="button" data-bj-week-day="'+day+'" '+(future?"disabled":"")+' class="bj-book-week-day" aria-label="Open '+htmlEscape(date.toLocaleDateString(undefined,{dateStyle:"full"}))+'"><span>'+htmlEscape(date.toLocaleDateString(undefined,{weekday:"short"}))+'</span><strong>'+date.getDate()+'</strong></button>';
    }).join("")+'</div>';
  }
  function drawWeekly(){
    if(weeklyDraft||!weeklyPages.length)return;
    const book=get("bjWeeklyReader")?.querySelector(".bj-jb-book");if(!book)return;
    const step=weeklyStep(),max=Math.floor((weeklyPages.length-1)/step)*step;
    weeklyIndex=Math.max(0,Math.min(max,Math.floor(weeklyIndex/step)*step));
    const i=weeklyIndex;
    book.classList.remove("bj-jb-editing");
    book.innerHTML=weekPaper(weeklyPages[i],i+1)+(step===2?weekPaper(weeklyPages[i+1]||"",weeklyPages[i+1]!==undefined?i+2:""):"");
    get("bjWeekPageNumber").textContent=step===1?"Page "+(i+1)+" / "+weeklyPages.length:"Pages "+(i+1)+"–"+Math.min(i+2,weeklyPages.length)+" / "+weeklyPages.length;
    bookView.querySelector('[data-bj-action="week-page-prev"]').disabled=i===0;
    bookView.querySelector('[data-bj-action="week-page-next"]').disabled=i===max;
  }
  function weeklyNotes(root,dates){
    const rows=[];
    for(const [label,field] of [["Little glimmers","glimmers"],["Quiet victories","smallWin"],["Gratitude","gratitude"]]){
      for(const date of dates.filter(d=>d<=today())){
        const e=root.journal?.entries?.[date]||{};
        const value=field==="glimmers"?(e.dailySpreadV1?.happyMomentsText??e.personalJournalV1?.sections?.glimmers):(e[field]??e.personalJournalV1?.sections?.[field]);
        for(const text of (Array.isArray(value)?value:[value]))if(typeof text==="string"&&text.trim())rows.push({label,date,text});
      }
    }
    return rows;
  }
  function weekChart(title,values,dates,min,max,unit=""){
    if(!values.some(v=>v!==null))return "";
    const x=i=>18+i*39,y=v=>8+(max-v)*58/(max-min||1);
    let runs=[],run=[];
    const dots=values.map((v,i)=>{
      if(v===null){if(run.length)runs.push(run);run=[];return "";}
      run.push(x(i)+","+y(v));return '<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3" fill="#946d84"><title>'+htmlEscape(dates[i]+": "+Number(v.toFixed(2))+unit)+'</title></circle>';
    }).join("");
    if(run.length)runs.push(run);
    const desc=values.map((v,i)=>dates[i].slice(5)+": "+(v===null?"—":Number(v.toFixed(2))+unit)).join(", ");
    return '<section class="bj-jb-chart"><h3>'+htmlEscape(title)+'</h3><svg viewBox="0 0 270 87" role="img" aria-label="'+htmlEscape(title+": "+desc)+'">'+
      [min,(min+max)/2,max].map(v=>'<line x1="18" x2="252" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#e1d3d0"/><text x="0" y="'+(y(v)+3)+'" font-size="8" fill="#806b70">'+Number(v.toFixed(1))+'</text>').join("")+
      runs.filter(r=>r.length>1).map(r=>'<polyline points="'+r.join(" ")+'" fill="none" stroke="#946d84" stroke-width="2"/>').join("")+dots+
      dates.map((d,i)=>'<text x="'+x(i)+'" y="82" text-anchor="middle" font-size="9" fill="#806b70">'+dayDate(d).getDate()+'</text>').join("")+'</svg></section>';
  }
  function weeklyCharts(root,dates){
    const charts=[];
    if(periodModuleEnabled("weekly","checkin")){
      const trends=window.LifeRPGBulletJournalMonthly?.trendData?.(root,dates)||[];
      for(const row of trends){
        if(!row.points.some(p=>p.value!==null)&&row.id==="mood"){
          charts.push(weekChart("Morning mood",row.points.map(p=>p.morning.value),dates,1,5));
        }else charts.push(weekChart("Evening "+row.label.toLowerCase(),row.points.map(p=>p.value),dates,1,5));
      }
    }
    if(periodModuleEnabled("weekly","checkin")){
      const category=(field,scale)=>dates.map(d=>{
        if(d>today())return null;
        const v=root.journal?.entries?.[d]?.[field]??root.dailyPlanner?.days?.[d]?.checkIn?.[field];
        const i=scale.indexOf(v);return i<0?null:i+1;
      });
      if(!charts.some(h=>h.includes("Evening energy")))charts.push(weekChart("Morning energy · Fumes → Lots",category("energy",["fumes","low","okay","lots"]),dates,1,4));
      charts.push(weekChart("Sleep quality · Bad → Great",category("sleep",["bad","meh","fine","great"]),dates,1,4));
    }
    const hours=dates.map(d=>{
      if(d>today())return null;
      if(periodModuleEnabled("weekly","health")){
        const min=window.LifeRPGHealthJournalDays?.get(d)?.sleepMinutes;
        if(Number.isFinite(min)&&min>=0)return min/60;
      }
      if(!periodModuleEnabled("weekly","checkin"))return null;
      const v=root.journal?.entries?.[d]?.sleepHours??root.dailyPlanner?.days?.[d]?.checkIn?.sleepHours;
      return v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
    });
    charts.push(weekChart("Sleep · hours",hours,dates,0,Math.max(10,...hours.filter(v=>v!==null)), " h"));
    return charts.filter(Boolean);
  }
  function layoutWeekly(){
    if(chapter!=="weekly"||!activeWeek||weeklyDraft||!bookView?.classList.contains("active"))return;
    const reader=get("bjWeeklyReader"),book=reader?.querySelector(".bj-jb-book");
    if(!book||reader.clientWidth===0)return;
    reader.classList.toggle("bj-jb-single",reader.clientWidth<720);
    const top=reader.getBoundingClientRect().top;
    reader.style.setProperty("--jb-paper-height",Math.max(470,Math.min(800,window.innerHeight-Math.max(0,top)-68))+"px");
    // A real paper-sized probe, at the same width and typography as the pages.
    book.classList.remove("bj-jb-editing");
    book.innerHTML=weekPaper("",1)+(weeklyStep()===2?weekPaper("",2):"");
    const probe=book.querySelector(".bj-jb-content");
    if(!probe?.clientHeight)return;
    const fits=html=>{probe.innerHTML=html;return probe.scrollHeight<=probe.clientHeight+1&&probe.scrollWidth<=probe.clientWidth+1;};
    const root=app.getState(),data=projectPeriod("weekly",activeWeek),dates=data.timeline.map(x=>x.date);
    const tracker=window.LifeRPGBulletJournalHabitTracker?.weeklyParts?.(activeWeek);
    const habitPages=[];
    const header=weekHeading(weekTitle(activeWeek))+weekDayMarkup()+ '<h3>Habit tracker</h3>';
    if(tracker?.rows.length){
      const habitHTML=(head,rows)=>head+'<div'+(head===header?' id="bjBookHabitTracker"':"")+' class="bj-jb-habits">'+tracker.brush+'<div class="bj-habit-paper">'+tracker.head+'<div class="bj-habit-grid" role="grid" aria-label="Habit check-ins by weekday">'+rows.join("")+'</div></div></div>';
      let head=header,rows=[];
      for(const row of tracker.rows){
        if(!fits(habitHTML(head,[...rows,row]))){
          if(rows.length||head===header){habitPages.push(habitHTML(head,rows));head=weekHeading("Habit tracker · continued");rows=[];}
        }
        rows.push(row);
      }
      habitPages.push(habitHTML(head,rows));
    }else habitPages.push(header+'<p id="bjBookHabitTracker" class="bj-jb-quiet">'+(tracker?"No habits for this week.":"Habits are still loading.")+'</p>');
    if(tracker){setPeriodMarkup(get("bjWeekHabitOptions"),tracker.options,activeWeek);setPeriodMarkup(get("bjWeekPreview"),tracker.preview,activeWeek);}
    const reflectionPages=[],markdown=window.LifeRPGJournalMarkdown;
    const reflHead=weekHeading("My reflection",weekEditButton);
    const page={head:reflHead,html:reflHead};
    const flush=()=>{reflectionPages.push(page.html);page.head=weekHeading("My reflection · continued",weekEditButton);page.html=page.head;};
    const note=periodText(root,"weekly",activeWeek);
    if(note.trim())markdown.append(note,"","",page,fits,flush,()=>"",true);
    else page.html+='<p class="bj-jb-quiet">What would you like to remember?</p>';
    let lastLabel="";
    for(const row of weeklyNotes(root,dates)){
      const label=(row.label!==lastLabel?'<h3>'+htmlEscape(row.label)+'</h3>':"")+'<small class="bj-jb-date">'+htmlEscape(dayDate(row.date).toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"}))+'</small>';
      markdown.append(row.text,label,"",page,fits,flush,()=>'<small class="bj-jb-date">'+htmlEscape(row.label+" · "+row.date+" · continued")+'</small>',true);
      lastLabel=row.label;
    }
    if(page.html!==page.head||!reflectionPages.length)reflectionPages.push(page.html);
    const extra=[];
    const charts=weeklyCharts(root,dates);
    let head=weekHeading("Wellbeing"),html=head;
    for(const chart of charts){
      if(html!==head&&!fits(html+chart)){extra.push(html);head=weekHeading("Wellbeing · continued");html=head;}
      html+=chart;
    }
    if(html!==head)extra.push(html);
    if(data.reading?.rows.length){
      const heading=weekHeading("Between the pages",'<span class="bj-jb-reading-total">'+data.reading.pages.toLocaleString()+' pages logged</span>');
      const p={head:heading,html:heading};
      const next=()=>{extra.push(p.html);p.head=weekHeading("Reading · continued");p.html=p.head;};
      for(const row of data.reading.rows)markdown.append(row.title+(row.pages?" · "+row.pages.toLocaleString()+" pages":""),"","bj-jb-reading-row",p,fits,next,()=>"",true);
      if(p.html!==p.head)extra.push(p.html);
    }
    weeklyPages=[habitPages[0],reflectionPages[0],...habitPages.slice(1),...reflectionPages.slice(1),...extra];
    drawWeekly();
  }
  function scheduleWeekly(){cancelAnimationFrame(weeklyFrame);weeklyFrame=requestAnimationFrame(layoutWeekly);}
  function editWeeklyInline(){
    if(weeklyDraft||!weeklyPages.length)return;
    const root=app.getState(),key=activeWeek,uid=window.LifeRPGCloudStatus?.snapshot()?.uid||null;
    if(!key||!root.journal)return;
    weeklyDraft={root,key,uid,before:JSON.stringify(periodRecord(root,"weekly",key)),original:periodText(root,"weekly",key)};
    // Use the reflection's first page even when invoked from options or a continuation.
    const book=get("bjWeeklyReader").querySelector(".bj-jb-book");
    const step=weeklyStep();weeklyIndex=step===2?0:1;
    book.classList.add("bj-jb-editing");
    book.innerHTML=weekPaper(weekHeading("My reflection")+
      '<div class="bj-jb-inline"><label for="bjWeekDraft">Weekly reflection</label><textarea id="bjWeekDraft" maxlength="60000" placeholder="What would you like to remember?"></textarea><div><button type="button" id="bjWeekSave">Save &amp; read</button> <button type="button" id="bjWeekCancel">Cancel</button></div><p role="status" id="bjWeekDraftStatus"></p></div>',2);
    get("bjWeekPageNumber").textContent="Editing reflection";
    bookView.querySelector('[data-bj-action="week-page-prev"]').disabled=true;
    bookView.querySelector('[data-bj-action="week-page-next"]').disabled=true;
    get("bjWeekDraft").value=weeklyDraft.original;
    get("bjWeekSave").onclick=()=>saveWeeklyDraft();
    get("bjWeekCancel").onclick=()=>{weeklyDraft=null;layoutWeekly();};
    get("bjWeekDraft").focus();
  }
  function saveWeeklyDraft(){
    const d=weeklyDraft;if(!d)return true;
    const text=get("bjWeekDraft").value,status=get("bjWeekDraftStatus");
    if(app.getState()!==d.root||(window.LifeRPGCloudStatus?.snapshot()?.uid||null)!==d.uid){status.textContent="Account changed. Copy your draft before leaving.";return false;}
    if(JSON.stringify(periodRecord(d.root,"weekly",d.key))!==d.before){status.textContent="Reflection changed elsewhere. Copy your draft before leaving.";return false;}
    if(text.length>60000){status.textContent="Reflection is too long.";return false;}
    if(text!==d.original&&(text.trim()||d.original)){
      const old=d.root.journal.periodReflectionsV1;
      d.root.journal.periodReflectionsV1={...old,weekly:{...old?.weekly,[d.key]:{...periodRecord(d.root,"weekly",d.key),text,updatedAt:Date.now()}}};
      try{if(app.saveState({source:"journal-period-reflection",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("save failed");}
      catch{if(old===undefined)delete d.root.journal.periodReflectionsV1;else d.root.journal.periodReflectionsV1=old;status.textContent="Could not save. Your draft is still here.";return false;}
    }
    weeklyDraft=null;layoutWeekly();return true;
  }
  function leaveWeeklyDraft(){
    if(!weeklyDraft)return true;
    if(get("bjWeekDraft").value===weeklyDraft.original){weeklyDraft=null;drawWeekly();return true;}
    if(!window.confirm("Save your weekly reflection before leaving? Cancel to keep editing."))return false;
    return saveWeeklyDraft();
  }
  function renderWeek(){
    const view=ensureView();
    if(!view||!activeWeek)return;
    if(weeklyKey!==activeWeek){weeklyKey=activeWeek;weeklyIndex=0;}
    get("bjBookWeekTitle").textContent=weekTitle(activeWeek);
    view.querySelector('[data-bj-action="week-next"]').disabled=activeWeek>=monday(today());
    const archive=get("bjBookWeekArchive");archive.max=today();archive.value=activeWeek;
    renderPeriod("weekly");
    cancelAnimationFrame(weeklyFrame);if(bookView?.classList.contains("active"))layoutWeekly();else scheduleWeekly();
  }
  function renderMonth(){
    const view=ensureView();
    if(!view||!activeMonth)return;
    const first=dayDate(activeMonth);
    view.querySelector("#bjBookMonthTitle").textContent=first.toLocaleDateString(undefined,{month:"long",year:"numeric"});
    view.querySelector('[data-bj-action="month-next"]').disabled=activeMonth>=monthStart(today());
    const archive=get("bjBookMonthArchive");archive.max=today().slice(0,7);archive.value=activeMonth.slice(0,7);
    renderPeriod("monthly");
    window.LifeRPGBulletJournalMonthly?.render?.(activeMonth);
  }
  function renderCollections(){
    window.LifeRPGBulletJournalCollections?.render?.();
    window.LifeRPGCustomCollections?.render?.();
  }
  function openCollections(){
    ensureButton();
    if(!ensureView())return false;
    if(!activeDay){activeDay=today();activeWeek=monday(activeDay);activeMonth=monthStart(activeDay);renderDay();}
    if(!showChapter("collections"))return false;
    app.showView?.("bullet-journal");
    return true;
  }
  function showChapter(target){
    if(!["daily","weekly","monthly","collections","three-year","feel-good","growth-challenge"].includes(target)||(target==="three-year"&&!window.LifeRPGThreeYearJournal)||(target==="feel-good"&&!window.LifeRPGFeelGood)||(target==="growth-challenge"&&!window.LifeRPGGrowthChallenge))return false;
    if(!leaveEdit())return false;
    chapter=target;
    if(!activeWeek)activeWeek=monday(activeDay||today());
    if(!activeMonth)activeMonth=monthStart(activeDay||today());
    const view=ensureView();
    view.querySelector("#bjBookDailySpread").hidden=chapter!=="daily";
    view.querySelector("#bjBookWeeklySpread").hidden=chapter!=="weekly";
    view.querySelector("#bjBookMonthlySpread").hidden=chapter!=="monthly";
    view.querySelector("#bjBookCollectionsSpread").hidden=chapter!=="collections";
    const threeYear=get("bjBookThreeYearSpread");if(threeYear)threeYear.hidden=chapter!=="three-year";
    const feelGood=get("bjBookFeelGoodSpread");if(feelGood)feelGood.hidden=chapter!=="feel-good";
    const growth=get("bjBookGrowthChallengeSpread");if(growth)growth.hidden=chapter!=="growth-challenge";
    view.querySelectorAll("[data-bj-chapter]").forEach(button=>{
      if(button.dataset.bjChapter===chapter)button.setAttribute("aria-current","page");
      else button.removeAttribute("aria-current");
    });
    if(chapter==="daily")renderDay();
    if(chapter==="weekly")renderWeek();
    if(chapter==="monthly")renderMonth();
    if(chapter==="collections")renderCollections();
    if(chapter==="three-year")window.LifeRPGThreeYearJournal?.render?.(activeDay||today());
    if(chapter==="feel-good")window.LifeRPGFeelGood?.render?.();
    if(chapter==="growth-challenge")window.LifeRPGGrowthChallenge?.render?.();
    return true;
  }
  function changeWeek(target){
    const key=monday(target);
    if(!key||key>monday(today())||!leaveWeeklyDraft()||!save())return false;
    activeWeek=key;
    if(chapter!=="weekly")return showChapter("weekly");
    renderWeek();
    return true;
  }
  function changeMonth(target){
    const key=monthStart(target);
    if(!key||key>monthStart(today())||!leaveWeeklyDraft()||!save())return false;
    activeMonth=key;
    if(chapter!=="monthly")return showChapter("monthly");
    renderMonth();return true;
  }
  function openMonth(target=today()){
    ensureButton();
    if(!ensureView())return false;
    const selected=dayDate(target)&&target<=today()?target:today();
    if(!activeDay){activeDay=today();renderDay();}
    if(!changeMonth(selected))return false;
    app.showView?.("bullet-journal");return true;
  }
  function openWeekly(target=today()){
    ensureButton();
    if(!ensureView())return false;
    const selected=dayDate(target)&&target<=today()?target:today();
    if(!activeDay){activeDay=today();renderDay();}
    if(!changeWeek(selected))return false;
    app.showView?.("bullet-journal");
    return true;
  }
  function changeDate(target){
    if(!dayDate(target)||target>today()){noteStatus("Choose today or an earlier date");get("bjBookDate").value=activeDay;return false;}
    if(!leaveEdit()){get("bjBookDate").value=activeDay;return false;}
    readPage=0;activeDay=target;activeWeek=monday(target);activeMonth=monthStart(target);renderDay();return true;
  }
  function open(target=today()){
    ensureButton();
    const view=ensureView();
    if(!view)return false;
    if(!dayDate(target)||target>today())target=today();
    if(activeDay&&!leaveEdit())return false;
    readPage=0;
    activeDay=target;
    activeWeek=monday(target);
    activeMonth=monthStart(target);
    renderDay();
    if(!showChapter("daily"))return false;
    app.showView?.("bullet-journal");
    return true;
  }
  function openReflection(target=today(),field=null){
    if(!open(target))return false;
    beginEdit();
    if(illustrated&&window.LifeRPGJournalArtSpread?.focusField?.(field))return true;
    const area=field?get("bjBookPrompt-"+field):get("bjBookPrompt-gratitude");
    requestAnimationFrame(()=>{area?.scrollIntoView?.({behavior:"smooth",block:"center"});area?.focus?.({preventScroll:true});});
    return true;
  }
  function close(){
    if(!leaveEdit())return false;
    app.showView?.("journal");
    return true;
  }
  function initialize(){
    if(!document.getElementById("bj-reading-fonts")){const fonts=document.createElement("link");fonts.id="bj-reading-fonts";fonts.rel="stylesheet";fonts.href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Quicksand:wght@300;400;500;600;700&display=swap";document.head.append(fonts);}
    ensureButton();
    ensureView();
  }
  // Leaving the book by the sidebar also saves its draft.
  window.addEventListener("life-rpg:view-changed",e=>{
    if(e?.detail?.view!=="bullet-journal"&&weeklyDraft&&!leaveWeeklyDraft()){app.showView?.("bullet-journal");return;}
    if(e?.detail?.view!=="bullet-journal"&&(dirty||pendingPrompts.size||pendingExtras.size)){
      if(!save()){app.showView?.("bullet-journal");return;}
    }
    if(e?.detail?.view==="bullet-journal"&&activeDay&&!editing){
      if(chapter==="weekly")renderWeek();else if(chapter==="monthly")renderMonth();else if(chapter==="daily")renderDay();else if(chapter==="three-year")window.LifeRPGThreeYearJournal?.render?.();else if(chapter==="feel-good")window.LifeRPGFeelGood?.render?.();else if(chapter==="growth-challenge")window.LifeRPGGrowthChallenge?.render?.();
    }
    if(e?.detail?.view==="bullet-journal")scheduleReadLayout();
    if(e?.detail?.view==="bullet-journal"&&!activeDay){
      activeDay=today();activeWeek=monday(activeDay);activeMonth=monthStart(activeDay);renderDay();showChapter("daily");
    }
  });
  for(const event of ["life-rpg:state-persisted","life-rpg:render","life-rpg:health-journal-changed"])window.addEventListener(event,()=>{updateOverview();refreshPeriod();if(chapter==="three-year"&&bookView?.classList.contains("active"))window.LifeRPGThreeYearJournal?.render?.();if(chapter==="feel-good"&&bookView?.classList.contains("active"))window.LifeRPGFeelGood?.render?.();if(chapter==="growth-challenge"&&bookView?.classList.contains("active"))window.LifeRPGGrowthChallenge?.render?.();});
  document.addEventListener("life-rpg:cloud-status",()=>{updateOverview();refreshPeriod();if(chapter==="three-year"&&bookView?.classList.contains("active"))window.LifeRPGThreeYearJournal?.render?.();if(chapter==="feel-good"&&bookView?.classList.contains("active"))window.LifeRPGFeelGood?.render?.();if(chapter==="growth-challenge"&&bookView?.classList.contains("active"))window.LifeRPGGrowthChallenge?.render?.();});
  window.addEventListener("resize",()=>{scheduleReadLayout();scheduleWeekly();});
  document.fonts?.ready.then(()=>{scheduleReadLayout();scheduleWeekly();});
  window.addEventListener("beforeunload",e=>{if(weeklyDraft||dirty||pendingPrompts.size||pendingExtras.size){e.preventDefault();e.returnValue="";}});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initialize,{once:true});
  else initialize();
  window.LifeRPGBulletJournalBook={version:VERSION,refreshWeekly:()=>{if(chapter!=="weekly"||!bookView?.classList.contains("active"))return false;layoutWeekly();return true;},projectDay,projectPeriod,setPeriodModule,isoWeekKey,open,openReflection,openWeekly,openMonth,openCollections,openGrowthChallenge:()=>{if(!open(activeDay||today()))return false;return showChapter("growth-challenge");},openFeelGood:()=>{if(!open(activeDay||today()))return false;return showChapter("feel-good");},prepareLeave:()=>{const wasEditing=editing;if(!leaveEdit())return false;if(wasEditing)finishEdit();return true;},openThreeYear:(date=today())=>{if(!open(date))return false;return showChapter("three-year");},close,save,changeDate,changeWeek,changeMonth,showChapter,getDate:()=>activeDay,getWeek:()=>activeWeek,getMonth:()=>activeMonth,getChapter:()=>chapter,refreshDesign:()=>{design()?.apply(activeDay,get("bjBookDailySpread"));updateOverview();},openAtelier:()=>{beginEdit();window.LifeRPGJournalAtelier?.openCurrent?.();}};
})();
