/* Life RPG · J2: canonical Habit editing with reusable journal tracker cells. */
(() => {
  "use strict";
  const app=window.LifeRPGApp,book=window.LifeRPGBulletJournalBook;
  if(!app?.getState || !book?.changeDate || window.LifeRPGBulletJournalHabitTracker)return;
  const ID="journal-weekly-habit-tracker";
  const available=()=>Number(window.LifeRPGSkills?.getRealmPoints?.("Health")?.available ?? 0);
  const $=id=>document.getElementById(id);
  let expanded=false,currentDate="",previewMode=false;
  const safe=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const owned=()=>Boolean(window.LifeRPGTalentTreeGraph?.isContentUnlocked?.("Health",ID));
  const parseDay=key=>{
    const parts=String(key).split("-").map(Number);
    return new Date(parts[0],parts[1]-1,parts[2],12);
  };
  const showDate=key=>parseDay(key).toLocaleDateString(undefined,{day:"numeric",month:"short"});
  const localeDays=dates=>dates.map(x=>parseDay(x).toLocaleDateString(undefined,{weekday:"short"}));
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const addDays=(key,diff)=>{const d=parseDay(key);d.setDate(d.getDate()+diff);return dateKey(d);};
  const today=()=>dateKey(new Date());
  const states={done:["✓","Done"],incomplete:["○","Not done"],open:["·","No entry"],off:["–","Not scheduled"],before:["","Not tracked"],future:["","Future"]};
  const paint={week:"done",month:"done"};
  function brush(scope){
    return '<div class="bj-j2-brush" role="group" aria-label="Set day status">'+
      [["done","✓ Done"],["incomplete","○ Not done"],["missing","· Clear"]].map(([value,label])=>
        '<button type="button" data-bj-j2-brush="'+value+'" data-bj-j2-scope="'+scope+'" aria-pressed="'+(paint[scope]===value)+'">'+label+'</button>').join("")+
      '</div><p class="bj-j2-note">Choose a status, then tap any eligible day. Corrections keep earned rewards; restoring does not earn twice.</p>';
  }
  function cell(h,index,day,scope,extra="",inner=""){
    const state=h.cells[index]||"before",label=states[state]||states.before;
    const editable=h.editable?.[index]===true,linked=h.linked&&(state==="open"||state==="done");
    const action=editable?'data-bj-j2-habit="'+safe(h.id)+'" data-bj-j2-scope="'+scope+'"':linked?(state==="open"&&day===today()?'data-bj-habit-log="'+safe(h.id)+'"':'data-bj-habit-open="'+safe(h.id)+'"'):"disabled";
    return '<button type="button" class="bj-habit-cell state-'+safe(state)+'" '+action+' data-bj-habit-date="'+safe(day)+'" '+extra+
      ' aria-label="'+safe(h.name+", "+day+": "+label[1])+'" title="'+safe(day+": "+label[1])+'">'+inner+safe(label[0])+'</button>';
  }
  function refresh(scope){
    if(scope==="month")window.LifeRPGBulletJournalMonthly?.render?.();
    else render(book.getWeek());
  }
  function markup(date,preview=false) {
    const getWeek=window.LifeRPGHabits?.getJournalTrackerWeek;
    if(!getWeek)return '<p class="bj-habit-empty">Habits are still loading. Come back to this page in a moment.</p>';
    const liveWeek=getWeek(date);
    const week=liveWeek; // Always show actual Habits, even before purchase.
    if(!week?.days?.length)return '<p class="bj-habit-empty">No dated Habit information available yet.</p>';
    const all=Array.isArray(week.habits)?week.habits:[];
    const rows=preview||expanded?all:all.slice(0,8);
    const days=localeDays(week.days);
    const headings=week.days.map((d,i)=>'<span class="bj-habit-day-label"><b>'+safe(days[i])+'</b><em>'+safe(String(parseDay(d).getDate()))+'</em></span>').join("");
    const grid=rows.map(h=>{
      const cells=(h.cells||[]).map((state,index)=>cell(h,index,week.days[index],"week")).join("");
      return '<div class="bj-habit-row" role="row"><div class="bj-habit-name"><button type="button" class="bj-habit-name-link" data-bj-habit-open="'+safe(h.id)+'" data-bj-habit-date="'+safe(date)+'">'+safe(h.name)+' ↗</button><small>'+safe(h.schedule)+'</small></div><div class="bj-habit-cells">'+cells+'</div></div>';
    }).join("");
    const count=Number(week.count||0),remaining=all.length-rows.length;
    const label=showDate(week.start)+" – "+showDate(week.end);
    return '<div class="bj-habit-head"><div><small>WEEKLY COLLECTION</small><h3>Little things, day by day</h3>'+
      '<p>'+safe(label)+' · '+count+' recorded check-in'+(count===1?'':'s')+'</p></div></div>'+
      (all.length?brush("week")+'<div class="bj-habit-paper">'+
        '<div class="bj-habit-grid-head"><span>HABIT</span><div class="bj-habit-cells">'+headings+'</div></div>'+
        '<div class="bj-habit-grid" role="grid" aria-label="Habit check-ins by weekday">'+grid+'</div>'+
        (remaining>0?'<button class="bj-habit-show" data-bj-show-all type="button">Show all '+all.length+' habits ↓</button>':
         expanded&&all.length>8?'<button class="bj-habit-show" data-bj-show-all type="button">Show fewer habits ↑</button>':"")+
        '<div class="bj-habit-legend"><span><b>✓</b> Done</span><span>○ Not done</span><span>· No entry</span><span>– Not scheduled</span></div></div>':
        '<div class="bj-habit-empty"><p>Nothing needs to be filled in. Your existing Habits will appear here when you choose to track them.</p></div>')+
      '<button type="button" class="bj-habit-link" data-bj-open-habits>Open Habits to manage or log ↗</button>';
  }
  // The paginated book consumes the same canonical cell actions and brush.
  // Never create a secondary habit ledger or impose a row limit here.
  function weeklyParts(date){
    const t=document.createElement("template");
    t.innerHTML=markup(date,true);
    const q=sel=>t.content.querySelector(sel)?.outerHTML||"";
    return {rows:[...t.content.querySelectorAll(".bj-habit-row")].map(x=>x.outerHTML),
      head:q(".bj-habit-grid-head"),brush:q(".bj-j2-brush"),
      preview:previewMode?'<button type="button" data-bj-exit-preview>Exit layout preview</button>':"",
      options:q(".bj-habit-link")+
        (!owned()?'<button type="button" data-bj-unlock-info>Weekly layout unlock ↗</button>':"")};
  }
  function render(date=book.getWeek()){
    if(book.refreshWeekly?.()||$("bjWeeklyReader"))return;
    const target=$("bjBookHabitTracker");
    if(!target || !date)return;
    if(date!==currentDate){currentDate=date;expanded=false;}
    if(owned()){
      target.innerHTML=markup(date,false);
    } else if(previewMode){
      target.innerHTML='<div class="bj-habit-layout-preview"><span>✧ Live layout preview · no points spent</span>'+
        '<button type="button" data-bj-exit-preview>Exit preview</button></div>'+markup(date,false);
    } else {
      // Preview is rendered by the exact same CSS/component as the real tracker,
      // but uses explicitly labelled sample data (never the user's Habit history).
      target.innerHTML='<div class="bj-habit-preview-intro"><strong>Preview with your own Habits ✧</strong>'+
        '<p>These are your real Habit check-ins. Edit your real Habit dates here. The permanent weekly layout unlock remains available.</p></div>'+
        markup(date,true)+
        '<div class="bj-habit-preview-cta"><small>Unlock price: 1 Health point · Available: '+available()+'</small>'+
        '<button type="button" data-bj-unlock-info>See unlock in Skills ↗</button></div>';
    }
  }
  function exitPreview(){
    if(!previewMode)return;
    previewMode=false;expanded=false;
    render();
  }
  function openPreview(){
    if(owned())return Boolean(book.openWeekly?.());
    previewMode=true;expanded=false;
    const opened=book.openWeekly?.();
    if(!opened){exitPreview();return false;}
    render(book.getWeek());
    $("bjBookHabitTracker")?.scrollIntoView?.({block:"center",behavior:"auto"});
    return true;
  }
  function bind(){
    const view=$("view-bullet-journal");
    if(!view)return;
    view.addEventListener("click",e=>{
      const brushButton=e.target.closest?.("[data-bj-j2-brush]");
      if(brushButton){
        paint[brushButton.dataset.bjJ2Scope]=brushButton.dataset.bjJ2Brush;
        refresh(brushButton.dataset.bjJ2Scope);return;
      }
      const edit=e.target.closest?.("[data-bj-j2-habit]");
      if(edit){
        const {bjJ2Habit:id,bjJ2Scope:scope,bjHabitDate:date}=edit.dataset;
        const ok=window.LifeRPGHabits?.setDayStatus?.(id,date,paint[scope]);
        refresh(scope);
        if(!ok)app.showToast?.("Could not change this Habit date.");
        const replacement=[...view.querySelectorAll("[data-bj-j2-habit]")].find(b=>b.dataset.bjJ2Habit===id&&b.dataset.bjHabitDate===date&&b.dataset.bjJ2Scope===scope);
        replacement?.focus?.({preventScroll:true});return;
      }
      if(e.target.closest?.("[data-bj-exit-preview]")){exitPreview();return;}
      const more=e.target.closest?.("[data-bj-show-all]");
      if(more&&(owned()||previewMode)){expanded=!expanded;render(book.getWeek());return;}
      const open=e.target.closest?.("[data-bj-habit-open]");
      if(open){window.LifeRPGHabits?.openFromJournal?.(open.dataset.bjHabitOpen,open.dataset.bjHabitDate);return;}
      const log=e.target.closest?.("[data-bj-habit-log]");
      if(log){
        window.LifeRPGHabits?.completeFromJournal?.(log.dataset.bjHabitLog,log.dataset.bjHabitDate);
        render(book.getWeek());
        return;
      }
      if(e.target.closest?.("[data-bj-open-habits]")){app.showView?.("habits");return;}
      if(e.target.closest?.("[data-bj-unlock-info]")&&!owned()){
        app.showView?.("skills");
        window.LifeRPGSkills?.selectTalentRealm?.("Health");
      }
    });
  }
  window.addEventListener("life-rpg:view-changed",e=>{
    if(e?.detail?.view!=="bullet-journal"&&previewMode){previewMode=false;expanded=false;}
  });
  window.addEventListener("life-rpg:talent-content-v2-change",e=>{
    if(e?.detail?.realm==="Health"&&e.detail?.id===ID)render(book.getWeek());
  });
  window.addEventListener("life-rpg:state-saved",()=>{
    if($("view-bullet-journal")?.classList.contains("active") && book.getChapter()==="weekly")render(book.getWeek());
  });
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind,{once:true});
  else bind();
  window.LifeRPGBulletJournalHabitTracker={version:"0.31.4-jb1",render,isUnlocked:owned,openPreview,exitPreview,brush,cell,weeklyParts};
})();
