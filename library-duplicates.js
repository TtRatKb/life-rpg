/* C3: explicit, reversible library maintenance. Never awards an activity.
 * Active book IDs remain canonical; retired IDs retain historical provenance. */
(() => {
  "use strict";
  const arr=x=>Array.isArray(x)?x:[], obj=x=>x&&typeof x==="object"&&!Array.isArray(x)?x:{};
  const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const present=v=>v!==undefined&&v!==null&&v!==""&&v!=="unknown";
  const norm=x=>String(x??"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/ß/g,"ss").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const title=x=>norm(x).replace(/^(the|a|an|der|die|das) /,"");
  const isbn=x=>{const n=String(x||"").replace(/[^\dX]/gi,"").toUpperCase();if(!/^\d{9}[\dX]$/.test(n))return n;const stem="978"+n.slice(0,9),sum=[...stem].reduce((a,c,i)=>a+Number(c)*(i%2?3:1),0);return stem+((10-sum%10)%10);};
  const baseTitle=b=>title(String(b.title||"").replace(/\s*[:–—]\s*.+$/u,"").replace(/\s*\((?:book|volume|vol\.?|#|part|band|[\d]).*\)\s*$/i,""));
  const distance=(a,b)=>{if(Math.abs(a.length-b.length)>3)return 99;let d=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){let q=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1));p=q;}}return d[b.length];};
  function match(a,b){
    if(!a||!b||a===b||a.id&&a.id===b.id)return null;
    const at=title(a.title),bt=title(b.title),aa=norm(a.author),ba=norm(b.author),ai=isbn(a.isbn),bi=isbn(b.isbn);
    if(!at||!bt)return null;
    const typeConflict=a.kind&&b.kind&&a.kind!==b.kind;if(typeConflict&&a.kind!=="book"&&b.kind!=="book")return null;
    if((a.kind==="fanfiction"||b.kind==="fanfiction")&&a.externalUrl&&b.externalUrl&&a.externalUrl!==b.externalUrl)return null;
    if((a.kind==="fanfiction"||b.kind==="fanfiction")&&a.kind!==b.kind)return null;
    const sameIsbn=ai&&ai===bi,distinctISBN=ai&&bi&&ai!==bi;
    const aNo=norm(a.seriesNumber),bNo=norm(b.seriesNumber);
    if(aNo&&bNo&&aNo!==bNo)return null;
    if(aa&&ba&&aa!==ba&&!sameIsbn){
      // Initials and reversed name order may be variants; unrelated authors aren't matches.
      const wordsA=aa.split(" "),wordsB=ba.split(" ");
      const compatible=wordsA.at(-1)===wordsB.at(-1)&&wordsA[0][0]===wordsB[0][0]&&(wordsA[0].length===1||wordsB[0].length===1)||wordsA.sort().join(" ")===wordsB.sort().join(" ");
      if(!compatible)return null;
    }
    const aLang=norm(a.language),bLang=norm(b.language),languageConflict=aLang&&bLang&&aLang!==bLang;
    const editionConflict=Boolean(distinctISBN||languageConflict||a.totalPages&&b.totalPages&&Number(a.totalPages)!==Number(b.totalPages)&&!a.catalogPageCountApprox&&!b.catalogPageCountApprox&&!a.pageCountApprox&&!b.pageCountApprox);
    const sameTitle=at===bt, sameAuthor=!!aa&&aa===ba;
    const subtitle=baseTitle(a)===baseTitle(b)&&baseTitle(a).length>=8;
    const series=norm(a.series)&&norm(a.series)===norm(b.series)&&aNo&&aNo===bNo;
    const near=at.length>=8&&bt.length>=8&&distance(at,bt)<=Math.min(3,Math.max(1,Math.floor(Math.max(at.length,bt.length)/10)));
    const sameUrl=a.kind==="fanfiction"&&a.externalUrl&&a.externalUrl===b.externalUrl;
    if(!sameIsbn&&!sameTitle&&!subtitle&&!series&&!near&&!sameUrl)return null;
    const reasons=[];
    if(sameIsbn)reasons.push("Same ISBN");if(sameUrl)reasons.push("Same work URL");if(sameTitle)reasons.push("Normalized title matches");else if(subtitle)reasons.push("Title without subtitle matches");else if(series)reasons.push("Series and volume match");else if(near)reasons.push("Similar title");
    if(sameAuthor)reasons.push("Same author");else if(!aa||!ba)reasons.push("Author missing");else reasons.push("Author variant");
    if(distinctISBN)reasons.push("Different ISBNs / possible editions");if(languageConflict)reasons.push("Different languages");if(editionConflict&&!distinctISBN&&!languageConflict)reasons.push("Different page counts / possible editions");
    if(typeConflict)reasons.push("Different media classification");
    const fanficUnverified=(a.kind==="fanfiction"||b.kind==="fanfiction")&&!sameUrl;
    const exact=Boolean(!editionConflict&&!fanficUnverified&&(sameIsbn&&(sameTitle||subtitle||near)&&(!aa||!ba||sameAuthor)||sameUrl||sameTitle&&sameAuthor));
    const score=editionConflict||fanficUnverified||typeConflict?35:exact?100:sameTitle?85:subtitle||series?72:55;
    return {score,exact,reasons};
  }
  function candidates(entry,items){return arr(items).flatMap(book=>{const m=match(entry,book);return m?[{book,...m}]:[];}).sort((a,b)=>b.score-a.score||String(a.book.title).localeCompare(String(b.book.title)));}
  function scan(items){const pairs=[];for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){const m=match(items[i],items[j]);if(m)pairs.push({a:items[i],b:items[j],...m});}return pairs.sort((a,b)=>b.score-a.score||String(a.a.title).localeCompare(String(b.a.title)));}
  const retired=root=>arr(root.bookLibrary?.removedBooks);
  const active=(root,id)=>arr(root.bookLibrary?.items).find(b=>String(b.id)===String(id));
  function resolve(root,id){const seen=new Set();while(id&&!seen.has(id)){seen.add(id);const row=retired(root).find(r=>r.book?.id===id&&r.targetId);if(!row)break;id=row.targetId;}return id;}
  const historical=(root,id)=>active(root,id)||retired(root).find(r=>r.book?.id===id)?.book||null;
  const historicalBooks=root=>[...arr(root.bookLibrary?.items),...retired(root).filter(r=>!r.targetId).map(r=>r.book)];
  const journal=(root,id)=>arr(root.bookJournalV1?.entries).find(r=>r.bookId===id);
  const union=(a,b)=>{const seen=new Set();return [...arr(a),...arr(b)].filter(x=>{const k=typeof x==="string"?norm(x):JSON.stringify(x);if(seen.has(k))return false;seen.add(k);return true;}).map(copy);};
  const GROUPS=[
    ["edition","Edition · ISBN, page count, publisher, language, cover",["isbn","totalPages","publisher","publishYear","language","catalogProvider","catalogKey","catalogUpdatedAt","catalogPageCountApprox","coverUrl","coverLookup","rejectedCoverUrl"]],
    ["series","Series and volume",["series","seriesNumber","seriesTotal"]],
    ["format","Ownership and format",["ownership","source","ownedSource"]],
    ["progress","Reading status, progress and current run",["status","currentPage","currentChapter","currentVolume","totalChapters","totalVolumes","progressUnit","startedAt","finishedAt","historicalStatus","activeReread","dnfFeedback","publicationStatus"]]
  ];
  const bookExcluded=new Set(["id","createdAt","updatedAt","readingHistory","sessions","lastReadAt","finishRewardEventId","sourceTags","mergedReadingRuns","mergedAliases"]);
  const journalSpecial=new Set(["bookId","book","createdAt","updatedAt","receipts","mergedReceiptHistory","mergeSuppressedMilestones","notes","quotes","characters","decorations","rereadNotes","tags","tagGroups","ratings","feels","prompts","mergedAlternates"]);
  function mergePreview(root,targetId,sourceId){
    const target=active(root,targetId),source=active(root,sourceId);if(!target||!source||target===source)throw Error("Choose two different active books.");
    const a=journal(root,targetId),b=journal(root,sourceId),fields=[];
    const field=(path,label,x,y,options={})=>{if(present(x)&&present(y)&&!equal(x,y))fields.push({path,label,target:x,source:y,...options});};
    const grouped=new Set();
    for(const [key,label,keys] of GROUPS){keys.forEach(k=>grouped.add(k));const x=Object.fromEntries(keys.map(k=>[k,target[k]]).filter(([,v])=>present(v))),y=Object.fromEntries(keys.map(k=>[k,source[k]]).filter(([,v])=>present(v)));
      if(keys.some(k=>present(target[k])&&present(source[k])&&!equal(target[k],source[k]))){fields.push({path:"group."+key,label,target:x,source:y,group:key});}}
    for(const k of new Set([...Object.keys(target),...Object.keys(source)]))if(!bookExcluded.has(k)&&!grouped.has(k))field("book."+k,k,target[k],source[k]);
    for(const name of ["ratings","feels","prompts"])for(const k of new Set([...Object.keys(obj(a?.[name])),...Object.keys(obj(b?.[name]))]))field("journal."+name+"."+k,name+" · "+k,a?.[name]?.[k],b?.[name]?.[k]);
    for(const k of new Set([...Object.keys(obj(a)),...Object.keys(obj(b))]))if(!journalSpecial.has(k))field("journal."+k,"Journal · "+k,a?.[k],b?.[k]);
    const shelf=root.bookLibrary.shelfCustomization;
    const targetLook=arr(shelf?.bookOverrides).find(x=>x.id===targetId),sourceLook=arr(shelf?.bookOverrides).find(x=>x.id===sourceId);
    if(targetLook&&sourceLook){const {id:tid,...x}=targetLook,{id:sid,...y}=sourceLook;field("shelf","Bookshelf appearance",x,y);}
    return {target,source,a,b,fields,counts:{logs:arr(root.bookLibrary.logs).filter(l=>l.bookId===sourceId).length,notes:arr(b?.notes).length,quotes:arr(b?.quotes).length,characters:arr(b?.characters).length,runs:arr(source.readingHistory).length},guard:fingerprint(root)};
  }
  // Existing IDs are retained except genuine collisions between two distinct rows.
  function mergeRows(a,b,sourceId,map={}){
    const result=arr(a).map(copy),taken=new Map(result.filter(r=>r?.id).map(r=>[r.id,r]));
    for(const row of arr(b)){
      let value=copy(row);if(!value||typeof value!=="object"){result.push(value);continue;}
      if(value.id&&taken.has(value.id)){
        if(equal(taken.get(value.id),value)){map[value.id]=value.id;continue;}
        const old=value.id;let next=sourceId+":"+old;while(taken.has(next))next+=":copy";value.id=next;map[old]=next;
      }else if(value.id)map[value.id]=value.id;
      if(value.id)taken.set(value.id,value);result.push(value);
    }return result;
  }
  const knownRuns=book=>arr(book.readingHistory).length?copy(book.readingHistory):book.status==="finished"&&book.finishedAt?[{id:"legacy:"+book.id,reread:false,startedAt:book.startedAt||null,finishedAt:book.finishedAt,currentPage:book.currentPage||0,currentChapter:book.currentChapter||0,currentVolume:book.currentVolume||0,sessions:book.sessions||0,source:book.source,progressUnit:book.progressUnit}]:[];
  const mergeValue=(a,b,choice)=>present(a)&&present(b)?copy(choice==="source"?b:a):copy(present(a)?a:present(b)?b:a??b);
  function put(o,k,v){if(v===undefined)delete o[k];else o[k]=v;}
  const scopes=["bookLibrary","bookJournalV1","shop","dailyPlanner"];
  function fingerprint(root){
    // Strict optimistic concurrency check over the actual affected stores.
    let s=JSON.stringify(scopes.map(k=>root[k])),a=2166136261,b=5381;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=(Math.imul(b,33)^c)>>>0;}return s.length+":"+(a>>>0)+":"+b;
  }
  function snapshot(root){return Object.fromEntries(scopes.filter(k=>own(root,k)).map(k=>[k,copy(root[k])]));}
  // Only affected values are saved for undo; no duplicate copy of the complete library.
  // Stable-key arrays are diffed as row edits/removals/insertions.
  function undoDiff(before,after,path=[],ops=[]){
    if(equal(before,after))return ops;
    if(Array.isArray(before)&&Array.isArray(after)){
      const keyFor=x=>x&&typeof x==="object"?(x.id??x.bookId??x.key):undefined;
      const keys=a=>a.map(keyFor),ak=keys(before),bk=keys(after);
      const keyed=ak.every(x=>x!=null)&&bk.every(x=>x!=null)&&new Set(ak).size===ak.length&&new Set(bk).size===bk.length;
      if(keyed&&ak.filter(k=>bk.includes(k)).join("\u0000")===bk.filter(k=>ak.includes(k)).join("\u0000")){
        for(let i=before.length-1;i>=0;i--)if(!bk.includes(ak[i]))ops.push({path,kind:"insert",index:i,value:copy(before[i])});
        for(let i=0;i<after.length;i++)if(!ak.includes(bk[i]))ops.push({path,kind:"remove",index:i});
        for(let i=0;i<after.length;i++){const old=ak.indexOf(bk[i]);if(old>=0)undoDiff(before[old],after[i],[...path,i],ops);}
        return ops;
      }
      if(before.length===after.length){before.forEach((v,i)=>undoDiff(v,after[i],[...path,i],ops));return ops;}
    }else if(before&&after&&typeof before==="object"&&typeof after==="object"&&!Array.isArray(before)&&!Array.isArray(after)){
      for(const k of new Set([...Object.keys(before),...Object.keys(after)]))undoDiff(before[k],after[k],[...path,k],ops);return ops;
    }
    ops.push({path,kind:"set",exists:before!==undefined,value:copy(before)});return ops;
  }
  function applyUndo(root,ops){
    for(const op of [...ops].reverse()){
      const at=(path)=>path.reduce((o,k)=>o[k],root);
      if(op.kind==="remove")at(op.path).splice(op.index,1);
      else if(op.kind==="insert")at(op.path).splice(op.index,0,copy(op.value));
      else {const parent=at(op.path.slice(0,-1)),key=op.path.at(-1);if(op.exists)parent[key]=copy(op.value);else delete parent[key];}
    }
  }
  // Remap structured references, not arbitrary strings or historical reward IDs.
  function retargetJournalRefs(data,from,to,characterMap,quoteMap){
    const remapRow=o=>{
      if(!o||typeof o!=="object")return;
      if(o.bookId===from){o.bookId=to;if(o.characterId&&characterMap[o.characterId])o.characterId=characterMap[o.characterId];if(o.quoteId&&quoteMap[o.quoteId])o.quoteId=quoteMap[o.quoteId];
        if(typeof o.key==="string"){try{const key=JSON.parse(o.key);if(Array.isArray(key)&&key[1]===from){key[1]=to;if(key[2]&&characterMap[key[2]])key[2]=characterMap[key[2]];o.key=JSON.stringify(key);}else if(Array.isArray(key)&&key[0]===from){key[0]=to;if(key[1]&&characterMap[key[1]])key[1]=characterMap[key[1]];o.key=JSON.stringify(key);}}catch{/* non-encoded key */}}}
    };
    for(const row of arr(data.personalFavorites?.books))remapRow(row);
    for(const row of arr(data.personalFavorites?.boyfriends))remapRow(row);
    for(const award of arr(data.bookAwards))remapRow(award.winner);
    for(const row of Object.values(obj(data.readingAdventure2027?.completed)))remapRow(row);
    const boards=arr(data.moodBoards);for(const board of boards){remapRow(board);for(const item of arr(board.items))remapRow(item);}
    // Preserve all placements, even when both books have mood boards.
    const dest=boards.find(b=>b.bookId===to);if(dest){for(const other of boards.filter(b=>b!==dest&&b.bookId===to))dest.items=mergeRows(dest.items,other.items,from);data.moodBoards=boards.filter(b=>b===dest||b.bookId!==to);}
    if(data.personalFavorites){const f=data.personalFavorites;f.books=arr(f.books).filter((r,i,a)=>a.findIndex(x=>x.bookId===r.bookId)===i);f.boyfriends=arr(f.boyfriends).filter((r,i,a)=>a.findIndex(x=>x.bookId===r.bookId&&x.characterId===r.characterId)===i);}
  }
  function merge(root,targetId,sourceId,choices={},expected=null,api=window.LifeRPGBookJournal){
    const preview=mergePreview(root,targetId,sourceId);if(expected!==null&&expected!==preview.guard)throw Error("The library changed. Review the merge again.");
    for(const f of preview.fields)if(!["target","source"].includes(choices[f.path]))throw Error("Choose a value for "+f.label+".");
    const next=snapshot(root),lib=next.bookLibrary,data=next.bookJournalV1||{},target=active(next,targetId),source=active(next,sourceId);
    const a=journal(next,targetId),b=journal(next,sourceId),originalTarget=copy(target),originalSource=copy(source),sourceJournal=copy(b);
    const alternatives={};
    const originalShelf=copy(lib.shelfCustomization?.themes?.map(t=>({id:t.id,allocation:arr(t.allocations).find(x=>x[0]===sourceId)})).filter(t=>t.allocation));
    const originalMood=copy(arr(data.moodBoards).find(x=>x.bookId===sourceId));const originalFavorites=Object.fromEntries(["books","boyfriends"].map(k=>[k,copy(arr(data.personalFavorites?.[k]).filter(x=>x.bookId===sourceId))]));for(const f of preview.fields)alternatives[f.path]={...copy(f),selected:choices[f.path]};
    const grouped=new Set();
    for(const [key,,keys] of GROUPS){keys.forEach(k=>grouped.add(k));const chosen=choices["group."+key];const left=chosen==="source"?originalSource:originalTarget,right=chosen==="source"?originalTarget:originalSource;
      const strict=key==="edition"&&chosen&&(isbn(left.isbn)&&isbn(right.isbn)&&isbn(left.isbn)!==isbn(right.isbn)||left.language&&right.language&&norm(left.language)!==norm(right.language))||key==="progress"&&chosen||key==="format"&&chosen||key==="series"&&chosen;
      for(const k of keys)put(target,k,copy(strict?left[k]:present(left[k])?left[k]:present(right[k])?right[k]:left[k]??right[k]));
    }
    for(const k of new Set([...Object.keys(originalTarget),...Object.keys(originalSource)]))if(!bookExcluded.has(k)&&!grouped.has(k))put(target,k,mergeValue(originalTarget[k],originalSource[k],choices["book."+k]));
    if(target.totalPages&&Number(target.currentPage)>Number(target.totalPages))throw Error("Selected edition is shorter than the selected progress. Choose a consistent edition and reading progress.");
    if(target.totalChapters&&Number(target.currentChapter)>Number(target.totalChapters)||target.totalVolumes&&Number(target.currentVolume)>Number(target.totalVolumes))throw Error("Selected progress is greater than its total.");
    const runMap={},quoteMap={},characterMap={};
    const aRuns=knownRuns(originalTarget),bRuns=knownRuns(originalSource);
    const distinctRuns=bRuns.map(r=>aRuns.some(x=>x.id===r.id&&equal(x,r))?{...r,id:sourceId+":"+r.id}:r);
    target.readingHistory=mergeRows(aRuns,distinctRuns,sourceId,runMap);for(let i=0;i<bRuns.length;i++)if(bRuns[i].id!==distinctRuns[i].id)runMap[bRuns[i].id]=runMap[distinctRuns[i].id]||distinctRuns[i].id;
    if(originalSource.activeReread?.id){const old=originalSource.activeReread.id;if(target.activeReread?.id===old&&choices["group.progress"]==="source"&&aRuns.some(r=>r.id===old)){target.activeReread.id=sourceId+":"+old;runMap[old]=target.activeReread.id;}else runMap[old]||=old;}
    const inactive=[originalTarget.activeReread,originalSource.activeReread].filter(r=>r?.id&&!equal(r,target.activeReread));
    target.mergedReadingRuns=[...arr(originalTarget.mergedReadingRuns),...arr(originalSource.mergedReadingRuns),...inactive].map(copy);
    target.sourceTags=union(originalTarget.sourceTags,originalSource.sourceTags);
    target.sessions=(Number(originalTarget.sessions)||0)+(Number(originalSource.sessions)||0);
    target.lastReadAt=Math.max(Number(originalTarget.lastReadAt)||0,Number(originalSource.lastReadAt)||0)||null;
    target.finishRewardEventId=originalTarget.finishRewardEventId||originalSource.finishRewardEventId||arr(root.rewardLedger?.events).find(e=>["book-finish","finish-book"].includes(e.source)&&[targetId,sourceId].includes(e.sourceId))?.id||null;
    target.mergedAliases=[...new Set([...arr(originalTarget.mergedAliases),...arr(originalSource.mergedAliases),sourceId])];
    target.updatedAt=Date.now();
    for(const log of arr(lib.logs)){
      if(log.bookId!==sourceId&&log.bookId!==targetId)continue;
      const prior=log.bookId===sourceId?originalSource:originalTarget;
      log.originalBookId ||= log.bookId;log.originalBookRole ??= prior.role||"fun";log.originalBookTitle ??= prior.title;
      if(log.bookId===sourceId){log.bookId=targetId;if(log.readId)log.readId=runMap[log.readId]||(log.readId==="legacy"&&bRuns.length===1?bRuns[0].id:log.readId);else if(bRuns.length===1&&bRuns[0].id.startsWith("legacy:"))log.readId=bRuns[0].id;}
      else if((!log.readId||log.readId==="legacy")&&aRuns.length===1&&aRuns[0].id.startsWith("legacy:"))log.readId=aRuns[0].id;
    }
    if(a||b){
      const combined={...copy(a||b),bookId:targetId,book:{...obj(a?.book||b?.book),...copy(target)},updatedAt:Date.now()};
      for(const name of ["ratings","feels","prompts"]){combined[name]={};for(const k of new Set([...Object.keys(obj(a?.[name])),...Object.keys(obj(b?.[name]))]))put(combined[name],k,mergeValue(a?.[name]?.[k],b?.[name]?.[k],choices["journal."+name+"."+k]));}
      for(const k of new Set([...Object.keys(obj(a)),...Object.keys(obj(b))]))if(!journalSpecial.has(k))put(combined,k,mergeValue(a?.[k],b?.[k],choices["journal."+k]));
      const mapped=rows=>arr(rows).map(r=>r?.readId?{...r,readId:runMap[r.readId]||(r.readId==="legacy"&&bRuns.length===1?bRuns[0].id:r.readId)}:r);
      combined.notes=mergeRows(a?.notes,mapped(b?.notes),sourceId);combined.quotes=mergeRows(a?.quotes,mapped(b?.quotes),sourceId,quoteMap);
      combined.characters=mergeRows(a?.characters,b?.characters,sourceId,characterMap);combined.decorations=mergeRows(a?.decorations,b?.decorations,sourceId);
      combined.rereadNotes=mergeRows(arr(a?.rereadNotes).map(r=>r.readId==="legacy"&&aRuns.length===1?{...r,readId:aRuns[0].id}:r),mapped(b?.rereadNotes),sourceId);
      combined.tags=union(a?.tags,b?.tags);combined.tagGroups={};for(const key of new Set([...Object.keys(obj(a?.tagGroups)),...Object.keys(obj(b?.tagGroups))]))combined.tagGroups[key]=union(a?.tagGroups?.[key],b?.tagGroups?.[key]);
      combined.receipts=copy(obj(a?.receipts));const priorReceipts=[...arr(a?.mergedReceiptHistory),...arr(b?.mergedReceiptHistory)];
      for(const [key,r] of Object.entries(obj(b?.receipts))){if(!own(combined.receipts,key))combined.receipts[key]={...r,originalBookId:r.originalBookId||sourceId};else if(combined.receipts[key]?.eventId!==r?.eventId)priorReceipts.push({bookId:r.originalBookId||sourceId,key,receipt:copy(r)});}
      for(const event of arr(root.rewardLedger?.events).filter(e=>e.source==="book-journal"&&!e.duplicate)){
        let identity;try{identity=JSON.parse(event.sourceId);}catch{continue;}
        if(!Array.isArray(identity)||![targetId,sourceId,...target.mergedAliases].includes(identity[0]))continue;
        const [bookId,key]=identity,receipt={eventId:event.id,at:event.at,xp:Number(event.xp)||0,coins:Number(event.coins)||0,skillId:event.metadata?.skillId,skillXP:Number(event.metadata?.skillXP)||0,originalBookId:bookId};
        if(!own(combined.receipts,key))combined.receipts[key]=receipt;
        else if(combined.receipts[key]?.eventId!==event.id&&!priorReceipts.some(x=>x.receipt?.eventId===event.id))priorReceipts.push({bookId,key,receipt});
      }
      combined.mergedReceiptHistory=priorReceipts;
      // Do not pay newly eligible milestones just because existing prose was combined.
      combined.mergeSuppressedMilestones=[...new Set([...arr(a?.mergeSuppressedMilestones),...arr(b?.mergeSuppressedMilestones),...arr(api?.milestones?.(combined,target)).filter(m=>m.earned&&!own(combined.receipts,m.key)).map(m=>m.key)])];
      data.entries=[...arr(data.entries).filter(r=>r.bookId!==targetId&&r.bookId!==sourceId),combined];
      next.bookJournalV1=data;
    }
    if(next.bookJournalV1)retargetJournalRefs(next.bookJournalV1,sourceId,targetId,characterMap,quoteMap);
    const shelf=lib.shelfCustomization;
    if(shelf){for(const theme of arr(shelf.themes)){if(Array.isArray(theme.allocations)){const values=new Map(theme.allocations);if(values.has(sourceId)&&!values.has(targetId))values.set(targetId,values.get(sourceId));values.delete(sourceId);theme.allocations=[...values];}}
      for(const arrangement of arr(shelf.arrangements)){
      if(Array.isArray(arrangement.orderedBookIds))arrangement.orderedBookIds=[...new Set(arrangement.orderedBookIds.map(id=>id===sourceId?targetId:id))];
      // Placements can use explicit book references in future-compatible decorations.
      for(const d of arr(arrangement.decorations))if(d.bookId===sourceId)d.bookId=targetId;
    }
      const old=arr(shelf.bookOverrides).find(x=>x.id===sourceId),existing=arr(shelf.bookOverrides).find(x=>x.id===targetId);
      if(old){if(existing){if(choices.shelf==="source")Object.assign(existing,{...copy(old),id:targetId});shelf.bookOverrides=shelf.bookOverrides.filter(x=>x!==old);}else old.id=targetId;}
    }
    // Preserve even completed or purchased shop items. The old ID is a valid alias.
    for(const item of arr(next.shop?.items))if(item.linkedType==="book"&&item.linkedId===sourceId){item.originalLinkedId ||= sourceId;item.linkedId=targetId;}
    const shopMatches=arr(next.shop?.items).filter(i=>i.linkedType==="book"&&i.linkedId===targetId&&i.autoManaged);
    const keepShop=shopMatches.find(i=>i.id===next.shop.currentWishId)||shopMatches.find(i=>!i.originalLinkedId)||shopMatches[0];
    for(const item of shopMatches)if(item!==keepShop){item.autoManaged=false;if(["wishlist","available"].includes(item.status))item.status="archived";}
    // Daily picks keep receipt identities and their pre-merge progress source.
    const visit=o=>{if(!o||typeof o!=="object")return;if(o.sourceType==="book"&&[sourceId,targetId].includes(o.sourceId)){o.originalBookId ||= o.sourceId;o.sourceId=targetId;o.bookMergedAt ||= Date.now();}if(o.linkedBookId===sourceId)o.linkedBookId=targetId;for(const value of Object.values(o))if(value&&typeof value==="object")visit(value);};
    visit(next.dailyPlanner);
    lib.items=lib.items.filter(x=>x.id!==sourceId);
    lib.removedBooks=[...retired(next),{book:originalSource,kind:"merged",targetId,removedAt:Date.now(),originalJournal:sourceJournal,hadTargetJournal:Boolean(a),originalMood,originalFavorites,originalShelf,originalTargetRole:originalTarget.role,alternatives}];
    return next;
  }
  function removal(root,id,kind){
    if(!["archived","deleted"].includes(kind))throw Error("Invalid removal action.");
    const next=snapshot(root),lib=next.bookLibrary,book=active(next,id);
    if(!book)throw Error("Book is no longer active.");
    const shopItems=arr(next.shop?.items).filter(i=>i.linkedType==="book"&&i.linkedId===id&&i.autoManaged&&["wishlist","available"].includes(i.status));
    const shopLinks=shopItems.map(i=>({id:i.id,status:i.status,updatedAt:i.updatedAt})),previousWish=shopItems.some(i=>i.id===next.shop.currentWishId)?next.shop.currentWishId:null;
    for(const item of shopItems){item.status="archived";item.updatedAt=new Date().toISOString();}
    if(previousWish)next.shop.currentWishId=null;
    lib.removedBooks=[...retired(next),{book:copy(book),kind,removedAt:Date.now(),index:lib.items.indexOf(book),shopLinks,previousWish}];
    lib.items=lib.items.filter(b=>b!==book);return next;
  }
  function restore(root,id){const next=snapshot(root),lib=next.bookLibrary,row=retired(next).find(x=>x.book.id===id&&!x.targetId);if(!row||active(next,id))throw Error("This entry cannot be restored.");
    lib.items.splice(Math.max(0,Math.min(lib.items.length,row.index??lib.items.length)),0,copy(row.book));
    for(const link of arr(row.shopLinks)){const item=arr(next.shop?.items).find(i=>i.id===link.id&&i.linkedId===id&&i.status==="archived"&&i.autoManaged);if(item){item.status=link.status;item.updatedAt=link.updatedAt;}}
    if(row.previousWish&&next.shop&&!next.shop.currentWishId&&arr(next.shop.items).some(i=>i.id===row.previousWish&&["available","wishlist"].includes(i.status)))next.shop.currentWishId=row.previousWish;
    lib.removedBooks=retired(next).filter(x=>x!==row);return next;}
  function commit(root,next,source,app){
    if(root!==app.getState())throw Error("Account changed. Reopen this dialog.");
    const before=snapshot(root);
    // Keep only one undo operation, separate from the affected store fingerprint.
    const previous=root.libraryMaintenanceUndo;
    const undo={source,ops:undoDiff(before,next),after:fingerprint(next)};
    for(const k of scopes)put(root,k,next[k]);
    root.libraryMaintenanceUndo=undo;
    let saved=false;try{saved=app.saveState({source,recoverOnFailure:false,suppressUiRefresh:true})!==false;}catch{}
    if(!saved){for(const k of scopes)put(root,k,before[k]);put(root,"libraryMaintenanceUndo",previous);throw Error("Save failed; all previous data was restored.");}
    // Avoid full render (Daily Plan can award bonuses during render). Refresh library via its own API.
    return true;
  }
  function undo(root,app){
    const receipt=root.libraryMaintenanceUndo;if(!receipt)throw Error("No maintenance action to undo.");
    if(receipt.after!==fingerprint(root))throw Error("Reading, journal, shop or plan data changed since this action. Undo is blocked to protect newer changes. Archived entries remain available.");
    const before=snapshot(root),next=snapshot(root);applyUndo(next,receipt.ops);
    for(const k of scopes)put(root,k,next[k]);delete root.libraryMaintenanceUndo;
    let saved=false;try{saved=app.saveState({source:"book-maintenance-undo",recoverOnFailure:false,suppressUiRefresh:true})!==false;}catch{}
    if(!saved){for(const k of scopes)put(root,k,before[k]);root.libraryMaintenanceUndo=receipt;throw Error("Undo could not be saved.");}return true;
  }
  window.LifeRPGLibraryDuplicates={match,candidates,scan,active,retired,resolve,historical,historicalBooks,mergePreview,merge,removal,restore,commit,undo,fingerprint,undoDiff,applyUndo};
})();
