/* P4a/P4b: marginal rewards and permanent Mastery; no balance migration. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.LifeRPGEconomy=api;})(typeof window!=="undefined"?window:globalThis,function(){
  "use strict";
  const n=v=>Math.max(0,Number(v)||0);
  const localDay=value=>{const d=new Date(value);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
  const round=(v,f=1)=>Math.round((v+1e-9)*f)/f;
  function weighted(units,step){
    let rest=n(units),total=0,i=0;
    while(rest>0&&i<8){const chunk=Math.min(step,rest);total+=chunk*Math.max(.2,.8**i);rest-=chunk;i++;}
    return total+rest*.2;
  }
  function marginal(before,amount,step,rate,precision=1){
    return Math.max(0,round(weighted(before+amount,step)*rate,precision)-round(weighted(before,step)*rate,precision));
  }
  function dayUnits(state,at,key,source,legacyUnits){
    const day=localDay(at);
    return (state.rewardLedger?.events||[]).reduce((sum,e)=>{
      if(e.duplicate||localDay(e.at)!==day)return sum;
      if(e.metadata?.economyActivity===key)return sum+n(e.metadata.economyUnits);
      return sum+(e.source===source&&!e.metadata?.economyActivity&&legacyUnits?n(legacyUnits(e.metadata||{})):0);
    },0);
  }
  const realms=["Work","Knowledge","Japanese","Health","Recovery","Home","Hobbies"];
  function masteryRank(state,realm){
    const rank=state.talentTreeExpansion?.masteryRanksV1?.[realm];
    return realms.includes(realm)&&Number.isSafeInteger(rank)&&rank>0?rank:0;
  }
  // 5%, 8%, 10%, 12.5% at ranks 1, 2, 3, 5; asymptotic 20%.
  // Each rank costs two Realm points; neither XP nor points are generated here.
  const masteryRate=rank=>rank>0?.2*rank/(rank+3):0;
  function masteryBonus(state,realm,baseCoins,at){
    const rank=masteryRank(state,realm);
    if(!rank||!Number.isFinite(baseCoins)||baseCoins<=0)return null;
    const day=localDay(at);
    const exact=baseCoins*masteryRate(rank);
    // Daily fractional carry prevents extra rounding gains by splitting logs.
    // Undo removes the same receipt. A negative carry after undo compensates
    // previously rounded payouts on the next eligible action, never claws back.
    const carry=(state.rewardLedger?.events||[]).reduce((sum,e)=>{
      const m=e.metadata;
      return !e.duplicate&&e.realm===realm&&localDay(e.at)===day&&
        Number.isFinite(m?.masteryExactV1)&&Number.isFinite(m?.masteryCoinsV1)
        ?sum+m.masteryExactV1-m.masteryCoinsV1:sum;
    },0);
    return {rank,exact,coins:Math.max(0,Math.floor(exact+carry+1e-9))};
  }
  function apply(state,spec,at){
    if(spec.metadata?.economyVersion||spec.economyLegacy)return spec;
    const source=String(spec.source||""), meta={...(spec.metadata||{})};
    const out={...spec,metadata:meta};
    // One-time caches, repair transactions, historical rewards and derivative
    // bonuses retain their authored prices. Only verified new effort is scaled.
    const real=(spec.progressionRelevant!==false||/^daily-checkin(?:-preview)?$/.test(source))&&
      /^(?:quest|external|habit|time|library|game|series|daily-checkin(?:-preview)?|recovery-studio|schulcockpit-completion|todoist-completion|kotoba-quest|kotoba-dungeon|home-quick-action|adventure(?:-output)?|sound-garden-(?:artist|reflection)|journal-reflection-(?:base|field-effort|effort)|book-journal|weekly-review-(?:base|field-depth)|(?:sudoku|nonogram|number-sense|memory-garden|lexicon-|word-lab|knowledge-|japanese-|drawing-studio|coloring-studio).*)$/.test(source)
      && !/(?:repair|upgrade|legacy|migration|bonus|milestone|finish)$/.test(source);
    if(real)out.coins=n(spec.coins)*3;
    let key,units,step,coins,xp,energy,oldUnits;
    if(source==="library"&&n(meta.pages)>0){
      key="reading-pages";units=n(meta.pages);step=100;coins=1.5;xp=.4;energy=.04;oldUnits=m=>m.pages;
    }else if(source==="library"&&n(meta.minutes)>0){
      key="reading-minutes";units=n(meta.minutes);step=120;coins=.5;xp=.25;energy=.025;oldUnits=m=>!n(m.pages)&&m.minutes;
    }else if(source==="game"&&meta.trackingMode==="minutes"){
      key="gaming-minutes";units=n(meta.amount);step=180;coins=.5;xp=.25;energy=.4/60;oldUnits=m=>m.trackingMode==="minutes"&&m.amount;
    }else if(source==="game"&&n(meta.amount)>0){
      // A discrete objective is not an invented number of real minutes.
      key="gaming-"+String(meta.trackingMode||"objective");units=n(meta.amount);step=6;coins=10;xp=10*({days:.9,runs:1,matches:.65,chapters:1.2,objectives:1,custom:.8}[meta.trackingMode]||.8);energy=.13;
    }else if(source==="time"&&meta.economyFallback){
      key="time-"+meta.categoryId;units=n(meta.minutes);step=180;coins=.5;xp=.1;energy=.4/60;
    }
    if(key&&units>0){
      const before=dayUnits(state,at,key,source,oldUnits);
      out.coins=marginal(before,units,step,coins);
      out.xp=out.realmXP=marginal(before,units,step,xp);
      out.statXP=marginal(before,units,step,xp*.65);
      out.storyEnergyBase=marginal(before,units,step,energy,100);
      meta.economyActivity=key;meta.economyUnits=units;
      if(["reading-pages","reading-minutes","gaming-minutes"].includes(key))meta.skillXP=round(2*Math.sqrt(before+units),100)-round(2*Math.sqrt(before),100);
    }
    if(source==="sound-garden-reflection"){
      const count=(state.rewardLedger?.events||[]).filter(e=>e.source===source&&!e.duplicate&&localDay(e.at)===localDay(at)).length;
      meta.skillXP=count===0?5:count<4?3:1;
    }
    // Only the canonical base coins for genuine, NEW realm activity qualify.
    // Exclude non-progression payments, derivative bonuses and opted-out hooks.
    if(real&&spec.progressionRelevant!==false&&!spec.skipAddOnRewards){
      const base=Math.max(0,Math.round(Number(out.coins)||0));
      const bonus=masteryBonus(state,spec.realm,base,at);
      if(bonus){
        out.coins=base+bonus.coins;
        meta.masteryRankV1=bonus.rank;
        meta.masteryExactV1=bonus.exact;
        meta.masteryCoinsV1=bonus.coins;
      }
    }
    meta.economyVersion=1;
    return out;
  }
  const chapterCost=cost=>cost>0?Math.max(4,Math.min(12,Math.round(cost*.75))):0;
  return {apply,weighted,marginal,chapterCost,masteryRank,masteryRate,masteryBonus};
});
