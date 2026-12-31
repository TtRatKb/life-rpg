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
  // All projections are read-only. Never fill gaps, infer scores, or copy logs.
  const metrics={mood:"Mood",stress:"Stress",energy:"Energy",physicalTension:"Physical tension",switchingOff:"Switching off",joy:"Joy"};
  const morningScales={mood:["rough","meh","okay","good","great"],stress:["calm","light","medium","high","overload"]};
  const moodPalette=Object.values(moods).map(v=>v[1]);
  const defaultPalette=["#eadce6","#d8bfd0","#ba9eb6","#a47e9e","#775c83"];
  const readingPalette=["#e6d9cd","#e6c6d3","#caa7bf","#a58ab0","#78658f"];
  const habitPalette=["#dec6ce","#91ab94","#c3d6c6","#aebfb0","#7f9a85"];
  const today=()=>key(new Date());
  const state=()=>window.LifeRPGApp?.getState?.()||{};
  const validScore=x=>Number.isInteger(x)&&x>=1&&x<=5?x:null;
  const evening=(root,date,id)=>validScore(root.journal?.entries?.[date]?.personalJournalV1?.evening?.[id]);
  const morning=(root,date,id)=>{
    const value=root.journal?.entries?.[date]?.[id]||root.dailyPlanner?.days?.[date]?.checkIn?.[id];
    const index=morningScales[id]?.indexOf(value)??-1;return index<0?null:index+1;
  };
  const monthDates=(year,month)=>Array.from({length:new Date(year,month,0,12).getDate()},(_,i)=>key(new Date(year,month-1,i+1,12)));
  const yearDates=year=>Array.from({length:12},(_,i)=>monthDates(year,i+1)).flat();
  const datesForWeek=date=>{const d=new Date(date+"T12:00:00");return Array.from({length:7},(_,i)=>key(new Date(d.getFullYear(),d.getMonth(),d.getDate()+i,12)));};
  const average=values=>{const actual=values.filter(x=>x!==null);return {count:actual.length,value:actual.length?actual.reduce((a,b)=>a+b,0)/actual.length:null};};
  function trendData(root,dates,groupMonthly=false,now=today()){
    const validDates=dates.filter(d=>d<=now);
    return Object.entries(metrics).map(([id,label])=>{
      const groups=groupMonthly?Array.from({length:12},(_,i)=>dates.filter(d=>Number(d.slice(5,7))===i+1)):dates.map(d=>[d]);
      const points=groups.map(group=>{
        const current=group.filter(d=>d<=now);
        return {date:group[0],...average(current.map(d=>evening(root,d,id))),morning:average(current.map(d=>morning(root,d,id)))};
      });
      return {id,label,...average(validDates.map(d=>evening(root,d,id))),points};
    });
  }
  function chartSVG(row,compare){
    const W=190,H=78,L=12,R=8,T=7,B=13,n=row.points.length;
    const x=i=>L+(W-L-R)*(n===1?.5:i/Math.max(1,n-1));
    const y=v=>T+(5-v)*(H-T-B)/4;
    const plot=(access,color,dash="")=>{
      let runs=[],run=[];
      const dots=[];
      row.points.forEach((p,i)=>{
        const v=access(p);if(v===null){if(run.length)runs.push(run);run=[];return;}
        const px=x(i).toFixed(2),py=y(v).toFixed(2);run.push(px+","+py);
        dots.push('<circle cx="'+px+'" cy="'+py+'" r="2.4" fill="'+color+'"><title>'+esc(p.date+": "+v.toFixed(1))+'</title></circle>');
      });
      if(run.length)runs.push(run);
      return runs.filter(r=>r.length>1).map(r=>'<polyline points="'+r.join(" ")+'" fill="none" stroke="'+color+'" stroke-width="1.8" '+dash+'/>').join("")+dots.join("");
    };
    const grid=[1,3,5].map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#ded2ce" stroke-width=".7"/><text x="1" y="'+(y(v)+3)+'" font-size="8" fill="#75636b">'+v+'</text>').join("");
    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(row.label+" trend, "+row.count+" recorded values")+'">'+grid+(compare&&morningScales[row.id]?plot(p=>p.morning.value,"#758e88",'stroke-dasharray="3 2"'):"")+plot(p=>p.value,"#896c98")+'</svg>';
  }
  let compareMorning=false,trendYear=false,pixelMonth=0;
  function trendsHTML(dates,groupMonthly=false){
    const rows=trendData(state(),dates,groupMonthly);
    return '<div class="bj-ny4c-trend-options"><label><input type="checkbox" data-bj-ny4-compare '+(compareMorning?"checked":"")+'> Compare morning (mood / stress)</label></div>'+
      '<div class="bj-ny4c-trend-grid">'+rows.map(row=>'<section class="bj-ny4c-chart" data-ny4-metric="'+row.id+'"><h3>'+esc(row.label)+'</h3><div class="bj-ny4c-avg"><strong>'+(row.value===null?"—":"Avg "+row.value.toFixed(1)+" / 5")+'</strong><span>'+row.count+' recorded</span></div>'+chartSVG(row,compareMorning)+
      '<div class="bj-ny4c-axis"><span>'+esc(groupMonthly?"Jan":dates[0]?.slice(5))+'</span><span>'+esc(groupMonthly?"Dec":dates.at(-1)?.slice(5))+'</span></div>'+
      '<details><summary>Values'+(groupMonthly?" & counts":"")+'</summary><div class="bj-ny4c-values">'+row.points.filter(p=>p.date<=today()).map(p=>'<span>'+esc(groupMonthly?p.date.slice(0,7):p.date.slice(5))+' · '+(p.value===null?"—":p.value.toFixed(groupMonthly?1:0)+(groupMonthly?" ("+p.count+")":""))+(compareMorning&&morningScales[row.id]?" · AM "+(p.morning.value===null?"—":p.morning.value.toFixed(groupMonthly?1:0)+(groupMonthly?" ("+p.morning.count+")":"")):"")+'</span>').join("")+'</div></details></section>').join("")+'</div>'+
      '<p class="bj-j2-note">Evening scores, 1–5. '+(groupMonthly?"Monthly averages use recorded days only. ":"")+'Gaps are not zero. '+(compareMorning?"Dashed sage = morning; mood and stress only (same five ordered categories). ":"")+'For reflection, not a diagnosis or a performance score.</p>';
  }
  const weekRenderCache=new WeakMap();
  function renderWeekTrends(start){
    const mount=document.getElementById("bjBookWeekTrends");if(!mount)return;
    const dates=datesForWeek(start),html=trendsHTML(dates),old=mount.querySelector("details.bj-ny4c-week");
    const previous=weekRenderCache.get(mount);if(previous?.start===start&&previous.html===html)return;
    const opened=old?.open??false;
    weekRenderCache.set(mount,{start,html});
    mount.innerHTML='<details class="bj-ny4c-week" '+(opened?"open":"")+'><summary>Evening wellbeing · 7 days</summary>'+html+'</details>';
  }
  const hex=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
  function options(year,habitRange){
    return [{id:"morning:mood",label:"Morning mood",labels:Object.values(moods).map(v=>v[0]),palette:moodPalette},
      ...Object.entries(metrics).map(([id,label])=>({id:"evening:"+id,label:"Evening · "+label,labels:["1","2","3","4","5"].map((n,i)=>{const meta=window.LifeRPGPersonalWriting?.EVENING?.[id];return meta&&i===0?n+" · "+meta[2]:meta&&i===4?n+" · "+meta[3]:n;}),palette:defaultPalette})),
      {id:"reading:pages",label:"Reading · pages",labels:["Other reading / 0 pages","1–25","26–50","51–100","101+"],palette:readingPalette},
      ...((habitRange?.habits||[]).map(h=>({id:"habit:"+h.id,label:"Habit · "+h.name,labels:["Not done (explicit)","Done"],palette:habitPalette.slice(0,2)})))];
  }
  const prefs=()=>state().journal?.pixelPreferencesV1||{};
  function savePixelPrefs(next){
    const app=window.LifeRPGApp,root=app?.getState?.(),journal=root?.journal;if(!journal)return false;
    const old=journal.pixelPreferencesV1;
    journal.pixelPreferencesV1=next;
    try{if(app.saveState({source:"journal-pixel-preferences",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("save failed");return true;}
    catch{if(old===undefined)delete journal.pixelPreferencesV1;else journal.pixelPreferencesV1=old;return false;}
  }
  const colorsFor=metric=>metric.labels.map((_,i)=>hex(prefs().palettes?.[metric.id]?.[i])?prefs().palettes[metric.id][i]:metric.palette[i]);
  function pixelData(root,year,metric,habitRange,now=today()){
    const habit=metric.startsWith("habit:")?habitRange?.habits.find(h=>"habit:"+h.id===metric):null;
    const reading=metric==="reading:pages"?window.LifeRPGBookJournal?.readingActivity?.(root,year):null;
    const indices=new Map((habitRange?.days||[]).map((d,i)=>[d,i]));
    return yearDates(year).map(date=>{
      let tone=null,caption="No entry",mark="·",future=date>now;
      if(future)return {date,tone,caption:"Future",mark:"",future};
      if(metric==="morning:mood"){
        const v=root.journal?.entries?.[date]?.mood||root.dailyPlanner?.days?.[date]?.checkIn?.mood||"";
        if(Object.hasOwn(moods,v)){tone=Object.keys(moods).indexOf(v);caption=moods[v][0];mark=caption[0];}
        else if(v){caption=String(v);mark="?";}
      }else if(metric.startsWith("evening:")){
        const v=evening(root,date,metric.slice(8));if(v!==null){tone=v-1;caption=v+" / 5";mark=String(v);}
      }else if(metric==="reading:pages"){
        const v=reading?.get(date);if(v?.sessions>0){const pages=v.pages||0;tone=window.LifeRPGBookJournal.pageTone(pages);caption=pages+" page"+(pages===1?"":"s")+" · "+v.sessions+" session"+(v.sessions===1?"":"s");mark=pages?String(pages):"•";}
      }else if(habit){
        const v=habit.cells[indices.get(date)];if(v==="done"){tone=1;caption="Done";mark="✓";}else if(v==="incomplete"){tone=0;caption="Not done (explicit)";mark="○";}else if(v==="off"||v==="before"){caption="Not scheduled";mark="–";}
      }
      return {date,tone,caption,mark,future};
    });
  }
  function yearNav(year){return '<div class="bj-j2-year-nav"><button type="button" data-bj-j2-year="-1" '+(year<=1901?"disabled":"")+'>‹</button><strong>'+year+'</strong><button type="button" data-bj-j2-year="1" '+(year>=new Date().getFullYear()?"disabled":"")+'>›</button></div>';}
  function pixelsHTML(year){
    const range=window.LifeRPGHabits?.getJournalTrackerYear?.(year),list=options(year,range),selected=list.find(v=>v.id===prefs().selected)||list[0],palette=colorsFor(selected);
    const all=pixelData(state(),year,selected.id,range),byDate=new Map(all.map(d=>[d.date,d]));
    const names=Array.from({length:12},(_,i)=>new Date(year,i,1,12).toLocaleDateString(undefined,{month:"short"}));
    const optionsHTML='<label class="bj-ny4c-select">Track <select data-bj-ny4-metric>'+list.map(v=>'<option value="'+esc(v.id)+'" '+(v.id===selected.id?"selected":"")+'>'+esc(v.label)+'</option>').join("")+'</select></label>';
    const controls='<div class="bj-ny4c-pixel-period"><label>Period <select data-bj-ny4-month-picker><option value="0">Full year</option>'+names.map((n,i)=>'<option value="'+(i+1)+'" '+(pixelMonth===i+1?"selected":"")+'>'+esc(n)+'</option>').join("")+'</select></label></div>';
    const button=(d,month=false)=>{
      const color=d.tone===null?(d.future?"#eee8e2":d.mark==="?"?"#c8d0d5":"#fffaf5"):palette[d.tone];
      const attrs=d.future?"disabled":selected.id==="reading:pages"?'data-bj-ny4-reading-day="'+d.date+'"':selected.id.startsWith("habit:")?'data-bj-ny4-habit-day="'+d.date+'" data-bj-ny4-habit-id="'+esc(selected.id.slice(6))+'"':'data-bj-month-day="'+d.date+'"';
      return '<button type="button" class="bj-j2-pixel'+(d.future?" is-future":d.tone!==null?" has-mood":"")+'" '+attrs+' style="--pixel:'+color+';--pixel-ink:'+ink(color)+'" aria-label="'+esc(d.date+": "+d.caption)+'" title="'+esc(d.date+": "+d.caption)+'">'+(month?'<span>'+Number(d.date.slice(-2))+'</span><small>'+esc(d.mark)+'</small>':esc(d.mark.length>2?"•":d.mark))+'</button>';
    };
    let grid;
    if(pixelMonth){
      const days=monthDates(year,pixelMonth),offset=(new Date(year,pixelMonth-1,1,12).getDay()+6)%7;
      grid='<div class="bj-ny4c-pixel-month">'+["M","T","W","T","F","S","S"].map(s=>'<span>'+s+'</span>').join("")+'<span></span>'.repeat(offset)+days.map(d=>button(byDate.get(d),true)).join("")+'</div>';
    }else{
      const cells=Array.from({length:31},(_,i)=>'<tr><th scope="row">'+(i+1)+'</th>'+names.map((_,m)=>{const d=byDate.get(year+"-"+String(m+1).padStart(2,"0")+"-"+String(i+1).padStart(2,"0"));return d?'<td>'+button(d)+'</td>':'<td class="bj-j2-pixel-void"></td>';}).join("")+'</tr>').join("");
      grid='<div class="bj-j2-pixels-scroll"><table class="bj-j2-pixels" aria-label="Year in Pixels '+year+'"><thead><tr><th scope="col">Day</th>'+names.map((n,i)=>'<th scope="col"><button data-bj-ny4-pixel-month="'+(i+1)+'" type="button">'+esc(n)+'</button></th>').join("")+'</tr></thead><tbody>'+cells+'</tbody></table></div>';
    }
    const legend='<div class="bj-j2-pixel-legend">'+selected.labels.map((label,i)=>'<span><i style="background:'+palette[i]+'"></i>'+esc(label)+'</span>').join("")+'<span><i style="background:#fffaf5"></i>No entry</span></div>';
    const editor='<details class="bj-ny4c-palette"><summary>Customize colors</summary><div class="bj-ny4c-colors">'+selected.labels.map((l,i)=>'<label>'+esc(l)+' <input type="color" data-bj-ny4-color="'+i+'" value="'+palette[i]+'"></label>').join("")+'</div><button type="button" data-bj-ny4-save-colors>Save colors</button> <button type="button" data-bj-ny4-reset-colors>Reset colors</button><small role="status" data-bj-ny4-status></small></details>';
    const displayed=all.filter(d=>!pixelMonth||Number(d.date.slice(5,7))===pixelMonth),recorded=displayed.filter(d=>d.tone!==null).length;
    return yearNav(year)+optionsHTML+controls+'<p class="bj-j2-note">'+recorded+' recorded days · Blank means no entry, not a bad day. Tap a date to open its source.</p>'+grid+legend+editor;
  }
  function ink(color){
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?"#29232b":"#fff";
  }
  function trackerHTML(month,range){
    const api=window.LifeRPGBulletJournalHabitTracker;
    const tabs='<div class="bj-j2-tabs" role="group" aria-label="Habit tracker layout">'+[["month","Month grid"],["wheel","Habit wheel"],["pixels","Year in Pixels"],["trends","Wellbeing trends"]].map(([value,label])=>
      '<button type="button" data-bj-j2-layout="'+value+'" aria-pressed="'+(mode===value)+'">'+label+'</button>').join("")+'</div>';
    if(mode==="pixels")return tabs+pixelsHTML(pixelYear);
    if(mode==="trends")return tabs+'<div class="bj-ny4c-pixel-period"><button type="button" data-bj-ny4-trend-year="0" aria-pressed="'+(!trendYear)+'">Month</button><button type="button" data-bj-ny4-trend-year="1" aria-pressed="'+trendYear+'">Year</button></div>'+(trendYear?yearNav(pixelYear):"")+trendsHTML(trendYear?yearDates(pixelYear):monthDates(firstDate(month).getFullYear(),firstDate(month).getMonth()+1),trendYear);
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
    if(lastMonth!==month){lastMonth=month;pixelYear=firstDate(month).getFullYear();pixelMonth=0;}
    const range=window.LifeRPGHabits?.getJournalTrackerMonth?.(month),data=monthData(month,range);
    const calendar=document.getElementById("bjBookMonthCalendar"),
      collection=document.getElementById("bjBookMonthCollection");
    if(!calendar||!collection)return false;
    calendar.innerHTML=calendarHTML(month,data);
    collection.innerHTML=trackerHTML(month,range)+'<details class="bj-j2-rituals"><summary>Monthly Habit collection</summary>'+ritualsHTML(data)+'</details>'+
      '<p class="bj-j2-note">Uses your existing Habit data. No points are spent.</p>';
    return true;
  }
  // NY4d: voluntary intentions, projected from existing entries only.
  // No completion ledger, streak, reward, wellness score or inferred happiness.
  const goalDefaults={evening:0,life:0,weekly:false,reading:true,pausedWeeks:[],pausedMonths:[]};
  const goalStore=root=>root.journal?.personalGoalsV1||{};
  const dateValid=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&key(new Date(d+"T12:00:00"))===d;
  const mondayKey=d=>{const x=new Date(d+"T12:00:00");x.setDate(x.getDate()-(x.getDay()+6)%7);return key(x);};
  const monthKey=d=>d.slice(0,7)+"-01";
  const nonblank=v=>typeof v==="string"&&v.trim().length>0;
  const sectionHas=(entry,id)=>Array.isArray(entry?.personalJournalV1?.sections?.[id])&&entry.personalJournalV1.sections[id].some(nonblank);
  const eveningFields=["gratitude","glimmers","smallWin","hardThing","selfCare","selfCompassion","moodReflection","energySources","energyDrains","lifeBeyondWork","protectingMyPeace","lettingGo","lookingForward","onMyMind"];
  function hasEvening(entry){
    const value=entry?.personalJournalV1;if(!value||typeof value!=="object")return false;
    return Object.keys(metrics).some(id=>validScore(value.evening?.[id])!==null)||
      eveningFields.some(id=>sectionHas(entry,id))||
      [entry.gratitude,entry.smallWin,entry.hardThing,entry.dailySpreadV1?.happyMomentsText].some(nonblank);
  }
  function cleanGoalPlan(raw={}){
    const count=x=>Number.isInteger(x)&&x>=0&&x<=7?x:0;
    const validKeys=(v,test)=>Array.isArray(v)?[...new Set(v.filter(d=>dateValid(d)&&test(d)))]:[];
    return {evening:count(raw.evening),life:count(raw.life),weekly:raw.weekly===true,reading:raw.reading===true,
      pausedWeeks:validKeys(raw.pausedWeeks,d=>mondayKey(d)===d),
      pausedMonths:validKeys(raw.pausedMonths,d=>monthKey(d)===d)};
  }
  function goalPeriod(kind,start){
    if(!dateValid(start)||!["weekly","monthly"].includes(kind))return null;
    const first=kind==="weekly"?mondayKey(start):monthKey(start),year=Number(first.slice(0,4)),month=Number(first.slice(5,7));
    const dates=kind==="weekly"?datesForWeek(first):monthDates(year,month);
    return {first,dates,year:kind==="weekly"?Number(dates.at(-1).slice(0,4)):year};
  }
  function goalProjection(root,kind,start,year,now=today()){
    const period=goalPeriod(kind,start);if(!period||!Number.isInteger(year))return null;
    const raw=goalStore(root)[year],plan=raw?cleanGoalPlan(raw):null;
    const dates=period.dates.filter(d=>d.startsWith(year+"-")&&d<=now);
    const entries=root.journal?.entries||{},activity=plan?.reading?window.LifeRPGBookJournal?.readingActivity?.(root,year):null;
    const evidence={evening:dates.filter(d=>hasEvening(entries[d])),life:dates.filter(d=>sectionHas(entries[d],"lifeBeyondWork")),
      reading:dates.filter(d=>(activity?.get(d)?.pages||0)>=1),weekly:[]};
    // Count each weekly reflection in the month in which its week ends. A
    // current week can already have a saved reflection; never infer its topic.
    const weeks=kind==="weekly"?[period.first]:period.dates.filter(d=>new Date(d+"T12:00:00").getDay()===0).map(mondayKey);
    for(const week of weeks){
      const end=datesForWeek(week).at(-1);
      const note=root.journal?.periodReflectionsV1?.weekly?.[week]?.text;
      if(end.startsWith(year+"-")&&week<=now&&nonblank(note))evidence.weekly.push(week);
    }
    const paused=d=>Boolean(plan&&(plan.pausedWeeks.includes(mondayKey(d))||plan.pausedMonths.includes(monthKey(d))));
    const eligible=period.dates.filter(d=>d.startsWith(year+"-"));
    const pauseDays=eligible.filter(paused).length;
    return {plan,evidence,dates,period,paused:eligible.length>0&&pauseDays===eligible.length,partialPause:pauseDays>0&&pauseDays<eligible.length,
      anyInPeriod:eligible.length>0,readingReady:!!activity};
  }
  function saveGoalPlan(root,year,expected,next){
    const app=window.LifeRPGApp;if(app?.getState?.()!==root||!root.journal||!Number.isInteger(year)||year<1900||year>9999)return false;
    const old=root.journal.personalGoalsV1;
    if(JSON.stringify(old?.[year]??null)!==expected)return false;
    root.journal.personalGoalsV1={...old,[year]:cleanGoalPlan(next)};
    try{if(app.saveState({source:"journal-personal-intentions",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("save failed");return true;}
    catch{if(old===undefined)delete root.journal.personalGoalsV1;else root.journal.personalGoalsV1=old;return false;}
  }
  function baselineHTML(root,year,month){
    if(month!==1&&month!==3)return "";
    const metricsForReview=["stress","physicalTension","switchingOff"];
    const january=trendData(root,monthDates(year,1)).filter(r=>metricsForReview.includes(r.id));
    const march=month===3?trendData(root,monthDates(year,3)).filter(r=>metricsForReview.includes(r.id)):null;
    const format=row=>row?.value===null||!row?"No entries":row.value.toFixed(1)+" / 5 · "+row.count+" recorded";
    return '<details class="bj-ny4d-baseline"><summary>'+(march?"Optional March reflection":"January · a gentle starting point")+'</summary>'+
      '<p class="bj-j2-note">Notice what feels different, if anything. These are averages of recorded evening values, not targets or a diagnosis.</p>'+
      '<div class="bj-ny4d-baseline-grid">'+january.map((row,i)=>'<div><strong>'+esc(row.label)+'</strong><span>Jan · '+format(row)+'</span>'+(march?'<span>Mar · '+format(march[i])+'</span>':"")+'</div>').join("")+'</div>'+
      (march?'<button type="button" data-bj-action="month-reflection">Reflect on what helped ↗</button>':"")+'</details>';
  }
  const goalCache=new WeakMap();
  function renderGoals(kind,start){
    const period=goalPeriod(kind,start),mount=document.getElementById(kind==="weekly"?"bjBookWeekGoals":"bjBookMonthGoals");
    if(!period||!mount)return;
    const root=state(),now=today();
    // In December, offer the next year's plan before January arrives. No
    // December entries count toward it. Historical plans remain accessible.
    const upcoming=kind==="monthly"&&period.first===monthKey(now)&&period.first.slice(5,7)==="12"&&!goalStore(root)[period.year];
    const year=upcoming?period.year+1:period.year,projection=goalProjection(root,kind,start,year,now),plan=projection.plan;
    const month=Number(period.first.slice(5,7));
    const label=year+" · Personal intentions";
    const baseline=kind==="monthly"&&projection.anyInPeriod?baselineHTML(root,year,month):"";
    const action='<button type="button" data-bj-ny4d-edit="'+year+'">'+(plan?"Edit intentions":"Choose intentions")+'</button>';
    let body;
    if(!plan){
      body='<p class="bj-j2-note">Make space for your life beyond work. Choose only the intentions that feel helpful.</p>'+action;
    }else{
      const periodPaused=projection.paused||projection.partialPause,disabledTargets=periodPaused||!projection.anyInPeriod;
      const readingSource='<button type="button" data-bj-ny4d-reading>Reading Tracker ↗</button>';
      const labelCount=(id,desc,unit,target,link="")=>{
        const count=projection.evidence[id].length;
        return '<article class="bj-ny4d-intention" data-bj-ny4d-goal="'+id+'"><div><strong>'+esc(desc)+'</strong><small>'+esc(disabledTargets?"":target)+'</small></div><div class="bj-ny4d-count"><strong>'+count+'</strong><small>'+esc(unit)+'</small></div>'+link+'</article>';
      };
      const rows=[];
      if(plan.evening)rows.push(labelCount("evening","Evening reflections","days recorded",plan.evening+" days/week · intention"));
      if(plan.life)rows.push(labelCount("life","Life beyond work","days noted",plan.life+" days/week · intention"));
      if(plan.weekly)rows.push(labelCount("weekly","Weekly reflections",kind==="weekly"?"saved":"weeks noted","Optional · boundaries & letting go",kind==="weekly"?'<button type="button" data-bj-action="week-reflection">Open reflection ↗</button>':""));
      if(plan.reading)rows.push(projection.readingReady?labelCount("reading","One page of reading","days logged","Existing one-page goal",readingSource):'<p class="bj-j2-note">Reading data is not available yet.</p>');
      const pauseId=kind==="weekly"?period.first:monthKey(period.first),pausedHere=(kind==="weekly"?plan.pausedWeeks:plan.pausedMonths).includes(pauseId);
      const pauseLabel=pausedHere?"Resume "+(kind==="weekly"?"week":"month"):"Pause "+(kind==="weekly"?"week":"month");
      body=(projection.anyInPeriod?(projection.paused?'<p class="bj-ny4d-soft">Taking a break · existing entries still belong here.</p>':projection.partialPause?'<p class="bj-ny4d-soft">Some days are on pause. No target comparison for this period.</p>':""):'<p class="bj-ny4d-soft">Your intentions will start in January. Nothing is expected now.</p>')+
        (projection.anyInPeriod?'<div class="bj-ny4d-intentions">'+(rows.join("")||'<p class="bj-j2-note">No intentions selected. You can leave this space empty.</p>')+'</div>':"")+
        '<div class="bj-ny4d-actions">'+action+(projection.anyInPeriod?'<button type="button" data-bj-ny4d-pause="'+esc(kind)+'" data-bj-ny4d-year="'+year+'" data-bj-ny4d-period="'+pauseId+'">'+pauseLabel+'</button>':"")+'</div>'+
        '<p class="bj-j2-note">Only saved entries count here; missing days are not failures. Life beyond work counts notes, not proof of joy. '+(kind==="monthly"?"Weekly reflections are counted in the month their week ends. ":"")+'No catch-up or rewards.</p>';
    }
    const html='<summary>'+label+'</summary>'+body+baseline;
    const previous=goalCache.get(mount);if(previous?.html===html&&previous.start===start)return;
    const open=previous?.start===start?(mount.querySelector("details.bj-ny4d-goals")?.open??Boolean(plan)):Boolean(plan);
    mount.innerHTML='<details class="bj-ny4d-goals" '+(open?"open":"")+'>'+html+'</details>';
    goalCache.set(mount,{html,start});
  }
  function refreshGoals(){
    const chapter=book.getChapter?.();if(chapter==="weekly")renderGoals("weekly",book.getWeek());else if(chapter==="monthly")renderGoals("monthly",book.getMonth());
  }
  function openGoalEditor(year){
    if(!Number.isInteger(year)||document.getElementById("bjGoalEditor"))return;
    const root=state(),raw=goalStore(root)[year],expected=JSON.stringify(raw??null),plan=raw?cleanGoalPlan(raw):{...goalDefaults},uid=window.LifeRPGCloudStatus?.snapshot()?.uid||null;
    const d=document.createElement("dialog");d.id="bjGoalEditor";d.className="bj-writing-dialog bj-ny4d-editor";d.setAttribute("aria-label",year+" personal intentions");
    const picker=(id,label,suggestion)=>'<label class="bj-writing-field">'+label+'<select name="'+id+'">'+Array.from({length:8},(_,n)=>'<option value="'+n+'" '+(n===plan[id]?"selected":"")+'>'+(n===0?"Off":n+" day"+(n===1?"":"s")+"/week"+(n===suggestion?" · suggested":""))+'</option>').join("")+'</select></label>';
    d.innerHTML='<div class="bj-writing-header"><h2>'+year+' · My intentions</h2></div><div class="bj-writing-body"><p>Choose what feels supportive. Suggestions are not commitments.</p>'+
      picker("evening","Evening reflection",5)+picker("life","A note about life beyond work",4)+
      '<label class="bj-ny4d-check"><input type="checkbox" name="weekly" '+(plan.weekly?"checked":"")+'> Optional weekly reflection about boundaries or switching off</label>'+
      '<label class="bj-ny4d-check"><input type="checkbox" name="reading" '+(plan.reading?"checked":"")+'> Show my existing one-page reading goal</label>'+
      '<p class="bj-j2-note">Numbers are flexible. You may pause any week or month. The journal counts existing entries, not new tasks.</p>'+
      '<div class="bj-ny4d-actions"><button type="button" data-bj-ny4d-suggest>Use suggestions</button><button type="button" data-bj-ny4d-save>Save intentions</button><button type="button" data-bj-ny4d-cancel>Cancel</button></div><p role="status" class="bj-writing-status"></p></div>';
    const get=name=>d.querySelector('[name="'+name+'"]');
    d.querySelector("[data-bj-ny4d-suggest]").onclick=()=>{get("evening").value="5";get("life").value="4";get("weekly").checked=true;};
    d.querySelector("[data-bj-ny4d-cancel]").onclick=()=>d.close();
    d.querySelector("[data-bj-ny4d-save]").onclick=()=>{
      const next={...plan,evening:Number(get("evening").value),life:Number(get("life").value),weekly:get("weekly").checked,reading:get("reading").checked};
      if((window.LifeRPGCloudStatus?.snapshot()?.uid||null)!==uid||!saveGoalPlan(root,year,expected,next)){
        d.querySelector("[role=status]").textContent="Could not save. Your choices are still here; reopen if the account or plan changed.";return;
      }
      d.close();refreshGoals();
    };
    d.addEventListener("close",()=>d.remove(),{once:true});document.body.append(d);d.showModal();
  }
  function togglePause(kind,year,period){
    const root=state(),raw=goalStore(root)[year];if(!raw||!dateValid(period)||!["weekly","monthly"].includes(kind))return;
    const plan=cleanGoalPlan(raw),field=kind==="weekly"?"pausedWeeks":"pausedMonths";
    if(plan[field].includes(period))plan[field]=plan[field].filter(d=>d!==period);else plan[field].push(period);
    if(saveGoalPlan(root,year,JSON.stringify(raw),plan))refreshGoals();
    else window.LifeRPGApp?.showToast?.("Could not save pause. Previous intentions are unchanged.");
  }
  function bind(){
    const view=document.getElementById("view-bullet-journal");
    if(!view)return;
    view.addEventListener("change",event=>{
      const select=event.target.closest?.("[data-bj-j2-select]");
      if(select){selectedHabit=select.value;render();return;}
      if(event.target.matches?.("[data-bj-ny4-compare]")){compareMorning=event.target.checked;if(book.getChapter?.()==="weekly")renderWeekTrends(book.getWeek());else render();return;}
      if(event.target.matches?.("[data-bj-ny4-month-picker]")){pixelMonth=Number(event.target.value);render();return;}
      if(event.target.matches?.("[data-bj-ny4-metric]")){
        const value=event.target.value;if(savePixelPrefs({...prefs(),selected:value}))render();else{event.target.value=prefs().selected||"morning:mood";window.LifeRPGApp?.showToast?.("Could not save tracker selection.");}
      }
    });
    view.addEventListener("click",event=>{
      const goalEdit=event.target.closest?.("[data-bj-ny4d-edit]");
      if(goalEdit){openGoalEditor(Number(goalEdit.dataset.bjNy4dEdit));return;}
      const pause=event.target.closest?.("[data-bj-ny4d-pause]");
      if(pause){togglePause(pause.dataset.bjNy4dPause,Number(pause.dataset.bjNy4dYear),pause.dataset.bjNy4dPeriod);return;}
      const goalReading=event.target.closest?.("[data-bj-ny4d-reading]");
      if(goalReading){const date=book.getChapter?.()==="weekly"?book.getWeek():book.getMonth();window.LifeRPGBookJournal?.openTracker?.(date);return;}
      const month=event.target.closest?.("[data-bj-ny4-pixel-month]");
      if(month){pixelMonth=Number(month.dataset.bjNy4PixelMonth);render();return;}
      const trend=event.target.closest?.("[data-bj-ny4-trend-year]");
      if(trend){trendYear=trend.dataset.bjNy4TrendYear==="1";render();return;}
      const reading=event.target.closest?.("[data-bj-ny4-reading-day]");
      if(reading){window.LifeRPGBookJournal?.openTracker?.(reading.dataset.bjNy4ReadingDay);return;}
      const habit=event.target.closest?.("[data-bj-ny4-habit-day]");
      if(habit){window.LifeRPGHabits?.openFromJournal?.(habit.dataset.bjNy4HabitId,habit.dataset.bjNy4HabitDay);return;}
      const color=event.target.closest?.("[data-bj-ny4-save-colors],[data-bj-ny4-reset-colors]");
      if(color){
        const range=window.LifeRPGHabits?.getJournalTrackerYear?.(pixelYear),list=options(pixelYear,range),selected=list.find(v=>v.id===prefs().selected)||list[0];
        const palettes={...prefs().palettes},values=[...color.closest("details").querySelectorAll("[data-bj-ny4-color]")].map(x=>x.value);
        if(color.hasAttribute("data-bj-ny4-reset-colors"))delete palettes[selected.id];
        else if(values.length===selected.labels.length&&values.every(hex))palettes[selected.id]=values;
        else return;
        if(savePixelPrefs({...prefs(),palettes})){render();const d=document.querySelector(".bj-ny4c-palette");if(d)d.open=true;const status=d?.querySelector("[role=status]");if(status)status.textContent="Saved";}
        else color.closest("details").querySelector("[role=status]").textContent="Could not save colors.";
        return;
      }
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
  window.LifeRPGBulletJournalMonthly={version:"0.31.4-ny4d",render,monthData,moodYearData,trendData,pixelData,renderWeekTrends,renderGoals,goalProjection,saveGoalPlan,openTrends:()=>{mode="trends";trendYear=false;render();}};
})();