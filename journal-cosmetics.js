/* S4a: original vector stationery, immutable catalog; no saved image data. */
(() => {
  "use strict";
  const C=[
    ["coquette","Health","Coquette","🎀","#fff7fa","#b46d87","#e8a9b5","#f8d9e1",["Bow","Heart","Perfume","Pearls","Envelope","Rose"],["reflection","extras","thought"],["health","checkin","habit"]],
    ["sakura","Japanese","Sakura","🌸","#fff8f4","#ad657e","#e8a3b6","#f5d6cd",["Blossom","Fan","Torii","Tea bowl","Lantern","Petals"],["writing","reflection","prompts"],["time","book","habit"]],
    ["cozy-reading","Knowledge","Cozy Reading","📚","#fbf5ed","#997357","#c59b75","#eadaca",["Open book","Bookmark","Tea cup","Glasses","Candle","Book stack"],["reflection","writing","extras"],["book","time","quest"]],
    ["dreamscape","Recovery","Dreamscape Extras","🌙","#f7f4ff","#8074aa","#b3a5db","#e0d9f3",["Moon","Star","Cloud","Constellation","Sleep mask","Crystal"],["thought","reflection","extras"],["checkin","sound","health"]],
    ["botanical","Home","Botanical Extras","🌿","#f5f8ee","#6f8a65","#9eb990","#e0e9ce",["Sprig","Fern","Flower pot","Watering can","Mushroom","Herb jar"],["extras","reflection","prompts"],["habit","creative","quest"]],
    ["cozy-gaming","Hobbies","Cozy Gaming","🎮","#f9f4fc","#9472af","#bdacd9","#e9d9f1",["Controller","Handheld","Pixel heart","Headphones","Dice","Potion"],["extras","writing","reflection"],["game","creative","sound"]]
  ];
  // Six individually drawn motifs per collection. Coordinates use a 96px artboard.
  const shapes=[
    [
      '<path d="M47 48C12 10 5 45 21 55Q32 61 47 48M49 48C84 10 91 45 75 55Q64 61 49 48M45 51L25 84 44 74 48 53 53 77 70 84 52 51"/><circle cx="48" cy="48" r="7" fill="A"/>',
      '<path d="M48 80 14 48C-2 17 34 8 48 32 62 8 98 17 82 48Z"/><path d="M22 30Q31 20 40 34" fill="none" stroke="white"/>',
      '<rect x="22" y="46" width="52" height="37" rx="13"/><path d="M38 46V30h20v16M32 30h32V19H32Z" fill="A"/><path d="M36 58h24v13H36Z" fill="B"/>',
      '<ellipse cx="48" cy="48" rx="31" ry="34" fill="none" stroke-width="2"/><g fill="B"><circle cx="48" cy="14" r="6"/><circle cx="73" cy="26" r="6"/><circle cx="79" cy="48" r="6"/><circle cx="69" cy="72" r="6"/><circle cx="48" cy="82" r="6"/><circle cx="27" cy="72" r="6"/><circle cx="17" cy="48" r="6"/><circle cx="23" cy="26" r="6"/></g>',
      '<rect x="13" y="25" width="70" height="48" rx="5"/><path d="m13 26 35 29 35-29M13 73l25-25m45 25L58 48" fill="none"/><path d="M48 62 39 53a5 5 0 0 1 9-5 5 5 0 0 1 9 5Z" fill="A"/>',
      '<path d="M47 53Q41 75 44 86M45 72Q23 70 23 57Q45 57 45 72M45 75Q67 65 71 75Q58 84 45 75" fill="B"/><path d="M48 17C76 4 89 37 65 52 49 70 17 50 19 29Q23 14 48 17Z"/><path d="M27 29q26-18 40 2-4 22-24 13-9-8 9-14" fill="none"/>'
    ],[
      '<path d="M48 40C23 5 9 30 27 48-5 54 18 80 39 59 44 94 76 82 58 57 91 70 98 35 62 44 82 9 51 3 48 40Z"/><circle cx="48" cy="49" r="8" fill="B"/><path d="m48 41 0-9m-8 14-9-4m23 13 4 9m-13-6-5 10m16-22 8-7" fill="none"/>',
      '<path d="M48 82 8 32Q48 0 88 32Z"/><path d="M48 82 22 23m26 59L37 15m11 67 11-67M48 82 74 23" fill="none"/><path d="M48 82v8" stroke-width="5"/>',
      '<path d="M12 17Q48 23 84 17L80 26H16Z" fill="A"/><path d="M18 37h60v8H18Z" fill="A"/><path d="M25 25v59h10V25m26 0v59h10V25" fill="A"/><path d="M45 25h6v20h-6Z" fill="B"/>',
      '<ellipse cx="48" cy="40" rx="35" ry="10" fill="B"/><path d="M13 40Q20 78 48 79 76 78 83 40Q48 54 13 40Z"/><ellipse cx="48" cy="40" rx="26" ry="6" fill="A"/><path d="M35 21q-8-7 0-15m20 15q8-7 0-15" fill="none"/>',
      '<path d="M39 10h18v7H39m-9 5Q9 47 30 72h36q21-25 0-50Z"/><path d="M30 22h36m-36 50h36M48 22v50M36 22q-9 25 0 50m24-50q9 25 0 50M48 72v14" fill="none"/>',
      '<path d="M20 20Q48 10 38 41Q12 48 20 20ZM58 12Q90 17 72 43Q47 31 58 12ZM25 64Q54 44 57 70Q43 93 25 64ZM72 56Q95 74 75 87Q57 71 72 56Z"/>'
    ],[
      '<path d="M48 26Q24 10 9 20v58q23-7 39 5 15-12 39-5V20Q70 10 48 26Z" fill="B"/><path d="M48 26v57M17 33q15-3 23 3m-23 9q15-3 23 3m17-12q12-6 23-3m-23 15q12-6 23-3" fill="none"/>',
      '<path d="M31 12h34v72L48 72 31 84Z"/><path d="M40 23h16m-16 9h16" fill="none"/><circle cx="48" cy="55" r="7" fill="B"/>',
      '<path d="M18 37h54v25q0 17-27 17T18 62Z"/><path d="M72 42q22-5 13 15-5 7-13 6M16 83h62M35 27q-9-9 0-17m20 17q9-9 0-17" fill="none"/>',
      '<circle cx="27" cy="50" r="20" fill="B"/><circle cx="69" cy="50" r="20" fill="B"/><path d="M47 47q1-8 2 0M7 47 2 30m87 17 5-17" fill="none" stroke-width="4"/>',
      '<rect x="30" y="38" width="36" height="45" rx="5"/><path d="M48 38V28m0 1C27 26 49 17 48 7Q69 24 48 29Z" fill="B"/><path d="M38 57h20" fill="none"/>',
      '<rect x="13" y="62" width="70" height="17" rx="3"/><rect x="20" y="42" width="61" height="17" rx="3" fill="B"/><rect x="11" y="22" width="68" height="17" rx="3"/><path d="M23 70h51M30 50h39M20 30h48" fill="none"/>'
    ],[
      '<path d="M69 12A38 38 0 1 0 83 69 36 36 0 0 1 69 12Z"/><path d="m64 27 3-8 3 8 8 3-8 3-3 8-3-8-8-3Z" fill="B"/>',
      '<path d="m48 8 10 27 29 2-23 18 8 28-24-16-24 16 8-28L9 37l29-2Z"/><path d="m48 18 0 43-16-19Z" fill="B" stroke="none"/>',
      '<path d="M19 69Q0 68 13 48 19 39 31 43 23 16 51 17 71 18 70 42 94 36 90 61 88 69 76 69Z"/><path d="M30 81h36" fill="none"/>',
      '<path d="m15 27 25 27 24-37 18 48" fill="none"/><g fill="B"><circle cx="15" cy="27" r="5"/><circle cx="40" cy="54" r="5"/><circle cx="64" cy="17" r="5"/><circle cx="82" cy="65" r="5"/></g><path d="m21 74 4-9 4 9 9 4-9 4-4 9-4-9-9-4Z"/>',
      '<path d="M9 34q39-17 78 0v17q-4 24-26 20L48 57 35 71Q13 75 9 51Z"/><path d="M12 42H3m81 0h9M23 50q8 9 16 0m18 0q8 9 16 0" fill="none"/>',
      '<path d="m48 9 24 24-24 54-24-54Z"/><path d="m48 9 10 24-10 54-10-54Zm-24 24h48" fill="B"/>'
    ],[
      '<path d="M20 82 76 15" fill="none" stroke-width="4"/><path d="M33 65Q7 64 14 40q26 3 19 25M48 49Q30 27 44 17q18 17 4 32M59 37q21-24 29-8-3 20-29 8M35 65q24-18 35-4-12 19-35 4"/>',
      '<path d="M48 86Q35 40 54 8" fill="none" stroke-width="3"/><path d="M45 72Q17 62 8 44q30 6 37 28M43 57Q19 37 20 25q20 11 23 32M45 41Q32 16 42 8q10 17 3 33M47 63q28-12 40-30-30 6-40 30M47 45q23-11 27-27-20 8-27 27"/>',
      '<path d="M19 50h58l-9 35H28Z" fill="B"/><path d="M12 49h72v8H12Z"/><path d="M48 49V16M48 36Q21 39 14 19 41 12 48 36M48 41Q72 14 83 28q-8 25-35 13"/>',
      '<path d="M32 36h41v42H32Z"/><path d="M73 40Q95 15 91 49L73 64M32 50 12 22 7 28 32 65M41 36V23h22v13" fill="none" stroke-width="5"/><path d="M8 16 3 10m13 4 1-9" fill="none"/>',
      '<path d="M40 48h16l8 35H32Z" fill="B"/><path d="M8 49Q9 11 48 11t40 38Q48 66 8 49Z"/><g fill="B"><circle cx="28" cy="32" r="5"/><circle cx="57" cy="25" r="6"/><circle cx="73" cy="42" r="4"/></g>',
      '<rect x="26" y="37" width="44" height="47" rx="10" fill="B"/><path d="M23 30h50v10H23Z"/><path d="M48 30V10M48 23Q28 21 29 8q17 0 19 15M48 25Q68 6 71 15q-6 15-23 10M35 58h26" fill="none"/>'
    ],[
      '<path d="M14 39Q19 24 37 27h22q18-3 23 12l9 23q4 22-13 19L61 65H35L18 81Q1 84 5 62Z"/><path d="M25 44v20M15 54h20" fill="none" stroke-width="5"/><circle cx="67" cy="45" r="4" fill="B"/><circle cx="77" cy="55" r="4" fill="B"/>',
      '<rect x="24" y="9" width="48" height="78" rx="9"/><rect x="30" y="17" width="36" height="32" rx="3" fill="B"/><path d="M37 59v16m-8-8h16" fill="none" stroke-width="4"/><circle cx="59" cy="66" r="5" fill="B"/>',
      '<path d="M12 24h12V12h18v12h12V12h18v12h12v28H72v12H60v12H48v12H36V76H24V64H12Z"/><path d="M24 24h12v12H24Z" fill="B"/>',
      '<path d="M15 52V42a33 33 0 0 1 66 0v10" fill="none" stroke-width="7"/><rect x="9" y="47" width="20" height="32" rx="8"/><rect x="67" y="47" width="20" height="32" rx="8"/><path d="M76 78q-9 12-28 9" fill="none"/>',
      '<path d="m48 8 38 22v36L48 88 10 66V30Z"/><path d="m10 30 38 22 38-22M48 52v36" fill="none"/><g fill="B"><circle cx="48" cy="30" r="5"/><circle cx="30" cy="56" r="5"/><circle cx="65" cy="67" r="5"/></g>',
      '<path d="M38 11h20v25Q86 48 79 74 70 91 48 89 26 91 17 74 10 48 38 36Z"/><path d="M34 10h28v12H34Z" fill="B"/><path d="M20 61q22-12 56 0 0 25-28 25T20 61Z" fill="B"/><circle cx="42" cy="67" r="4" fill="A"/>'
    ]
  ];
  const image=(body,w=96,h=96)=>"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+body+'</svg>').replace(/[()']/g,c=>'%'+c.charCodeAt(0).toString(16));
  const wrap=(shape,p)=>'<g fill="'+p.tint+'" stroke="'+p.accent+'" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">'+shape.replaceAll('fill="A"','fill="'+p.accent+'"').replaceAll('fill="B"','fill="'+p.pale+'"')+'</g>';
  const packs=C.map(([key,realm,name,icon,paper,accent,tint,pale,names,right,left],i)=>{
    const p={key,id:"journal-cosmetics-"+key,realm,name,icon,paper,accent,tint,pale,right,left,cost:2};
    const motif=wrap(shapes[i][0],p);
    p.art=image(motif);
    p.background=image('<g opacity=".11" transform="translate(9 9) scale(.38)">'+motif+'</g><g opacity=".16" fill="'+accent+'"><circle cx="72" cy="72" r="2"/><circle cx="80" cy="15" r="1.5"/></g>');
    p.assets=names.map((label,j)=>({key:"s4-"+key+"-sticker-"+(j+1),label,group:"s4",pack:key,src:image(wrap(shapes[i][j],p)),width:72}));
    const add=(id,label,body,w,h,width)=>p.assets.push({key:"s4-"+key+"-"+id,label,group:"s4",pack:key,src:image(body,w,h),width});
    add("frame","Decorative frame",'<rect x="7" y="7" width="166" height="126" rx="13" fill="none" stroke="'+accent+'" stroke-width="2"/><rect x="13" y="13" width="154" height="114" rx="9" fill="none" stroke="'+tint+'" stroke-width="2" stroke-dasharray="3 4"/><g transform="translate(0 0) scale(.33)">'+motif+'</g><g transform="translate(148 108) scale(.33)">'+motif+'</g>',180,140,165);
    add("banner-1","Ribbon banner",'<path d="M20 8H160L174 24 160 40H20L6 24Z" fill="'+pale+'" stroke="'+accent+'" stroke-width="2"/><path d="M29 12H151V36H29Z" fill="'+paper+'" stroke="'+tint+'" stroke-dasharray="3 3"/><g transform="translate(9 9) scale(.31)">'+motif+'</g><g transform="translate(141 9) scale(.31)">'+motif+'</g>',180,48,150);
    add("banner-2","Scalloped label",'<rect x="10" y="10" width="160" height="34" rx="17" fill="'+tint+'" stroke="'+accent+'" stroke-width="2"/><rect x="34" y="15" width="112" height="24" rx="12" fill="'+paper+'"/><g transform="translate(9 12) scale(.30)">'+motif+'</g><g transform="translate(142 12) scale(.30)">'+motif+'</g>',180,54,150);
    return p;
  });
  const pack=key=>packs.find(p=>p.key===key);
  const owns=key=>{const p=pack(key);return Boolean(p&&window.LifeRPGTalentTreeGraph?.isContentUnlocked(p.realm,p.id));};
  const owned=()=>packs.filter(p=>owns(p.key));
  const asset=key=>{for(const p of packs){const a=p.assets.find(a=>a.key===key);if(a&&owns(p.key))return a;}return null;};
  const preview=key=>{const p=pack(key);if(!p)return "";return '<div class="s4-pack-preview" style="--s4-paper:'+p.paper+';--s4-accent:'+p.accent+';background-image:url('+p.background+')"><div class="s4-pack-art">'+p.assets.map(a=>'<img alt="'+a.label+'" src="'+a.src+'" loading="lazy">').join("")+'</div><small>Theme · patterned paper · 6 stickers · frame · 2 banners · layout</small></div>';};
  window.LifeRPGJournalCosmetics={packs,pack,owns,owned,asset,preview};
})();
