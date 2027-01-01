(() => {
  "use strict";
  const app=window.LifeRPGApp;
  const prompts=Object.freeze([
    "Take ten quiet minutes to meditate or listen to a guided practice.",
    "Walk for half an hour without distractions; notice where your thoughts go.",
    "Read the opening pages of a nonfiction book that interests you.",
    "Make your social feeds a little kinder by removing accounts that drain you.",
    "Write three encouraging statements and say them to yourself today.",
    "Plan an enjoyable solo evening, perhaps a meal just for yourself.",
    "Try a day away from social media and notice what feels different.",
    "Take a small step toward something you have been putting off.",
    "Make room for a day of restorative activities that feel right for you.",
    "Spend thirty minutes making something purely for enjoyment.",
    "Practise saying no to something you do not have room for.",
    "Try a gentle stretching session, adapting the length to your comfort.",
    "Write three specific things you appreciate about yourself.",
    "Explore a new podcast episode that might offer a fresh perspective.",
    "Visit a place nearby that you have not explored before.",
    "Choose a corner of your home and make it feel calmer.",
    "Pause to breathe slowly and comfortably for a few minutes.",
    "Collect little self-care ideas in a jar or your Feel-Good Pages.",
    "Make a generous list of things you are grateful for.",
    "Take a short movement break and gently loosen your shoulders and limbs.",
    "Choose three manageable little tasks and give them your attention.",
    "Make a playlist of songs that reliably brighten your mood.",
    "Give yourself a small treat, something bought, made or simply enjoyed.",
    "Learn a little about a subject you have always been curious about.",
    "Write a letter addressed to your future self.",
    "Watch a documentary about something new to you.",
    "Make time for a soothing evening ritual, such as a gentle face massage.",
    "Name five qualities or details you like about yourself.",
    "Set aside ten minutes with no task, goal or expectation.",
    "Enjoy a meal with attention to its taste, texture and how you feel."
  ]);
  const labels=["Quiet mind","Mindful walk","New book","Kinder feed","Affirmations","Solo evening","Offline day","Small courage","Self-care","Create","Say no","Stretch","Self-kindness","New podcast","Explore","Calm corner","Breathe","Care ideas","Gratitude","Move gently","Small tasks","Happy music","Little treat","Learn","Future letter","Documentary","Evening ritual","Self-love","Do nothing","Mindful meal"];
  const obj=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
  const get=()=>obj(app.getState().journal?.growthChallengeV1);
  const runs=()=>obj(get().runs);
  const validDay=n=>Number.isInteger(n)&&n>=1&&n<=prompts.length;
  const text=v=>typeof v==="string"?v:"";
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
  const count=run=>prompts.reduce((n,_,i)=>n+(obj(run?.days)[i+1]?.completed===true?1:0),0);
  const nextDay=run=>prompts.findIndex((_,i)=>obj(run?.days)[i+1]?.completed!==true)+1||30;
  function persist(next){
    const journal=app.getState().journal;if(!journal)throw Error("Journal unavailable.");
    const old=journal.growthChallengeV1;
    journal.growthChallengeV1={...next,schemaVersion:1};
    try{if(app.saveState({source:"journal-growth-challenge",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Could not save your challenge. Your previous progress is unchanged.");}
    catch(e){if(old===undefined)delete journal.growthChallengeV1;else journal.growthChallengeV1=old;throw e;}
  }
  function start(){
    const state=get(),id=window.crypto?.randomUUID?.()||"growth-"+Date.now()+"-"+Math.random().toString(36).slice(2);
    const run={id,startedOn:today(),createdAt:Date.now(),days:{}};
    persist({...state,activeId:id,runs:{...runs(),[id]:run}});
    return id;
  }
  function update(id,day,patch,expected=JSON.stringify(obj(runs()[id]?.days)[day])){
    const run=runs()[id];if(!run||!validDay(day))throw Error("Challenge day unavailable.");
    const old=obj(run.days)[day];
    if(JSON.stringify(old)!==expected)throw Error("This day changed. Reopen it before saving.");
    if(!patch||typeof patch!=="object")throw Error("Invalid change.");
    if("completed" in patch&&typeof patch.completed!=="boolean")throw Error("Invalid completion.");
    if("note" in patch&&(typeof patch.note!=="string"||patch.note.length>12000))throw Error("Write up to 12,000 characters.");
    const note="note" in patch?patch.note.trim():text(old?.note);
    const completed="completed" in patch?patch.completed:old?.completed===true;
    if(note===text(old?.note)&&completed===(old?.completed===true))return false;
    const days={...obj(run.days)};
    if(!completed&&!note)delete days[day];
    else days[day]={...obj(old),note,completed,completedOn:completed?(old?.completedOn||today()):null,updatedAt:Date.now()};
    persist({...get(),runs:{...runs(),[id]:{...run,days}}});
    return true;
  }
  const $=id=>document.getElementById(id);
  let selectedId=null,selectedDay=1,owner=null;
  function render(){
    const left=$("bjGrowthChallengeLeft"),right=$("bjGrowthChallengeRight");if(!left||!right)return;
    const root=app.getState(),all=runs();
    if(owner!==root){owner=root;selectedId=null;selectedDay=1;}
    if(!Object.prototype.hasOwnProperty.call(all,selectedId)){selectedId=all[get().activeId]?get().activeId:Object.keys(all)[0]||null;selectedDay=nextDay(all[selectedId]);}
    const run=all[selectedId],done=count(run),entry=obj(run?.days)[selectedDay];
    const options=Object.entries(all).sort(([,a],[,b])=>a.createdAt-b.createdAt).map(([id,r],i)=>'<option value="'+esc(id)+'" '+(id===selectedId?"selected":"")+'>Round '+(i+1)+' · '+esc(r.startedOn)+' · '+count(r)+'/30</option>').join("");
    left.innerHTML='<div class="bj-growth-toolbar">'+(run?'<label>Challenge round<select aria-label="Challenge round" data-growth-round>'+options+'</select></label>':"")+
      '<button type="button" data-growth-action="start">'+(run?"Start another round":"Start challenge")+'</button></div>'+
      '<p class="bj-growth-progress" role="status">'+(run?done+' of 30 activities completed':"Start whenever you feel like it.")+'</p>'+
      '<progress max="30" value="'+done+'" aria-label="Challenge progress"></progress>'+
      '<div class="bj-growth-grid" aria-label="30 challenge days">'+prompts.map((prompt,i)=>{
        const n=i+1,d=obj(run?.days)[n],done=d?.completed===true;
        return '<button type="button" data-growth-day="'+n+'" aria-label="Day '+n+': '+esc(prompt)+(done?", completed":"")+'" aria-pressed="'+(selectedDay===n)+'" class="'+(done?"is-complete":"")+'"><span class="bj-growth-number">'+n+' <span aria-hidden="true">'+(done?"✓":d?.note?"·":"")+'</span></span><span class="bj-growth-label">'+labels[i]+'</span></button>';
      }).join("")+'</div><p class="bj-growth-hint">Choose any day. There is no deadline or lost progress when you take a break.</p>';
    right.innerHTML='<section class="bj-growth-detail"><small>Day '+selectedDay+' of 30</small><h2>'+esc(prompts[selectedDay-1])+'</h2>'+
      (run?'<div class="bj-growth-controls"><button type="button" data-growth-action="toggle" aria-pressed="'+(entry?.completed===true)+'">'+(entry?.completed===true?"✓ Completed · undo":"Mark complete")+'</button><button type="button" data-growth-action="note">'+(entry?.note?"Edit note":"Add note")+'</button></div>'+
      (entry?.completed===true&&entry.completedOn?'<p class="bj-growth-hint">Completed '+esc(entry.completedOn)+'</p>':"")+
      (entry?.note?'<p class="bj-growth-note">'+esc(entry.note)+'</p>':"")+(done===30?'<p class="bj-growth-finished">You completed all 30 activities. Keep this round as a little reminder of your growth.</p>':""):'<p class="bj-growth-hint">Start a round to record your progress and notes.</p>')+
      '<div class="bj-growth-controls"><button type="button" data-growth-action="prev" '+(selectedDay===1?"disabled":"")+'>‹ Previous day</button><button type="button" data-growth-action="next" '+(selectedDay===30?"disabled":"")+'>Next day ›</button>'+(run&&done<30?'<button type="button" data-growth-action="continue">Next unfinished</button>':"")+'</div><p role="status" id="bjGrowthStatus"></p></section>';
  }
  function noteDialog(){
    const id=selectedId,day=selectedDay,root=app.getState(),entry=obj(runs()[id]?.days)[day],expected=JSON.stringify(entry);
    if(!runs()[id])return;
    $("bjGrowthNoteDialog")?.remove();
    const dialog=document.createElement("dialog");dialog.id="bjGrowthNoteDialog";dialog.className="bj-fg-dialog bj-growth-dialog";
    dialog.innerHTML='<form><h2>Day '+day+' · My note</h2><label>Personal note<textarea name="note" maxlength="12000" rows="7"></textarea></label><p role="status"></p><div class="bj-growth-controls"><button type="button" data-cancel>Cancel</button><button type="submit">Save note</button></div></form>';
    const form=dialog.querySelector("form");form.elements.note.value=text(entry?.note);
    dialog.querySelector("[data-cancel]").onclick=()=>dialog.close();
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    form.addEventListener("submit",e=>{e.preventDefault();try{if(root!==app.getState()||JSON.stringify(obj(runs()[id]?.days)[day])!==expected)throw Error("This day changed. Reopen the form before saving.");update(id,day,{note:form.elements.note.value},expected);dialog.close();render();}catch(err){dialog.querySelector("[role=status]").textContent=err.message;}});
    document.body.append(dialog);dialog.showModal();
  }
  function bind(){
    const view=$("bjBookGrowthChallengeSpread");if(!view||view.dataset.growthBound)return;view.dataset.growthBound="true";
    view.addEventListener("change",e=>{if(e.target.matches("[data-growth-round]")&&runs()[e.target.value]){selectedId=e.target.value;selectedDay=nextDay(runs()[selectedId]);render();}});
    view.addEventListener("click",e=>{
      const b=e.target.closest?.("button");if(!b)return;
      if(b.dataset.growthDay){selectedDay=Number(b.dataset.growthDay);render();return;}
      try{
        const action=b.dataset.growthAction,run=runs()[selectedId];
        if(action==="start"){if(run&&!window.confirm("Start a new round? Your earlier rounds and notes will stay available."))return;selectedId=start();selectedDay=1;}
        else if(action==="toggle"&&run)update(selectedId,selectedDay,{completed:obj(run.days)[selectedDay]?.completed!==true});
        else if(action==="note"&&run){noteDialog();return;}
        else if(action==="prev")selectedDay=Math.max(1,selectedDay-1);
        else if(action==="next")selectedDay=Math.min(30,selectedDay+1);
        else if(action==="continue"&&run)selectedDay=nextDay(run);
        else return;
        render();
      }catch(err){const status=$("bjGrowthStatus");if(status)status.textContent=err.message;}
    });
  }
  window.LifeRPGGrowthChallenge={prompts,runs,start,update,count,nextDay,render,bind};
})();
