/* S4b: optional replayable outings. No canonical story, location, character,
 * relationship, daily-task, health or reward state is written. */
(() => {
  "use strict";
  if(window.LifeRPGWorldOutings)return;
  const app=window.LifeRPGApp;
  if(!app?.getState||!app?.saveState)return;
  const choice=(label,reply,keepsake)=>({label,reply,keepsake});
  const stop=(title,text,...choices)=>({title,text,choices});
  const outings=[
    {key:"bookshop-museum",realm:"Knowledge",name:"Bookshop & Museum Day",icon:"📚",tone:"reading",
      description:"A quiet afternoon of unusual books and small discoveries. Explore two different curated outings and collect your own reading of the day.",
      routes:[
        {key:"margins",name:"Notes in the Margins",intro:"The little second-hand shop has a table of books with notes slipped between their pages. Its owner is preparing a cabinet for the nearby museum: ordinary objects that somehow survived extraordinary lives.",stops:[
          stop("The mystery shelf","Two books are waiting to be catalogued. The shopkeeper invites you to examine one before it goes to the exhibition.",
            choice("A novel with pencilled stars","The stars cluster around passages about travelling alone. On the flyleaf, a train ticket supplies a date. The owner offers a pencil and a blank label.","A railway bookmark"),
            choice("A cookbook with a folded recipe","The recipe mentions a neighbour who never measured anything. Two different handwritings suggest a conversation across decades. The owner sets the loose page in a protective sleeve.","A handwritten recipe")),
          stop("The museum cabinet","At the museum, the volunteer has left room for your interpretation beside the object. What deserves the spotlight?",
            choice("The person behind the object","You write about how a stranger chose to preserve a moment. The volunteer places your card where visitors can read it alongside the object.","A personal story"),
            choice("The clues that tell its history","You arrange a date, a paper fragment and a detail of handwriting into a miniature timeline. The volunteer smiles at how a small observation changes the display.","A detective's label")),
          stop("One last shelf","On the way out, a tiny exchange shelf invites you to leave a recommendation for the next visitor.",
            choice("Leave a note about curiosity","You write: Try the book whose title makes you ask a question. Your folded note joins the other discoveries.","Curiosity"),
            choice("Leave a note about comfort","You write: Take the story that feels like a warm room. The volunteer tucks it into a little envelope.","Comfort"))
        ],end:"The objects are returned to their cases. Your own little reading of the afternoon stays on the museum's visitor card."},
        {key:"cabinet",name:"The Cabinet of Small Wonders",intro:"A pop-up bookstall outside the museum sells little field notebooks. Inside, an exhibition of everyday inventions asks visitors to design a miniature display.",stops:[
          stop("Choose an object","The curator offers two objects from the handling table, neither grand enough for a famous painting and both full of possibilities.",
            choice("A mechanical map wheel","Turning the dial reveals a changing route. You trace the connection between travel, memory and small acts of ingenuity.","A map-wheel sketch"),
            choice("A miniature paper theatre","The sliding layers create a surprisingly deep view. You notice how much a scene can suggest without showing everything.","A paper-stage sketch")),
          stop("Build your display","There is a blank space in the visitor cabinet. You may create an arrangement of three paper labels.",
            choice("Make a chronological display","You place invention, use and rediscovery in sequence. The curator adds a small arrow linking the labels.","A timeline"),
            choice("Make a thematic display","You group objects by the feelings their owners might have had. The curator adds a question for the next visitor.","A theme map")),
          stop("Choose a title","Your temporary exhibition needs a name.",
            choice("Things That Find Their Way Home","The curator prints the title on a cream label. The little exhibit feels like a collection of journeys.","Homeward"),
            choice("The Extraordinary Ordinary","The title makes another visitor look twice at the familiar objects. You leave pleased that nothing needed to be grand to matter.","Wonder"))
        ],end:"The miniature display is yours for this afternoon. Before leaving, you copy its title into the visitor ticket."}
      ]},
    {key:"japanese-festival",realm:"Japanese",name:"Japanese Festival",icon:"🏮",tone:"festival",
      description:"A public festival with food stalls, paper lanterns and friendly Japanese practice at your own pace.",
      routes:[
        {key:"lanterns",name:"Lantern Trail",intro:"The early evening fair is hung with paper lanterns. A volunteer hands you a blank route card and points out stalls where visitors can try simple Japanese.",stops:[
          stop("First greeting","At the information stall, the volunteer looks up. You can greet them or ask about the lanterns.",
            choice("こんばんは (Good evening)","「こんばんは！」 The volunteer returns the greeting and turns the route card towards you.","Evening greeting"),
            choice("これは何ですか？ (What is this?)","「提灯です。」 It's a paper lantern. The volunteer shows you how the folded paper opens.","Lantern word")),
          stop("Make a lantern","Two examples sit on the craft table. The instructor offers paper and a brush.",
            choice("Draw spring blossoms","You try a row of uneven petals. The instructor calls the motif 桜 (sakura, cherry blossoms) and helps spread the paper gently.","Sakura lantern"),
            choice("Paint a moon and stars","A small crescent sits between gold dots. The instructor says 月 (tsuki, moon) and holds the paper up to the lantern light.","Moon lantern")),
          stop("A small order","The drink stall has two familiar signs. Pick the one you want to practise.",
            choice("お茶をお願いします (Tea, please)","The vendor repeats your order, お茶, and hands you a warm cup with a cheerful nod.","Tea stall"),
            choice("水をお願いします (Water, please)","The vendor repeats 水 and passes you a cold cup. You thank them with ありがとうございます.","Water stall"))
        ],end:"The lanterns glow as the evening settles. Your route card is marked with a little paper charm, and nothing about the visit needs to be perfect."},
        {key:"market",name:"Festival Market",intro:"The daytime festival has handmade goods, a word-matching table and a small printmaking stall. The cheerful hosts invite you to linger wherever you like.",stops:[
          stop("Find a stall","A booth displays handmade bookmarks and a tray of little paper fans.",
            choice("これはいくらですか？ (How much is this?)","The vendor answers slowly: 三百円です (three hundred yen). You practise the number without making a real purchase.","Price phrase"),
            choice("見てもいいですか？ (May I look?)","「どうぞ。」 The vendor invites you to inspect the small paper patterns and explains which ones are handmade.","Polite request")),
          stop("Word pairing","A volunteer has laid out illustrated language cards. Which pair would you like to explore?",
            choice("花 — flower","You match 花 (hana) with the illustrated bloom, then notice 花 on a floral sign nearby. The volunteer gives a tiny approving nod.","Flower card"),
            choice("本 — book","You match 本 (hon) with the drawn book. The volunteer points out 本屋 (hon'ya), a bookshop, on an example map.","Book card")),
          stop("Print a keepsake","At the printmaking table you can ink a small postcard. The host offers two cheerful designs.",
            choice("A mountain scene","You lift the paper and see 山 (yama, mountain) below the blue silhouette. The print is satisfyingly imperfect.","Mountain print"),
            choice("A river scene","The print reveals 川 (kawa, river) beside several looping lines of water. The host clips it to dry.","River print"))
        ],end:"You leave the market with a little route card of the phrases and motifs you tried. There is no score to chase, just a new memory of using Japanese."}
      ]},
    {key:"creative-game-night",realm:"Hobbies",name:"Creative Game Night",icon:"🎲",tone:"gaming",
      description:"A relaxed creative gathering outside the usual home routine. Two small collaborative challenges with an original game host and fellow visitors.",
      routes:[
        {key:"paper-quest",name:"The Paper Quest",intro:"A community game café hosts a tabletop design evening. The host gives you a blank map, three paper tokens and a challenge: invent a tiny adventure visitors can solve together.",stops:[
          stop("Design the world","Two folded maps are waiting on the table. Which terrain will your group build?",
            choice("A floating island","You draw stepping-stones through the clouds. A visitor adds a windmill that can change the direction of the bridges.","Cloud map"),
            choice("A forest of glowing mushrooms","You sketch a winding path past lantern fungi. A visitor adds a beetle guide who knows a hidden route.","Forest map")),
          stop("Choose a challenge","Your miniature adventure needs a problem that can be solved cooperatively.",
            choice("A pattern lock","You set out three symbol tiles and invite players to arrange them by the clues. The host suggests a second solution that produces a different path.","Puzzle token"),
            choice("A resource exchange","You give each player different tokens: a bridge, a lantern and a key. Only sharing them opens a route. The host tests the exchange and approves.","Team token")),
          stop("Test the finale","Another table plays your prototype and offers one suggestion. How do you adapt it?",
            choice("Add an optional secret route","You tuck a small bonus path under a removable tile. The testers grin when they find it.","Hidden route"),
            choice("Make the ending more welcoming","You remove a confusing step and add a clue everyone can use. The testers reach the finish together.","Co-op finish"))
        ],end:"The host clips your map to the workshop wall with the evening's other experiments. You take a copy of the small prototype ticket."},
        {key:"colour-club",name:"Colour & Story Club",intro:"Tonight's creative club has pencils, collage scraps and a prompt deck. A host asks each table to make a three-panel visual story about a small, unexpected discovery.",stops:[
          stop("Pick a prompt","On the prompt table are two sealed envelopes. Choose which story to begin.",
            choice("A moonlit window","Your table sketches a houseplant whose leaves look like tiny constellations. Someone suggests making the night sky part of the window.","Moonlit palette"),
            choice("A mysterious parcel","You sketch a cheerful little parcel with a trail of coloured paper. Another visitor imagines that its contents are a message from a friend.","Parcel palette")),
          stop("Make the middle panel","The story needs a change of mood. Choose the visual contrast.",
            choice("Soft colours and a surprise accent","You choose muted lavender and warm cream, then introduce one bright golden detail in the middle panel. The host notices how it draws the eye.","Quiet contrast"),
            choice("Bold shapes and playful patterns","You cut out lively geometric shapes, then reserve a simple negative space for the surprise. The host calls it a clever visual pause.","Playful shapes")),
          stop("Give it an ending","The other visitors are ready for a little gallery walk.",
            choice("An ending with a quiet smile","You finish with a small moment of recognition, leaving room for the viewer to imagine what comes next.","Soft ending"),
            choice("An ending with a tiny joke","You hide a visual joke in the last panel, then watch someone discover it before the title is read.","Comic ending"))
        ],end:"The three panels join the evening's mini-gallery. Your copy of the visitor ticket contains the three creative choices you made."}
      ]}
  ].map(item=>({...item,id:"world-outing-"+item.key,cost:3}));
  const get=key=>outings.find(item=>item.key===key);
  const routeFor=(item,key)=>item?.routes.find(route=>route.key===key);
  const owned=key=>{const item=get(key);return Boolean(item&&window.LifeRPGTalentTreeGraph?.isContentUnlocked(item.realm,item.id));};
  const obj=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
  const model=()=>obj(app.getState().talentTreeExpansion?.worldOutingsV1);
  function record(key,routeKey){
    const route=routeFor(get(key),routeKey),raw=obj(model().visits?.[key]?.[routeKey]);
    if(!route)return null;
    const valid=(values,complete=false)=>Array.isArray(values)&&values.length<=(complete?route.stops.length:route.stops.length-1)&&
      (!complete||values.length===route.stops.length)&&values.every((n,i)=>Number.isInteger(n)&&Boolean(route.stops[i].choices[n]));
    const last=valid(raw.last,true)?raw.last.slice():null;
    const tickets=[...new Set([...(Array.isArray(raw.tickets)?raw.tickets.filter(key=>typeof key==="string"&&key.length===route.stops.length&&valid([...key].map(Number),true)&&/^[01]+$/.test(key)):[]),...(last?[last.join("")]:[])])];
    return {draft:valid(raw.draft)?raw.draft.slice():[],last,tickets};
  }
  let busy=false;
  const blocked=()=>{const cloud=window.LifeRPGCloudStatus?.snapshot?.();return busy||app.hasPendingLocalSave?.()||Boolean(cloud?.uid&&!cloud.ready);};
  function write(key,routeKey,next){
    if(!owned(key)||blocked())return false;
    const expansion=app.getState().talentTreeExpansion;
    if(!expansion)return false;
    const old=expansion.worldOutingsV1, data=model(), visits=obj(data.visits), byRoute=obj(visits[key]), previous=obj(byRoute[routeKey]);
    busy=true;
    try{
      expansion.worldOutingsV1={...data,schemaVersion:1,visits:{...visits,[key]:{...byRoute,[routeKey]:{...previous,...next}}}};
      if(app.saveState({source:"s4b-world-outing",recoverOnFailure:false,suppressUiRefresh:true})===false)throw Error("save failed");
    }catch{
      if(old===undefined)delete expansion.worldOutingsV1;else expansion.worldOutingsV1=old;
      return false;
    }finally{busy=false;}
    return true;
  }
  function select(key,routeKey,step,index){
    const route=routeFor(get(key),routeKey),r=record(key,routeKey);
    if(!owned(key)||!route||!r||!Number.isInteger(step)||step!==r.draft.length||!Number.isInteger(index)||!route.stops[step]?.choices[index])return false;
    const choices=[...r.draft,index],done=choices.length===route.stops.length;
    return write(key,routeKey,done?{draft:[],last:choices,tickets:[...new Set([...r.tickets,choices.join("")])]}:{draft:choices});
  }
  function back(key,routeKey,step){
    const r=record(key,routeKey);
    return Boolean(r&&r.draft.length>0&&r.draft.length===step&&write(key,routeKey,{draft:r.draft.slice(0,-1)}));
  }
  const status=key=>{const item=get(key);return item?{owned:owned(key),routes:item.routes.map(r=>({key:r.key,name:r.name,...record(key,r.key)}))}:null;};
  const E=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  // Only existing approved scene art, in matching public surroundings. No new
  // canonical location discovery or character-presence assumption.
  const sceneArt=(item)=>item.tone==="festival"&&app.getState().locations?.park?"assets/story/backgrounds/riverside_park.webp":
    item.tone==="gaming"&&app.getState().locations?.cafe?"assets/story/backgrounds/koharu_cafe.webp":"";
  function preview(key){
    const item=get(key);if(!item)return "";
    return '<div class="s4b-preview" data-tone="'+item.tone+'"><strong>'+E(item.description)+'</strong><ul>'+item.routes.map(r=>'<li>'+E(r.name)+'</li>').join("")+'</ul><small>Three decisions per visit · replay anytime</small></div>';
  }
  function card(){
    const host=document.getElementById("worldOutingsV1");if(!host)return;
    const signature=JSON.stringify(outings.map(item=>status(item.key)));
    if(host.dataset.outingSignature===signature)return;
    host.dataset.outingSignature=signature;
    host.innerHTML='<header><div><h2>Special outings</h2><p>Optional experiences to explore whenever you feel like it.</p></div></header><div class="s4b-grid">'+outings.map(item=>{
      const s=status(item.key),done=s.routes.filter(r=>r.last).length;
      return '<article class="s4b-card" data-tone="'+item.tone+'"><span class="s4b-icon" aria-hidden="true">'+item.icon+'</span><h3>'+E(item.name)+'</h3><p>'+E(item.description)+'</p><div class="s4b-card-foot"><small>'+ (s.owned?done+' / '+item.routes.length+' routes explored':item.cost+' '+item.realm+' SP · permanent')+'</small><button type="button" class="secondary-button" data-outing-world="'+item.key+'">'+(s.owned?"Explore":"View unlock")+'</button></div></article>';
    }).join("")+'</div>';
  }
  let active=null;
  function dialog(){
    let d=document.getElementById("worldOutingsDialog");if(d)return d;
    d=document.createElement("dialog");d.id="worldOutingsDialog";d.className="s4b-dialog";d.setAttribute("aria-labelledby","s4b-title");
    d.innerHTML='<button type="button" class="s4b-close" aria-label="Close outing" data-outing-action="close">×</button><div id="worldOutingsBody"></div>';
    document.body.append(d);
    d.addEventListener("close",()=>{active=null;card();});
    d.addEventListener("click",event=>{if(event.target===d)d.close();});
    return d;
  }
  function open(key){
    if(!owned(key))return false;
    const d=dialog();active={key,route:null,finished:false};render();if(!d.open)d.showModal();return true;
  }
  function render(message=""){
    const b=document.getElementById("worldOutingsBody"),item=get(active?.key);
    if(!b||!item)return;
    if(!owned(item.key)){document.getElementById("worldOutingsDialog")?.close();return;}
    const route=routeFor(item,active.route),r=route&&record(item.key,route.key),art=sceneArt(item);
    const header='<div class="s4b-hero" data-tone="'+item.tone+'">'+(art?'<img src="'+art+'" alt="" loading="lazy">':'')+'<span aria-hidden="true">'+item.icon+'</span><h2 id="s4b-title">'+E(item.name)+'</h2></div>';
    let body;
    if(!route){
      body='<p>'+E(item.description)+'</p><div class="s4b-routes">'+item.routes.map(rt=>{
        const rec=record(item.key,rt.key);
        return '<article><h3>'+E(rt.name)+'</h3><p>'+E(rt.intro)+'</p><div class="s4b-card-foot"><small>'+(rec.draft.length?'In progress · '+rec.draft.length+' / '+rt.stops.length:rec.last?'Explored':'Available')+'</small><button type="button" class="secondary-button" data-outing-route="'+rt.key+'">'+(rec.draft.length?'Resume':rec.last?'View ticket':'Begin outing')+'</button></div></article>';
      }).join("")+'</div>';
    }else if(active.finished&&r.last){
      body='<button type="button" class="ghost-button" data-outing-action="routes">‹ All routes</button><h3>'+E(route.name)+'</h3><p>'+E(route.stops[route.stops.length-1].choices[r.last.at(-1)].reply)+'</p><p>'+E(route.end)+'</p><section class="s4b-ticket" data-tone="'+item.tone+'"><span>✦ Visitor ticket</span><h3>'+E(route.name)+'</h3><ul>'+r.last.map((i,n)=>'<li>'+E(route.stops[n].choices[i].keepsake)+'</li>').join("")+'</ul></section>'+(
        r.tickets.length>1?'<details class="s4b-past"><summary>Past visitor tickets</summary>'+r.tickets.filter(key=>key!==r.last.join("")).map(key=>'<ul>'+[...key].map((i,n)=>'<li>'+E(route.stops[n].choices[Number(i)].keepsake)+'</li>').join("")+'</ul>').join("")+'</details>':"")+
        '<button type="button" class="primary-button" data-outing-action="replay">Explore another path</button>';
    }else{
      const step=r.draft.length,stop=route.stops[step],previous=step?route.stops[step-1].choices[r.draft[step-1]].reply:route.intro;
      body='<button type="button" class="ghost-button" data-outing-action="routes">‹ All routes</button><p class="s4b-route-label">'+E(route.name)+' · Stop '+(step+1)+' of '+route.stops.length+'</p><div class="s4b-progress" aria-label="Outing progress">'+route.stops.map((_,i)=>'<span class="'+(i<=step?'filled':'')+'"></span>').join("")+'</div><p class="s4b-scene">'+E(previous)+'</p><h3>'+E(stop.title)+'</h3><p>'+E(stop.text)+'</p><div class="s4b-choices">'+stop.choices.map((c,i)=>'<button type="button" class="secondary-button" data-outing-choice="'+i+'" data-step="'+step+'">'+E(c.label)+'</button>').join("")+'</div>'+(step?'<button type="button" class="ghost-button" data-outing-action="back">‹ Change previous decision</button>':'');
    }
    b.innerHTML=header+body+'<p class="s4b-status" role="status">'+E(message||"")+'</p>';
    const img=b.querySelector(".s4b-hero img");
    if(img){img.addEventListener("error",()=>img.remove(),{once:true});if(img.complete&&!img.naturalWidth)img.remove();}

  }
  document.addEventListener?.("click",event=>{
    const button=event.target.closest?.("[data-outing-world]");if(button){const item=get(button.dataset.outingWorld);if(!item)return;if(owned(item.key))open(item.key);else window.LifeRPGTalentTreeGraph?.focusContent?.(item.realm,item.id);return;}
    const d=document.getElementById("worldOutingsDialog");if(!d?.open||!d.contains(event.target)||!active)return;
    const rt=event.target.closest?.("[data-outing-route]");
    if(rt){const route=routeFor(get(active.key),rt.dataset.outingRoute);if(!route)return;const r=record(active.key,route.key);active.route=route.key;active.finished=Boolean(r.last&&!r.draft.length);render();return;}
    const pick=event.target.closest?.("[data-outing-choice]");
    if(pick){const route=routeFor(get(active.key),active.route),step=Number(pick.dataset.step),index=Number(pick.dataset.outingChoice);
      if(!route||active.finished)return;
      if(!select(active.key,route.key,step,index)){render("Could not save your decision. Your previous progress is safe.");return;}
      if(step===route.stops.length-1){active.finished=true;render();}
      else render();card();return;
    }
    const action=event.target.closest?.("[data-outing-action]")?.dataset.outingAction;
    if(action==="close"){d.close();return;}
    if(action==="routes"){active.route=null;active.finished=false;render();return;}
    if(action==="replay"&&active.finished){active.finished=false;render();return;}
    if(action==="back"&&!active.finished){const r=record(active.key,active.route);render(back(active.key,active.route,r.draft.length)?"":"Could not save. Your previous progress is safe.");}
  });
  window.addEventListener?.("life-rpg:render",card);
  window.addEventListener?.("life-rpg:view-changed",card);
  window.addEventListener?.("life-rpg:talent-content-v2-change",card);
  if(document.readyState==="loading")document.addEventListener?.("DOMContentLoaded",card,{once:true});else card();
  window.LifeRPGWorldOutings={outings,get,owned,status,record,select,back,open,preview,refresh:card};
})();
