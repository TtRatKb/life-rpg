/* Life RPG Monthly Journal · J2 calendar, editable trackers and mood pixels. */
(() => {
  "use strict";
  const book=window.LifeRPGBulletJournalBook;
  if(!book?.getMonth||window.LifeRPGBulletJournalMonthly)return;
  const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const firstDate=month=>{
    const m=/^(\d{4})-(\d{2})-01$/.exec(String(month||""));
    if(!m||Number(m[2])<1||Number(m[2])>12)return null;
    return new Date(+m[1],+m[2]-1,1,12);
  };
  let mode="month",selectedHabit="",lastMonth="",pixelYear=0;
  function monthData(month,monthRange=window.LifeRPGHabits?.getJournalTrackerMonth?.(month)) {
    const first=firstDate(month);
    if(!first)return {days:[],habits:[],checks:0,ready:false};
    const count=new Date(first.getFullYear(),first.getMonth()+1,0,12).getDate();
    const days=Array.from({length:count},(_,i)=>key(new Date(first.getFullYear(),first.getMonth(),i+1,12)));
    const calendar=new Map(days.map(date=>[date,{date,done:[]}]));
    const resolver=window.LifeRPGHabits?.getJournalTrackerWeek;
    if(!monthRange&&typeof resolver!=="function")return {days:[...calendar.values()],habits:[],checks:0,ready:false};
    const habits=new Map(),offset=(first.getDay()+6)%7;
    const ranges=monthRange?[monthRange]:Array.from({length:Math.ceil((count+offset)/7)},(_,i)=>resolver(key(new Date(first.getFullYear(),first.getMonth(),1-offset+i*7,12))));
    for(const week of ranges) {
      for(const item of week?.habits||[]) {
        if(!item?.id)continue;
        let row=habits.get(item.id);
        if(!row) {
          row={id:item.id,name:String(item.name||"Unnamed habit"),
            schedule:String(item.schedule||""),dates:[],relevant:false};
          habits.set(item.id,row);
        }
        week.days.forEach((date,j)=>{
          const calendarDay=calendar.get(date),state=item.cells?.[j];
          if(!calendarDay)return;
          if(state==="done") {
            if(!row.dates.includes(date))row.dates.push(date);
            if(!calendarDay.done.includes(item.id))calendarDay.done.push(item.id);
          }
          if(state==="done"||state==="open"||state==="incomplete")row.relevant=true;
        });
      }
    }
    return {days:[...calendar.values()],
      habits:[...habits.values()].filter(row=>row.relevant||row.dates.length),
      checks:[...calendar.values()].reduce((total,item)=>total+item.done.length,0),
      ready:true};
  }
  function calendarHTML(month,data){
    const first=firstDate(month),offset=(first.getDay()+6)%7;
    const names=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
    const header=names.map(n=>'<span class="bj-month-weekday" aria-label="'+n+'">'+n[0]+'</span>').join("");
    const padding='<span class="bj-month-pad" aria-hidden="true"></span>'.repeat(offset);
    const now=key(new Date());
    const cells=data.days.map(day=>{
      const checkins=day.done.length,disabled=day.date>now;
      const info=day.date+": "+checkins+" recorded Habit check-in"+(checkins===1?"":"s");
      return '<button type="button" data-bj-month-day="'+esc(day.date)+'" '+
        'class="bj-month-day'+(checkins?" has-stamps":"")+(day.date===now?" is-today":"")+'" '+
        'aria-label="'+esc(info)+'" '+(disabled?"disabled":"")+'>'+
        '<span class="bj-month-number">'+Number(day.date.slice(-2))+'</span>'+
        (checkins?'<span class="bj-month-petals" aria-hidden="true">'+
          "✿".repeat(Math.min(3,checkins))+
          (checkins>3?"<sup>+"+(checkins-3)+"</sup>":"")+'</span>':
          '<span class="bj-month-quiet" aria-hidden="true">·</span>')+
        '</button>';
    }).join("");
    return '<div class="bj-month-calendar-grid">'+header+padding+cells+'</div>'+
      '<p class="bj-month-legend">✿ Existing Habit or linked Quest check-in · Empty days carry no penalty.</p>';
  }
  function ritualsHTML(data){
    if(!data.ready)return '<p class="bj-month-empty">Your Habits will appear when the tracker finishes loading.</p>';
    if(!data.habits.length)return '<p class="bj-month-empty">No Habits here yet. A quiet month belongs in your journal too.</p>';
    return '<div class="bj-month-summary"><span aria-hidden="true">✾</span>'+
      '<div><strong>'+data.checks+' little check-ins</strong><small>Already recorded in your usual Habits</small></div></div>'+
      '<div class="bj-month-rituals" role="list">'+data.habits.map(item=>{
        const dates=item.dates.slice(0,9).map(date=>
          '<button type="button" data-bj-month-day="'+esc(date)+'" aria-label="Open '+esc(date)+
          '">'+Number(date.slice(-2))+'</button>').join("");
        return '<article class="bj-month-ritual" role="listitem">'+
          '<div class="bj-month-ritual-head"><button type="button" data-bj-month-habit="'+esc(item.id)+'">'+
          esc(item.name)+' ↗</button><span>'+item.dates.length+' ×</span></div>'+
          '<small>'+esc(item.schedule)+'</small>'+
          (item.dates.length?'<div class="bj-month-flowers">'+dates+
            (item.dates.length>9?'<span>+'+(item.dates.length-9)+' more</span>':"")+'</div>':
            '<p class="bj-month-no-stamps">Space for another day.</p>')+'</article>';
      }).join("")+'</div>';
  }
  const moods={rough:["Rough","#bb9aaf"],meh:["Meh","#c8bbc2"],okay:["Okay","#ead7a6"],good:["Good","#a9c8ac"],great:["Great","#80a9b5"]};
  function moodYearData(year){
    const state=window.LifeRPGApp?.getState?.()||{},today=key(new Date());
    return Array.from({length:12},(_,month)=>Array.from({length:new Date(year,month+1,0,12).getDate()},(_,i)=>{
      const date=key(new Date(year,month,i+1,12)),mood=state.journal?.entries?.[date]?.mood||state.dailyPlanner?.days?.[date]?.checkIn?.mood||"";
      return {date,mood:typeof mood==="string"?mood:"",future:date>today};
    }));
  }
  function pixelsHTML(year){
    const data=moodYearData(year),now=new Date().getFullYear();
    const monthLabels=Array.from({length:12},(_,i)=>new Date(year,i,1,12).toLocaleDateString(undefined,{month:"short"}));
    const cells=Array.from({length:31},(_,index)=>'<tr><th scope="row">'+(index+1)+'</th>'+data.map(month=>{
      const day=month[index];if(!day)return '<td class="bj-j2-pixel-void"></td>';
      const known=Object.hasOwn(moods,day.mood),caption=day.future?"Future":known?moods[day.mood][0]:day.mood||"No mood entry";
      return '<td><button type="button" class="bj-j2-pixel'+(day.future?" is-future":day.mood?" has-mood":"")+'" '+(day.future?"disabled":'data-bj-month-day="'+day.date+'"')+
        ' style="--pixel:'+(day.future?"#eee8e2":known?moods[day.mood][1]:day.mood?"#c8d0d5":"#fffaf5")+'" aria-label="'+esc(day.date+": "+caption)+'" title="'+esc(day.date+": "+caption)+'">'+(day.future?"":known?esc(moods[day.mood][0][0]):day.mood?"?":"·")+'</button></td>';
    }).join("")+'</tr>').join("");
    return '<div class="bj-j2-year-nav"><button type="button" data-bj-j2-year="-1" '+(year<=1901?"disabled":"")+'>‹</button><strong>'+year+'</strong><button type="button" data-bj-j2-year="1" '+(year>=now?"disabled":"")+'>›</button></div>'+
      '<p class="bj-j2-note">Your existing daily check-in moods. Blank means no entry, not a bad day. Tap a past pixel to open that journal day.</p>'+
      '<div class="bj-j2-pixels-scroll"><table class="bj-j2-pixels" aria-label="Year in Pixels '+year+'"><thead><tr><th scope="col">Day</th>'+monthLabels.map(m=>'<th scope="col">'+esc(m)+'</th>').join("")+'</tr></thead><tbody>'+cells+'</tbody></table></div>'+
      '<div class="bj-j2-pixel-legend">'+Object.values(moods).map(([label,color])=>'<span><i style="background:'+color+'"></i>'+label+'</span>').join("")+'<span><i style="background:#fffaf5"></i>No entry</span><span><i style="background:#c8d0d5"></i>Other mood</span></div>';
  }
  function trackerHTML(month,range){
    const api=window.LifeRPGBulletJournalHabitTracker;
    const tabs='<div class="bj-j2-tabs" role="group" aria-label="Habit tracker layout">'+[["month","Month grid"],["wheel","Habit wheel"],["pixels","Year in Pixels"]].map(([value,label])=>
      '<button type="button" data-bj-j2-layout="'+value+'" aria-pressed="'+(mode===value)+'">'+label+'</button>').join("")+'</div>';
    if(mode==="pixels")return tabs+pixelsHTML(pixelYear);
    if(!range||!api)return tabs+'<p class="bj-month-empty">Habits are still loading.</p>';
    const habits=range.habits.filter(h=>h.cells.some(v=>["done","open","incomplete"].includes(v)));
    if(!habits.length)return tabs+'<p class="bj-month-empty">No tracked Habits for this month.</p>';
    const selected=habits.find(h=>h.id===selectedHabit)||habits[0];selectedHabit=selected.id;
    const select='<label class="bj-j2-habit-select">Habit <select data-bj-j2-select>'+habits.map(h=>'<option value="'+esc(h.id)+'" '+(h.id===selected.id?"selected":"")+'>'+esc(h.name)+'</option>').join("")+'</select></label>';
    const count='<p class="bj-j2-note">'+esc(selected.schedule)+" · "+selected.checkIns+' recorded day'+(selected.checkIns===1?"":"s")+'</p>';
    const cells=range.days.map((day,i)=>{
      const dayLabel='<span class="bj-j2-day-num">'+Number(day.slice(-2))+'</span>';
      if(mode==="wheel"){
        const angle=i/range.days.length*2*Math.PI-Math.PI/2,x=50+41*Math.cos(angle),y=50+41*Math.sin(angle);
        return api.cell(selected,i,day,"month",'style="--wheel-x:'+x.toFixed(3)+'%;--wheel-y:'+y.toFixed(3)+'%"',dayLabel);
      }
      return api.cell(selected,i,day,"month","",dayLabel);
    }).join("");
    const calendar=mode==="wheel"?'<div class="bj-j2-wheel" aria-label="Habit wheel"><div class="bj-j2-wheel-center"><strong>'+esc(selected.name)+'</strong><span>'+selected.checkIns+' check-ins</span></div>'+cells+'</div>':
      '<div class="bj-j2-month-grid">'+["M","T","W","T","F","S","S"].map(d=>'<span class="bj-j2-weekday">'+d+'</span>').join("")+
      '<span aria-hidden="true"></span>'.repeat((firstDate(month).getDay()+6)%7)+cells+'</div>';
    return tabs+select+count+api.brush("month")+calendar+'<div class="bj-habit-legend"><span>✓ Done</span><span>○ Not done</span><span>· No entry</span><span>– Not scheduled</span></div>'+
      (selected.linked?'<p class="bj-j2-note">Linked Quest Habits follow their Quest or time logs. Open a logged or available day to inspect it.</p>':"");
  }
  function render(month=book.getMonth()){
    if(!firstDate(month))return false;
    if(lastMonth!==month){lastMonth=month;pixelYear=firstDate(month).getFullYear();}
    const range=window.LifeRPGHabits?.getJournalTrackerMonth?.(month),data=monthData(month,range);
    const calendar=document.getElementById("bjBookMonthCalendar"),
      collection=document.getElementById("bjBookMonthCollection");
    if(!calendar||!collection)return false;
    calendar.innerHTML=calendarHTML(month,data);
    collection.innerHTML=trackerHTML(month,range)+'<details class="bj-j2-rituals"><summary>Monthly Habit collection</summary>'+ritualsHTML(data)+'</details>'+
      '<p class="bj-j2-note">Uses your existing Habit data. No points are spent.</p>';
    return true;
  }
  function bind(){
    const view=document.getElementById("view-bullet-journal");
    if(!view)return;
    view.addEventListener("change",event=>{
      const select=event.target.closest?.("[data-bj-j2-select]");
      if(select){selectedHabit=select.value;render();}
    });
    view.addEventListener("click",event=>{
      const layout=event.target.closest?.("[data-bj-j2-layout]");
      if(layout){mode=layout.dataset.bjJ2Layout;render();return;}
      const year=event.target.closest?.("[data-bj-j2-year]");
      if(year){pixelYear=Math.max(1901,Math.min(new Date().getFullYear(),pixelYear+Number(year.dataset.bjJ2Year)));render();return;}
      const button=event.target.closest?.("[data-bj-month-habit]");
      if(button)window.LifeRPGHabits?.openFromJournal?.(button.dataset.bjMonthHabit);
      // The book's existing day-navigation listener handles every month-day button.
    });
    window.addEventListener("life-rpg:state-saved",()=>{
      if(book.getChapter?.()==="monthly")render();
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind,{once:true});
  else bind();
  window.LifeRPGBulletJournalMonthly={version:"0.31.4-journalbook6",render,monthData,moodYearData};
})();