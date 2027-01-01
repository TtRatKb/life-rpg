(() => {
  "use strict";

  const app = window.LifeRPGApp;
  const LEVELS = Array.isArray(window.LIFE_RPG_NONOGRAM_LEVELS) ? window.LIFE_RPG_NONOGRAM_LEVELS : [];
  if (!app?.getState || !app?.awardActivity || !LEVELS.length) return;

  const VERSION = "0.31.4-qol4";
  const SCHEMA = 1;
  const TOTAL = LEVELS.length;
  const REPEAT_SCALES = [1, .75, .5, .35];
  const TIERS = {
    1:{label:"First Patterns",icon:"🌱",xp:16,statXP:10,coins:10,story:.45},
    2:{label:"Pattern Sense",icon:"🌿",xp:20,statXP:13,coins:12,story:.65},
    3:{label:"Grid Logic",icon:"✦",xp:24,statXP:16,coins:15,story:.9},
    4:{label:"Deep Deduction",icon:"◇",xp:28,statXP:19,coins:18,story:1.15},
    5:{label:"Chapter Challenge",icon:"⚡",xp:32,statXP:22,coins:22,story:1.4},
    6:{label:"Beyond the Grid",icon:"🌙",xp:34,statXP:23,coins:22,story:1.45},
    7:{label:"Moonlit Patterns",icon:"✧",xp:37,statXP:25,coins:24,story:1.55},
    8:{label:"Master Patterns",icon:"◇",xp:40,statXP:27,coins:26,story:1.65},
    9:{label:"Abstract Logic",icon:"✧",xp:42,statXP:28,coins:27,story:1.7},
    10:{label:"Deep Grid",icon:"◇",xp:46,statXP:30,coins:29,story:1.85},
    11:{label:"Master Deduction",icon:"✦",xp:50,statXP:33,coins:31,story:2}
  };

  const els = {
    dialog:byId("nonogramDialog"), close:byId("nonogramClose"), title:byId("nonogramTitle"), meta:byId("nonogramMeta"),
    daily:byId("nonogramDailyCard"), progress:byId("nonogramJourneyProgress"), levels:byId("nonogramLevelGrid"),
    play:byId("nonogramPlayPanel"), result:byId("nonogramResult"),
    board:byId("nonogramBoard"), tools:byId("nonogramTools"), status:byId("nonogramStatus"), check:byId("nonogramCheckButton"),
    undo:byId("nonogramUndoButton"), checkpoint:byId("nonogramCheckpointButton"), restore:byId("nonogramRestoreButton"), reset:byId("nonogramResetButton"), growthStats:byId("nonogramGrowthStats"), trainingStats:byId("trainingGroundsNonogramStatus"), quickStatus:byId("nonogramQuickStatus")
  };
  let mode="fill", boardKey=null;
  function installBoardScale(){
    const select=byId("nonogramScale");
    if(!select||!els.board)return;
    const valid=["auto","75","100","125","150","200"];
    let saved="auto";
    try{saved=localStorage.getItem("lifeRpgNonogramScaleV1")||"auto";}catch{}
    function apply(value,persist){
      value=valid.includes(value)?value:"auto";
      select.value=value;
      els.board.style.setProperty("--nono-scale",value==="auto"?"1":String(Number(value)/100));
      if(persist)try{localStorage.setItem("lifeRpgNonogramScaleV1",value);}catch{}
    }
    apply(saved,false);
    select.addEventListener("change",()=>apply(select.value,true));
  }
  init();

  function init(){ensureState();installBoardScale();bind();render();window.addEventListener("life-rpg:render",render);}
  function defaults(){return{schemaVersion:SCHEMA,journey:{completedLevels:[],active:null},stats:{solved:0},completed:[]};}
  function ensureState(){const root=app.getState();if(!root.nonogram||typeof root.nonogram!=="object"||Array.isArray(root.nonogram))root.nonogram=defaults();const s=root.nonogram;s.schemaVersion=SCHEMA;s.journey||=defaults().journey;s.stats||={solved:0};s.completed=Array.isArray(s.completed)?s.completed.slice(-300):[];s.journey.completedLevels=[...new Set((s.journey.completedLevels||[]).map(Number).filter(n=>n>=1&&n<=TOTAL))].sort((a,b)=>a-b);s.journey.active=normalizeActive(s.journey.active);return s;}
  function state(){return ensureState();}
  function levelDef(level){return LEVELS.find(item=>Number(item.level)===Number(level))||null;}
  function tier(level){return Math.min(11,Math.max(1,Math.ceil(Number(level||1)/10)));}
  function normalizeActive(a){if(!a||typeof a!=="object")return null;const def=levelDef(a.level);if(!def)return null;const cells=def.size*def.size;const history=Array.isArray(a.history)?a.history.map(entry=>normalizeHistoryEntry(entry,cells)).filter(Boolean):[];const played=Number(a.level)>50&&(a.completedAt||a.checkpoint||a.history?.length||a.marks?.some(v=>Number(v)!==0));const existing=typeof a.solution==="string"&&/^[01]+$/.test(a.solution)&&a.solution.length===cells?a.solution:null;const solution=played&&existing?existing:def.solution;return{...a,id:a.id||`nonogram-l${def.level}`,level:def.level,size:def.size,solution,marks:Array.isArray(a.marks)&&a.marks.length===cells?a.marks.map(v=>[0,1,2].includes(Number(v))?Number(v):0):Array(cells).fill(0),history,checkpoint:normalizeCheckpoint(a.checkpoint,cells),replay:Boolean(a.replay),createdAt:Number(a.createdAt||Date.now()),updatedAt:Number(a.updatedAt||a.createdAt||Date.now()),completedAt:a.completedAt?Number(a.completedAt):null,rewardEventId:a.rewardEventId||null};}
  function normalizeCheckpoint(raw,cells){
    if(!raw||!Array.isArray(raw.marks)||raw.marks.length!==cells)return null;
    if(!raw.marks.every(v=>[0,1,2].includes(v)))return null;
    return{marks:raw.marks.slice(),at:Number(raw.at)||Date.now()};
  }
  function normalizeHistoryEntry(entry,cells){if(!Array.isArray(entry)||!entry.length)return null;const index=Number(entry[0]);if(index===-1){if(entry.length!==cells+1)return null;const marks=entry.slice(1).map(v=>[0,1,2].includes(Number(v))?Number(v):0);return[-1,...marks];}const previous=Number(entry[1]);if(!Number.isInteger(index)||index<0||index>=cells||![0,1,2].includes(previous))return null;return[index,previous];}
  function completedSet(){return new Set(state().journey.completedLevels);}
  function nextLevel(){for(let i=1;i<=TOTAL;i++)if(!completedSet().has(i))return i;return null;}
  function persist(source="nonogram"){app.saveState({source});render();app.renderAll?.();}

  function bind(){
    els.close?.addEventListener("click",close);els.check?.addEventListener("click",check);els.undo?.addEventListener("click",undoCurrent);els.checkpoint?.addEventListener("click",saveCheckpoint);els.restore?.addEventListener("click",restoreCheckpoint);els.reset?.addEventListener("click",resetCurrent);
    document.addEventListener("keydown",event=>{if(!(event.metaKey||event.ctrlKey)||event.altKey||event.key.toLowerCase()!=="z"||event.shiftKey)return;const active=current();const inNonogram=Boolean(els.dialog?.open||window.LifeRPGTrainingFocus?.isActive?.("nonogram"));if(!active||active.completedAt||!inNonogram)return;event.preventDefault();undoCurrent();});
    document.addEventListener("click",event=>{
      const open=event.target.closest?.("[data-nonogram-open]");if(open){event.preventDefault();openDialog();return;}
      const daily=event.target.closest?.("[data-nonogram-daily-start]");if(daily){event.preventDefault();startLevel(nextLevel()||TOTAL,{replay:!nextLevel()});return;}
      const lvl=event.target.closest?.("[data-nonogram-level]");if(lvl){event.preventDefault();const n=Number(lvl.dataset.nonogramLevel);if(n&&!lvl.disabled)startLevel(n,{replay:completedSet().has(n)});return;}
      const nextButton=event.target.closest?.("[data-nonogram-next-level]");if(nextButton){event.preventDefault();const next=nextLevel();if(next)startLevel(next,{replay:false});return;}
      const returnButton=event.target.closest?.("[data-nonogram-return]");if(returnButton){event.preventDefault();window.LifeRPGTrainingFocus?.exit?.({reopen:false});openDialog();return;}
      const tool=event.target.closest?.("[data-nonogram-tool]");if(tool){event.preventDefault();mode=tool.dataset.nonogramTool;renderTools();return;}
      const cell=event.target.closest?.("[data-nonogram-cell]");if(cell){event.preventDefault();applyCell(Number(cell.dataset.nonogramCell));}
    });
    els.board?.addEventListener("contextmenu",event=>{const cell=event.target.closest?.("[data-nonogram-cell]");if(!cell)return;event.preventDefault();applyCell(Number(cell.dataset.nonogramCell),"cross");});
  }

  function openDialog(){render();if(!els.dialog.open)els.dialog.showModal();}
  function close(){if(els.dialog.open)els.dialog.close();}
  function startLevel(level,{replay=false}={}){const def=levelDef(level);if(!def)return;const allowed=level<=1||completedSet().has(level)||completedSet().has(level-1);if(!allowed)return;const existing=current();if(existing&&!existing.completedAt&&existing.level===level&&Boolean(existing.replay)===Boolean(replay)){clearLocalResult();render();enterFocus(existing);return;}clearLocalResult();state().journey.active={id:`nonogram-l${level}${replay?"-replay":""}`,level,size:def.size,solution:def.solution,marks:Array(def.size*def.size).fill(0),history:[],checkpoint:null,replay:Boolean(replay),createdAt:Date.now(),updatedAt:Date.now(),completedAt:null,rewardEventId:null};mode="fill";persist("nonogram-start");enterFocus(current());}
  function current(){return state().journey.active;}

  function render(){renderGrowth();renderDaily();renderProgress();renderLevels();renderTools();renderBoard();renderResult();syncFocusHeader();}
  function renderGrowth(){const s=state(),next=nextLevel(),active=s.journey.active&&!s.journey.active.completedAt?s.journey.active:null;if(els.growthStats)els.growthStats.innerHTML=`<span><b>${s.journey.completedLevels.length}/${TOTAL}</b> Journey</span><span><b>${s.stats.solved||0}</b> solved</span><span>${next?`▶ Level ${next}`:"🏆 Chapter complete"}</span>`;if(els.trainingStats)els.trainingStats.textContent=next?`Level ${next} / ${TOTAL}`:`${TOTAL}/${TOTAL} complete`;if(els.quickStatus)els.quickStatus.textContent=active?`Continue Journey Level ${active.level}`:next?`Journey ${s.journey.completedLevels.length}/${TOTAL} · next Level ${next}`:`Journey ${TOTAL}/${TOTAL} complete`;}
  function renderDaily(){
    if(!els.daily)return;
    const next=nextLevel(),done=todayNonogramCount()>0;
    const streak=escapeHtml(window.LifeRPGDailyStreaks?.shortLabel?.("nonogram")||"Daily consistency bonus ready");
    if(!next){els.daily.innerHTML=`<div><small>DAILY NONOGRAM</small><strong>Journey complete 🏆</strong><span>Replay any unlocked level whenever you want. A first replay on a new day can still keep the positive Daily streak going.</span><em class="training-streak-line-v314z">${streak}</em></div><button type="button" data-nonogram-level="${TOTAL}">Replay Level ${TOTAL}</button>`;return;}
    els.daily.innerHTML=`<div><small>DAILY NONOGRAM</small><strong>${done?"Today's logic training is already done ✓":`Continue your Journey · Level ${next}`}</strong><span>${levelDef(next).size}×${levelDef(next).size} · ${TIERS[tier(next)].label}. Missing a day never removes rewards; consistency only adds a bonus.</span><em class="training-streak-line-v314z">${streak}</em></div><button type="button" data-nonogram-daily-start>${state().journey.active?.level===next&&!state().journey.active?.completedAt?"Continue":"Start"} Level ${next}</button>`;
  }
  function renderProgress(){if(!els.progress)return;const n=state().journey.completedLevels.length,p=Math.round(n/TOTAL*100);els.progress.innerHTML=`<div><span><strong>${n}/${TOTAL}</strong> completed</span><span>${p}%</span></div><div class="bar"><span style="width:${p}%"></span></div>`;}
  function renderLevels(){if(!els.levels)return;const set=completedSet(),next=nextLevel(),activePuzzle=current();els.levels.innerHTML=Array.from({length:TOTAL},(_,i)=>i+1).map(level=>{const done=set.has(level),unlocked=done||level===1||set.has(level-1);const active=activePuzzle?.level===level&&!activePuzzle.completedAt;return`<button type="button" data-nonogram-level="${level}" ${unlocked?"":"disabled"} class="${done?"done":""} ${active?"active":""}"><span>${done?"✓":active?"▶":unlocked?level:"🔒"}</span><small>${levelDef(level).size}×${levelDef(level).size}</small></button>`;}).join("");}
  function renderTools(){if(!els.tools)return;els.tools.querySelectorAll?.("[data-nonogram-tool]").forEach(btn=>btn.classList.toggle("active",btn.dataset.nonogramTool===mode));}
  function renderBoard(){if(!els.board)return;const a=current();if(!a){boardKey=null;if(els.check)els.check.disabled=true;if(els.reset)els.reset.disabled=true;if(els.checkpoint)els.checkpoint.disabled=true;if(els.restore)els.restore.disabled=true;els.board.innerHTML=`<div class="nonogram-empty-v314k"><span>◩</span><strong>Your next logic puzzle is waiting.</strong><p>Fill cells from the row and column clues. Mark impossible cells with ×.</p><button class="primary-button" type="button" data-nonogram-daily-start>Start Level ${nextLevel()||TOTAL}</button></div>`;updateStatus(null);return;}if(els.check)els.check.disabled=Boolean(a.completedAt);if(els.undo)els.undo.disabled=Boolean(a.completedAt)||!(a.history?.length);if(els.reset)els.reset.disabled=Boolean(a.completedAt);if(els.checkpoint)els.checkpoint.disabled=Boolean(a.completedAt);if(els.restore)els.restore.disabled=Boolean(a.completedAt)||!a.checkpoint;const rc=computeClues(a.solution,a.size,true),cc=computeClues(a.solution,a.size,false);const maxRow=Math.max(...rc.map(c=>c.length)),maxCol=Math.max(...cc.map(c=>c.length));els.board.style.setProperty("--nonogram-size",a.size);els.board.classList.toggle("is-advanced-v2",a.size>=12);els.board.classList.toggle("is-xl-v2",a.size>=15);els.board.style.setProperty("--nonogram-row-clues",maxRow);els.board.style.setProperty("--nonogram-col-clues",maxCol);const key=a.id+":"+a.solution; if(boardKey!==key||!els.board.querySelector(".nonogram-grid-v314k")){boardKey=key;els.board.innerHTML=`<div class="nonogram-corner-v314k"></div><div class="nonogram-col-clues-v314k">${cc.map((clue,c)=>`<div data-nonogram-col-clue="${c}">${clue.map(n=>`<span>${n}</span>`).join("")}</div>`).join("")}</div><div class="nonogram-row-clues-v314k">${rc.map((clue,r)=>`<div data-nonogram-row-clue="${r}">${clue.map(n=>`<span>${n}</span>`).join("")}</div>`).join("")}</div><div class="nonogram-grid-v314k">${a.marks.map((mark,index)=>`<button type="button" data-nonogram-cell="${index}" class="${mark===1?"filled":mark===2?"crossed":""} ${(index%a.size+1)%5===0&&(index%a.size+1)<a.size?"nonogram-block-right":""} ${Math.floor(index/a.size)%5===4&&Math.floor(index/a.size)!==a.size-1?"nonogram-block-bottom":""}" aria-label="Row ${Math.floor(index/a.size)+1}, column ${index%a.size+1}">${mark===2?"×":""}</button>`).join("")}</div>`;}else{els.board.querySelectorAll("[data-nonogram-cell]").forEach((cell,index)=>{const mark=a.marks[index];cell.classList.toggle("filled",mark===1);cell.classList.toggle("crossed",mark===2);const text=mark===2?"×":"";if(cell.textContent!==text)cell.textContent=text;});}updateClueCompletion(a,rc,cc);updateStatus(a);}

  function enterFocus(a=current()){if(!a||!els.play||!window.LifeRPGTrainingFocus?.enter)return false;if(els.dialog?.open)els.dialog.close();return window.LifeRPGTrainingFocus.enter({id:"nonogram",node:els.play,title:`Nonogram Journey · Level ${a.level}`,subtitle:`${a.size}×${a.size} · ${TIERS[tier(a.level)].label}${a.replay?" · Replay":""}`,tone:"light",onExit:()=>{render();if(els.dialog&&!els.dialog.open)els.dialog.showModal();}});}
  function syncFocusHeader(){const a=current();if(!a||!window.LifeRPGTrainingFocus?.isActive?.("nonogram"))return;window.LifeRPGTrainingFocus.update({title:`Nonogram Journey · Level ${a.level}`,subtitle:a.completedAt?"Solved ✓":`${a.size}×${a.size} · ${TIERS[tier(a.level)].label}${a.replay?" · Replay":""}`});}
  function renderResult(){if(!els.result)return;const a=current();if(!a?.completedAt){if(els.result.dataset.transient!=="true")els.result.classList.add("hidden");return;}delete els.result.dataset.transient;const event=a.rewardEventId?(app.getState().rewardLedger?.events||[]).find(item=>item?.id===a.rewardEventId):null;const next=nextLevel();const reward=event?{xp:Number(event.xp||0),realmXP:Number(event.realmXP||0),statXP:Number(event.statXP||0),storyEnergy:Number(event.storyEnergy||0),coins:Number(event.coins||0)}:null;const rewards=reward?`<div class="training-result-rewards-v314o"><span>+${reward.xp} XP</span><span>+${reward.realmXP} Knowledge XP</span><span>+${reward.statXP} Logic XP</span><span>+${app.formatEnergy?.(reward.storyEnergy)??reward.storyEnergy} Story Energy</span><span>+${reward.coins} Coins</span></div>`:"";els.result.className="training-result-v314o is-success";els.result.innerHTML=`<span>✓</span><strong>Level ${a.level} solved correctly!</strong><p>${a.replay||!event?"Replay complete — no duplicate first-completion reward.":next?`Your rewards are saved and Level ${next} is unlocked.`:"Your rewards are saved. The Journey is complete!"}</p>${rewards}<div class="training-result-actions-v314o">${next?`<button class="primary-button" data-nonogram-next-level type="button">Start Level ${next}</button>`:""}<button class="secondary-button" data-nonogram-return type="button">Back to Nonogram Journey</button></div>`;}
  function clearLocalResult(){if(!els.result)return;delete els.result.dataset.transient;els.result.classList.add("hidden");els.result.innerHTML="";}
  function showLocalResult(kind,title,message){if(!els.result)return;els.result.dataset.transient="true";els.result.className=`training-result-v314o is-${kind}`;els.result.innerHTML=`<span>◇</span><strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p>`;els.result.scrollIntoView?.({behavior:"smooth",block:"nearest"});}

  function computeClues(solution,size,rows){const lines=[];const values=[...solution].map(v=>v==="1"?1:0);const countLine=line=>{const out=[];let run=0;line.forEach(v=>{if(v)run++;else if(run){out.push(run);run=0;}});if(run)out.push(run);return out.length?out:[0];};for(let i=0;i<size;i++){const line=[];for(let j=0;j<size;j++)line.push(rows?values[i*size+j]:values[j*size+i]);lines.push(countLine(line));}return lines;}
  function applyCell(index,forcedMode=null){const a=current();if(!a||a.completedAt||index<0||index>=a.marks.length)return;const selected=forcedMode||mode;const before=a.marks[index];let after=before;if(selected==="fill")after=before===1?0:1;else if(selected==="cross")after=before===2?0:2;else after=0;if(after===before)return;a.history=Array.isArray(a.history)?a.history:[];a.history.push([index,before]);a.marks[index]=after;a.updatedAt=Date.now();app.saveState({source:"nonogram-progress"});renderBoard();}
  function undoCurrent(){const a=current();if(!a||a.completedAt||!Array.isArray(a.history)||!a.history.length)return;const entry=a.history.pop();if(entry[0]===-1){a.marks=entry.slice(1);}else{a.marks[entry[0]]=entry[1];}a.updatedAt=Date.now();app.saveState({source:"nonogram-undo"});clearLocalResult();renderBoard();}
  function resetCurrent(){const a=current();if(!a||a.completedAt)return;if(!window.confirm("Clear your marks on this Nonogram level?"))return;if(a.marks.every(v=>v===0))return;a.history=Array.isArray(a.history)?a.history:[];a.history.push([-1,...a.marks]);a.marks=Array(a.size*a.size).fill(0);a.updatedAt=Date.now();persist("nonogram-reset");}
  function saveCheckpoint(){
    const a=current();if(!a||a.completedAt)return;
    a.checkpoint={marks:[...a.marks],at:Date.now()};a.updatedAt=Date.now();
    app.saveState({source:"nonogram-checkpoint"});clearLocalResult();renderBoard();
    app.showToast?.("◈ Versuchspunkt gespeichert. Dein aktuelles Brett bleibt erhalten.");
  }
  function restoreCheckpoint(){
    const a=current();if(!a||a.completedAt||!a.checkpoint)return;
    // Atomic undo permits one-step recovery from the restore; never truncate
    // the existing unlimited history or overwrite the saved checkpoint.
    if(a.marks.every((v,i)=>v===a.checkpoint.marks[i]))return;
    a.history.push([-1,...a.marks]);a.marks=[...a.checkpoint.marks];
    a.updatedAt=Date.now();clearLocalResult();persist("nonogram-checkpoint-restore");
    app.showToast?.("◈ Zurück zum Versuchspunkt. Undo kann die Rückkehr rückgängig machen.");
  }
  // A line is contradictory ONLY if there is no possible arrangement of its
  // clue runs that respects all known filled (1) and crossed (2) cells.
  // This never consults the hidden solution pattern; partial rows stay neutral.
  function feasibleLine(clues,line){
    const runs=clues.length===1&&clues[0]===0?[]:clues;
    if(!runs.length)return !line.includes(1);
    const n=line.length,memo=new Map();
    function visit(k,from){
      const key=k+":"+from;if(memo.has(key))return memo.get(key);
      if(k===runs.length)return !line.slice(from).includes(1);
      const needed=runs.slice(k).reduce((s,x)=>s+x,0)+(runs.length-k-1);
      for(let start=from;start+needed<=n;start++){
        if(line.slice(from,start).includes(1))break;
        const len=runs[k];
        if(line.slice(start,start+len).includes(2))continue;
        if(k<runs.length-1){
          if(line[start+len]===1)continue;
          if(visit(k+1,start+len+1)){memo.set(key,true);return true;}
        }else if(!line.slice(start+len).includes(1)){
          memo.set(key,true);return true;
        }
      }
      memo.set(key,false);return false;
    }
    return visit(0,0);
  }
  function updateClueCompletion(a,rc,cc){
    for(let r=0;r<a.size;r++){
      const line=a.marks.slice(r*a.size,(r+1)*a.size),got=clueFromMarks(line.map(v=>v===1?1:0));
      const node=els.board.querySelector(`[data-nonogram-row-clue="${r}"]`);
      const feasible=feasibleLine(rc[r],line);
      node?.classList.toggle("complete",sameClue(got,rc[r])&&feasible);
      node?.classList.toggle("contradiction",!feasible);
    }
    for(let c=0;c<a.size;c++){
      const line=Array.from({length:a.size},(_,r)=>a.marks[r*a.size+c]);
      const node=els.board.querySelector(`[data-nonogram-col-clue="${c}"]`);
      const feasible=feasibleLine(cc[c],line);
      node?.classList.toggle("complete",sameClue(clueFromMarks(line.map(v=>v===1?1:0)),cc[c])&&feasible);
      node?.classList.toggle("contradiction",!feasible);
    }
  }
  function clueFromMarks(line){const out=[];let run=0;for(const v of line){if(v)run++;else if(run){out.push(run);run=0;}}if(run)out.push(run);return out.length?out:[0];}
  function sameClue(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
  function updateStatus(a){if(!els.status)return;if(!a){els.status.textContent="Choose your next Journey level to begin.";return;}const filled=a.marks.filter(v=>v===1).length,totalOn=[...a.solution].filter(v=>v==="1").length;const undoCount=Array.isArray(a.history)?a.history.length:0;els.status.textContent=a.completedAt?`Level ${a.level} complete ✓`:`Level ${a.level} · ${a.size}×${a.size} · ${filled}/${totalOn} filled cells placed · ${undoCount} undo step${undoCount===1?"":"s"}${a.checkpoint?" · ◈ Versuchspunkt gespeichert":""}`;}

  function check(){const a=current();if(!a||a.completedAt)return;const correct=a.marks.every((mark,i)=>(mark===1)===(a.solution[i]==="1"));if(!correct){showLocalResult("error","Not quite yet","At least one filled cell is missing or misplaced. Keep working from the row and column clues — your current grid is saved.");els.board?.classList.add("shake-v314k");setTimeout(()=>els.board?.classList.remove("shake-v314k"),350);return;}complete(a);}
  function complete(a){
    const s=state();
    const live=s.journey.active;
    if(!live||live.completedAt||live.level!==a.level)return;
    const already=new Set(s.journey.completedLevels).has(live.level);
    live.completedAt=Date.now();
    live.updatedAt=live.completedAt;
    if(live.replay||already){
      s.completed.push({id:live.id,level:live.level,replay:true,completedAt:live.completedAt,rewardEventId:null});
      persist("nonogram-replay");
      const daily=window.LifeRPGDailyStreaks?.awardStandalone?.("nonogram",{source:"nonogram-daily-replay",label:`Nonogram Daily · Replay Level ${live.level}`,realm:"Knowledge",capability:"knowledge",xp:5,realmXP:5,statXP:4,coins:5,storyEnergyBase:.2,metadata:{nonogram:true,mode:"journey-replay",level:live.level}});
      app.showToast?.(daily?.reward?`↻ Nonogram Level ${live.level} replay solved · Daily ${daily.info?.streak||1}-day streak · +${daily.reward.xp} XP · +${app.formatEnergy?.(daily.reward.storyEnergy)??daily.reward.storyEnergy} 🔥 · +${daily.reward.coins} 🪙`:`↻ Nonogram Level ${live.level} replay solved · no duplicate level reward`);
      window.setTimeout(()=>els.result?.scrollIntoView?.({behavior:"smooth",block:"start"}),40);
      return;
    }
    const reward=award(live);
    s.journey.completedLevels.push(live.level);
    s.journey.completedLevels=[...new Set(s.journey.completedLevels)].sort((x,y)=>x-y);
    s.stats.solved=Number(s.stats.solved||0)+1;
    s.completed.push({id:live.id,level:live.level,replay:false,completedAt:live.completedAt,rewardEventId:reward.eventId||null,reward:{xp:reward.xp,realmXP:reward.realmXP,statXP:reward.statXP,coins:reward.coins,storyEnergy:reward.storyEnergy}});
    s.completed=s.completed.slice(-300);
    persist("nonogram-complete");
    const next=nextLevel();
    app.showToast?.(`◩ Level ${live.level} complete · +${reward.xp} XP · +${app.formatEnergy?.(reward.storyEnergy)??reward.storyEnergy} 🔥 · +${reward.coins} 🪙${next?` · Level ${next} unlocked`:" · Journey complete!"}`);
    window.setTimeout(()=>els.result?.scrollIntoView?.({behavior:"smooth",block:"start"}),40);
  }

  function award(a){
    const sourceId=`journey-l${a.level}`,root=app.getState(),existing=(root.rewardLedger?.events||[]).find(e=>e?.source==="nonogram-complete"&&e?.sourceId===sourceId);
    if(existing){a.rewardEventId=existing.id;return{eventId:existing.id,xp:Number(existing.xp||0),realmXP:Number(existing.realmXP||0),statXP:Number(existing.statXP||0),coins:Number(existing.coins||0),storyEnergy:Number(existing.storyEnergy||0)};}
    const meta=TIERS[tier(a.level)],scale=REPEAT_SCALES[Math.min(todayNonogramCount(),REPEAT_SCALES.length-1)];
    const baseSpec={source:"nonogram-complete",sourceId,label:`Nonogram Journey · Level ${a.level}`,realm:"Knowledge",capability:"knowledge",xp:Math.max(1,Math.round(meta.xp*scale)),realmXP:Math.max(1,Math.round(meta.xp*scale)),statXP:Math.max(1,Math.round(meta.statXP*scale)),coins:Math.max(1,Math.round(meta.coins*scale)),storyEnergyBase:floor2(meta.story*scale),progressionRelevant:true,metadata:{nonogram:true,mode:"journey",level:a.level,size:a.size,tier:tier(a.level),repeatScale:scale}};
    const streaked=window.LifeRPGDailyStreaks?.apply?.("nonogram",baseSpec)||{spec:baseSpec,info:null};
    const reward=app.awardActivity(streaked.spec);reward.dailyStreakInfo=streaked.info;a.rewardEventId=reward.eventId||null;return reward;
  }
  function todayNonogramCount(){const key=localDateKey(new Date());return(app.getState().rewardLedger?.events||[]).filter(e=>e?.source==="nonogram-complete"&&!e.duplicate&&localDateKey(new Date(e.at||0))===key).length;}
  function localDateKey(d){if(!d||Number.isNaN(d.getTime()))return"";return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
  function floor2(n){return Math.floor(Number(n||0)*100)/100;}
  function byId(id){return document.getElementById(id);}
  function escapeHtml(v){return String(v??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));}

  window.LifeRPGNonogram={version:VERSION,_test:{feasibleLine},open:openDialog,startNext:()=>startLevel(nextLevel()||TOTAL,{replay:!nextLevel()}),getProgress:()=>({completed:state().journey.completedLevels.length,total:TOTAL,next:nextLevel(),active:current()?.level||null})};
})();
