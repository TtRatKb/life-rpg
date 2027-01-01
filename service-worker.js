const CACHE_NAME = "life-rpg-v0.31.4-qol4";
const ASSET_CACHE_NAME = "life-rpg-assets-v6";
const MAX_RUNTIME_ASSETS = 96;
const CORE = [
  "./todoist-read-core.js?v=0.31.4-todoist-id1",
  "./todoist-reward-bridge.js?v=0.31.4-todoist-effort-cloud1",
  "./todoist-integration.js?v=0.31.4-todoist-apply1",
  "./refocus-navigation.js?v=0.31.4-ny3",
  "./refocus-navigation.css?v=0.31.4-ny3",
  "./series-library.js?v=0.31.4-daily-life4",
  "./series-library.css?v=0.31.4-series8",
  "./holiday-planner.js?v=0.31.4-refocus-week1",
  "./holiday-planner.css?v=0.31.4-renewal-chapter1",
  "./knowledge-practice.js?v=0.31.4dz22",
  "./knowledge-practice.css?v=0.31.4dz22",
  "./work-event-bridge.js?v=0.31.4dz49",
  "./work-event-cloud.js?v=0.31.4dz49",
  "./health-import-core.js?v=0.31.4-healthbatch1",
  "./health-bridge-dz44.js?v=0.31.4-j5",
  "./health-bridge-dz44.css?v=0.31.4-health-echo1",
  "./",
  "./index.html",
  "./qol-dz50c.css?v=0.31.4dz50c",
  "./habit-quest-link-dz32.css?v=0.31.4dz32",
  "./play-qol-dz28.css?v=0.31.4dz28",
  "./nonogram.js?v=0.31.4-qol4",
  "./sudoku.js?v=0.31.4dz28",
  "./focus-dock.js?v=0.31.4dz50c",
  "./life-hub-v314dk.js?v=0.31.4-renewal-chapter1",
  "./creative-hub-v314dl.js?v=0.31.4-refocus-data1",
  "./creative-hub-v314dl.css?v=0.31.4dz19",
  "./ui-chrome.css?v=0.31.4-ui12",
  "./ui-chrome.js?v=0.31.4-ui12",
  "./knowledge-workshop.js?v=0.31.4-daily-life3",
  "./dashboard-v2.js?v=0.31.4-daily-life1",
  "./knowledge-workshop.css?v=0.31.4do",
  "./dashboard-v2.css?v=0.31.4dz18",
  "./life-hub-v314dk.css?v=0.31.4dl",
  "./daily-life-v314cv.css?v=0.31.4-ux4-grid",
  "./daily-plan-v2.css?v=0.31.4-refocus-daily1",
  "./japanese-practice-library.css?v=0.31.4dz4",
  "./meal-planner.css?v=0.31.4dz12",
  "./daily-life-v314cv.js?v=0.31.4dv",
  "./sound-garden-spotify.js?v=0.31.4-sgplayer2",
  "./sound-garden.js?v=0.31.4-sg-mini-flow1",
  "./sound-garden-library.js?v=0.31.4-refocus-economy1",
  "./sound-garden.css?v=0.31.4-sg-mini-flow1",
  "./data/quests.js?v=0.31.4dz50c",
  "./styles.css?v=0.31.4-nono80b",
  "./gifts.css?v=0.31.4ba",
  "./seasons.css?v=0.31.4ba",
  "./skills.css?v=0.31.4dz25",
  "./skillpoint-exchange.css?v=0.31.4-exchange1",
  "./talent-v2.css?v=0.31.4an",
  "./talent-tree-v2-graph.css?v=0.31.4-ux5-grid",
  "./talent-content-v2.css?v=0.31.4ar",
  "./logic-expansion.css?v=0.31.4ar",
  "./dreamscape.css?v=0.31.4cx",
  "./skills.js?v=0.31.4-todoist-effort-cloud1",
  "./skillpoint-exchange.js?v=0.31.4-ux5-grid",
  "./skill-feedback-dz29.css?v=0.31.4dz29",
  "./talent-v2.js?v=0.31.4-s3",
  "./world-outings.css?v=1",
  "./world-outings.js?v=1",
  "./talent-tree-v2-graph.js?v=0.31.4-ux5-grid",
  "./bullet-journal-habit-tracker.js?v=0.31.4-j2",
  "./bullet-journal-daily-tracker.js?v=0.31.4-j2",
  "./bullet-journal-atelier.js?v=0.31.4-s4a",
  "./bullet-journal-atelier.css?v=0.31.4-atelier-direct-handles1",
  "./assets/journal/paperclip-ink.svg",
  "./assets/journal/sakura-anime-branch.svg",
  "./assets/journal/sakura-anime-washi.svg",
  "./assets/journal/sakura-anime-divider.svg",
  "./assets/journal/sakura-anime-blossoms.svg",
  "./assets/journal/sakura-anime-memo.svg",
  "./japanese-atlas-dz48.js?v=0.31.4dz48",
  "./japanese-atlas-dz48.css?v=0.31.4dz48",
  "./talent-reward-studios.css?v=0.31.4cw",
  "./talent-v3-experiences.css?v=0.31.4dz35",
  "./talent-v3-experiences.js?v=0.31.4dz35",
  "./companion-moments.css?v=0.31.4da",
  "./companion-moments.js?v=0.31.4-kirishima-nine1",
  "./living-world-v3.js?v=0.31.4-kirishima-nine1",
  "./social-delivery.js?v=0.31.4-health-echo2",
  "./social-delivery.css?v=0.31.4dc",
  "./living-world-v3.css?v=0.31.4db",
  "./talent-reward-studios.js?v=0.31.4dz40",
  "./japanese-extra-reading-dz40.js?v=0.31.4dz41",
  "./japanese-extra-reading-dz40.css?v=0.31.4dz40",
  "./coloring-studio.html?v=0.31.4-refocus-data1",
  "./coloring-studio.html?embedded=1&v=0.31.4-refocus-data1",
  "./coloring-studio.css?v=0.31.4dz34",
  "./coloring-storage-v2.js?v=0.31.4-refocus-data1",
  "./coloring-studio.js?v=0.31.4-refocus-data1",
  "./assets/coloring/kirishima-hero-grin-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-sunshine-break-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-training-glow-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-red-riot-edge-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-casual-charm-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-chair-sideways-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-stretch-break-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-come-at-me-line.png?v=0.31.4dr",
  "./assets/coloring/kirishima-lean-in-line.png?v=0.31.4dr",
  "./assets/coloring/bakugo-kirishima-cozy-bond-line.png?v=0.31.4dr",
  "./assets/coloring/bakugo-kirishima-back-to-back-pros-line.png?v=0.31.4dr",
  "./assets/coloring/bakugo-kirishima-adult-rivalry-line.png?v=0.31.4dr",
  "./assets/coloring/bakugo-kirishima-dynamic-duo-line.png?v=0.31.4dr",
  "./assets/coloring/luca-tea-and-blankets-line.png?v=0.31.4dr",
  "./assets/coloring/luca-moonlit-reading-line.png?v=0.31.4dr",
  "./assets/coloring/luca-space-buns-cat-nook-line.png?v=0.31.4dr",
  "./assets/coloring/luca-cargo-lounge-line.png?v=0.31.4dr",
  "./assets/coloring/luca-witchy-bloom-line.png?v=0.31.4dr",
  "./assets/coloring/luca-guitar-session-line.png?v=0.31.4dr",
  "./assets/coloring/luca-stairwell-daydream-line.png?v=0.31.4dr",
  "./assets/coloring/luca-cozy-punk-night-line.png?v=0.31.4dr",
  "./assets/coloring/luca-bakugo-moonlit-puppy-line.png?v=0.31.4dt",
  "./assets/coloring/luca-bakugo-city-walk-line.png?v=0.31.4dt",
  "./assets/coloring/luca-bakugo-cafe-study-line.png?v=0.31.4dt",
  "./assets/coloring/luca-bakugo-music-night-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-starry-portrait-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-city-walk-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-reading-nook-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-cafe-study-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-umbrella-date-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-rooftop-picnic-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-snack-night-line.png?v=0.31.4dt",
  "./assets/coloring/luca-eijirou-library-window-seat-line.png?v=0.31.4dt",
  "./assets/coloring/luca-bakugo-kirishima-trio-cozy-night-in-line.png?v=0.31.4du",
  "./assets/coloring/luca-bakugo-kirishima-trio-midnight-city-line.png?v=0.31.4du",
  "./assets/coloring/luca-bakugo-kirishima-trio-cafe-together-line.png?v=0.31.4du",
  "./assets/coloring/luca-bakugo-kirishima-trio-music-game-night-line.png?v=0.31.4du",
  "./drawing-studio.html?v=0.31.4dl",
  "./drawing-studio.html?embedded=1&v=0.31.4dl",
  "./drawing-studio.css?v=0.31.4cp",
  "./drawing-studio.js?v=0.31.4-creative1",
  "./drawing-reference-workspace-v2.css?v=0.31.4cp",
  "./drawing-reference-packs-v3.js?v=0.31.4cp",
  "./drawing-reference-workspace-v2.js?v=0.31.4cp",
  "./assets/drawing/references/dynamic-crouch-launch.svg",
  "./assets/drawing/references/dynamic-jump-landing.svg",
  "./assets/drawing/references/dynamic-pull-reach.svg",
  "./assets/drawing/references/dynamic-running-reach.svg",
  "./assets/drawing/references/dynamic-turn-back.svg",
  "./assets/drawing/references/dynamic-twist-turn.svg",
  "./assets/drawing/references/hair-fall-forward.svg",
  "./assets/drawing/references/hair-flow-turn.svg",
  "./assets/drawing/references/hair-spin-back.svg",
  "./assets/drawing/references/hair-wind-side.svg",
  "./assets/drawing/references/hand-fist-construction.svg",
  "./assets/drawing/references/hand-foreshortened-palm.svg",
  "./assets/drawing/references/hand-mug-grip.svg",
  "./assets/drawing/references/hand-open-construction.svg",
  "./assets/drawing/references/hand-phone-grip.svg",
  "./assets/drawing/references/hand-pointing-construction.svg",
  "./assets/drawing/references/hand-sleeve-pinch.svg",
  "./assets/drawing/references/head-front-construction.svg",
  "./assets/drawing/references/head-looking-down.svg",
  "./assets/drawing/references/head-looking-up.svg",
  "./assets/drawing/references/head-profile-construction.svg",
  "./assets/drawing/references/head-turn-three-quarter.svg",
  "./assets/drawing/references/mood-cozy.svg",
  "./assets/drawing/references/mood-melancholic.svg",
  "./assets/drawing/references/mood-tense.svg",
  "./assets/drawing/references/perspective-bedroom-corner.svg",
  "./assets/drawing/references/perspective-cafe-booth.svg",
  "./assets/drawing/references/perspective-character-scale.svg",
  "./assets/drawing/references/perspective-hallway.svg",
  "./assets/drawing/references/perspective-low-angle-room.svg",
  "./assets/drawing/references/perspective-one-point-room.svg",
  "./assets/drawing/references/perspective-two-point-street.svg",
  "./assets/drawing/references/rendering-backlight-bust.svg",
  "./assets/drawing/references/rendering-limited-palette.svg",
  "./assets/drawing/references/rendering-side-light-bust.svg",
  "./assets/drawing/references/rendering-three-value-head.svg",
  "./assets/drawing/references/rendering-warm-cool-bust.svg",
  "./assets/drawing/references/story-argument-aisle.svg",
  "./assets/drawing/references/story-catch-fall.svg",
  "./assets/drawing/references/story-door-surprise.svg",
  "./assets/drawing/references/story-letter-discovery.svg",
  "./assets/drawing/references/story-moment-before.svg",
  "./assets/drawing/references/story-shared-action.svg",
  "./assets/drawing/references/story-shared-carry.svg",
  "./talent-content-v2.js?v=0.31.4cw",
  "./dreamscape-v2-scenes.js?v=0.31.4cx",
  "./dreamscape.js?v=0.31.4-kirishima-nine1",
  "./journal-rewards.js?v=0.31.4ag",
  "./weekly-review.css?v=0.31.4ag",
  "./bullet-journal-book.css?v=0.31.4-journal-ink1",
  "./journal-daily-spread-v1.css?v=0.31.4-journal-v12-illustrations1",
  "./journal-art-background-v2.css?v=0.31.4-artpaper1",
  "./journal-art-editable.css?v=0.31.4-artpaper1",
  "./journal-art-editable.js?v=0.31.4-journalpaper2",
  "./assets/journal/illustrations/jasmine-bouquet-v2.webp",
  "./assets/journal/illustrations/moon-window-v2.webp",
  "./assets/journal/illustrations/flower-teacup-v2.webp",



  "./bullet-journal-monthly.css?v=0.31.4-ny4d",
  "./bullet-journal-collections.css?v=0.31.4-ny4e",
  "./bullet-journal-habit-tracker.css?v=0.31.4-j2",
  "./bullet-journal-daily-tracker.css?v=0.31.4-atelier-preview1",
  "./weekly-review.js?v=0.31.4ag",
  "./manifest.webmanifest?v=0.30.3a",
  "./pwa.js?v=0.31.4-qol4",
  "./focus-dock.css?v=0.31.4dz16",
  "./focus-dock.js?v=0.31.4dz50c",
  "./visual-performance.js?v=0.31.4-ui12",
  "./modal-manager.js?v=0.31.4-readingmap1",
  "./training-focus.js?v=0.31.4o",
  "./pako.min.js?v=0.31.4dz30",
  "./economy.js?v=3",
  "./app.js?v=0.31.4-qol1",
  "./meal-planner.js?v=0.31.4dz12",
  "./daily-streaks.js?v=0.31.4z",
  "./stewardship.js?v=0.31.3a",
  "./habits.js?v=0.31.4-qol1",
  "./adventures.js?v=0.31.4-refocus-library1",
  "./adventure-workspace.js?v=0.31.4-refocus-library1",
  "./creative-assets.js?v=3",
  "./creative-assets.css?v=1",
  "./library-duplicates.js?v=1",
  "./library-duplicate-ui.js?v=1",
  "./library.js?v=0.31.4-ny3",
  "./journal-markdown.js?v=2",
  "./book-journal.js?v=0.31.4-qol3",
  "./book-journal.css?v=0.31.4-qol3",
  "./journal-paper-notebook.css?v=0.31.4-ny4b",
  "./journal-page-design.css?v=0.31.4-s4a",
  "./journal-three-year.css?v=4",
  "./journal-three-year.js?v=5",
  "./journal-feel-good.js?v=1",
  "./journal-feel-good.css?v=1",
  "./journal-growth-challenge.js?v=1",
  "./journal-growth-challenge.css?v=1",
  "./journal-cosmetics.js?v=1",
  "./journal-page-design.js?v=0.31.4-s4a",
  "./assets/journal/j1-heart.svg",
  "./assets/journal/j1-washi.svg",
  "./assets/journal/j1-divider.svg",
  "./assets/journal/j1-frame.svg",
  "./book-catalog.css?v=19",
  "./games.js?v=0.31.4-ui12",
  "./time.js?v=0.31.4-refocus-economy1",
  "./my-week.css?v=0.31.4-refocus-week1",
  "./my-week.js?v=0.31.4-refocus-week1",
  "./universal-timers.js?v=0.31.4-task-time2",
  "./inspirations.js?v=0.31.4-daily-life2",
  "./data/sudoku-levels.js?v=0.31.4h",
  "./sudoku.js?v=0.31.4dz28",
  "./data/nonogram-levels.js?v=0.31.4-nono80b",
  "./data/nonogram-levels-chapter2.js?v=0.31.4-nono80b",
  "./data/nonogram-levels-chapter3.js?v=0.31.4-qol4",
  "./nonogram.js?v=0.31.4-qol4",
  "./logic-expansion.js?v=0.31.4ar",
  "./data/number-sense-levels.js?v=0.31.4l",
  "./number-sense.js?v=0.31.4z",
  "./recovery-studio.js?v=0.31.4-daily-life2",
  "./memory-garden.js?v=0.31.4z",
  "./data/lexicon-lab-data.js?v=0.31.4q",
  "./data/lexicon-lab-enrichment.js?v=0.31.4y",
  "./data/lexicon-pool.js?v=0.31.4z",
  "./lexicon-lab.js?v=0.31.4am1",
  "./smart-action-router.js?v=0.31.4dz4",
  "./smart-quests.js?v=0.31.4-daily-life2",
  "./japanese-practice-library.js?v=0.31.4-refocus-economy1",
  "./daily.js?v=0.31.4-qol1",
  "./data/year-journal-questions.js?v=0.31.4ar",
  "./journal.js?v=0.31.4-j3",
  "./journal-personal-writing.js?v=0.31.4-qol1",
  "./bullet-journal-book.js?v=0.31.4-ty5",
  "./bullet-journal-monthly.js?v=0.31.4-ny4d",
  "./bullet-journal-collections.js?v=0.31.4-j5",
  "./journal-custom-collections.js?v=0.31.4-ny4e",
  "./story-engine.js?v=0.31.4-kirishima-hero1",
  "./bakugo-visual-map.js?v=0.31.4-bakugo-hero-seven1",
  "./kirishima-visual-map.js?v=0.31.4-kirishima-hero1",
  "./assets/story/characters/bakugo-angry.webp",
  "./assets/story/characters/bakugo-annoyed.webp",
  "./assets/story/characters/bakugo-flustered.webp",
  "./assets/story/characters/bakugo-neutral.webp",
  "./assets/story/characters/bakugo-proud.webp",
  "./assets/story/characters/bakugo-surprised.webp",
  "./assets/story/characters/bakugo-worried.webp",
  "./assets/story/characters/bakugo-hero-neutral.webp",
  "./assets/story/characters/bakugo-hero-annoyed.webp",
  "./assets/story/characters/bakugo-hero-angry.webp",
  "./assets/story/characters/bakugo-hero-proud.webp",
  "./assets/story/characters/bakugo-hero-flustered.webp",
  "./assets/story/characters/bakugo-hero-surprised.webp",
  "./assets/story/characters/bakugo-hero-worried.webp",
  "./story-ui.js?v=0.31.4-refocus-economy1",
  "./story-novel.js?v=0.31.4-novel1",
  "./content/NOVEL_001.dat?v=1",
  "./relationship-memory.js?v=0.31.4cy",
  "./relationship-memory.css?v=0.31.4ba",
  "./talks-v2.css?v=0.31.4cy",
  "./relationship-engine.js?v=0.31.4ba",
  "./gifts.js?v=0.31.4-s3",
  "./seasons.js?v=0.31.4ba",
  "./content/SP_004.dat?v=0.31.4-kirishima-hero1",
  "./shop.js?v=0.31.4-s3",
  "./achievements.js?v=0.31.0",
  "./activity-log.js?v=0.31.4-reading-duplicates1",
  "./kotoba-integration.js?v=0.31.4-refocus-economy1",
  "./kotoba-quick-training.js?v=0.31.4dz37",
  "./cloud-save.js?v=0.31.4-todoist-effort-cloud1",
  "./mobile-cloud-gate-dz45.js?v=0.31.4dz45",
  "./assets/app-icon-192.png",
  "./assets/app-icon-512.png",
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all([...new Set(CORE)].map(async asset => {
      try {
        await cache.add(asset);
      } catch (error) {
        console.warn("Life RPG precache skipped an unavailable asset", asset, error);
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("life-rpg-") && key !== CACHE_NAME && key !== ASSET_CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function pruneRuntimeAssets(cache) {
  try {
    const keys = await cache.keys();
    const overflow = Math.max(0, keys.length - MAX_RUNTIME_ASSETS);
    if (!overflow) return;
    await Promise.all(keys.slice(0, overflow).map(request => cache.delete(request)));
  } catch (_) {}
}

async function cacheFirstAsset(request) {
  const assetCache = await caches.open(ASSET_CACHE_NAME);
  const cached = await assetCache.match(request, { ignoreSearch: false });
  if (cached) return cached;
  const coreCache = await caches.open(CACHE_NAME);
  const precached = await coreCache.match(request);
  if (precached) return precached;

  const response = await fetch(request);
  if (response && response.ok) {
    assetCache.put(request, response.clone())
      .then(() => pruneRuntimeAssets(assetCache))
      .catch(() => {});
  }
  return response;
}

async function networkFirst(request) {
  try {
    const versionedSource = ["script", "style"].includes(request.destination) && new URL(request.url).searchParams.has("v");
    const response = await fetch(request, { cache: versionedSource ? "default" : "no-store" });
    if (response && response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await caches.match(request, { ignoreSearch: false });
    if (cached) return cached;
    if (request.mode === "navigate") {
      return (await caches.match("./index.html")) || (await caches.match("./"));
    }
    throw new Error("Offline and not cached");
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Authorization codes must never become Cache Storage keys.
  if (url.pathname.endsWith("/todoist-oauth-callback.html")) return;

  if (request.destination === "image" || url.pathname.includes("/assets/")) {
    event.respondWith(cacheFirstAsset(request));
    return;
  }

  event.respondWith(networkFirst(request));
});

// A user-initiated notification opt-in may use registration.showNotification on
// browsers that disallow new Notification() inside a PWA. This is NOT push.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const existing=await clients.matchAll({type:"window",includeUncontrolled:true});
    const page=existing.find(client => new URL(client.url).origin===self.location.origin);
    if(page) return page.focus();
    return clients.openWindow("./");
  })());
});


