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
  // S3 uses the same canonical base receipt as P4a/P4b. New ranks are
  // separate from old mastery IDs; historical receipts are never repriced.
  const costs={fortune:[1,2,3],ascension:[1,2,3],serendipity:[2,3,5],wishkeeper:[3,5,8]};
  const model=state=>state.talentTreeExpansion?.rewardSkillsV1||{};
  const localRank=(state,realm,key)=>{
    const rank=model(state).realms?.[realm]?.[key];
    return realms.includes(realm)&&Number.isSafeInteger(rank)&&rank>0
      ? Math.min(costs[key]?.length||Number.MAX_SAFE_INTEGER,rank):0;
  };
  const globalRank=(state,key)=>{
    const list=model(state).global?.[key];
    return Array.isArray(list)?list.slice(0,costs[key]?.length||0).filter(realm=>realms.includes(realm)).length:0;
  };
  const ownedSynergy=(state,id)=>model(state).synergies?.[id]===true;
  const rankCost=(key,rank)=>costs[key]?.[rank-1]??(["ascension-mastery","story-mastery"].includes(key)&&rank>0?2:0);
  const localSpent=(state,realm,key)=>{
    const rank=localRank(state,realm,key);
    return costs[key]?costs[key].slice(0,rank).reduce((a,b)=>a+b,0):rankCost(key,rank)*rank;
  };
  const passiveRefund=(state,realm)=>localSpent(state,realm,"fortune")+localSpent(state,realm,"ascension");
  const wishRate=state=>[0,5,10,15][globalRank(state,"wishkeeper")];
  const wishCost=(price,rate=0)=>{
    const cents=Math.max(0,Math.round(Number(price)||0)),safe=[0,5,10,15].includes(rate)?rate:0;
    return cents>0?Math.max(1,Math.ceil(cents*(100-safe)/100)):0;
  };
  const storyRate=rank=>rank>0?.2*rank/(rank+3):0;
  const ascensionRate=rank=>rank>0?.15*rank/(rank+3):0;
  const percent=(state,realm,key)=>localRank(state,realm,key)*.05;
  function synergyRates(state,spec){
    const realm=spec.realm,src=String(spec.source||""),m=spec.metadata||{};
    const learning=["Knowledge","Japanese"].includes(realm);
    const creative=/^(?:journal-reflection-|weekly-review-|book-journal|drawing-studio|coloring-studio|talent-v3-palette)/.test(src);
    const immersion=String(m.role||"")==="japanese"&&/^(?:library|game|series|steam-playtime)$/.test(src);
    const special=Math.max(
      ownedSynergy(state,"cultural-explorer")&&learning ? .08 : 0,
      ownedSynergy(state,"work-hard-play-cozy")&&realm==="Hobbies" ? .08 : 0,
      ownedSynergy(state,"creative-bloom")&&creative&&["Health","Hobbies"].includes(realm) ? .10 : 0,
      ownedSynergy(state,"immersion")&&immersion ? .10 : 0);
    return {coins:special+(ownedSynergy(state,"a-life-well-lived") ? .05 : 0),
      realmXP:ownedSynergy(state,"applied-wisdom")&&["Knowledge","Work"].includes(realm) ? .10 : 0};
  }
  function marginalBonus(state,realm,at,key,exact,precision=1){
    if(!(exact>0))return 0;
    const day=localDay(at);
    const carry=(state.rewardLedger?.events||[]).reduce((sum,e)=>{
      const m=e.metadata?.s3BonusV1;
      return !e.duplicate&&e.realm===realm&&localDay(e.at)===day&&Number.isFinite(m?.[key]?.exact)&&Number.isFinite(m[key].paid)
        ?sum+m[key].exact-m[key].paid:sum;
    },0);
    return Math.max(0,Math.floor((exact+carry)*precision+1e-8)/precision);
  }
  const DROP_UNIT=52000;
  const dropFactor=rank=>[0,65,80,104][rank]||0;
  function dropProgress(state){
    const p=model(state).serendipityProgress;
    const units=Math.max(0,Number(p?.units)||0),claimed=Math.max(0,Math.floor(Number(p?.claimed)||0));
    return {units,claimed,remaining:Math.max(0,(claimed+1)*DROP_UNIT-units),threshold:DROP_UNIT};
  }
  function hashFraction(value){
    let h=2166136261;
    for(const c of String(value)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
    return (h>>>0)/4294967296;
  }
  function rollDrop(seed,ordinal,gifts=[]){
    const roll=hashFraction(seed+":"+ordinal+":type"),value=hashFraction(seed+":"+ordinal+":value");
    if(roll<.6||roll>=.85&&!gifts.length)return {ordinal,kind:"coins",coins:40+Math.floor(value*61)};
    if(roll<.85)return {ordinal,kind:"story",storyEnergyBase:Math.round((.5+value*.5)*100)/100};
    return {ordinal,kind:"gift",giftId:gifts[Math.floor(value*gifts.length)]};
  }
  // Persist the cumulative effort and claim ordinal on the canonical save.
  // Undo removes effort, not already claimed permanent surprises. The same
  // milestone can never be farmed by undo/reload or a passive reset.
  function collectSerendipity(state,event,gifts=[]){
    const m=event?.metadata,units=m?.s3SerendipityUnits;
    if(event?.duplicate||m?.s3SerendipitySettled||!Number.isSafeInteger(units)||units<=0)return [];
    const tree=state.talentTreeExpansion,skills=tree?.rewardSkillsV1;
    if(!skills)return [];
    const p=dropProgress(state),next=Math.min(Number.MAX_SAFE_INTEGER,p.units+units),claimed=Math.max(p.claimed,Math.floor(next/DROP_UNIT));
    const seed=String(skills.serendipitySeed||"life-rpg-serendipity-v1");
    const drops=[];
    for(let ordinal=p.claimed+1;ordinal<=claimed;ordinal++)drops.push(rollDrop(seed,ordinal,gifts));
    skills.serendipityProgress={units:next,claimed};
    m.s3SerendipitySettled=true;
    return drops;
  }
  function undoSerendipity(state,event){
    const m=event?.metadata,skills=state.talentTreeExpansion?.rewardSkillsV1;
    if(!skills||!m?.s3SerendipitySettled||!Number.isSafeInteger(m.s3SerendipityUnits))return;
    const p=dropProgress(state);
    skills.serendipityProgress={units:Math.max(0,p.units-m.s3SerendipityUnits),claimed:p.claimed};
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
    // Genuine legacy talent activities retain their original base amount;
    // new S3 supplements may reward them without applying P4a's x3 again.
    const eligible=(real||/^(?:talent-v3-(?:school-moment|takuzu|palette)|steam-playtime)$/.test(source)||(source==="talent-content-v2"&&meta.contentId==="work-debrief")||(source==="talent-reward-studios"&&meta.japaneseReadingRewardV1===true))&&
      realms.includes(spec.realm)&&spec.progressionRelevant!==false&&!spec.skipAddOnRewards;
    if(eligible){
      const realm=spec.realm,base=Math.max(0,Math.round(Number(out.coins)||0)-(meta.masteryCoinsV1||0));
      const baseXP=Math.max(0,Math.round(Number(out.xp??out.characterXP)||0));
      const baseRealmXP=Math.max(0,Math.round(Number(out.realmXP??baseXP)||0));
      const baseStory=Math.max(0,Math.floor((Number(out.storyEnergyBase??out.rawStoryEnergy)||0)*100+1e-8)/100);
      const synergies=synergyRates(state,out);
      const bonus={};
      const add=(key,exact,precision=1)=>{
        if(!(exact>0))return 0;
        const paid=marginalBonus(state,realm,at,key,exact,precision);bonus[key]={exact,paid};return paid;
      };
      const asc=percent(state,realm,"ascension");
      const coins=add("coins",base*(percent(state,realm,"fortune")+[0,.03,.06,.10][globalRank(state,"wishkeeper")]+synergies.coins));
      const xp=add("xp",baseXP*asc);
      const realmXP=add("realmXP",baseRealmXP*(asc+ascensionRate(localRank(state,realm,"ascension-mastery"))+synergies.realmXP));
      const story=add("story",baseStory*storyRate(localRank(state,realm,"story-mastery")),100);
      if(coins)out.coins=Math.round(Number(out.coins)||0)+coins;
      if(xp)out.xp=baseXP+xp;
      if(realmXP){out.realmXP=baseRealmXP+realmXP;meta.s3BaseRealmXP=baseRealmXP;}
      else if(xp&&out.realmXP==null)out.realmXP=baseRealmXP;
      if(story)out.storyEnergyBase=baseStory+story;
      if(Object.keys(bonus).length)meta.s3BonusV1=bonus;
      const units=base*dropFactor(globalRank(state,"serendipity"));
      if(Number.isSafeInteger(units)&&units>0)meta.s3SerendipityUnits=units;
    }
    meta.economyVersion=1;
    return out;
  }
  const chapterCost=cost=>cost>0?Math.max(4,Math.min(12,Math.round(cost*.75))):0;
  return {apply,weighted,marginal,chapterCost,masteryRank,masteryRate,masteryBonus,localRank,globalRank,ownedSynergy,rankCost,localSpent,passiveRefund,wishRate,wishCost,storyRate,ascensionRate,synergyRates,dropProgress,rollDrop,collectSerendipity,undoSerendipity};
});
