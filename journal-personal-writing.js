/* Personal Journal phase 4: optional writing prompts and explicit, local JSON import. */
(() => {
  "use strict";
  const SCHEMA="life-rpg-personal-journal-v1";
  const SECTIONS={accomplishments:"Accomplishments",highlights:"Highlights",onMyMind:"Mind dump",insights:"Insights",ideas:"Ideas",
    gratitude:"Gratitude",smallWin:"Tiny wins & things I’m proud of",glimmers:"Little glimmers",hardThing:"Something that felt difficult",
    selfCare:"Self-care",selfCompassion:"Self-compassion",moodReflection:"How today felt",energySources:"What filled me",energyDrains:"What drained me",
    lifeBeyondWork:"Life beyond work",protectingMyPeace:"Protecting my peace",lettingGo:"Letting go",lookingForward:"Looking forward"};
  // Reuse the pre-existing reflection and daily-spread fields rather than creating duplicate notes.
  const NATIVE_SECTIONS={gratitude:"gratitude",smallWin:"smallWin",hardThing:"hardThing",glimmers:"happyMomentsText"};
  const EVENING_FIELDS=["gratitude","glimmers","smallWin","selfCare","selfCompassion","moodReflection","energySources","energyDrains","lifeBeyondWork","protectingMyPeace","lettingGo","lookingForward","onMyMind","hardThing"];
  const EVENING={
    mood:["Mood","How was my mood today?","Very low","Very good"],
    stress:["Stress","How stressed do I feel right now?","Relaxed","Very stressed"],
    energy:["Energy","How much energy do I have left?","Exhausted","Lots of energy"],
    physicalTension:["Physical tension","How much physical tension do I feel?","None","Very strong"],
    switchingOff:["Switching off","How well can I let go of work or obligations?","Not at all","Very well"],
    joy:["Joy","How much joy did I experience today?","Very little","A lot"]
  };
  const FIELD_LABELS={reflection:"Notes & thoughts",...SECTIONS,evening:"Evening check-out",promptAnswers:"Prompt answers",yearQuestion:"Three-Year Journal answer",taskSuggestions:"Task suggestions · not tasks"};
  const BUILTINS=[
    ["checkout","Quick Check-out",["What did I accomplish today?","What is still on my mind?","What can wait until tomorrow?"]],
    ["daily","Daily Reflection",["How did today feel?","What went well, even in a small way?","What did I learn?"]],
    ["brain","Brain Dump",["What is taking up space in my mind?","What do I want to remember?","Is there anything I can let go of?"]],
    ["self","Self Discovery",["What mattered to me today?","What gave me energy or drained it?","What would I like to understand about myself?"]],
    ["cozy","Cozy Memories",["What little moment felt cozy?","What made me smile?","What memory do I want to keep?"]]
  ].map(([id,name,questions])=>({id:"builtin-"+id,name,questions:questions.map((question,i)=>({id:"builtin-"+id+"-"+(i+1),question}))}));
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const own=(o,k)=>Object.hasOwn(o,k);
  const copy=v=>JSON.parse(JSON.stringify(v));
  const nonempty=v=>typeof v==="string"&&v.trim()!=="";
  const clean=v=>v.trim().replace(/\r\n?/g,"\n");
  const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
  function validDate(v){
    if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    const d=new Date(v+"T12:00:00");return Number.isFinite(+d)&&d.getFullYear()===Number(v.slice(0,4))&&d.getMonth()+1===Number(v.slice(5,7))&&d.getDate()===Number(v.slice(8,10));
  }
  function validate(raw,knownIds=new Set()){
    if(typeof raw==="string"){if(raw.length>120000)throw Error("JSON is too large (120,000 characters maximum).");try{raw=JSON.parse(raw.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i,"$1"));}catch{throw Error("Invalid JSON. Paste one complete JSON object.");}}
    if(!record(raw))throw Error("Expected one JSON object.");
    if(raw.schema!==SCHEMA)throw Error("Incorrect schema. Expected "+SCHEMA+".");
    if(!validDate(raw.date))throw Error("Invalid date. Use a real YYYY-MM-DD calendar date.");
    const warnings=[],out={schema:SCHEMA,date:raw.date};
    const unknown=(obj,allowed,path)=>{for(const key of Object.keys(obj))if(!allowed.includes(key))warnings.push("Ignored "+path+key);};
    const string=(v,path,max=4000,preserve=false)=>{if(typeof v!=="string")throw Error(path+" must be text.");if(v.length>max)throw Error(path+" is too long (max "+max+").");return preserve?v:clean(v);};
    const array=(v,path)=>{if(!Array.isArray(v)||v.length>50)throw Error(path+" must be an array of at most 50 items.");return v;};
    unknown(raw,["schema","date","reflection","sections","evening","promptAnswers","yearQuestion","taskSuggestions"],"");
    if(own(raw,"reflection")){const v=string(raw.reflection,"reflection",60000,true);if(nonempty(v))out.reflection=v;}
    if(own(raw,"sections")){
      if(!record(raw.sections))throw Error("sections must be an object.");
      unknown(raw.sections,Object.keys(SECTIONS),"sections.");
      for(const key of Object.keys(SECTIONS))if(own(raw.sections,key)){
        const items=array(raw.sections[key],"sections."+key).map((v,i)=>string(v,key+"["+i+"]",4000,true)).filter(nonempty);
        if(items.length)(out.sections||={})[key]=items;
      }
    }
    if(own(raw,"evening")){
      if(!record(raw.evening))throw Error("evening must be an object.");
      unknown(raw.evening,Object.keys(EVENING),"evening.");
      for(const key of Object.keys(EVENING))if(own(raw.evening,key)){
        const value=raw.evening[key];
        if(value===null)continue;
        if(!Number.isInteger(value)||value<1||value>5)throw Error("evening."+key+" must be an integer from 1 to 5 or omitted.");
        (out.evening||={})[key]=value;
      }
    }
    if((out.evening||Object.keys(out.sections||{}).some(k=>EVENING_FIELDS.includes(k)))&&out.date>localToday())throw Error("An evening reflection must be dated today or earlier.");
    if(own(raw,"promptAnswers")){
      const items=array(raw.promptAnswers,"promptAnswers").map((v,i)=>{
        const path="promptAnswers["+i+"]";if(!record(v))throw Error(path+" must be an object.");
        unknown(v,["question","answer","promptId"],path+".");
        const question=string(v.question,path+".question",500),answer=string(v.answer,path+".answer",12000,true);
        const item={question,answer};if(own(v,"promptId")){
          const id=string(v.promptId,path+".promptId",160);
          if(knownIds.has(id))item.promptId=id;else warnings.push("Ignored unknown prompt ID in "+path);
        }
        if(!question&&nonempty(answer))throw Error(path+" needs a question.");return nonempty(answer)?item:null;
      }).filter(Boolean);if(items.length)out.promptAnswers=items;
    }
    if(own(raw,"yearQuestion")){
      const value=raw.yearQuestion;if(!record(value))throw Error("yearQuestion must contain question and answer.");
      unknown(value,["question","answer"],"yearQuestion.");
      const question=string(value.question,"yearQuestion.question",2000,true),answer=string(value.answer,"yearQuestion.answer",12000,true);
      if(!nonempty(question))throw Error("yearQuestion requires the exact question.");
      if(nonempty(answer))out.yearQuestion={question,answer};
    }
    if(own(raw,"taskSuggestions")){
      const items=array(raw.taskSuggestions,"taskSuggestions").map((v,i)=>{
        const path="taskSuggestions["+i+"]";if(!record(v))throw Error(path+" must be an object.");
        unknown(v,["title","action","dueDate","durationMinutes","project"],path+".");
        const title=string(v.title,path+".title",500);if(!title)throw Error(path+" needs a title.");
        if(!["create","complete"].includes(v.action))throw Error(path+".action must be create or complete.");
        const item={title,action:v.action};
        if(own(v,"dueDate")){if(!validDate(v.dueDate))throw Error(path+".dueDate is invalid.");item.dueDate=v.dueDate;}
        if(own(v,"durationMinutes")){if(!Number.isSafeInteger(v.durationMinutes)||v.durationMinutes<=0)throw Error(path+".durationMinutes must be a positive integer.");item.durationMinutes=v.durationMinutes;}
        if(own(v,"project")){const project=string(v.project,path+".project",500);if(project)item.project=project;}
        return item;
      });if(items.length)out.taskSuggestions=items;
    }
    if(Object.keys(out).length===2)throw Error("No non-empty importable content.");
    if(JSON.stringify(out).length>100000)throw Error("Import exceeds the daily content limit.");
    return {payload:out,warnings};
  }
  // Deterministic canonical order including nested objects; no raw payload stored in receipts.
  const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':record(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
  async function fingerprint(payload){
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(payload)));
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  }
  const uuid=()=>crypto.randomUUID();
  const dataOf=entry=>record(entry?.personalJournalV1)?entry.personalJournalV1:{};
  const list=(v)=>Array.isArray(v)?v:[];
  const nativeText=(entry,key)=>{const v=key==="glimmers"?entry?.dailySpreadV1?.happyMomentsText:entry?.[NATIVE_SECTIONS[key]];return typeof v==="string"?v:"";};
  function addText(before,items){
    let out=before;for(const value of items)if(!("\n\n"+clean(out)+"\n\n").includes("\n\n"+clean(value)+"\n\n"))out+=(out?"\n\n":"")+value;return out;
  }
  const stripId=({id,...value})=>value;
  const comparable=v=>typeof v==="string"?clean(v):canonical(stripId(v));
  const identity=(field,v)=>field==="promptAnswers"?(v.promptId||v.question.trim().toLowerCase()):v.action+"\n"+v.title.trim().toLowerCase();
  function makePlan(entry,payload,mode,choices={},newId=uuid){
    if(!["append","merge","replace"].includes(mode))throw Error("Choose an import mode.");
    const prior=dataOf(entry), next={...prior}, native={}, conflicts=[], shown=[];
    const decide=(key,label,before,incoming,single=false)=>{
      const choice=["old","new",...(single?[]:["both"])].includes(choices[key])?choices[key]:"";
      conflicts.push({key,label,before,incoming,choice,single});
      return choice||(single?"old":"both");
    };
    let reflection=typeof entry?.bookNote==="string"?entry.bookNote:"";
    if(payload.reflection){
      const incoming=payload.reflection,before=reflection;
      if(mode==="replace"||!nonempty(before))reflection=incoming;
      else if(mode==="append")reflection=addText(before,[incoming]);
      else if(addText(before,[incoming])!==before){
        const selected=decide("reflection",FIELD_LABELS.reflection,before,incoming);
        reflection=selected==="old"?before:selected==="new"?incoming:before+"\n\n"+incoming;
      }
      shown.push({field:"reflection",before,after:reflection});
    }
    for(const key of Object.keys(SECTIONS)){
      if(!payload.sections?.[key]?.length)continue;
      const incoming=payload.sections[key];
      if(own(NATIVE_SECTIONS,key)){
        const field=NATIVE_SECTIONS[key],before=nativeText(entry,key),values=[...new Set(incoming)];
        const after=mode==="replace"?values.join("\n\n"):addText(before,values);
        if(key==="glimmers")native.dailySpreadV1={...entry?.dailySpreadV1,happyMomentsText:after};
        else native[field]=after;
        shown.push({field:key,before,after});
      }else{
        const before=list(prior.sections?.[key]);
        const after=mode==="replace"?[...new Set(incoming)]:[...new Set([...before,...incoming])];
        next.sections={...next.sections,[key]:after};shown.push({field:key,before,after});
      }
    }
    if(payload.evening){
      const before=record(prior.evening)?prior.evening:{},after={...before};
      for(const [key,value] of Object.entries(payload.evening)){
        if(!own(EVENING,key))continue;
        if(own(before,key)&&before[key]!==value&&mode!=="replace"){
          if(decide("evening:"+key,EVENING[key][0],before[key],value,true)==="old")continue;
        }
        after[key]=value;
      }
      next.evening=after;shown.push({field:"evening",before,after});
    }
    for(const field of ["promptAnswers","taskSuggestions"]){
      if(!payload[field]?.length)continue;
      const before=list(prior[field]), incoming=payload[field];
      let after=mode==="replace"?[]:before.slice();
      for(const v of incoming){
        const exact=(mode==="replace"?before:after).find(x=>comparable(x)===comparable(v));
        if(exact){if(mode==="replace"&&!after.some(x=>x.id===exact.id))after.push(exact);continue;}
        const same=after.filter(x=>identity(field,x)===identity(field,v));
        if(mode==="merge"&&same.length){
          const key=field+":"+identity(field,v)+":"+canonical(v);
          const choice=decide(key,FIELD_LABELS[field],same.map(stripId),v);
          if(choice==="old")continue;
          if(choice==="new"){const first=same[0];after=after.filter(x=>!same.includes(x));after.push({...v,id:first.id||newId()});continue;}
        }
        after.push({...v,id:newId()});
      }
      next[field]=after;shown.push({field,before,after});
    }
    let yearAnswer;
    if(payload.yearQuestion){
      const incoming=payload.yearQuestion;
      const before=nonempty(entry?.yearQuestion)?{question:entry.yearQuestionPrompt||window.LifeRPGThreeYearJournal?.promptForDate?.(payload.date)||window.LifeRPGJournal?.reflectionPromptFor?.("yearQuestion",payload.date),answer:entry.yearQuestion}:null;
      if(before&&before.question!==incoming.question)throw Error("The existing Three-Year answer belongs to a different question. Deselect this field or import it as a regular prompt answer; the original is preserved.");
      yearAnswer=incoming;
      if(before){
        if(addText(before.answer,[incoming.answer])===before.answer)yearAnswer=before;
        else if(mode==="append")yearAnswer={question:before.question,answer:before.answer+"\n\n"+incoming.answer};
        else if(mode==="merge"){
          const choice=decide("yearQuestion",FIELD_LABELS.yearQuestion,before,incoming);
          yearAnswer=choice==="old"?before:choice==="new"?incoming:{question:before.question,answer:before.answer+"\n\n"+incoming.answer};
        }
      }
      if(yearAnswer.answer.length>Math.max(12000,before?.answer.length||0))throw Error("Three-Year answer exceeds the 12,000-character limit.");
      shown.push({field:"yearQuestion",before,after:yearAnswer});
    }
    if(JSON.stringify(next).length+JSON.stringify(native).length+reflection.length+(yearAnswer?.answer.length||0)>300000)throw Error("This day exceeds the journal storage limit. Keep your existing entry and import fewer areas.");
    return {reflection,next,native,shown,conflicts,yearAnswer};
  }
  const app=()=>window.LifeRPGApp;
  const account=()=>window.LifeRPGCloudStatus?.snapshot()?.uid||null;
  const allCollections=root=>[...BUILTINS,...list(root.journal?.personalPromptCollectionsV1)];
  function knownIds(root){
    const ids=new Set(allCollections(root).flatMap(c=>list(c.questions).map(q=>q.id)));
    // A deleted custom question can still be identified by its historical answer.
    for(const entry of Object.values(root.journal?.entries||{}))for(const answer of list(dataOf(entry).promptAnswers))if(nonempty(answer.promptId))ids.add(answer.promptId);
    return ids;
  }
  const currentEntry=(root,day)=>root.journal.entries[day];
  function transaction(root,uid,day,expected,next,source){
    if(app().getState()!==root||account()!==uid)throw Error("Account changed. Close this form and open it again.");
    const prior=currentEntry(root,day);
    if(JSON.stringify(prior)!==expected)throw Error("This day changed. Preview again before saving.");
    root.journal.entries[day]=next;
    try{if(app().saveState({source,recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Save failed. Nothing was imported.");}
    catch(error){if(prior===undefined)delete root.journal.entries[day];else root.journal.entries[day]=prior;throw error;}
    // Refresh the derived tracker only after the journal transaction succeeded.
    try{window.LifeRPGHabits?.render?.();}catch(error){console.warn("Habit tracker refresh failed",error);}
  }
  const nextEntry=(entry,day)=>({...entry,date:day,createdAt:entry?.createdAt??Date.now(),updatedAt:Date.now()});
  function readingRows(entry){
    const data=dataOf(entry),rows=[];
    if(record(data.evening)&&Object.keys(EVENING).some(key=>Number.isInteger(data.evening[key])))rows.push({field:"evening",ratings:data.evening,label:"Evening check-out · separate from morning",text:formatEvening(data.evening)});
    for(const key of Object.keys(SECTIONS))if(!own(NATIVE_SECTIONS,key)&&list(data.sections?.[key]).length)rows.push({field:key,label:SECTIONS[key],text:data.sections[key].map(x=>"• "+x).join("\n")});
    for(const answer of list(data.promptAnswers))if(nonempty(answer.answer))rows.push({label:answer.question,text:answer.answer});
    if(list(data.taskSuggestions).length)rows.push({label:FIELD_LABELS.taskSuggestions,text:data.taskSuggestions.map(x=>"• "+formatItem(x)).join("\n")});
    return rows;
  }
  function formatItem(v){
    if(typeof v==="string")return v;
    if(v.question!==undefined)return v.question+"\n"+v.answer;
    return [v.title,v.action,v.dueDate,v.durationMinutes? v.durationMinutes+" min":"",v.project].filter(Boolean).join(" · ");
  }
  const formatEvening=v=>Object.entries(EVENING).filter(([k])=>Number.isInteger(v?.[k])&&v[k]>=1&&v[k]<=5).map(([k,meta])=>meta[0]+": "+v[k]+"/5 ("+meta[2]+" → "+meta[3]+")").join("\n");
  const formatted=v=>Array.isArray(v)?v.map(formatItem).join("\n\n"):record(v)?(Object.keys(v).some(k=>own(EVENING,k))?formatEvening(v):formatItem(v)):String(v??"");
  function copyPrompt(day,root){
    const contract={schema:SCHEMA,date:day,reflection:"...",sections:Object.fromEntries(Object.keys(SECTIONS).map(k=>[k,["..."]])),evening:Object.fromEntries(Object.keys(EVENING).map(k=>[k,null])),promptAnswers:[{question:"...",answer:"..."}],taskSuggestions:[{title:"...",action:"create",dueDate:"YYYY-MM-DD",durationMinutes:20,project:"..."}]};
    if(window.LifeRPGThreeYearJournal&&window.LifeRPGJournal?.isReflectionUnlocked?.("yearQuestion"))contract.yearQuestion={question:window.LifeRPGThreeYearJournal.promptForDate(day),answer:"..."};
    return "Ich diktiere meinen Tagesabschluss. Verwende nur meine eigenen Aussagen, nicht deine bisherigen Ratschläge. Formuliere eine natürliche persönliche Reflexion in meiner Sprache und Ich-Perspektive. Extrahiere nur ausdrücklich genannte Erfolge, schöne Momente, offene Gedanken, Erkenntnisse, Ideen und konkrete neue oder erledigte Aufgaben. Dezente Markdown-Formatierung ist erlaubt (Überschriften, Hervorhebungen, Listen); keine ungefragten Emojis. Keine Erfindungen, keine künstliche Positivität, keine Wiederholung zur künstlichen Verlängerung. Frage bei fehlenden relevanten Antworten adaptiv nach; vor dem Export frage fehlende Skalen gemeinsam ab (1 bis 5): "+Object.entries(EVENING).map(([k,m])=>k+": 1 = "+m[2]+", 5 = "+m[3]).join("; ")+". Werte ausschließlich ausdrücklich genannte Zahlen, nie ableiten. Alle Angaben freiwillig. sections.gratitude/smallWin/glimmers nutzen die bestehenden persönlichen Felder. onMyMind ist Mind Dump. protectingMyPeace nur bei Bedarf: Was geschah, welche Bedeutung gab ich dem, welche andere Erklärung ist möglich, was ist zu tun, was darf ich loslassen? Keine Morgenwerte oder Aktivitäten importieren. Ideen sind keine Aufgaben. Unbekannte oder leere Felder weglassen; keine Fristen, Dauern oder IDs erfinden. action ist create oder complete. promptId nur bei tatsächlich vorgegebener stabiler ID verwenden. yearQuestion ausschließlich bei einer ausdrücklich diktierten Antwort auf die exakt angegebene Three-Year-Frage aufnehmen; sonst weglassen. Gib ausschließlich ein gültiges JSON-Objekt für "+day+" nach diesem Vertrag aus:\n"+JSON.stringify(contract,null,2)+"\nBekannte Prompt-IDs (optional):\n"+allCollections(root).flatMap(c=>list(c.questions).map(q=>q.id+": "+q.question)).join("\n");
  }
  // Dialog UI: native controls, no HTML from imported content.
  function el(tag,text,attrs={}){
    const node=document.createElement(tag);if(text!==undefined)node.textContent=text;
    for(const [key,value] of Object.entries(attrs)){if(key==="className")node.className=value;else if(key==="value")node.value=value;else node.setAttribute(key,value);}
    return node;
  }
  const button=(text,handler)=>{const b=el("button",text,{type:"button"});b.addEventListener("click",handler);return b;};
  const field=(label,control)=>{const l=el("label",label,{className:"bj-writing-field"});l.append(control);return l;};
  function select(options,value){
    const node=el("select");for(const [id,label] of options){const o=el("option",label,{value:id});node.append(o);}node.value=value;return node;
  }
  const area=(value,rows=3)=>el("textarea",undefined,{rows:String(rows),value});
  const input=(value,type="text")=>el("input",undefined,{type,value});
  function dialog(title,day){
    const previous=document.getElementById("bjPersonalWritingDialog");if(previous?.open)return null;previous?.remove();
    const d=el("dialog",undefined,{id:"bjPersonalWritingDialog",className:"bj-writing-dialog","aria-label":title});
    const header=el("div",undefined,{className:"bj-writing-header"}),h=el("h2",title),status=el("p","",{role:"status",className:"bj-writing-status"}),body=el("div",undefined,{className:"bj-writing-body"});
    header.append(h,el("span",day),button("Close",()=>d.close()));d.append(header,body,status);
    document.body.append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();
    return {d,body,status,error:e=>{status.textContent=e.message||String(e);}};
  }
  function openImport(day,onSaved){
    const root=app().getState(),uid=account(),ui=dialog("ChatGPT import",day);if(!ui)return;
    const {d,body,status,error}=ui, prompt=area(copyPrompt(day,root),5);prompt.readOnly=true;
    const json=area("",7),file=input("","file"),editor=el("div"),result=el("div"),apply=button("Apply selected content",applyImport);apply.disabled=true;
    const mode=select([["append","Append"],["merge","Merge & deduplicate"],["replace","Replace selected fields"]],"merge");
    let payload=null,entries=[],plan=null,expected,hash,choices={},selectedPayload,previewSerial=0;
    const invalidate=()=>{previewSerial++;plan=null;apply.disabled=true;result.replaceChildren();};
    function invalidateAll(){invalidate();payload=null;entries=[];editor.replaceChildren();}
    file.accept=".json,application/json,text/plain";let fileSerial=0;
    file.addEventListener("change",async()=>{const chosen=file.files?.[0],serial=++fileSerial;if(!chosen)return;try{if(chosen.size>480000)throw Error("JSON file is too large.");const value=await chosen.text();if(!d.open||serial!==fileSerial)return;json.value=value;load();}catch(e){if(serial===fileSerial)error(e);}});
    json.addEventListener("input",()=>{fileSerial++;invalidateAll();});mode.addEventListener("change",()=>{choices={};invalidate();});
    body.append(field("Copy prompt for ChatGPT",prompt),button("Copy prompt",async()=>{try{await navigator.clipboard.writeText(prompt.value);status.textContent="Prompt copied.";}catch{prompt.select();status.textContent="Select and copy the prompt manually.";}}),field("Paste the returned JSON",json),field("Or upload a JSON file",file),button("Validate & review",load),editor,field("How to combine with existing writing",mode),button("Preview result",preview),result,apply);
    function load(){
      invalidateAll();status.textContent="";
      try{
        const checked=validate(json.value,knownIds(root));payload=checked.payload;
        status.textContent=checked.warnings.length?checked.warnings.join(" · "):"Valid import for "+payload.date+".";
        const selectedDay=el("p","Import date: "+payload.date+(payload.date!==day?" · different from open day "+day:""));
        editor.append(selectedDay);
        for(const key of Object.keys(FIELD_LABELS)){
          const value=key==="reflection"?payload.reflection:own(SECTIONS,key)?payload.sections?.[key]:payload[key];if(value===undefined)continue;
          const wrap=el("fieldset"),legend=el("legend"),check=input("","checkbox");check.checked=true;
          legend.append(field(FIELD_LABELS[key],check));wrap.append(legend);
          let read;
          if(key==="reflection"){const t=area(value,6);wrap.append(t);read=()=>t.value;}
          else if(key==="evening"){
            const fields={};for(const [id,meta] of Object.entries(EVENING))if(own(value,id)){
              const control=select([["","Skip"],...Array.from({length:5},(_,i)=>[String(i+1),String(i+1)])],String(value[id]));fields[id]=control;wrap.append(field(meta[0]+" · 1 = "+meta[2]+" / 5 = "+meta[3],control));
            }
            read=()=>Object.fromEntries(Object.entries(fields).filter(([,c])=>c.value!=="").map(([k,c])=>[k,Number(c.value)]));
          }
          else if(key==="yearQuestion"){
            const question=input(value.question),answer=area(value.answer,5);
            wrap.append(field("Exact Three-Year question",question),field("Answer",answer));read=()=>({question:question.value,answer:answer.value});
            if(!window.LifeRPGJournal?.isReflectionUnlocked?.("yearQuestion")){check.checked=false;check.disabled=true;wrap.append(el("small","Existing 365 Question unlock required; this field will not be imported."));}
          }
          else if(own(SECTIONS,key)){
            const fields=value.map(v=>area(v,2));for(const t of fields)wrap.append(t);read=()=>fields.map(t=>t.value);
          }else{
            const rows=value.map(v=>{
              const row=el("div",undefined,{className:"bj-writing-item"}),fields={},include=input("","checkbox");include.checked=true;row.append(field("Include this item",include));
              const add=(name,control)=>{fields[name]=control;row.append(field(name,control));};
              if(key==="promptAnswers"){add("question",input(v.question));add("answer",area(v.answer,3));}
              else{add("title",input(v.title));add("action",select([["create","New task candidate"],["complete","Completed task candidate"]],v.action));add("dueDate",input(v.dueDate||"","date"));add("durationMinutes",input(v.durationMinutes||"","number"));add("project",input(v.project||""));}
              wrap.append(row);
              return ()=>{
                if(!include.checked)return null;const item={};for(const [name,control] of Object.entries(fields)){
                  if(["question","answer","title","action"].includes(name)||control.value!=="")item[name]=name==="durationMinutes"?Number(control.value):control.value;
                }
                if(v.promptId)item.promptId=v.promptId;return item;
              };
            });read=()=>rows.map(fn=>fn()).filter(Boolean);
          }
          wrap.addEventListener("input",()=>{choices={};invalidate();});wrap.addEventListener("change",()=>{choices={};invalidate();});
          editor.append(wrap);entries.push({key,check,read});
        }
      }catch(e){error(e);}
    }
    function editedPayload(){
      if(!payload)throw Error("Validate the JSON first.");
      const raw={schema:SCHEMA,date:payload.date};
      for(const {key,check,read} of entries)if(check.checked){if(own(SECTIONS,key))(raw.sections||={})[key]=read();else raw[key]=read();}
      return validate(raw,knownIds(root)).payload;
    }
    async function preview(){
      invalidate();const serial=previewSerial;status.textContent="";
      try{
        if(app().getState()!==root||account()!==uid)throw Error("Account changed. Close and reopen the importer.");
        selectedPayload=editedPayload();const p=selectedPayload;
        const entry=currentEntry(root,p.date);expected=JSON.stringify(entry);
        const receipt=await fingerprint(p);if(!d.open||serial!==previewSerial)return;
        hash=receipt;
        if(list(dataOf(entry).importReceipts).includes(hash)){status.textContent="This exact selected content was already imported. Nothing changed.";return;}
        if(p.yearQuestion&&(!window.LifeRPGJournal?.isReflectionUnlocked?.("yearQuestion")||p.date>localToday()))throw Error("Three-Year answers require the existing unlock and a non-future date.");
        plan=makePlan(entry,p,mode.value,choices);
        result.append(el("h3","Result for "+p.date));
        for(const conflict of plan.conflicts){
          const box=el("fieldset");box.append(el("legend","Resolve conflict · "+conflict.label),el("p","Existing: "+formatted(conflict.before)),el("p","Incoming: "+formatted(conflict.incoming)));
          const decision=select([["","Choose…"],...(conflict.single?[]:[["both","Keep both"]]),["old","Keep existing"],["new","Use incoming"]],choices[conflict.key]||"");
          decision.addEventListener("change",()=>{choices[conflict.key]=decision.value;void preview();});box.append(decision);result.append(box);
        }
        for(const row of plan.shown){
          const box=el("section",undefined,{className:"bj-writing-preview"});box.append(el("h4",FIELD_LABELS[row.field]));if(mode.value==="replace"&&formatted(row.before))box.append(el("small","Existing content to replace"),el("p",formatted(row.before)),el("small","Result"));box.append(el("p",formatted(row.after)||"No content"));result.append(box);
        }
        apply.disabled=plan.conflicts.some(c=>!c.choice);
        if(apply.disabled)status.textContent="Choose how to resolve every conflict.";
        else status.textContent="Preview only. Nothing has been saved.";
      }catch(e){if(serial===previewSerial)error(e);}
    }
    function applyImport(){
      if(!plan||apply.disabled)return;
      try{
        if(selectedPayload.date!==day&&!window.confirm("Import into "+selectedPayload.date+" rather than "+day+"?"))return;
        if(mode.value==="replace"&&!window.confirm("Replace only the selected personal fields on "+selectedPayload.date+"?"))return;
        const entry=currentEntry(root,selectedPayload.date);
        if(list(dataOf(entry).importReceipts).includes(hash)){status.textContent="Already imported.";apply.disabled=true;return;}
        const next={...nextEntry(entry,selectedPayload.date),...plan.native};
        if(selectedPayload.reflection)next.bookNote=plan.reflection;
        if(plan.yearAnswer){
          if(!window.LifeRPGJournal?.isReflectionUnlocked?.("yearQuestion"))throw Error("The existing unlock is required.");
          next.yearQuestion=plan.yearAnswer.answer;next.yearQuestionPrompt=plan.yearAnswer.question;
        }
        next.personalJournalV1={...plan.next,importReceipts:[...list(plan.next.importReceipts),hash]};
        if(selectedPayload.date<=localToday()&&(nonempty(selectedPayload.reflection)||Object.keys(selectedPayload.evening||{}).length||
          Object.keys(selectedPayload.sections||{}).some(key=>EVENING_FIELDS.includes(key))))next.personalJournalV1.eveningCompletedV1=true;
        transaction(root,uid,selectedPayload.date,expected,next,"journal-personal-import");
        d.close();onSaved?.(selectedPayload.date);
      }catch(e){error(e);}
    }
  }
  function openEvening(day,onSaved){
    if(!validDate(day)||day>localToday())return;
    const root=app().getState(),uid=account(),ui=dialog("Evening check-out",day);if(!ui)return;
    const {d,body,status,error}=ui,entry=currentEntry(root,day),old=dataOf(entry),expected=JSON.stringify(entry);
    const ratings={...(record(old.evening)?old.evening:{})},drafts=new Map();
    d.classList.add("bj-evening-book-dialog");
    body.classList.add("bj-evening-body");
    const spread=el("div",undefined,{className:"bj-evening-book"});
    const pages=[];
    function paper(title,art){
      const page=el("section",undefined,{className:"bj-evening-paper","aria-label":title});
      const header=el("header",undefined,{className:"bj-evening-paper-title"});
      header.append(el("h3",title));
      if(window.LifeRPGJournalDesign?.get?.(day)?.theme?.illustrations!==false)header.append(el("img",undefined,{src:"assets/journal/illustrations/"+art+".webp",alt:"","aria-hidden":"true"}));
      page.append(header);pages.push(page);spread.append(page);return page;
    }
    const first=paper("Evening check-out","moon-window-v2");
    first.append(el("small","Optional · separate from your morning check-in."));
    const grid=el("div",undefined,{className:"bj-evening-grid"});
    for(const [id,meta] of Object.entries(EVENING)){
      const box=el("section",undefined,{className:"bj-evening-scale","aria-label":meta[0]}),buttons=el("div",undefined,{className:"bj-evening-choices"}),ends=el("div",undefined,{className:"bj-evening-ends"});
      box.append(el("h3",meta[0]),buttons);ends.append(el("small",meta[2]),el("small",meta[3]));box.append(ends);
      const sync=()=>[...buttons.children].forEach((b,i)=>b.setAttribute("aria-pressed",String(ratings[id]===i+1)));
      for(let n=1;n<=5;n++){
        const b=button(String(n),()=>{if(ratings[id]===n)delete ratings[id];else ratings[id]=n;sync();});
        b.setAttribute("aria-label",meta[0]+" "+n+" of 5");b.setAttribute("data-evening-value",String(n));b.title=meta[1];
        buttons.append(b);
      }
      sync();grid.append(box);
    }
    first.append(grid,el("small","Tap a selected number again to leave it unanswered."));
    function notes(page,keys){
      const listEl=el("div",undefined,{className:"bj-evening-notes"});
      for(const key of keys){
        const value=own(NATIVE_SECTIONS,key)?nativeText(entry,key):list(old.sections?.[key]).join("\n\n");
        const t=area(value,["onMyMind","protectingMyPeace"].includes(key)?4:2);t.maxLength=Math.max(60000,value.length);
        t.addEventListener("input",()=>{if(t.value===value)drafts.delete(key);else drafts.set(key,t.value);});
        const wrap=field(SECTIONS[key],t);wrap.dataset.eveningField=key;
        if(["onMyMind","protectingMyPeace","lifeBeyondWork","gratitude","moodReflection","lettingGo","lookingForward"].includes(key))wrap.classList.add("bj-evening-wide");
        if(key==="protectingMyPeace")wrap.append(el("small","If helpful: facts, interpretation, another explanation, next step, or let go."));
        listEl.append(wrap);
      }
      page.append(listEl);
    }
    notes(paper("Little things worth keeping","jasmine-bouquet-v2"),["gratitude","glimmers","smallWin","selfCare","selfCompassion"]);
    notes(paper("What today felt like","flower-teacup-v2"),["moodReflection","energySources","energyDrains","hardThing","lifeBeyondWork"]);
    notes(paper("Space to breathe","moon-window-v2"),["protectingMyPeace","onMyMind","lettingGo","lookingForward"]);
    const matches=window.matchMedia("(max-width: 700px)");
    let index=0;
    const nav=el("nav",undefined,{className:"bj-evening-turn","aria-label":"Evening reflection pages"});
    const prev=button("‹ Previous",()=>{index-=matches.matches?1:2;showPages();}),next=button("Next ›",()=>{index+=matches.matches?1:2;showPages();});
    const indicator=el("span","",{role:"status","aria-live":"polite"});
    function showPages(){
      const step=matches.matches?1:2;
      index=Math.max(0,Math.min(pages.length-step,Math.floor(index/step)*step));
      for(let i=0;i<pages.length;i++)pages[i].hidden=i<index||i>=index+step;
      prev.disabled=index===0;next.disabled=index+step>=pages.length;
      indicator.textContent=step===1?"Page "+(index+1)+" / "+pages.length:"Pages "+(index+1)+"–"+(index+step)+" / "+pages.length;
      spread.classList.toggle("bj-evening-single",step===1);
    }
    matches.addEventListener("change",showPages);d.addEventListener("close",()=>matches.removeEventListener("change",showPages),{once:true});
    nav.append(prev,indicator,next);body.append(spread,nav);showPages();
    const saveButton=button("Save evening reflection",()=>{
      try{
        const next=nextEntry(entry,day),data={...old};
        if(JSON.stringify(ratings)!==JSON.stringify(old.evening||{})){if(Object.keys(ratings).length)data.evening=ratings;else delete data.evening;}
        for(const [key,value] of drafts){
          if(own(NATIVE_SECTIONS,key)){
            if(key==="glimmers")next.dailySpreadV1={...next.dailySpreadV1,happyMomentsText:value};else next[NATIVE_SECTIONS[key]]=value;
          }else{
            data.sections={...data.sections};if(nonempty(value))data.sections[key]=[value];else delete data.sections[key];
          }
        }
        if(!drafts.size&&JSON.stringify(data)===JSON.stringify(old)){d.close();return;}
        if(Object.values(ratings).some(v=>Number.isInteger(v)&&v>=1&&v<=5)||
          EVENING_FIELDS.some(key=>own(NATIVE_SECTIONS,key)?nonempty(nativeText(next,key)):list(data.sections?.[key]).some(nonempty)))data.eveningCompletedV1=true;
        else delete data.eveningCompletedV1;
        next.personalJournalV1=data;
        if(JSON.stringify(next).length>300000)throw Error("This day exceeds the journal storage limit.");
        transaction(root,uid,day,expected,next,"journal-evening-checkout");d.close();onSaved?.(day);
      }catch(e){error(e);}
    });nav.append(saveButton);
  }
  function openGuided(day,onSaved){
    const root=app().getState(),uid=account(),ui=dialog("Guided reflection",day);if(!ui)return;
    const {d,body,status,error}=ui;
    const initial=currentEntry(root,day),expected=JSON.stringify(initial),answers=list(dataOf(initial).promptAnswers);
    let active=allCollections(root)[0].id, drafts=new Map();
    const matching=q=>answers.find(a=>a.promptId===q.id&&a.question===q.question);
    const draftKey=q=>q.id+"\n"+q.question;
    function show(){
      body.replaceChildren();
      const collections=allCollections(root),selected=collections.find(c=>c.id===active)||collections[0];active=selected.id;
      const picker=select(collections.map(c=>[c.id,c.name]),active);
      picker.addEventListener("change",()=>{active=picker.value;show();});
      body.append(field("Choose an optional collection",picker),button("Manage my collections",manage));
      for(const q of list(selected.questions)){
        const key=draftKey(q),prior=matching(q),t=area(drafts.has(key)?drafts.get(key).value:prior?.answer||"",4);
        t.maxLength=12000;t.addEventListener("input",()=>drafts.set(key,{q,value:t.value}));
        body.append(field(q.question,t));
      }
      body.append(el("small","Answer any questions you like. Leaving a previously saved answer blank keeps it."),button("Save answers",saveAnswers));
    }
    function saveAnswers(){
      try{
        const entry=currentEntry(root,day),old=dataOf(entry),nextAnswers=list(old.promptAnswers).slice();
        let changed=false;
        for(const {q,value} of drafts.values()){
          if(!nonempty(value))continue;
          const answer=clean(value),i=nextAnswers.findIndex(a=>a.promptId===q.id&&a.question===q.question);
          if(i>=0){if(nextAnswers[i].answer!==answer){nextAnswers[i]={...nextAnswers[i],answer};changed=true;}}
          else{nextAnswers.push({id:uuid(),promptId:q.id,question:q.question,answer});changed=true;}
        }
        if(!changed){d.close();return;}
        const next=nextEntry(entry,day);next.personalJournalV1={...old,promptAnswers:nextAnswers};
        if(JSON.stringify(next.personalJournalV1).length>300000)throw Error("This day exceeds the journal storage limit.");
        transaction(root,uid,day,expected,next,"journal-guided-reflection");
        d.close();onSaved?.(day);
      }catch(e){error(e);}
    }
    function manage(){
      const old=root.journal.personalPromptCollectionsV1,original=JSON.stringify(old);
      const collections=copy(list(old));let selected=collections[0]?.id;
      function swap(items,index,by){const to=index+by;if(to>=0&&to<items.length)[items[index],items[to]]=[items[to],items[index]];draw();}
      function draw(){
        body.replaceChildren();body.append(el("h3","My prompt collections"),el("small","Built-in collections stay unchanged. Existing answers keep their original question, even if you rename or delete it."));
        const picker=select([["","Choose a collection"],...collections.map(c=>[c.id,c.name||"Untitled"])],selected||"");
        picker.addEventListener("change",()=>{selected=picker.value;draw();});
        body.append(field("Collection",picker),button("New collection",()=>{if(collections.length>=30){status.textContent="Maximum 30 custom collections.";return;}const c={id:uuid(),name:"New collection",questions:[]};collections.push(c);selected=c.id;draw();}));
        const i=collections.findIndex(c=>c.id===selected),c=collections[i];
        if(c){
          const name=input(c.name);name.maxLength=100;name.addEventListener("input",()=>{c.name=name.value;picker.options[picker.selectedIndex].textContent=name.value||"Untitled";});
          body.append(field("Collection name",name),button("Move collection up",()=>swap(collections,i,-1)),button("Move collection down",()=>swap(collections,i,1)),button("Delete collection",()=>{if(window.confirm("Delete this collection? Historical answers stay in your journal.")){collections.splice(i,1);selected=collections[Math.min(i,collections.length-1)]?.id;draw();}}));
          c.questions.forEach((q,index)=>{
            const row=el("div",undefined,{className:"bj-writing-item"}),question=input(q.question);question.maxLength=500;question.addEventListener("input",()=>q.question=question.value);
            row.append(field("Question",question),button("Move up",()=>swap(c.questions,index,-1)),button("Move down",()=>swap(c.questions,index,1)),button("Delete question",()=>{c.questions.splice(index,1);draw();}));body.append(row);
          });
          body.append(button("Add question",()=>{if(c.questions.length>=30){status.textContent="Maximum 30 questions per collection.";return;}c.questions.push({id:uuid(),question:""});draw();}));
        }
        body.append(button("Save collections",()=>{
          try{
            if(app().getState()!==root||account()!==uid||JSON.stringify(root.journal.personalPromptCollectionsV1)!==original)throw Error("Collections or account changed. Please reopen.");
            if(collections.some(c=>!nonempty(c.name)||!c.questions.length||c.questions.some(q=>!nonempty(q.question))))throw Error("Give each collection a name and at least one non-empty question.");
            root.journal.personalPromptCollectionsV1=collections.map(c=>({...c,name:clean(c.name),questions:c.questions.map(q=>({...q,question:clean(q.question)}))}));
            try{if(app().saveState({source:"journal-prompt-collections",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("Could not save collections.");}
            catch(e){if(old===undefined)delete root.journal.personalPromptCollectionsV1;else root.journal.personalPromptCollectionsV1=old;throw e;}
            status.textContent="Collections saved.";active=selected||active;show();
          }catch(e){error(e);}
        }),button("Cancel collection edits",()=>{status.textContent="";show();}));
      }
      draw();
    }
    show();
  }
  window.LifeRPGPersonalWriting={validate,makePlan,fingerprint,readingRows,openImport,openGuided,openEvening,copyPrompt,BUILTINS,EVENING};
})();

