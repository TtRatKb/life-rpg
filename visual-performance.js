(() => {
  "use strict";

  // UI-only thumbnail map. Full-resolution canon art remains untouched and is
  // still used by the VN/story reader and fullscreen location artwork.
  const THUMBNAILS = Object.freeze({
    'assets/story/portraits/luca_neutral.png': 'assets/ui/thumbs/characters/luca_neutral.webp',
    'assets/story/portraits/luca_soft_smile.png': 'assets/ui/thumbs/characters/luca_soft_smile.webp',
    'assets/story/portraits/luca_thinking.png': 'assets/ui/thumbs/characters/luca_thinking.webp',
    'assets/story/portraits/luca_warm.png': 'assets/ui/thumbs/characters/luca_warm.webp',
    'assets/story/portraits/luca_skeptical.png': 'assets/ui/thumbs/characters/luca_skeptical.webp',
    'assets/story/characters/kirishima-neutral.png': 'assets/ui/thumbs/characters/kirishima-neutral.webp',
    'assets/story/characters/kirishima-happy.png': 'assets/ui/thumbs/characters/kirishima-happy.webp',
    'assets/story/characters/kirishima-serious.png': 'assets/ui/thumbs/characters/kirishima-serious.webp',
    'assets/story/characters/bakugo-neutral.webp': 'assets/ui/thumbs/characters/bakugo-neutral.webp',
    'assets/story/characters/bakugo-proud.webp': 'assets/ui/thumbs/characters/bakugo-happy-soft-smirk.webp',
    'assets/story/characters/bakugo-annoyed.webp': 'assets/ui/thumbs/characters/bakugo-annoyed-mild.webp',
    'assets/story/backgrounds/home_morning.png': 'assets/ui/thumbs/backgrounds/home_morning.webp',
    'assets/story/backgrounds/station_evening.png': 'assets/ui/thumbs/backgrounds/station_evening.webp',
    'assets/story/backgrounds/city_dusk.png': 'assets/ui/thumbs/backgrounds/city_dusk.webp',
    'assets/story/backgrounds/shared_apartment_living_room.webp': 'assets/ui/thumbs/backgrounds/shared_apartment_living_room.webp',
    'assets/story/backgrounds/shared_apartment_kitchen.webp': 'assets/ui/thumbs/backgrounds/shared_apartment_kitchen.webp',
    'assets/story/backgrounds/dynariot_agency_reception.webp': 'assets/ui/thumbs/backgrounds/dynariot_agency_reception.webp',
    'assets/story/backgrounds/gym_training_space.webp': 'assets/ui/thumbs/backgrounds/gym_training_space.webp',
    'assets/story/backgrounds/koharu_cafe.webp': 'assets/ui/thumbs/backgrounds/koharu_cafe.webp',
    'assets/story/backgrounds/konbini.webp': 'assets/ui/thumbs/backgrounds/konbini.webp',
    'assets/story/backgrounds/grocery_store.webp': 'assets/ui/thumbs/backgrounds/grocery_store.webp',
    'assets/story/backgrounds/riverside_park.webp': 'assets/ui/thumbs/backgrounds/riverside_park.webp',
    'assets/story/backgrounds/school_hallway.webp': 'assets/ui/thumbs/backgrounds/school_hallway.webp',
    'assets/story/backgrounds/time/shared_apartment_dawn.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_dawn.webp',
    'assets/story/backgrounds/time/shared_apartment_day.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_day.webp',
    'assets/story/backgrounds/time/shared_apartment_sunset.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_sunset.webp',
    'assets/story/backgrounds/time/shared_apartment_night.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_night.webp',
    'assets/story/backgrounds/time/shared_apartment_kitchen_dawn.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_kitchen_dawn.webp',
    'assets/story/backgrounds/time/shared_apartment_kitchen_day.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_kitchen_day.webp',
    'assets/story/backgrounds/time/shared_apartment_kitchen_sunset.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_kitchen_sunset.webp',
    'assets/story/backgrounds/time/shared_apartment_kitchen_night.webp': 'assets/ui/thumbs/backgrounds/time/shared_apartment_kitchen_night.webp',
    'assets/story/sprites/mina_neutral.webp': 'assets/ui/thumbs/characters/mina_neutral.webp',
    'assets/story/sprites/mina_teasing.webp': 'assets/ui/thumbs/characters/mina_teasing.webp',
    'assets/story/sprites/mina_happy.webp': 'assets/ui/thumbs/characters/mina_happy.webp',
    'assets/story/sprites/mina_surprised.webp': 'assets/ui/thumbs/characters/mina_surprised.webp',
    'assets/story/sprites/mina_sassy.webp': 'assets/ui/thumbs/characters/mina_sassy.webp',
    'assets/story/sprites/mina_concerned.webp': 'assets/ui/thumbs/characters/mina_concerned.webp',
    'assets/story/sprites/mina_excited.webp': 'assets/ui/thumbs/characters/mina_excited.webp',
    'assets/story/sprites/mina_embarrassed.webp': 'assets/ui/thumbs/characters/mina_embarrassed.webp',
    'assets/story/sprites/mina_annoyed.webp': 'assets/ui/thumbs/characters/mina_annoyed.webp',
    'assets/story/sprites/mina_soft_sad.webp': 'assets/ui/thumbs/characters/mina_soft_sad.webp',
    'assets/story/sprites/izuku/izuku_neutral.webp': 'assets/ui/thumbs/characters/izuku/izuku_neutral.webp',
    'assets/story/sprites/izuku/izuku_slightSmile.webp': 'assets/ui/thumbs/characters/izuku/izuku_slightSmile.webp',
    'assets/story/sprites/izuku/izuku_happy.webp': 'assets/ui/thumbs/characters/izuku/izuku_happy.webp',
    'assets/story/sprites/izuku/izuku_laughing.webp': 'assets/ui/thumbs/characters/izuku/izuku_laughing.webp',
    'assets/story/sprites/izuku/izuku_serious.webp': 'assets/ui/thumbs/characters/izuku/izuku_serious.webp',
    'assets/story/sprites/izuku/izuku_determined.webp': 'assets/ui/thumbs/characters/izuku/izuku_determined.webp',
    'assets/story/sprites/izuku/izuku_annoyed.webp': 'assets/ui/thumbs/characters/izuku/izuku_annoyed.webp',
    'assets/story/sprites/izuku/izuku_surprised.webp': 'assets/ui/thumbs/characters/izuku/izuku_surprised.webp',
    'assets/story/sprites/izuku/izuku_embarrassed.webp': 'assets/ui/thumbs/characters/izuku/izuku_embarrassed.webp',
    'assets/story/sprites/izuku/izuku_concerned.webp': 'assets/ui/thumbs/characters/izuku/izuku_concerned.webp',
    'assets/story/sprites/izuku/izuku_nerdy.webp': 'assets/ui/thumbs/characters/izuku/izuku_nerdy.webp',
    'assets/story/sprites/izuku/izuku_soft.webp': 'assets/ui/thumbs/characters/izuku/izuku_soft.webp',
    'assets/story/sprites/izuku/izuku_tired.webp': 'assets/ui/thumbs/characters/izuku/izuku_tired.webp',
    'assets/story/sprites/izuku/izuku_confident.webp': 'assets/ui/thumbs/characters/izuku/izuku_confident.webp',
    'assets/story/sprites/izuku/izuku_casual_neutral.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_neutral.webp',
    'assets/story/sprites/izuku/izuku_casual_slightSmile.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_slightSmile.webp',
    'assets/story/sprites/izuku/izuku_casual_happy.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_happy.webp',
    'assets/story/sprites/izuku/izuku_casual_laughing.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_laughing.webp',
    'assets/story/sprites/izuku/izuku_casual_serious.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_serious.webp',
    'assets/story/sprites/izuku/izuku_casual_determined.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_determined.webp',
    'assets/story/sprites/izuku/izuku_casual_annoyed.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_annoyed.webp',
    'assets/story/sprites/izuku/izuku_casual_surprised.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_surprised.webp',
    'assets/story/sprites/izuku/izuku_casual_embarrassed.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_embarrassed.webp',
    'assets/story/sprites/izuku/izuku_casual_concerned.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_concerned.webp',
    'assets/story/sprites/izuku/izuku_casual_nerdy.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_nerdy.webp',
    'assets/story/sprites/izuku/izuku_casual_soft.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_soft.webp',
    'assets/story/sprites/izuku/izuku_casual_tired.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_tired.webp',
    'assets/story/sprites/izuku/izuku_casual_confident.webp': 'assets/ui/thumbs/characters/izuku/izuku_casual_confident.webp',
  });

  function thumbnail(src) {
    const key = String(src || "");
    return THUMBNAILS[key] || key;
  }

  // Recover failed UI thumbnails from the approved original; never generate or
  // substitute character artwork. Steam covers can use their mirrored CDN.
  const originals = new Map(Object.entries(THUMBNAILS).map(([src,thumb])=>[thumb,src]));
  const attempts = new WeakMap();
  function fallbackCandidates(raw, steamId) {
    try {
      const url = new URL(raw, document.baseURI);
      if (url.origin === location.origin) {
        const path = [...originals.keys()].find(key=>url.pathname.endsWith("/"+key));
        return path ? [originals.get(path)] : [];
      }
      const steam = /(?:^|\.)steamstatic\.com$/.test(url.hostname) && url.pathname.match(/\/steam\/apps\/(\d+)\/header\.jpg$/);
      const id = /^\d+$/.test(steamId||"") ? steamId : steam?.[1];
      if (id) return [
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/"+id+"/header.jpg",
        "https://cdn.akamai.steamstatic.com/steam/apps/"+id+"/header.jpg"
      ];
    } catch {}
    return [];
  }
  document.addEventListener("error", event => {
    const img=event.target;
    if (!img || img.tagName !== "IMG") return;
    const raw=img.getAttribute("src")||"";
    const game=img.closest(".game-card-cover-v305,.game-preview-cover-v305,.game-catalog-result-v305,.game-catalog-selected-v305") || img.classList.contains("game-preview-cover-v305");
    let tried=attempts.get(img);
    if (!tried) { tried=new Set(); attempts.set(img,tried); }
    tried.add(img.src);
    const next=fallbackCandidates(raw,img.dataset?.steamAppId).find(candidate=>!tried.has(new URL(candidate,document.baseURI).href));
    if(next){img.src=next;return;}
    if(game){
      const fallback=document.createElement("span");
      fallback.className="lr-image-unavailable"; fallback.setAttribute("role","img");
      fallback.setAttribute("aria-label","Game cover unavailable");fallback.textContent="🎮";
      img.replaceWith(fallback);
    }else if([...originals.keys(),...originals.values()].some(path=>raw.endsWith(path))){
      img.classList.add("lr-image-unavailable");
      if(!img.alt)img.alt="Portrait or artwork unavailable";
    }
  },true);

  window.LifeRPGVisuals = Object.freeze({ thumbnail, thumbnails: THUMBNAILS });
})();
