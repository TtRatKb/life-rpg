/* J3 · calendar-date questions, canonical journal.entries answers, no new reward source. */
(() => {
  "use strict";
  const app=window.LifeRPGApp;
  if(!app?.getState||!app?.saveState)return;
  const obj=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
  const text=v=>typeof v==="string"&&v.trim()!==""?v:"";
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const today=()=>key(new Date());
  function validDate(date){
    if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
    const d=new Date(date+"T12:00:00");return Number.isFinite(+d)&&key(d)===date;
  }
  const validDay=day=>typeof day==="string"&&/^\d{2}-\d{2}$/.test(day)&&validDate("2000-"+day);
  const state=()=>obj(app.getState().journal?.threeYearV1);
  const entries=()=>obj(app.getState().journal?.entries);
  function preset(day,legacy=false){
    if(day==="02-29"&&!legacy)return "What makes this extra day worth remembering?";
    return window.LifeRPGYearJournalQuestions?.questionForDate?.(new Date("2000-"+day+"T12:00:00"))||"What feels worth noticing about today?";
  }
  function defaultQuestion(day){return text(state().questions?.[day])||preset(day);}
  function promptForDate(date){
    if(!validDate(date))return "";
    const e=entries()[date]||{};
    // Older answered entries without a prompt used the original preset, including
    // the old Feb 29 -> Feb 28 mapping. Never silently reinterpret these answers.
    return text(e.yearQuestionPrompt)||(text(e.yearQuestion)?preset(date.slice(5),true):defaultQuestion(date.slice(5)));
  }
  // The journal is a fixed three-year journey, not a rolling comparison.
  const JOURNEY_YEARS=[2027,2028,2029];
  const lastDate=()=>today()>"2029-12-31"?today():"2029-12-31";
  function compare(date){
    if(!validDate(date))return [];
    const day=date.slice(5);
    const historical=Object.keys(entries()).filter(d=>validDate(d)&&d.slice(5)===day&&
      !JOURNEY_YEARS.includes(Number(d.slice(0,4)))&&text(entries()[d]?.yearQuestion))
      .map(d=>Number(d.slice(0,4)));
    return [...new Set([...JOURNEY_YEARS,...historical])].sort((a,b)=>a-b).map(year=>{
      const date=String(year).padStart(4,"0")+"-"+day,archived=!JOURNEY_YEARS.includes(year);
      if(!validDate(date))return {year,date:null,question:"",answer:"",future:false,archived};
      const e=entries()[date]||{};
      return {year,date,question:promptForDate(date),answer:text(e.yearQuestion),future:date>today(),archived};
    });
  }
  const answerSchema="life-rpg-three-year-answers-v1";
  function validateAnswers(rows){
    if(!Array.isArray(rows)||!rows.length||rows.length>366)throw Error("Select 1–366 dated answers per batch.");
    const seen=new Set();
    for(const row of rows){
      if(!row||!validDate(row.date)||row.date>today()||seen.has(row.date))throw Error("Invalid, future or duplicate date: "+row?.date);
      seen.add(row.date);
      if(!text(row.answer)||row.answer.length>12000)throw Error("Each answer must contain 1–12,000 characters ("+row.date+").");
      if(row.question!==undefined)checkQuestion(row.question);
    }
    return rows;
  }
  function parseAnswers(raw){
    if(typeof raw!=="string"||!raw.trim()||raw.length>750000)throw Error("Paste answers (maximum 750,000 characters).");
    let payload;try{payload=JSON.parse(raw);}catch{throw Error("Invalid JSON. Paste one complete object.");}
    if(payload?.schema!==answerSchema||!Array.isArray(payload.answers))throw Error("Expected "+answerSchema+" with an answers array.");
    return validateAnswers(payload.answers);
  }
  function answerPlan(row){
    const old=entries()[row.date];
    const question=row.question??(text(old?.yearQuestion)?promptForDate(row.date):defaultQuestion(row.date.slice(5)));
    const same=text(old?.yearQuestion)===row.answer&&promptForDate(row.date)===question;
    return {row,question,old,expected:JSON.stringify(old),conflict:!!text(old?.yearQuestion)&&!same,same};
  }
  // Same canonical entry format as the existing personal journal import.
  // Import intentionally awards no XP, and commits the whole batch once.
  function applyAnswers(plans){
    if(!unlocked())throw Error("The existing 365 Question unlock is required.");
    validateAnswers(plans.map(p=>p.row));
    const journal=app.getState().journal;
    if(!journal?.entries)throw Error("Journal is still loading.");
    const changes=new Map();
    for(const p of plans){
      const current=answerPlan(p.row);
      if(p.expected!==current.expected||p.question!==current.question)throw Error("This day changed. Preview the import again: "+p.row.date);
      if(current.same)continue;
      if(current.conflict&&!p.replace)throw Error("Explicit replacement required: "+p.row.date);
      changes.set(p.row.date,{prior:current.old,next:{...current.old,date:p.row.date,createdAt:current.old?.createdAt??Date.now(),updatedAt:Date.now(),yearQuestion:p.row.answer,yearQuestionPrompt:current.question}});
    }
    if(!changes.size)return 0;
    for(const [date,{next}] of changes)journal.entries[date]=next;
    try{if(app.saveState({source:"journal-three-year-answer-import",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Save failed; nothing was imported.");}
    catch(error){for(const [date,{prior}] of changes)if(prior===undefined)delete journal.entries[date];else journal.entries[date]=prior;throw error;}
    return changes.size;
  }
  function checkQuestion(value){
    if(!text(value)||value.length>2000)throw Error("A question must contain 1–2,000 characters.");
    return value;
  }
  function applyQuestions(rows,expected=null){
    if(!Array.isArray(rows)||!rows.length||rows.length>366)throw Error("Select 1–366 questions.");
    const root=app.getState(),journal=root.journal;
    if(!journal?.entries)throw Error("Journal is still loading.");
    const old=journal.threeYearV1,settings=obj(old),questions={...obj(settings.questions)},seen=new Set(),affected=new Map();
    for(const row of rows){
      if(!validDay(row.day)||seen.has(row.day))throw Error("Invalid or duplicate calendar date: "+row.day);
      seen.add(row.day);
      if(expected&&expected[row.day]!==defaultQuestion(row.day))throw Error("A question changed. Preview the import again.");
      if(row.question===null)delete questions[row.day];else questions[row.day]=checkQuestion(row.question);
    }
    // Snapshot old prompt metadata only when there is an actual
    // previous answer and no saved question, without changing its answer/ID.
    for(const [date,e] of Object.entries(journal.entries)){
      if(!validDate(date)||!seen.has(date.slice(5))||!e)continue;
      if(text(e.yearQuestion)&&!text(e.yearQuestionPrompt)){
        affected.set(date,e);journal.entries[date]={...e,yearQuestionPrompt:promptForDate(date)};
      }else if(!text(e.yearQuestion)&&text(e.yearQuestionPrompt)){
        affected.set(date,e);const next={...e};delete next.yearQuestionPrompt;journal.entries[date]=next;
      }
    }
    journal.threeYearV1={...settings,schemaVersion:1,questions};
    try{if(app.saveState({source:"journal-three-year-questions",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Save failed; existing questions are unchanged.");}
    catch(error){for(const [date,e] of affected)journal.entries[date]=e;if(old===undefined)delete journal.threeYearV1;else journal.threeYearV1=old;throw error;}
    return true;
  }
  function parseQuestions(raw,start="01-01"){
    if(typeof raw!=="string"||!raw.trim()||raw.length>750000)throw Error("Paste questions (maximum 750,000 characters).");
    let rows;
    if(raw.trimStart().startsWith("{")||raw.trimStart().startsWith("[")){
      let parsed;try{parsed=JSON.parse(raw);}catch{throw Error("Invalid JSON. Paste one complete object.");}
      if(parsed?.schema!=="life-rpg-three-year-questions-v1"||!Array.isArray(parsed.questions))throw Error("Expected life-rpg-three-year-questions-v1 with a questions array.");
      rows=parsed.questions.map(x=>({day:x?.date,question:x?.question}));
    }else{
      const lines=raw.split(/\r?\n/).filter(x=>x.trim());
      const dated=lines.map(line=>line.match(/^\s*(\d{2}-\d{2})\s*\|\s?(.*)$/));
      if(dated.some(Boolean)){
        if(!dated.every(Boolean))throw Error("Use MM-DD | question on every line, or undated lines only.");
        rows=dated.map(m=>({day:m[1],question:m[2]}));
      }else{
        if(!validDay(start)||start==="02-29")throw Error("Choose a non-leap start date, or use explicit 02-29.");
        const date=new Date("2001-"+start+"T12:00:00");
        rows=lines.map(question=>{
          if(date.getFullYear()!==2001)throw Error("The list extends past December 31. Use dated rows instead.");
          const day=key(date).slice(5);date.setDate(date.getDate()+1);return {day,question};
        });
      }
    }
    if(!rows.length||rows.length>366)throw Error("Use 1–366 questions.");
    const seen=new Set();
    for(const row of rows){if(!validDay(row.day)||seen.has(row.day))throw Error("Invalid or duplicate calendar date: "+row.day);seen.add(row.day);checkQuestion(row.question);}
    return rows;
  }
  function setLink(day,link){
    if(!validDay(day))throw Error("Invalid date.");
    if(link&&!(link.kind==="habit"&&app.getState().habits?.items?.some(h=>h.id===link.id)||link.kind==="quest"&&app.getQuestById?.(link.id)))throw Error("Choose an existing Habit or Quest.");
    const journal=app.getState().journal,old=journal.threeYearV1,settings=obj(old),links={...obj(settings.links)};
    if(link)links[day]={kind:link.kind,id:link.id};else delete links[day];
    journal.threeYearV1={...settings,schemaVersion:1,links};
    try{if(app.saveState({source:"journal-three-year-link",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Could not save link.");}
    catch(error){if(old===undefined)delete journal.threeYearV1;else journal.threeYearV1=old;throw error;}
  }
  const unlocked=()=>window.LifeRPGJournal?.isReflectionUnlocked?.("yearQuestion")===true;
  const book=()=>window.LifeRPGBulletJournalBook;
  const $=id=>document.getElementById(id);
  const account=()=>window.LifeRPGCloudStatus?.snapshot()?.uid||null;
  // TY2 · private pages in the existing journal save, never a reward source.
  const extras=()=>obj(state().journeyV1);
  const PHOTO_LIMIT=36000,PHOTO_BUDGET=320000;
  const safePhoto=src=>typeof src==="string"&&src.length<=PHOTO_LIMIT&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src);
  const memories=()=>obj(extras().days);
  const favourites=()=>obj(extras().favourites);
  const vision=()=>obj(extras().vision);
  const allowedFavourite=year=>JOURNEY_YEARS.includes(Number(year))&&today()>=year+"-12-25";
  function duePages(date=today()){
    const out=[];
    if(date>="2027-01-01"&&!text(vision().start))out.push({page:"journey",label:"Where do I see myself in three years?"});
    if(date>="2029-12-31"&&!text(vision().end))out.push({page:"journey",label:"Where am I now?"});
    for(const year of JOURNEY_YEARS)if(date>=year+"-12-25"&&!favourites()[year])out.push({page:"favourites",label:"My favourite memory of "+year});
    return out;
  }
  function recordOf(kind,id){
    if(kind==="day")return memories()[id];
    if(kind==="favourite")return favourites()[id];
    if(kind==="vision")return vision()[id];
  }
  function canWrite(kind,id){
    if(kind==="day")return validDate(id)&&id<=today();
    if(kind==="favourite")return allowedFavourite(id);
    return kind==="vision"&&(id==="historical"||id==="start"&&today()>="2027-01-01"||id==="end"&&today()>="2029-12-31");
  }
  function saveExtra(kind,id,value,expected=JSON.stringify(recordOf(kind,id))){
    if(!unlocked()||!canWrite(kind,id))throw Error("This page is not available for writing yet.");
    const journal=app.getState().journal,old=journal.threeYearV1,settings=obj(old),data=extras();
    const group=kind==="day"?"days":kind==="favourite"?"favourites":"vision",records={...obj(data[group])};
    const prior=records[id];
    if(JSON.stringify(prior)!==expected)throw Error("This entry changed. Reopen the form before saving.");
    if(value===null){if(prior===undefined)return false;delete records[id];}
    else if(kind==="vision"){
      if(typeof value!=="string"||!value.trim()||value.length>12000)throw Error("Write 1–12,000 characters.");
      if(prior===value)return false;records[id]=value;
    }else{
      if(!value||typeof value.note!=="string"||value.note.length>12000)throw Error("Memory text must contain at most 12,000 characters.");
      const photo=value.photo||"";
      if(photo&&!safePhoto(photo))throw Error("Invalid or oversized photo.");
      const sourceDate=kind==="favourite"&&value.sourceDate?value.sourceDate:"";
      if(sourceDate&&(!validDate(sourceDate)||sourceDate.slice(0,4)!==String(id)||sourceDate>today()))throw Error("Choose a memory from this year.");
      if(kind==="favourite"&&!value.note.trim()&&!photo&&!sourceDate)throw Error("Add a memory or photo first.");
      if(prior&&prior.note===value.note&&(prior.photo||"")===photo&&(prior.sourceDate||"")===sourceDate)return false;
      records[id]={...obj(prior),note:value.note,photo, ...(kind==="favourite"?{sourceDate}:{}),updatedAt:Date.now()};
    }
    const next={...data,[group]:records};
    const bytes=[...Object.values(obj(next.days)),...Object.values(obj(next.favourites))].reduce((n,r)=>n+String(r?.photo||"").length,0);
    const previousBytes=[...Object.values(memories()),...Object.values(favourites())].reduce((n,r)=>n+String(r?.photo||"").length,0);
    if(bytes>PHOTO_BUDGET&&bytes>previousBytes)throw Error("Memory photo storage is full. Remove a photo or save just the text.");
    journal.threeYearV1={...settings,schemaVersion:1,journeyV1:next};
    try{if(app.saveState({source:"journal-three-year-journey",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Save failed; your previous entry is unchanged.");}
    catch(error){if(old===undefined)delete journal.threeYearV1;else journal.threeYearV1=old;throw error;}
    return true;
  }
  async function preparePhoto(file){
    if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>15000000)throw Error("Choose a JPEG, PNG or WebP under 15 MB.");
    let bitmap;
    try{
      bitmap=await createImageBitmap(file);
      if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw Error("Invalid or oversized image.");
      const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
      for(const size of [600,440,320,240,160]){
        const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        ctx.fillStyle="#fcf8f2";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const src=canvas.toDataURL("image/jpeg",.65);if(safePhoto(src))return src;
      }
      throw Error("Photo is too large for the journal.");
    }finally{bitmap?.close?.();}
  }
  const pages={daily:"Daily questions",journey:"My Three-Year Journey",days:"Days to Remember",favourites:"Favourite memories"};
  let activePage="daily";
  const nav=()=>'<nav class="bj-j3-subnav" aria-label="Three-Year Journal pages">'+Object.entries(pages).map(([id,label])=>'<button type="button" data-j3="page" data-page="'+id+'" '+(activePage===id?'aria-current="page"':'')+'>'+label+'</button>').join("")+'</nav>';
  const photoHtml=(src,label)=>safePhoto(src)?'<img class="bj-j3-memory-photo" src="'+src+'" alt="'+esc(label)+'">':"";
  const noteHtml=note=>text(note)?(window.LifeRPGJournalMarkdown?.render?.(note)||'<p>'+esc(note)+'</p>'):"";
  const editButton=(kind,id,label)=>unlocked()&&canWrite(kind,id)?'<button type="button" data-j3="extra-edit" data-kind="'+kind+'" data-id="'+esc(id)+'">'+label+'</button>':"";
  const dateLabel=date=>new Date(date+"T12:00:00").toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"});
  function renderExtra(left,right){
    const header=nav();
    if(activePage==="journey"){
      const section=(id,title,sub,empty)=>'<section class="bj-j3-memory-card"><h2>'+title+'</h2><p class="bj-j3-hint">'+sub+'</p><div class="bj-j3-answer-text">'+(noteHtml(vision()[id])||'<p class="bj-j3-hint">'+empty+'</p>')+'</div>'+editButton("vision",id,vision()[id]?"Edit reflection":"Write reflection")+'</section>';
      left.innerHTML=header+section("start","Where do I see myself in three years?","January 2027 · Hopes, dreams & intentions","A little letter to your future self.")+
        section("historical","My earlier vision","Optional · 2026","Keep your earlier vision if you would like to.");
      right.innerHTML=section("end","Where am I now?","December 2029 · Looking back",today()<"2029-12-31"?"This page opens on December 31, 2029.":"Look back at the hopes you wrote at the start.");
    }else if(activePage==="days"){
      const rows=Object.entries(memories()).filter(([date])=>validDate(date)).sort(([a],[b])=>b.localeCompare(a));
      const card=([date,m])=>'<article class="bj-j3-memory-card"><h3>'+esc(dateLabel(date))+'</h3>'+photoHtml(m?.photo,"Memory from "+date)+'<div class="bj-j3-answer-text">'+(noteHtml(m?.note)||'<p class="bj-j3-hint">A day worth remembering.</p>')+'</div><div class="bj-j3-actions"><button type="button" data-j3="memory-date" data-date="'+date+'">Open daily questions ↗</button>'+editButton("day",date,"Edit memory")+'</div></article>';
      left.innerHTML=header+'<h2>Days to Remember</h2><p class="bj-j3-hint">Keep the little moments you want to rediscover.</p>'+editButton("day",activeDate,memories()[activeDate]?"Edit selected day":"A day to remember?")+(rows.length?rows.slice(0,Math.ceil(rows.length/2)).map(card).join(""):'<p class="bj-j3-hint">Your marked days will appear here.</p>');
      right.innerHTML=rows.slice(Math.ceil(rows.length/2)).map(card).join("");
    }else{
      const card=year=>{
        const m=favourites()[year];
        return '<article class="bj-j3-memory-card"><h2>'+year+'</h2><p class="bj-j3-hint">My favourite memory of the year</p>'+photoHtml(m?.photo,"Favourite memory of "+year)+'<div class="bj-j3-answer-text">'+(noteHtml(m?.note)||'<p class="bj-j3-hint">'+(allowedFavourite(year)?"Choose a remembered moment or write something new.":"Opens December 25, "+year+".")+'</p>')+'</div>'+(m?.sourceDate?'<button type="button" data-j3="memory-date" data-date="'+esc(m.sourceDate)+'">Open original day ↗</button>':"")+editButton("favourite",String(year),m?"Edit favourite memory":"Choose favourite memory")+'</article>';
      };
      left.innerHTML=header+'<h2>Three Years of Memories</h2>'+card(2027);
      right.innerHTML=card(2028)+card(2029);
    }
  }
  function openPage(page){
    if(!Object.prototype.hasOwnProperty.call(pages,page))return;
    activePage=page;render();
  }
  let activeDate="";
  function setDate(date){if(!validDate(date)||date>lastDate())return false;activeDate=date;activePage="daily";render(date);return true;}
  function render(date=activeDate||book()?.getDate?.()||today()){
    if(!validDate(date)||date>lastDate())date=today();
    activeDate=date;
    const left=$("bjThreeYearQuestion"),right=$("bjThreeYearAnswers");
    if(!left||!right)return;
    if(activePage!=="daily"){renderExtra(left,right);return;}
    const day=date.slice(5),question=defaultQuestion(day),link=state().links?.[day],habit=link?.kind==="habit"?app.getState().habits?.items?.find(h=>h.id===link.id):null,quest=link?.kind==="quest"?app.getQuestById?.(link.id):null;
    const label=habit?.name||quest?.name||quest?.title;
    left.innerHTML=nav()+'<div class="bj-j3-date-nav"><button type="button" data-j3="prev" aria-label="Previous day">‹</button><input type="date" aria-label="Three-Year Journal date" id="bjThreeYearDate" max="'+lastDate()+'" value="'+date+'"><button type="button" data-j3="next" aria-label="Next day" '+(date===lastDate()?"disabled":"")+'>›</button><button type="button" data-j3="today">Today</button></div>'+
      '<h2>'+esc(new Date(date+"T12:00:00").toLocaleDateString(undefined,{month:"long",day:"numeric"}))+'</h2><p class="bj-j3-question">'+esc(question)+'</p>'+
      '<div class="bj-j3-actions"><button type="button" data-j3="question">Replace question</button><button type="button" data-j3="preset" '+(!text(state().questions?.[day])?"disabled":"")+'>Use preset</button><button type="button" data-j3="import-questions">Import questions</button><button type="button" data-j3="open-day" '+(date>today()?"disabled":"")+'>Open daily page ↗</button></div>'+
      '<p class="bj-j3-hint">2027–2029 · Earlier years appear only when an answer exists. The same calendar date keeps its question. Earlier answers retain their original wording. February 29 has its own page.</p>'+
      '<div class="bj-j3-memory-shortcut">'+editButton("day",date,memories()[date]?"♥ Day to remember · edit":"♡ A day to remember?")+'</div>'+
      duePages().map(item=>'<button class="bj-j3-due" type="button" data-j3="page" data-page="'+item.page+'">'+esc(item.label)+' ↗</button>').join("")+
      '<section class="bj-j3-link"><h3>Optional connection</h3><p>'+esc(label|| (link?"Linked item is no longer available.":"No linked Habit or Quest."))+'</p>'+
      '<button type="button" data-j3="link">Choose connection</button>'+(label?'<button type="button" data-j3="open-link">Open '+esc(link.kind)+' ↗</button>':"")+'</section>'+
      (!unlocked()?'<p class="bj-j3-hint">Writing uses your existing 365 Question Health Talent unlock. Saved answers remain readable.</p><button type="button" data-j3="unlock">See existing unlock ↗</button>':"");
    const rows=compare(date);
    right.innerHTML='<div class="bj-j3-answer-head"><h2>Three little snapshots</h2><button type="button" data-j3="import-answer" '+(!unlocked()||date>today()?"disabled":"")+'>ChatGPT import</button><button type="button" data-j3="import-history" '+(!unlocked()?"disabled":"")+'>Import past answers</button></div>'+
      rows.map(row=>{
        if(!row.date)return '<section class="bj-j3-answer"><h3>'+row.year+'</h3><p class="bj-j3-hint">No February 29 this year.</p></section>';
        const content=row.answer?(window.LifeRPGJournalMarkdown?.render?.(row.answer)||'<p>'+esc(row.answer)+'</p>'):'<p class="bj-j3-hint">'+(row.future?"This date is still ahead.":"No answer yet. Whenever you feel like it.")+'</p>';
        return '<section class="bj-j3-answer'+(row.archived?' bj-j3-archived':'')+'" data-j3-year="'+row.year+'"><header><h3>'+row.year+'</h3>'+(row.archived?'<small>Historical entry</small>':row.date===date?'<small>Selected date</small>':"")+'</header>'+
          (row.question!==question?'<p class="bj-j3-original">Original question: '+esc(row.question)+'</p>':"")+
          '<div class="bj-j3-answer-text">'+content+'</div>'+
          (!row.future&&unlocked()?'<button type="button" data-j3="answer" data-date="'+row.date+'">'+(row.answer?"Edit answer":"Write answer")+'</button>':"")+
          '</section>';
      }).join("");
  }
  function el(tag,value,attrs={}){
    const node=document.createElement(tag);if(value!==undefined)node.textContent=value;
    for(const [k,v] of Object.entries(attrs))if(k==="value")node.value=v;else node.setAttribute(k,v);return node;
  }
  function button(label,fn,attrs={}){const b=el("button",label,{type:"button",...attrs});b.addEventListener("click",fn);return b;}
  function dialog(title){
    if($("bjThreeYearDialog")?.open)return null;
    const d=el("dialog",undefined,{id:"bjThreeYearDialog",class:"bj-writing-dialog","aria-label":title});
    const body=el("div",undefined,{class:"bj-writing-body"}),status=el("p","",{role:"status"}),header=el("div",undefined,{class:"bj-writing-header"});
    header.append(el("h2",title),button("Close",()=>d.close()));d.append(header,body,status);
    document.body.append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();
    return {d,body,status,fail:e=>{status.textContent=e.message||String(e);}};
  }
  function guarded(root,uid){if(app.getState()!==root||account()!==uid)throw Error("Account changed; reopen this form.");}
  function editAnswer(date){
    if(!unlocked()||!validDate(date)||date>today())return;
    const ui=dialog("Answer · "+date);if(!ui)return;
    const {d,body,fail}=ui,root=app.getState(),uid=account(),old=entries()[date],question=promptForDate(date);
    let expected=JSON.stringify(old),retry=false;
    const input=el("textarea",undefined,{rows:"8",maxlength:String(Math.max(12000,text(old?.yearQuestion).length)),value:text(old?.yearQuestion),"aria-label":"Three-Year Journal answer"});
    body.append(el("p",question),input,el("p","Short or long, Markdown is optional. This uses the existing daily reflection reward rules."),
      button("Save answer",()=>{try{
        guarded(root,uid);if(JSON.stringify(entries()[date])!==expected||promptForDate(date)!==question)throw Error("This day changed. Copy your draft and reopen it.");
        if(text(old?.yearQuestion)&&!input.value.trim()&&!window.confirm("Clear this answer? Its historical rewards remain."))return;
        const result=retry&&text(entries()[date]?.yearQuestion)===input.value.trim()
          ?{ok:app.saveState({source:"journal-book-reflection-yearQuestion",suppressUiRefresh:true})!==false}
          :window.LifeRPGJournal?.saveReflectionInBook?.(date,"yearQuestion",input.value);
        if(!result?.ok){expected=JSON.stringify(entries()[date]);retry=true;throw Error("Save failed; keep this draft and retry.");}
        d.close();render();
      }catch(e){fail(e);}}));
  }
  function editQuestion(){
    const ui=dialog("Replace calendar-date question");if(!ui)return;
    const {d,body,fail}=ui,day=activeDate.slice(5),root=app.getState(),uid=account(),old=defaultQuestion(day),input=el("textarea",undefined,{rows:"4",maxlength:"2000",value:old,"aria-label":"Calendar-date question"});
    body.append(el("p","Changes the recurring question for "+day+". Previous answers and their exact questions stay intact."),input,button("Save question",()=>{try{guarded(root,uid);applyQuestions([{day,question:input.value}],{[day]:old});d.close();render();}catch(e){fail(e);}}));
  }
  const importPrompt='I am dictating the exact questions in my physical three-year journal. Preserve my wording and language, do not invent, paraphrase or answer any question. Return only JSON: {"schema":"life-rpg-three-year-questions-v1","questions":[{"date":"MM-DD","question":"exact wording"}]}. Use explicit calendar dates, including 02-29 only if supplied. Ask me about unclear dates.';
  function importQuestions(){
    const ui=dialog("Import dated questions");if(!ui)return;
    const {d,body,status,fail}=ui,root=app.getState(),uid=account(),start=el("input",undefined,{value:activeDate.slice(5),"aria-label":"Undated list start MM-DD"}),raw=el("textarea",undefined,{rows:"7","aria-label":"Questions to import"}),preview=el("div",undefined,{class:"bj-j3-import-preview"}),prompt=el("textarea",undefined,{rows:"3",readonly:"",value:importPrompt,"aria-label":"ChatGPT question extraction prompt"});
    let pending=[],expected={};
    const apply=button("Apply selected questions",()=>{try{guarded(root,uid);const selected=pending.filter(x=>x.check.checked).map(x=>x.row);applyQuestions(selected,expected);d.close();render();}catch(e){fail(e);}});
    apply.disabled=true;
    const invalidate=()=>{pending=[];preview.replaceChildren();apply.disabled=true;};raw.addEventListener("input",invalidate);start.addEventListener("input",invalidate);
    body.append(el("p","Dictate with ChatGPT or paste MM-DD | question lines. An undated list starts at the date below and skips February 29."),prompt,
      button("Copy dictation prompt",async()=>{try{await navigator.clipboard.writeText(importPrompt);status.textContent="Copied.";}catch{prompt.select();status.textContent="Copy the selected prompt manually.";}}),
      el("label","Undated list start (MM-DD)"),start,raw,button("Preview questions",()=>{
        invalidate();try{guarded(root,uid);const rows=parseQuestions(raw.value,start.value);expected={};
          for(const row of rows){const old=defaultQuestion(row.day),check=el("input",undefined,{type:"checkbox"}),label=el("label"),conflict=Boolean(text(state().questions?.[row.day]))&&old!==row.question;
            check.checked=!conflict;expected[row.day]=old;label.append(check,el("strong",row.day),el("span","Current: "+old),el("span","Incoming: "+row.question));preview.append(label);pending.push({row,check});}
          apply.disabled=false;status.textContent=rows.length+" questions previewed. Existing custom questions are unchecked until selected.";
        }catch(e){fail(e);}
      }),preview,apply);
  }
  function importAnswers(){
    const ui=dialog("Import past answers");if(!ui)return;
    const {d,body,status,fail}=ui,root=app.getState(),uid=account();
    const instructions='Ich diktiere meine echten Antworten aus meinem Drei-Jahres-Tagebuch, standardmäßig aus 2026. Übernimm ausschließlich meine Antworten möglichst wortgetreu in der ursprünglichen Sprache. Ordne jede Antwort dem ausdrücklich genannten Kalendertag zu. Verwende das Jahr 2026, sofern ich kein anderes angebe. Leere/übersprungene Tage weglassen, niemals Ergänzungen erfinden. Wenn ich nur eine Tagesnummer angebe, ist Tag 1 der 1. Januar; rechne nach dem Kalender des genannten Jahres. Wenn ein Datum unklar ist, frage nach. Bei einer ausdrücklich diktierten Originalfrage füge optional "question" hinzu, sonst nicht. Gib ausschließlich gültiges JSON zurück: {"schema":"life-rpg-three-year-answers-v1","answers":[{"date":"2026-01-03","answer":"Meine tatsächliche Antwort"}]}.';
    const prompt=el("textarea",undefined,{rows:"5",readonly:"",value:instructions,"aria-label":"ChatGPT answer extraction prompt"});
    const raw=el("textarea",undefined,{rows:"8","aria-label":"Dated answers JSON"}),preview=el("div",undefined,{class:"bj-j3-import-preview"});
    let pending=[];
    const apply=button("Import selected answers",()=>{try{
      guarded(root,uid);
      const selected=pending.filter(p=>p.check.checked).map(p=>({...p,replace:p.conflict}));
      if(!selected.length)throw Error("Select answers to import.");
      if(selected.some(p=>p.conflict)&&!window.confirm("Replace the selected existing answers? Unselected answers stay unchanged."))return;
      const count=applyAnswers(selected);d.close();render();app.showToast?.(count+" answers imported.");
    }catch(e){fail(e);}});
    apply.disabled=true;
    const invalidate=()=>{pending=[];preview.replaceChildren();apply.disabled=true;};raw.addEventListener("input",invalidate);
    body.append(el("p","Dictate several days in ChatGPT, then paste its JSON here. Empty days stay hidden; importing does not award XP."),prompt,
      button("Copy dictation prompt",async()=>{try{await navigator.clipboard.writeText(instructions);status.textContent="Copied.";}catch{prompt.select();status.textContent="Copy the selected prompt manually.";}}),
      raw,button("Preview answers",()=>{invalidate();try{
        guarded(root,uid);
        for(const row of parseAnswers(raw.value)){
          const plan=answerPlan(row),check=el("input",undefined,{type:"checkbox"}),label=el("label");
          check.checked=!plan.conflict&&!plan.same;check.disabled=plan.same;
          label.append(check,el("strong",row.date+(plan.same?" · Already imported":plan.conflict?" · Existing answer":" · New answer")),el("span","Question: "+plan.question));
          if(plan.conflict)label.append(el("span","Current: "+promptForDate(row.date)+" — "+plan.old.yearQuestion));
          label.append(el("span","Incoming: "+row.answer));preview.append(label);pending.push({...plan,check});
        }
        apply.disabled=!pending.some(p=>!p.same);status.textContent=pending.length+" answers previewed. Existing answers are not selected automatically.";
      }catch(e){fail(e);}}),preview,apply);
  }
  function editExtra(kind,id){
    if(!unlocked()||!canWrite(kind,id))return;
    const ui=dialog(kind==="vision"?id==="end"?"Where am I now?":id==="historical"?"My earlier vision":"Where do I see myself in three years?":kind==="day"?"A day to remember · "+id:"Favourite memory · "+id);
    if(!ui)return;
    const {d,body,status,fail}=ui,root=app.getState(),uid=account(),old=recordOf(kind,id),expected=JSON.stringify(old);
    const input=el("textarea",undefined,{rows:"8",maxlength:"12000",value:kind==="vision"?text(old):text(old?.note),"aria-label":kind==="vision"?"Vision reflection":"Memory text"});
    let photo=safePhoto(old?.photo)?old.photo:"",sourceDate=old?.sourceDate||"",loading=false,serial=0;
    const save=button("Save "+(kind==="vision"?"reflection":"memory"),()=>{try{
      guarded(root,uid);saveExtra(kind,id,kind==="vision"?input.value:{note:input.value,photo,sourceDate},expected);d.close();render();
    }catch(error){fail(error);}});
    if(kind==="favourite"){
      const pick=el("select",undefined,{"aria-label":"Choose a remembered day"});
      pick.append(el("option","Write a new memory",{value:""}));
      Object.entries(memories()).filter(([date])=>validDate(date)&&date.slice(0,4)===String(id)).sort(([a],[b])=>a.localeCompare(b)).forEach(([date,m])=>pick.append(el("option",date+" · "+(text(m?.note).slice(0,90)||"Remembered day"),{value:date})));
      body.append(pick,button("Use selected memory",()=>{
        if(!pick.value){sourceDate="";status.textContent="Writing a new memory.";return;}
        const m=memories()[pick.value];if(!m)return;
        if((input.value||photo)&&!window.confirm("Replace the current draft with this remembered day?"))return;
        serial++;loading=false;save.disabled=false;sourceDate=pick.value;input.value=text(m.note);photo=safePhoto(m.photo)?m.photo:"";renderPhoto();status.textContent="Memory copied into this draft. The original day is unchanged.";
      }));
    }
    body.append(input);
    let renderPhoto=()=>{};
    if(kind!=="vision"){
      const file=el("input",undefined,{type:"file",accept:"image/jpeg,image/png,image/webp","aria-label":"Memory photo"}),preview=el("div",undefined,{class:"bj-j3-photo-preview"});
      renderPhoto=()=>{
        preview.replaceChildren();if(photo){const img=el("img",undefined,{src:photo,alt:"Selected memory photo",class:"bj-j3-memory-photo"});preview.append(img,button("Remove photo",()=>{serial++;loading=false;save.disabled=false;photo="";file.value="";renderPhoto();}));}
      };
      file.addEventListener("change",async()=>{
        if(!file.files?.[0])return;
        const token=++serial;loading=true;save.disabled=true;status.textContent="Preparing photo…";
        try{const src=await preparePhoto(file.files[0]);if(token!==serial||!d.open)return;guarded(root,uid);photo=src;renderPhoto();status.textContent="Photo ready.";}
        catch(error){if(token===serial&&d.open)fail(error);}
        finally{if(token===serial){loading=false;save.disabled=false;file.value="";}}
      });
      body.append(el("p","Optional photo · resized for journal storage."),file,preview);renderPhoto();
    }
    body.append(save);
    if(old!==undefined)body.append(button("Remove "+(kind==="vision"?"reflection":"memory"),()=>{try{
      if(loading||!window.confirm("Remove this saved item? Other journal entries are unchanged."))return;
      guarded(root,uid);saveExtra(kind,id,null,expected);d.close();render();
    }catch(error){fail(error);}}));
  }
  function editLink(){
    const ui=dialog("Optional connection");if(!ui)return;
    const {d,body,fail}=ui,day=activeDate.slice(5),root=app.getState(),uid=account(),select=el("select",undefined,{"aria-label":"Habit or Quest connection"}),old=state().links?.[day];
    select.append(el("option","No connection",{value:""}));
    const links=[...(root.habits?.items||[]).filter(h=>h.active!==false).map(h=>({kind:"habit",id:h.id,name:h.name})),...(app.getQuestCatalog?.()||[]).map(q=>({kind:"quest",id:q.id,name:q.name||q.title}))];
    links.forEach((v,i)=>select.append(el("option",v.kind+": "+v.name,{value:String(i)})));
    const index=links.findIndex(x=>x.kind===old?.kind&&x.id===old?.id);if(index>=0)select.value=String(index);
    body.append(el("p","A shortcut only. Saving or answering never completes the Habit or Quest."),select,button("Save connection",()=>{try{guarded(root,uid);setLink(day,select.value===""?null:links[Number(select.value)]);d.close();render();}catch(e){fail(e);}}));
  }
  function bind(){
    const view=$("view-bullet-journal");
    if(!view||view.dataset.j3Bound)return;view.dataset.j3Bound="true";
    view.addEventListener("change",e=>{if(e.target.id==="bjThreeYearDate"&&!setDate(e.target.value))render();});
    view.addEventListener("click",e=>{
      const b=e.target.closest?.("[data-j3]");if(!b)return;
      const action=b.dataset.j3,day=activeDate.slice(5);
      if(action==="page")openPage(b.dataset.page);
      else if(action==="extra-edit")editExtra(b.dataset.kind,b.dataset.id);
      else if(action==="memory-date")setDate(b.dataset.date);
      else if(action==="prev"||action==="next"){const d=new Date(activeDate+"T12:00:00");d.setDate(d.getDate()+(action==="prev"?-1:1));setDate(key(d));}
      else if(action==="today")setDate(today());
      else if(action==="question")editQuestion();
      else if(action==="preset"){try{applyQuestions([{day,question:null}]);render();}catch(err){app.showToast?.(err.message);}}
      else if(action==="answer")editAnswer(b.dataset.date);
      else if(action==="import-questions")importQuestions();
      else if(action==="open-day"&&activeDate<=today())book()?.open?.(activeDate);
      else if(action==="import-history"&&unlocked())importAnswers();
      else if(action==="import-answer"&&activeDate<=today())window.LifeRPGPersonalWriting?.openImport?.(activeDate,date=>{if(validDate(date)&&date<=today())setDate(date);else render();});
      else if(action==="link")editLink();
      else if(action==="open-link"){
        const link=state().links?.[day];
        if(link?.kind==="habit")window.LifeRPGHabits?.openFromJournal?.(link.id,activeDate);
        else if(link?.kind==="quest"&&app.getQuestById?.(link.id)){app.showView?.("quests");requestAnimationFrame(()=>[...document.querySelectorAll("[data-quest-id]")].find(x=>x.dataset.questId===link.id)?.scrollIntoView?.({block:"center"}));}
      }else if(action==="unlock"){app.showView?.("skills");window.LifeRPGSkills?.selectTalentRealm?.("Health");}
    });
  }
  window.LifeRPGThreeYearJournal={preset,defaultQuestion,promptForDate,compare,duePages,recordOf,saveExtra,canWrite,openPage,parseAnswers,answerPlan,applyAnswers,parseQuestions,applyQuestions,setLink,render,setDate,bind,validDate};
})();
