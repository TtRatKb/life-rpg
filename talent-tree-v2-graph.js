(() => {
  "use strict";

  if (window.__lifeRpgTalentTreeGraphV314ce) return;
  window.__lifeRpgTalentTreeGraphV314ce = true;

  const app = window.LifeRPGApp;
  const skills = window.LifeRPGSkills;
  const v2 = window.LifeRPGTalentV2;
  if (!app?.getState || !app?.saveState || !skills?.getRealmPoints || !v2?.purchase) {
    console.error("Talent Tree Paths could not initialize because Talent Trees V2 is unavailable.");
    return;
  }

  const VERSION = "0.31.4-s4b";
  const SCHEMA = 7;
  const REALMS = ["Work", "Knowledge", "Japanese", "Health", "Recovery", "Home", "Hobbies"];

  const META = {
    Work: {
      icon: "💼",
      special: { id: "deep-work", icon: "🎯", title: "Deep Work Bonus", max: 3 },
      subtitle: "Try a real Work tool with your first point, then deepen the Realm at your own pace.",
      dream: { title: "After Hours", copy: "after-work quiet, tiredness, and being taken care of when the day is finally over" },
      content: [
        content("work-debrief", "🧾", "Work Deep Brief", 1,
          "Starter unlock · spend 1 Work point and use it immediately. A deeper Work reflection for closing the loop after a demanding day, with voice dictation or typing.",
          {}),
        linkedContent("school-moments", "✎", "School Moments · Choice Stories", 1,
          "Ten interactive teaching-life situations. Pick a response, explore its trade-offs and keep a personal reflection; the story itself is the reward.",
          { content: "work-debrief" }, "Open School Moments", () => window.LifeRPGTalentV3?.open?.("school-moments")),
        planned("lesson-spark", "💡", "Lesson Spark Deck · Redesign",
          "Parked for now. Your existing Pinterest/books/resources already cover inspiration, so this needs a more genuinely rewarding concept before it can cost points.",
          { content: "work-debrief" }),
        linkedContent("work-moments", "✧", "After the Bell · Companion Moments", 1,
          "Three story-linked home moments with Katsuki and Eijiro about teacher-life boundaries and being seen as more than work. The scene is the reward; never purchases affection or Main Story progress.",
          { content: "school-moments", story: "SC_011" }, "Open After the Bell", () => window.LifeRPGCompanionMoments?.open?.("Work"))
      ]
    },
    Knowledge: {
      icon: "🧠",
      special: { id: "puzzle-spark", icon: "🧩", title: "Puzzle Spark", max: 3 },
      subtitle: "Your first point can unlock a real logic game; later points add new puzzle types and stronger passives.",
      dream: { title: "Quiet Minds", copy: "books, puzzles, teaching each other, and the intimacy of shared concentration" },
      content: [
        linkedContent("slitherlink", "◫", "Slitherlink", 1,
          "Starter unlock · a real Daily + Practice Slitherlink puzzle inside Training Grounds.",
          {}, "Open Slitherlink", () => window.LifeRPGLogicExpansion?.open?.("slitherlink")),
        linkedContent("nurikabe", "▦", "Nurikabe", 1,
          "Add a second real logic game: Daily + Practice Nurikabe.",
          { content: "slitherlink" }, "Open Nurikabe", () => window.LifeRPGLogicExpansion?.open?.("nurikabe")),
        linkedContent("kakuro", "＋", "Kakuro", 1,
          "Add a third real logic game: Daily + Practice Kakuro.",
          { content: "nurikabe" }, "Open Kakuro", () => window.LifeRPGLogicExpansion?.open?.("kakuro")),
        linkedContent("takuzu", "01", "Takuzu · Binary Logic", 1,
          "A fourth real puzzle game: eight unique 6×6 grids, a daily challenge, saved progress and optional practice. All grids have unique solutions.",
          { content: "kakuro" }, "Open Takuzu", () => window.LifeRPGTalentV3?.open?.("takuzu")),
        linkedContent("journal-reading-media-collection", "📚", "Journal Collection · Reading & Media", 1,
          "Permanent Knowledge unlock: pin four favourites on each illustrated Books, Series and Games shelf, plus save a private keepsake note. The full bookshelf design is visible in the free live preview; buying enables personal curation and writing, not a hidden new visual style. Existing media libraries remain free.",
          {}, "Open Reading & Media Collection", () => window.LifeRPGBulletJournalCollections?.openPreview?.()),
        linkedContent("knowledge-moments", "◇", "Puzzle Table · Companion Moments", 1,
          "Three optional VN moments around puzzles, shared curiosity and different ways of thinking. The scene is the reward; never purchases affection or Main Story progress.",
          { content: "takuzu", story: "SC_011" }, "Open Puzzle Table", () => window.LifeRPGCompanionMoments?.open?.("Knowledge"))
      ]
    },
    Japanese: {
      icon: "🌸",
      special: { id: "immersion-echo", icon: "🎧", title: "Immersion Echo", max: 3 },
      subtitle: "A growing Japanese Study Atlas: five independent paths for real Kanji, Grammar, Reading, Listening and Production practice. Every rank opens three new challenges.",
      dream: { title: "Between Words", copy: "language, repeated phrases, and things that become easier to say softly" },
      content: [
        rankedContent("dynariot-japanese", "🌸", "DynaRiot Japanese Extras", 3,
          "Rank I: 8 character cards. Rank II: 16. Rank III: 24 written Japanese cards with comprehension and archive. Non-canon and spoiler-safe.",
          {}, "Open DynaRiot Extras", () => window.LifeRPGTalentRewardStudios?.open?.("dynariot-japanese")),
        { ...rankedContent("japanese-atlas-kanji", "漢", "Kanji Memory Garden", 3,
          "Independent Kanji path · I/II/III: 3/6/9 meaning + reading recall cards with a mnemonic cue. Your actual new Kanji lessons and SRS still live in Kotoba Quest.",
          {}, "Open Kanji Garden", () => window.LifeRPGJapaneseAtlasDZ48?.open?.("kanji")), group:"kanji" },
        { ...rankedContent("japanese-atlas-grammar", "文", "Grammar Pattern Lab", 3,
          "Independent Grammar path · I/II/III: 3/6/9 fill-the-gap questions with explanations, progressing from N4-ish to N3-ish examples.",
          {}, "Open Grammar Lab", () => window.LifeRPGJapaneseAtlasDZ48?.open?.("grammar")), group:"grammar" },
        { ...rankedContent("japanese-atlas-reading", "読", "Reading Café", 3,
          "Independent Reading path · I/II/III: 3/6/9 short Japanese texts with real comprehension choices, from easy everyday notes to contextual passages.",
          {}, "Open Reading Café", () => window.LifeRPGJapaneseAtlasDZ48?.open?.("reading")), group:"reading" },
        { ...rankedContent("japanese-atlas-listening", "耳", "Listening Window · Japanese TTS", 3,
          "Independent Listening path · I/II/III: 3/6/9 short audio comprehension prompts. Uses your device's Japanese speech voice; requires audio playback for its Listening rewards.",
          {}, "Open Listening Window", () => window.LifeRPGJapaneseAtlasDZ48?.open?.("listening")), group:"listening" },
        { ...rankedContent("japanese-atlas-speaking", "話", "Conversation Studio", 3,
          "Independent Production path · I/II/III: 3/6/9 real-life situations. Make your own Japanese response aloud or in writing, then compare to a model answer; no fake auto-grading.",
          {}, "Open Conversation Studio", () => window.LifeRPGJapaneseAtlasDZ48?.open?.("speaking")), group:"speaking" },
        { ...planned("shadowing-sprint", "🎙️", "Recorded Shadowing · Future",
          "A real recorded-audio shadowing feature with replayable clips, transcripts and actual echoing belongs in Kotoba Quest. A silent timer cannot be bought as content.",
          { content: "japanese-atlas-listening", contentRank: 1 }), group:"future" },
        { ...linkedContent("japanese-moments", "あ", "Everyday Japanese · Companion Moments", 1,
          "Three character-driven household conversations about speaking naturally and asking for help. No empty timer, no locked Main Story progress.",
          { content: "dynariot-japanese", story: "SC_011" }, "Open Everyday Japanese", () => window.LifeRPGCompanionMoments?.open?.("Japanese")), group:"story" }
      ]
    },
    Health: {
      icon: "🌿",
      special: { id: "reflection-bloom", icon: "🌙", title: "Reflection Bloom", max: 3 },
      subtitle: "Your first point can open a real reflection tool; deeper investment improves the surrounding Realm effects.",
      dream: { title: "Close Enough to Notice", copy: "care, warmth, touch, and noticing the body without turning it into a task" },
      content: [
        nativeContent("year-question", "📅", "365 Question Journal", 1,
          "Starter unlock · one different reflection question for every date of the year, recurring annually, with spoken or typed answers.",
          {}, "Open Journal", () => app.showView?.("journal")),
        linkedContent("journal-weekly-habit-tracker", "▦", "Bullet Journal · Weekly Habit Tracker", 1,
          "A real seven-day tracker on its own weekly notebook spread. Existing purchases remain valid. Reads original Habits and linked Quests without duplicate logs or rewards. See the live example in your Journal before buying.",
          {}, "Open Weekly Pages", () => window.LifeRPGBulletJournalBook?.openWeekly?.()),
        linkedContent("journal-daily-mini-habit-tracker", "✧", "Bullet Journal · Daily Mini Habit Tracker", 1,
          "A compact, moveable daily notebook insert for the selected date. It reads existing Habits and linked Quest check-ins without extra rewards. See the real-layout example on Daily Pages before buying. Independent of the Weekly Tracker.",
          {}, "Open Daily Pages", () => window.LifeRPGBulletJournalBook?.open?.()),
        linkedContent("future-letter", "✉", "Future Me · Sealed Letters", 1,
          "Write a sealed letter for yourself to open after 7, 30 or 90 days. Save it in the normal cloud-save state and revisit it when the date arrives; no forced daily task.",
          { content: "year-question" }, "Open Future Me", () => window.LifeRPGTalentV3?.open?.("future-letter")),
        linkedContent("health-moments", "✿", "A Gentler Pace · Companion Moments", 1,
          "Three small moments about movement, choice and pacing without forced fitness or guilt. The scene is the reward; never purchases affection or Main Story progress.",
          { content: "future-letter", story: "SC_011" }, "Open A Gentler Pace", () => window.LifeRPGCompanionMoments?.open?.("Health"))
      ]
    },
    Recovery: {
      icon: "🛋️",
      special: { id: "rested-charge", icon: "☾", title: "Rested Charge", max: 3 },
      subtitle: "Open a regulation activity with your first point, then add more Recovery tools or deepen the passive path.",
      dream: { title: "Soft Landing", copy: "couches, blankets, sleepiness, stillness, and being allowed to lean on someone" },
      content: [
        nativeContent("grounding-54321", "✋", "5–4–3–2–1 Grounding", 1,
          "Starter unlock · the guided 7-minute sensory grounding session already built into Recovery Studio.",
          {}, "Open Recovery Studio", () => window.LifeRPGRecoveryStudio?.open?.()),
        content("recovery-toolkit", "✦", "Recovery Toolkit", 1,
          "Second content step · a rotating set of short regulation prompts with a real Recovery timer and its own completion reward.",
          { content: "grounding-54321" }),
        linkedContent("recovery-moments", "☾", "Quiet Company · Companion Moments", 1,
          "Three quiet VN moments that offer company, space and rest, not another body-scan timer. The scene is the reward; never purchases affection or Main Story progress.",
          { content: "recovery-toolkit", story: "SC_011" }, "Open Quiet Company", () => window.LifeRPGCompanionMoments?.open?.("Recovery"))
      ]
    },
    Home: {
      icon: "🏠",
      special: { id: "quick-win", icon: "✨", title: "Quick Win", max: 3 },
      subtitle: "Spend the first point on a playful decision tool; later investment expands it instead of making you wait to try it.",
      dream: { title: "Domestic Gravity", copy: "shared-apartment mornings, kitchens, laundry, ordinary routines, and dangerous familiarity" },
      content: [
        rankedContent("home-oracle", "🔮", "Home Oracle", 2,
          "Rank I: create and use one weighted decision wheel. Rank II: remove the wheel limit and keep as many saved wheels as you actually use.",
          {}, "Open Home Oracle", () => window.LifeRPGTalentRewardStudios?.open?.("home-oracle")),
        linkedContent("cozy-kitchen", "🍳", "Cozy Kitchen · Pantry Deck", 1,
          "Sixteen practical meal ideas with actual ingredients and steps. Filter by what you have and time available; save favorites and tried dishes, without inventing a Quest.",
          { content: "home-oracle", contentRank: 1 }, "Open Cozy Kitchen", () => window.LifeRPGTalentV3?.open?.("cozy-kitchen")),
        linkedContent("home-moments", "⌂", "Apartment Hours · Companion Moments", 1,
          "Three shared-apartment side moments with ordinary household choices and room to belong. The scene is the reward; never purchases affection or Main Story progress.",
          { content: "cozy-kitchen", story: "SC_011" }, "Open Apartment Hours", () => window.LifeRPGCompanionMoments?.open?.("Home"))
      ]
    },
    Hobbies: {
      icon: "🎨",
      special: { id: "joy-spark", icon: "♡", title: "Joy Spark", max: 3 },
      subtitle: "Unlock the creative studios once, then choose individual collectible coloring cards for your gallery. Drawing challenges remain included with the studio.",
      dream: { title: "Play After Dark", copy: "games, music, playful competition, and moments that feel suspiciously like dates" },
      content: [
        rankedContent("coloring-studio", "🖍️", "Coloring Studio", 1,
          "Unlocks the Coloring Studio, its original Bakugo · Level 1 card and Drawing Studio. Additional collectible cards can be purchased individually below for 1 Hobbies point each.",
          {}, "Open Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring") || window.LifeRPGTalentRewardStudios?.open?.("coloring-studio")),
        linkedContent("color-card-bakugo-hero-classic", "🃏", "Bakugo · Hero Classic", 1,
          "Collectible coloring card · Hero costume · a confident stance. View the locked preview in Coloring Studio; buy this card permanently with 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-battle-heat", "🃏", "Bakugo · Battle Heat", 1,
          "Collectible coloring card · Adult hero · intense post-battle close-up. View the locked preview in Coloring Studio; buy this card permanently with 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-alley-strut", "🃏", "Bakugo · Alley Strut", 1,
          "Collectible coloring card · Off duty · an ordinary city walk. View the locked preview in Coloring Studio; buy this card permanently with 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-rooftop-break", "🃏", "Bakugo · Rooftop Break", 1,
          "Collectible coloring card · Rooftop downtime · a quiet pause. View the locked preview in Coloring Studio; buy this card permanently with 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-chair-taunt", "🃏", "Bakugo · Chair Taunt", 1,
          "Collectible coloring card · Off duty · a cocky seated pose. View the locked preview in Coloring Studio; buy this card permanently with 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-post-training", "🃏", "Bakugo · Post-Training", 1,
          "Collectible coloring card · After training · jacket in motion. View the locked preview in Coloring Studio; buy this card permanently with 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-hero-grin", "🃏", "Kirishima · Hero Grin", 1,
          "Collectible coloring card · Adult pro hero · confident, sharp-toothed grin. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-sunshine-break", "🃏", "Kirishima · Sunshine Break", 1,
          "Collectible coloring card · A relaxed off-duty smile. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-training-glow", "🃏", "Kirishima · Training Glow", 1,
          "Collectible coloring card · Sweaty post-workout break. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-red-riot-edge", "🃏", "Kirishima · Red Riot Edge", 1,
          "Collectible coloring card · A closer look at the adult hero guard. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-casual-charm", "🃏", "Kirishima · Casual Charm", 1,
          "Collectible coloring card · Off-duty hoodie and that familiar grin. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-chair-sideways", "🃏", "Kirishima · Chair Sideways", 1,
          "Collectible coloring card · A laid-back chair pose. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-stretch-break", "🃏", "Kirishima · Stretch Break", 1,
          "Collectible coloring card · Post-training stretch, all smiles. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-come-at-me", "🃏", "Kirishima · Come At Me", 1,
          "Collectible coloring card · Pro-hero challenge · reaching out. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-kirishima-lean-in", "🃏", "Kirishima · Lean In", 1,
          "Collectible coloring card · A gentle grin from across the table. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-kirishima-cozy-bond", "🃏", "Bakugo & Kirishima · Cozy Bond", 1,
          "Collectible coloring card · Adult duo · affectionate casual pose with Bakugo's scars and a relaxed, warm Kirishima. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-kirishima-back-to-back-pros", "🃏", "Bakugo & Kirishima · Back-to-Back Pros", 1,
          "Collectible coloring card · Adult pro-hero duo · back-to-back resolve. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-kirishima-adult-rivalry", "🃏", "Bakugo & Kirishima · Adult Rivalry", 1,
          "Collectible coloring card · Adult duo tension with a more mature rivalry vibe. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-bakugo-kirishima-dynamic-duo", "🃏", "Bakugo & Kirishima · Dynamic Duo", 1,
          "Collectible coloring card · Action-forward duo composition with adult styling. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-tea-and-blankets", "🃏", "Luca · Tea & Blankets", 1,
          "Collectible coloring card · Cozy witchy bedroom mood with tea, blankets and layered jewelry. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-moonlit-reading", "🃏", "Luca · Moonlit Reading", 1,
          "Collectible coloring card · Soft fairycore reading nook energy with cardigan, wide pants and moonlit décor. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-space-buns-cat-nook", "🃏", "Luca · Space Buns Cat Nook", 1,
          "Collectible coloring card · Space buns, sketchbooks and a sleepy cat in a cozy bedroom. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-cargo-lounge", "🃏", "Luca · Cargo Lounge", 1,
          "Collectible coloring card · Loose cargo pants with a fitted top and chunky boots. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-witchy-bloom", "🃏", "Luca · Witchy Bloom", 1,
          "Collectible coloring card · Witchy-core lounge pose with floral and celestial details. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-guitar-session", "🃏", "Luca · Guitar Session", 1,
          "Collectible coloring card · Music session with guitar, oversized cardigan and cargo styling. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-stairwell-daydream", "🃏", "Luca · Stairwell Daydream", 1,
          "Collectible coloring card · Moody stairwell pose with hoodie, cargos and chunky boots. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-cozy-punk-night", "🃏", "Luca · Cozy Punk Night", 1,
          "Collectible coloring card · Flirty cozy-punk bedroom pose with layered cardigan styling. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-moonlit-puppy", "🃏", "Luca & Katsuki · Moonlit Puppy", 1,
          "Collectible coloring card · Cozy moonlit apartment, a sleepy puppy and a quiet moment on the couch. Visible as locked preview; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-city-walk", "🃏", "Luca & Katsuki · City Walk", 1,
          "Collectible coloring card · Arm in arm through the city, in coordinating casual streetwear. Visible as locked preview; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-cafe-study", "🃏", "Luca & Katsuki · Café Study Date", 1,
          "Collectible coloring card · A warm café, books, shared notes and a rather obvious mutual crush. Visible as locked preview; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-music-night", "🃏", "Luca & Katsuki · Music Night", 1,
          "Collectible coloring card · Cozy music-room scene: Luca with her headphones, Katsuki with drumsticks, and their puppy nearby. Visible as locked preview; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-starry-portrait", "🃏", "Luca & Eijirou · Starry Portrait", 1,
          "Collectible coloring card · Cozy celestial portrait with matching simplified coloring-card linework. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-city-walk", "🃏", "Luca & Eijirou · City Walk", 1,
          "Collectible coloring card · Night walk together with a softer romantic vibe. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-reading-nook", "🃏", "Luca & Eijirou · Reading Nook", 1,
          "Collectible coloring card · Cozy reading nook scene with simplified line art and gentle body language. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-cafe-study", "🃏", "Luca & Eijirou · Café Study Date", 1,
          "Collectible coloring card · Casual café/study vibe with Luca and Eijirou together. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-umbrella-date", "🃏", "Luca & Eijirou · Umbrella Date", 1,
          "Collectible coloring card · Rainy street umbrella moment with a distinct Eijirou expression. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-rooftop-picnic", "🃏", "Luca & Eijirou · Rooftop Picnic", 1,
          "Collectible coloring card · Laughing rooftop picnic pose with a brighter, more playful expression. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-snack-night", "🃏", "Luca & Eijirou · Snack Night", 1,
          "Collectible coloring card · Cozy snack-night pose with different face/expression energy for Eijirou. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-eijirou-library-window-seat", "🃏", "Luca & Eijirou · Library Window Seat", 1,
          "Collectible coloring card · Quiet library window-seat scene with a calmer, softer expression. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-kirishima-trio-cozy-night-in", "🃏", "Luca, Katsuki & Eijirou · Cozy Night In", 1,
          "Collectible coloring card · A quiet couch moment with Luca between Katsuki and Eijirou, and their sleeping puppy. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-kirishima-trio-midnight-city", "🃏", "Luca, Katsuki & Eijirou · Midnight City", 1,
          "Collectible coloring card · Laughing together on an evening city walk. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-kirishima-trio-cafe-together", "🃏", "Luca, Katsuki & Eijirou · Café Together", 1,
          "Collectible coloring card · An unhurried café study date with shared notes. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("color-card-luca-bakugo-kirishima-trio-music-game-night", "🃏", "Luca, Katsuki & Eijirou · Music & Game Night", 1,
          "Collectible coloring card · Gaming, laughter and Katsuki with the drumsticks. Preview in Coloring Studio; permanently unlock for 1 Hobbies point.",
          { content: "coloring-studio" }, "View in Coloring Studio", () => window.LifeRPGCreativeHub?.enter?.("coloring")),
        linkedContent("palette-atelier", "◈", "Palette Atelier", 1,
          "An interactive color-matching game with three rounds, visible feedback, eight curated palettes, and daily or practice play. The coloring collection below is a separate optional content branch.",
          { content: "coloring-studio" }, "Open Palette Atelier", () => window.LifeRPGTalentV3?.open?.("palette-atelier")),
        planned("moodboard-mixer", "▣", "Moodboard Mixer · Later",
          "A future focused board tool for outfits, makeup, DIY and Adventure inspiration. Visible as a possible Hobbies expansion, but it cannot cost points until the tool actually exists.",
          { content: "palette-atelier" }),
        linkedContent("hobbies-moments", "♫", "Off-Duty Club · Companion Moments", 1,
          "Three VN scenes about games and fandom: two conversations plus a shared game-night extra. The scene is the reward; never purchases affection or Main Story progress.",
          { content: "palette-atelier", story: "SC_011" }, "Open Off-Duty Club", () => window.LifeRPGCompanionMoments?.open?.("Hobbies"))
      ]
    }
  };

  const cosmetics=window.LifeRPGJournalCosmetics;
  for(const pack of cosmetics?.packs||[]){
    META[pack.realm].content.push({...linkedContent(pack.id,pack.icon,pack.name+" · Journal Collection",pack.cost,
      "A permanent mix-and-match paper theme, six stickers, a frame, two banners, patterned background and one layout. No extra rewards or daily requirements.",
      {},"Open Journal designs",()=>window.LifeRPGJournalDesign?.openCollection?.(pack.key)),cosmetic:pack.key});
  }

  const outings=window.LifeRPGWorldOutings;
  for(const item of outings?.outings||[]){
    META[item.realm].content.push({...linkedContent(item.id,item.icon,item.name,item.cost,
      "A permanent optional outing with two interactive routes. Resume, revisit and keep your visitor tickets. No currency, affinity or Main Story reward.",
      {},"Explore outing",()=>outings.open(item.key)),outing:item.key});
  }

  let renderTimer = null;
  let masteryBuying = false;
  const MASTERY_COST = 2;
  const MASTERY_TITLES = {Work:"Craft Mastery",Knowledge:"Insight Mastery",Japanese:"Language Mastery",Health:"Care Mastery",Recovery:"Rest Mastery",Home:"Hearth Mastery",Hobbies:"Joy Mastery"};
  const economy = window.LifeRPGEconomy;
  const masteryRank = realm => economy?.masteryRank(app.getState(),realm) || 0;
  const masteryRate = rank => economy?.masteryRate(rank) || 0;
  const masteryPercent = rank => (masteryRate(rank)*100).toFixed(2).replace(/\.?0+$/,"") + "%";
  const isCollection = item => !item.planned && (item.id.startsWith("color-card-") || item.id==="journal-reading-media-collection" || (item.rankable&&item.maxRank>1));
  function masterySaveBlocked(){
    const cloud=window.LifeRPGCloudStatus?.snapshot?.();
    return masteryBuying||app.hasPendingLocalSave?.()||Boolean(cloud?.uid&&!cloud.ready);
  }
  function purchaseMastery(realm, expectedRank){
    if(!economy||!META[realm]||masterySaveBlocked())return false;
    const rank=masteryRank(realm);
    // The rank shown on the clicked button is the transaction identity.
    // A replay, stale button or repeated click cannot buy another rank.
    if(!Number.isSafeInteger(expectedRank)||expectedRank!==rank+1)return false;
    if(!(Number(skills.getRealmPoints(realm).available)>=MASTERY_COST))return false;
    masteryBuying=true;
    const model=state(),previous=model.masteryRanksV1;
    try{
      model.masteryRanksV1={...(previous||{}),[realm]:expectedRank};
      if(app.saveState({source:"mastery-"+realm.toLowerCase()+"-"+expectedRank,suppressUiRefresh:true,recoverOnFailure:false})===false){
        if(previous===undefined)delete model.masteryRanksV1;else model.masteryRanksV1=previous;
        return false;
      }
      emitChange(realm,"mastery");
      app.showToast?.("✦ "+MASTERY_TITLES[realm]+" "+expectedRank+" · +"+masteryPercent(expectedRank)+" base Coins");
      scheduleRender(20);
      return true;
    }finally{masteryBuying=false;}
  }
  function masteryNode(realm,points){
    const rank=masteryRank(realm),next=rank+1;
    const blocked=masterySaveBlocked()||!economy;
    const earned=(app.getState().rewardLedger?.events||[]).reduce((sum,e)=>sum+(!e.duplicate&&e.realm===realm?Math.max(0,Number(e.metadata?.masteryCoinsV1)||0):0),0);
    return `<section class="talent-v3-node talent-v3-content-node ${rank?"is-owned":"is-ready"}" aria-label="${escAttr(MASTERY_TITLES[realm])}">
      <div class="talent-v3-node-top"><span class="talent-v3-node-icon">✦</span><div><small>MASTERY · PERMANENT · REPEATABLE</small><h3>${esc(MASTERY_TITLES[realm])} · Rank ${rank}</h3></div></div>
      <p>Extra Coins on eligible new ${esc(realm)} activities, after normal diminishing rewards. No extra XP or Talent Points. Each rank gives a smaller improvement; no final rank.</p>
      <p><strong>+${masteryPercent(rank)} now → +${masteryPercent(next)} next</strong> · For 1,000 base Coins: +${Math.floor(1000*masteryRate(rank)+1e-9)} → +${Math.floor(1000*masteryRate(next)+1e-9)} Coins.</p>
      <div class="talent-v3-node-foot"><em>${earned} bonus Coins in retained activity history · ${MASTERY_COST} ${esc(realm)} points per rank</em>
      <button type="button" class="primary-button" data-talent-v3-mastery="${escAttr(realm)}|${next}" ${blocked||Number(points.available||0)<MASTERY_COST?"disabled":""}>${blocked?"Wait for save sync":Number(points.available||0)<MASTERY_COST?"Need 2 points":"Unlock Rank "+next+" · 2 points"}</button></div>
    </section>`;
  }

  init();

  function content(id, icon, title, cost, copy, requires = {}) {
    return { id, icon, title, cost, copy, requires, native: false, planned: false };
  }

  function nativeContent(id, icon, title, cost, copy, requires = {}, openLabel = "Open", open = null) {
    return { id, icon, title, cost, copy, requires, native: true, planned: false, openLabel, open };
  }

  function linkedContent(id, icon, title, cost, copy, requires = {}, openLabel = "Open", open = null) {
    return { id, icon, title, cost, copy, requires, native: false, planned: false, linked: true, openLabel, open };
  }

  function rankedContent(id, icon, title, maxRank, copy, requires = {}, openLabel = "Open", open = null) {
    return { id, icon, title, cost: 1, copy, requires, native: false, planned: false, linked: true, rankable: true, maxRank: Math.max(1, Number(maxRank || 1)), openLabel, open };
  }

  function planned(id, icon, title, copy, requires = {}) {
    return { id, icon, title, cost: 0, copy, requires, native: false, planned: true };
  }

  function init() {
    ensureState();
    bind();
    scheduleRender(0);
    window.addEventListener("life-rpg:render", () => scheduleRender(90));
    window.addEventListener("life-rpg:state-saved", () => scheduleRender(90));
    window.addEventListener("life-rpg:talent-v2-change", () => scheduleRender(70));
    window.addEventListener("life-rpg:talent-content-v2-change", () => scheduleRender(30));
    document.addEventListener("life-rpg:cloud-status", () => scheduleRender(60));
  }

  function ensureState() {
    const root = app.getState();
    if (!root.talentTreeExpansion || typeof root.talentTreeExpansion !== "object" || Array.isArray(root.talentTreeExpansion)) {
      root.talentTreeExpansion = { schemaVersion: SCHEMA, version: VERSION, unlocks: {}, dreamThreads: {} };
    }
    const state = root.talentTreeExpansion;
    state.schemaVersion = SCHEMA;
    state.version = VERSION;
    state.unlocks ||= {};
    state.dreamThreads ||= {};
    state.migrations ||= {};
    for (const realm of REALMS) {
      if (!state.unlocks[realm] || typeof state.unlocks[realm] !== "object") state.unlocks[realm] = {};
      state.dreamThreads[realm] = Math.max(0, Math.min(2, Math.floor(Number(state.dreamThreads[realm] || 0))));
    }

    let migratedNow = false;
    if (!state.migrations.skillContentCleanupAR) {
      let refundedPoints = 0;
      const transfer = (realm, fromId, toId) => {
        const owned = state.unlocks[realm] || {};
        if (!owned[fromId]) return;
        if (!owned[toId]) owned[toId] = owned[fromId];
        delete owned[fromId];
      };
      const refund = (realm, id, cost = 2) => {
        const owned = state.unlocks[realm] || {};
        if (!owned[id]) return;
        delete owned[id];
        refundedPoints += Number(cost || 0);
      };

      transfer("Work", "lesson-spark", "work-focus-challenges");
      transfer("Knowledge", "decision-lens", "slitherlink");
      transfer("Japanese", "sentence-forge", "shadowing-sprint");

      refund("Health", "body-signals");
      refund("Home", "one-surface-reset");
      refund("Home", "home-reset-deck");
      refund("Hobbies", "creative-prompt-deck");
      refund("Hobbies", "idea-garden");
      refund("Hobbies", "creative-dice");

      state.migrations.skillContentCleanupAR = { at: Date.now(), refundedPoints };
      migratedNow = true;
    }
    if (!state.migrations.starterContentRanksAT) {
      for (const [realm, id] of [["Japanese", "dynariot-japanese"], ["Home", "home-oracle"], ["Hobbies", "coloring-studio"]]) {
        const raw = state.unlocks?.[realm]?.[id];
        if (raw) {
          // V0.31.4as charged 2 points for the complete feature. Rank II is the
          // complete current feature in AT, so old owners keep exactly what they had.
          state.unlocks[realm][id] = 2;
        }
      }
      state.migrations.starterContentRanksAT = { at: Date.now() };
      migratedNow = true;
    }
    if (!state.migrations.cwRetiredContentRefund) {
      const retired = {};
      for (const [realm,id] of [["Work","work-focus-challenges"],["Japanese","shadowing-sprint"]]) {
        if (state.unlocks[realm]?.[id]) {
          retired[realm] = {...(retired[realm]||{}),[id]:state.unlocks[realm][id]};
          delete state.unlocks[realm][id];
        }
      }
      // External content spending is derived dynamically: removing only these
      // purchases restores their points without changing the canonical ledger.
      state.migrations.cwRetiredContentRefund = {at:Date.now(),retired};
      migratedNow = true;
    }
    if (!state.migrations.coloringStudioSingleRankBZ) {
      const raw = Math.max(0, Math.floor(Number(state.unlocks?.Hobbies?.["coloring-studio"] || 0)));
      if (raw > 1) state.unlocks.Hobbies["coloring-studio"] = 1;
      state.migrations.coloringStudioSingleRankBZ = { at: Date.now(), previousRank: raw, refundedPoints: raw > 1 ? raw - 1 : 0 };
      migratedNow = true;
    }
    // 2026-10-18: the user rejected every cosmetic Mystery Collection.
    // Existing point totals derive from active Content definitions, not an extra
    // spent-points ledger: removing their definitions refunds the original
    // purchases exactly once, without manufacturing bonus points. Archive the
    // original receipt IDs/ranks for diagnostics and idempotent migrations.
    if (!state.migrations.retiredMysteryCollections20261018) {
      const retired = {};
      for (const realm of REALMS) {
        const id = realm === "Hobbies" ? "mystery-collection" : "realm-mystery-collection";
        const owned = state.unlocks[realm];
        if (Object.prototype.hasOwnProperty.call(owned, id)) {
          retired[realm] = { [id]: owned[id] };
          delete owned[id];
        }
      }
      state.migrations.retiredMysteryCollections20261018 = {
        at: Date.now(),
        retired,
        refundsViaDerivedSpending: true
      };
      migratedNow = true;
    }
    if (migratedNow) app.saveState({ source: "talent-tree-content-migrations-bz", suppressUiRefresh: true });
    return state;
  }

  function state() { return ensureState(); }

  function customContentDefs(realm) {
    return (META[realm]?.content || []).filter(item => !item.native && !item.planned);
  }

  function getContentRank(realm, itemOrId) {
    const id = typeof itemOrId === "string" ? itemOrId : itemOrId?.id;
    const item = typeof itemOrId === "string" ? (META[realm]?.content || []).find(entry => entry.id === id) : itemOrId;
    if (!id || !item) return 0;
    if (item.native) return v2.isContentUnlocked?.(realm, id) ? 1 : 0;
    const raw = state().unlocks?.[realm]?.[id];
    if (item.rankable) return Math.max(0, Math.min(Number(item.maxRank || 1), Math.floor(Number(raw || 0))));
    return raw ? 1 : 0;
  }

  function extraSpent(realm) {
    const contentSpent = customContentDefs(realm).reduce((sum, item) => {
      const rank = getContentRank(realm, item);
      return sum + (item.rankable ? rank * Number(item.cost || 1) : rank ? Number(item.cost || 0) : 0);
    }, 0);
    const dreamSpent = getDreamThreadRank(realm) * 2;
    const root=app.getState(),model=root.talentTreeExpansion?.rewardSkillsV1||{};
    const local=["fortune","ascension","ascension-mastery","story-mastery"].reduce((sum,key)=>sum+(economy?.localSpent(root,realm,key)||0),0);
    const global=["wishkeeper","serendipity"].reduce((sum,key)=>sum+(Array.isArray(model.global?.[key])?model.global[key].slice(0,3).reduce((n,payer,i)=>n+(payer===realm?economy.rankCost(key,i+1):0),0):0),0);
    const synergies=SYNERGIES.reduce((sum,def)=>sum+(economy?.ownedSynergy(root,def.id)?def.needs.filter(row=>row[0]===realm).reduce((n,row)=>n+row[3],0):0),0);
    return contentSpent + dreamSpent + masteryRank(realm) * MASTERY_COST + local + global + synergies;
  }


  function getDreamThreadRank(realm) {
    return Math.max(0, Math.min(2, Math.floor(Number(state().dreamThreads?.[realm] || 0))));
  }

  function totalDreamThreads() {
    return REALMS.reduce((sum, realm) => sum + getDreamThreadRank(realm), 0);
  }

  function dreamCadenceDays() {
    const total = totalDreamThreads();
    return total ? Math.max(1, 15 - total) : null;
  }

  function firstRealContent(realm) {
    return (META[realm]?.content || []).find(item => !item.planned) || null;
  }

  function secondRealContent(realm) {
    const real = (META[realm]?.content || []).filter(item => !item.planned);
    return real[1] || real[0] || null;
  }

  function dreamPrereqStatus(realm, targetRank) {
    const current = getDreamThreadRank(realm);
    const meta = META[realm];
    if (!meta) return { ok: false, label: "Realm unavailable" };

    if (targetRank <= 1) {
      const special = Number(v2.getRank(realm, meta.special.id) || 0);
      if (special < 2) return { ok: false, label: `${meta.special.title} II` };
      const first = firstRealContent(realm);
      if (first && !isOwned(realm, first)) return { ok: false, label: first.title };
      return { ok: true, label: "" };
    }

    if (current < 1) return { ok: false, label: "Dream Thread I" };
    const special = Number(v2.getRank(realm, meta.special.id) || 0);
    if (special < 3) return { ok: false, label: `${meta.special.title} III` };
    const first = firstRealContent(realm);
    if (first && !isOwned(realm, first)) return { ok: false, label: first.title };
    return { ok: true, label: "" };
  }

  function purchaseDreamThread(realm) {
    if (!META[realm]) return false;
    const current = getDreamThreadRank(realm);
    if (current >= 2) return false;
    const target = current + 1;
    const prereq = dreamPrereqStatus(realm, target);
    if (!prereq.ok) {
      app.showToast?.(`Requires ${prereq.label} first.`);
      return false;
    }

    const cost = 2;
    const points = skills.getRealmPoints(realm);
    if (Number(points.available || 0) < cost) {
      app.showToast?.(`You need ${cost} ${realm} points for Dream Thread ${roman(target)}.`);
      return false;
    }

    state().dreamThreads[realm] = target;
    app.saveState({ source: `dream-thread-${realm.toLowerCase()}-${target}`, suppressUiRefresh: true });
    try {
      window.dispatchEvent(new CustomEvent("life-rpg:dream-thread-change", {
        detail: { realm, rank: target, total: totalDreamThreads(), cadenceDays: dreamCadenceDays() }
      }));
    } catch {}
    app.showToast?.(`🌙 ${realm} Dream Thread ${roman(target)} unlocked · Dreamscape cadence: every ${dreamCadenceDays()} day${dreamCadenceDays() === 1 ? "" : "s"}.`);
    scheduleRender(20);
    return true;
  }

  function wrapRealmPointAccounting() {
    // V0.31.4ap: realmPointInfo in skills.js now owns external-spend accounting.
    // Keeping this no-op avoids double-subtracting Content/Dream costs.
    return true;
  }

  function isOwned(realm, itemOrId) {
    return getContentRank(realm, itemOrId) > 0;
  }

  function prereqStatus(realm, item) {
    const req = item?.requires || {};
    if (Number(req.special || 0) > 0 && Number(v2.getRank(realm, META[realm].special.id) || 0) < Number(req.special)) {
      return { ok: false, label: `${META[realm].special.title} ${roman(req.special)}` };
    }
    if (req.content) {
      const parent = (META[realm].content || []).find(entry => entry.id === req.content);
      const neededRank = Math.max(1, Number(req.contentRank || 1));
      if (!parent || getContentRank(realm, parent) < neededRank) {
        return { ok: false, label: `${parent?.title || "previous content unlock"}${neededRank > 1 ? ` ${roman(neededRank)}` : ""}` };
      }
    }
    if (req.story) {
      const state = app.getState();
      const completed = Array.isArray(state.story?.completedSceneIds) ? state.story.completedSceneIds : [];
      const legacyCompleted = Array.isArray(state.story?.legacyV1?.completedSceneIds) ? state.story.legacyV1.completedSceneIds : [];
      const sharedApartmentReady = Boolean(state.flags?.DYNARIOT_MOVE_IN_COMPLETE);
      if (!sharedApartmentReady && !completed.includes(req.story) && !legacyCompleted.includes(req.story)) {
        return { ok: false, label: "Continue Main Story to the shared-apartment chapter" };
      }
    }
    return { ok: true, label: "" };
  }

  function purchaseContent(realm, id) {
    const item = (META[realm]?.content || []).find(entry => entry.id === id);
    if (!item || item.planned) return false;
    const currentRank = getContentRank(realm, item);
    const maxRank = item.rankable ? Number(item.maxRank || 1) : 1;
    if (currentRank >= maxRank) return false;

    const prereq = prereqStatus(realm, item);
    if (!prereq.ok) {
      app.showToast?.(`Requires ${prereq.label} first.`);
      return false;
    }

    if (item.native) {
      const result = v2.purchase(realm, id);
      scheduleRender(50);
      return result;
    }

    const points = skills.getRealmPoints(realm);
    const cost = Math.max(1, Number(item.cost || 1));
    if (Number(points.available || 0) < cost) {
      app.showToast?.(`You need ${cost} ${realm} point${cost === 1 ? "" : "s"} for ${item.title}.`);
      return false;
    }

    const nextRank = currentRank + 1;
    if(item.cosmetic||item.outing){
      if(masterySaveBlocked())return false;
      const unlocks=state().unlocks[realm],previous=unlocks[item.id];
      masteryBuying=true;
      try{
        unlocks[item.id]=Date.now();
        if(app.saveState({source:item.cosmetic?"s4-cosmetic-"+item.cosmetic:"s4-outing-"+item.outing,suppressUiRefresh:true,recoverOnFailure:false})===false)throw Error("save failed");
      }catch{
        if(previous===undefined)delete unlocks[item.id];else unlocks[item.id]=previous;
        return false;
      }finally{masteryBuying=false;}
      emitChange(realm,item.id);
      app.showToast?.("✦ "+item.title+" unlocked permanently.");
      scheduleRender(20);
      return true;
    }
    state().unlocks[realm][item.id] = item.rankable ? nextRank : Date.now();
    app.saveState({ source: `talent-content-unlock-${realm.toLowerCase()}`, suppressUiRefresh: true });
    emitChange(realm, item.id);
    app.showToast?.(`🔓 ${item.title}${item.rankable ? ` ${roman(nextRank)}/${maxRank}` : ""} unlocked · ${cost} ${realm} point${cost === 1 ? "" : "s"}.`);
    scheduleRender(20);
    return true;
  }

  function previewContent(realm,id) {
    if(realm==="Knowledge"&&id==="journal-reading-media-collection"){
      return Boolean(window.LifeRPGBulletJournalCollections?.openPreview?.());
    }
    if(realm!=="Health")return false;
    const tracker=id==="journal-weekly-habit-tracker"
      ? window.LifeRPGBulletJournalHabitTracker
      : id==="journal-daily-mini-habit-tracker"
        ? window.LifeRPGBulletJournalDailyTracker : null;
    if(!tracker)return false;
    // Only the live UI mode is opened. No purchaseContent, talent-tree
    // state mutations, ledger entries, or new entitlement are created.
    return Boolean(tracker.openPreview?.());
  }

  function openContent(realm, id) {
    const item = (META[realm]?.content || []).find(entry => entry.id === id);
    if (!item || !isOwned(realm, item)) return false;
    if (item.native || item.linked) {
      item.open?.();
      return true;
    }
    return Boolean(window.LifeRPGTalentContentV2?.open?.(id));
  }

  function emitChange(realm, id) {
    try {
      window.dispatchEvent(new CustomEvent("life-rpg:talent-content-v2-change", { detail: { realm, id } }));
    } catch {}
  }

  function scheduleRender(delay = 60) {
    window.clearTimeout(renderTimer);
    renderTimer = window.setTimeout(renderAll, delay);
  }

  function renderAll() {
    const pointMap=Object.fromEntries(REALMS.map(realm=>[realm,skills.getRealmPoints(realm)]));
    for (const realm of REALMS) renderRealm(realm,pointMap);
    skills.refreshTalentHub?.();
    window.LifeRPGTalentContentV2?.refresh?.();
  }

  // S2: themes are presentation metadata, not extra prerequisites or
  // purchases. Every published node retains its existing cost and ID.
  const PATHS = {
    Work: [
      ["Professional Fortune", "Deep Work, Resonance, Momentum and Craft Mastery", ["resonance","momentum","deep-work","mastery"]],
      ["After Hours", "Work reflections, teaching stories and companion moments", ["work-debrief","school-moments","work-moments","lesson-spark","dream-1","dream-2"]],
      ["Wishmaker", "Reward Cache, Fortune and Wishkeeper discounts", ["reward-cache"]]
    ],
    Knowledge: [
      ["Curious Mind", "Logic games and puzzle bonuses", ["resonance","momentum","puzzle-spark","slitherlink","nurikabe","kakuro","takuzu"]],
      ["Discovery", "Reward Cache, companion moments and dreams", ["reward-cache","knowledge-moments","dream-1","dream-2"]],
      ["Scholar's Studio", "Reading and media collection; Insight Mastery", ["journal-reading-media-collection","mastery"]]
    ],
    Japanese: [
      ["Language Mastery", "Kanji, grammar, character cards and Language Mastery", ["resonance","momentum","dynariot-japanese","japanese-atlas-kanji","japanese-atlas-grammar","mastery"]],
      ["Journey to Japan", "Reading, listening and speaking practice; no travel purchase", ["immersion-echo","japanese-atlas-reading","japanese-atlas-listening","japanese-atlas-speaking","shadowing-sprint"]],
      ["Sakura Studio", "Reward Cache, companion conversations and dreams", ["reward-cache","japanese-moments","dream-1","dream-2"]]
    ],
    Health: [
      ["Little Rituals", "Daily and weekly Habit Tracker inserts", ["journal-daily-mini-habit-tracker","journal-weekly-habit-tracker"]],
      ["Personal Growth", "Reflection Bloom, questions, letters and Care Mastery", ["resonance","momentum","reflection-bloom","year-question","future-letter","mastery"]],
      ["Bloom", "Reward Cache, supportive companion moments and dreams", ["reward-cache","health-moments","dream-1","dream-2"]]
    ],
    Recovery: [
      ["Inner Sanctuary", "Grounding and regulation tools", ["grounding-54321","recovery-toolkit"]],
      ["Rest & Restore", "Rested Charge, core passives and Rest Mastery", ["resonance","momentum","rested-charge","mastery"]],
      ["Soft Landing", "Reward Cache, quiet company and dreams", ["reward-cache","recovery-moments","dream-1","dream-2"]]
    ],
    Home: [
      ["Cozy Homemaker", "Home Oracle and Pantry Deck", ["home-oracle","cozy-kitchen"]],
      ["Domestic Adventure", "Shared apartment moments and dreams", ["home-moments","dream-1","dream-2"]],
      ["Hearthkeeper", "Quick Win, Reward Cache, core passives and Hearth Mastery", ["resonance","momentum","quick-win","reward-cache","mastery"]]
    ],
    Hobbies: [
      ["Joyful Fortune", "Joy Spark, Reward Cache, core passives and Joy Mastery", ["resonance","momentum","joy-spark","reward-cache","mastery"]],
      ["Shared Adventures", "Game-night companion moments and dreams", ["hobbies-moments","dream-1","dream-2"]],
      ["Creative Playground", "Coloring Studio, every collectible card and Palette Atelier", ["coloring-studio","palette-atelier","moodboard-mixer"]]
    ]
  };
  const pathIndex = (realm,id) => {
    if(id.startsWith("world-outing-"))return {Knowledge:1,Japanese:2,Hobbies:1}[realm]??0;
    if(id.startsWith("journal-cosmetics-"))return {Knowledge:2,Japanese:2,Health:2,Recovery:0,Home:0,Hobbies:2}[realm]??0;
    if(realm==="Hobbies"&&id.startsWith("color-card-"))return 2;
    if(["fortune","wishkeeper","serendipity"].includes(id))return PATHS[realm].findIndex(p=>p[2].includes("reward-cache"));
    if(id==="ascension")return PATHS[realm].findIndex(p=>p[2].includes(META[realm].special.id));
    if(["ascension-mastery","story-mastery"].includes(id))return PATHS[realm].findIndex(p=>p[2].includes("mastery"));
    return PATHS[realm]?.findIndex(p=>p[2].includes(id))??-1;
  };

  // S2 approved requirements and costs; S3 activates the approved effects.
  // Gates use permanent ownership, never a daily combo or resettable rank.
  const SYNERGIES = [
    {id:"cultural-explorer",icon:"🌸",title:"Cultural Explorer",effect:"+8% base Coins for eligible Knowledge and Japanese learning.",
      needs:[["Knowledge","journal-reading-media-collection",1,1],["Japanese","japanese-atlas-reading",1,1]]},
    {id:"work-hard-play-cozy",icon:"🎮",title:"Work Hard, Play Cozy",effect:"+8% base Coins for eligible Hobbies activities.",
      needs:[["Work","work-debrief",1,1],["Hobbies","coloring-studio",1,1]]},
    {id:"creative-bloom",icon:"🌷",title:"Creative Bloom",effect:"+10% base Coins for eligible Health journaling and Hobbies creative activities.",
      needs:[["Health","journal-daily-mini-habit-tracker",1,2],["Hobbies","palette-atelier",1,2]]},
    {id:"applied-wisdom",icon:"💡",title:"Applied Wisdom",effect:"+10% base Realm XP for eligible Work and Knowledge activities.",
      needs:[["Knowledge","nurikabe",1,2],["Work","school-moments",1,2]]},
    {id:"immersion",icon:"🎧",title:"Immersion",effect:"+10% base Coins for eligible Japanese-language media and games.",
      needs:[["Japanese","japanese-atlas-listening",1,2],["Hobbies","mastery",1,2]]},
    {id:"a-life-well-lived",icon:"🌈",title:"A Life Well Lived",effect:"+5% base Coins for eligible activities across all seven Realms.",
      needs:REALMS.map(realm=>[realm,"mastery",1,1])}
  ];
  function synergyStatus(id, pointMap) {
    const def=SYNERGIES.find(item=>item.id===id);
    if(!def)return null;
    const rows=def.needs.map(([realm,node,needed,cost])=>{
      const owned=node==="mastery"?masteryRank(realm):getContentRank(realm,node);
      const available=Number((pointMap?.[realm]||skills.getRealmPoints(realm)).available||0);
      return {realm,node,title:node==="mastery"?MASTERY_TITLES[realm]:contentTitle(realm,node),needed,owned,cost,available,
        requirementMet:owned>=needed,pointsMet:available>=cost};
    });
    const owned=Boolean(economy?.ownedSynergy(app.getState(),id));
    const revealed=owned||rows.some(row=>row.requirementMet);
    const requirementsMet=rows.every(row=>row.requirementMet);
    const affordable=rows.every(row=>row.pointsMet);
    return {id:def.id,icon:def.icon,title:def.title,effect:def.effect,rows,totalCost:rows.reduce((sum,row)=>sum+row.cost,0),
      revealed,requirementsMet,affordable,owned,eligible:requirementsMet&&affordable&&!owned,purchasable:requirementsMet&&affordable&&!owned&&!masterySaveBlocked()&&Boolean(economy)};
  }
  function synergyDetail(status) {
    const {revealed,rows}=status;
    const title=revealed?status.title:"Hidden synergy";
    return `<section class="talent-v3-node s2-synergy-detail">
      <div class="talent-v3-node-top"><span class="talent-v3-node-icon">${revealed?status.icon:"✧"}</span><div><small>SYNERGY · PERMANENT</small><h3>${esc(title)}</h3></div></div>
      <p>${revealed?esc(status.effect):"Reveal this future synergy by permanently unlocking one of its listed prerequisites."}</p>
      <ul class="s2-synergy-requirements">${rows.map(row=>`<li><strong>${META[row.realm].icon} ${esc(row.realm)}</strong><span>${row.requirementMet?"✓":"○"} ${esc(row.title)} · Rank ${row.owned}/${row.needed}</span><span>${status.owned?`✓ ${row.cost} SP paid`:`${row.pointsMet?"✓":"○"} ${row.cost} SP · ${row.available} available`}</span></li>`).join("")}</ul>
      <p><strong>${status.totalCost} SP total · ${status.owned?"Unlocked":status.eligible?"Requirements and points met":!status.requirementsMet?"Prerequisites missing":"More points needed"}</strong></p>
      <p>Only eligible new activities. Specialized Coin synergies use the strongest match; A Life Well Lived adds its own bonus.</p>
      ${status.owned?'':`<button type="button" class="primary-button" data-s3-synergy="${escAttr(status.id)}" ${status.purchasable?"":"disabled"}>${status.purchasable?"Unlock synergy · "+status.totalCost+" SP":masterySaveBlocked()?"Wait for save sync":"Requirements or points missing"}</button>`}
    </section>`;
  }
  const REWARD_SKILLS = [
    {id:"fortune",icon:"🪙",title:"Fortune",max:3,copy:"Extra Coins for eligible new activities in this Realm.",effect:r=>`+${r*5}% base Coins`},
    {id:"ascension",icon:"⚡",title:"Ascension",max:3,copy:"Extra Character and Realm XP; Skill XP and old activity receipts stay unchanged.",effect:r=>`+${r*5}% Character & Realm XP`},
    {id:"wishkeeper",icon:"🛍️",title:"Wishkeeper",max:3,global:true,copy:"Global Coin boost and in-game Wish discount. Real-world prices never change. Pay each rank from any one Realm.",effect:r=>`+${[0,3,6,10][r]}% Coins · −${r*5}% Wish cost`},
    {id:"serendipity",icon:"🎁",title:"Serendipity",max:3,global:true,copy:"Global progress from eligible base Coins: 60% Coin drops (40–100), 25% raw Story Energy (0.5–1), 15% real Gift Shelf gifts when unlocked (otherwise Coins). No daily reset or paid rolls.",effect:r=>r?`One surprise per ${[0,800,650,500][r]} base Coins`:"Not active"},
    {id:"ascension-mastery",icon:"⚡",title:"Ascension Mastery",max:null,copy:"Repeatable Realm XP bonus with diminishing improvements; no direct Talent Points.",effect:r=>`+${(economy.ascensionRate(r)*100).toFixed(2)}% Realm XP`},
    {id:"story-mastery",icon:"🔥",title:"Story Mastery",max:null,copy:"Repeatable raw Story Energy bonus before normal diminishing returns.",effect:r=>`+${(economy.storyRate(r)*100).toFixed(2)}% raw Story Energy`}
  ];
  const rewardRank=(realm,def)=>def.global?economy.globalRank(app.getState(),def.id):economy.localRank(app.getState(),realm,def.id);
  function mutateRewardSkills(source,mutation){
    if(!economy||masterySaveBlocked())return false;
    const tree=state(),before=tree.rewardSkillsV1;
    const model=JSON.parse(JSON.stringify(before||{}));
    if(!mutation(model))return false;
    masteryBuying=true;tree.rewardSkillsV1=model;
    try{
      if(app.saveState({source,suppressUiRefresh:true,recoverOnFailure:false})===false)throw Error("save failed");
    }catch{
      if(before===undefined)delete tree.rewardSkillsV1;else tree.rewardSkillsV1=before;
      return false;
    }finally{masteryBuying=false;}
    emitChange(null,source);scheduleRender(20);
    try{window.dispatchEvent(new CustomEvent("life-rpg:shop-changed"));}catch{}
    return true;
  }
  function purchaseRewardSkill(realm,id,expectedRank){
    const def=REWARD_SKILLS.find(d=>d.id===id);
    if(!def||!META[realm]||!economy||masterySaveBlocked())return false;
    const rank=rewardRank(realm,def),cost=economy.rankCost(id,expectedRank);
    if(!Number.isSafeInteger(expectedRank)||expectedRank!==rank+1||(def.max!==null&&expectedRank>def.max)||!cost||skills.getRealmPoints(realm).available<cost)return false;
    const saved=mutateRewardSkills("s3-rank-"+id+"-"+expectedRank,model=>{
      if(def.global){
        model.global||={};
        model.global[id]=[...(model.global[id]||[]),realm];
        if(id==="serendipity"&&!model.serendipitySeed)model.serendipitySeed=Date.now().toString(36)+Math.random().toString(36);
      }else{
        model.realms||={};model.realms[realm]={...(model.realms[realm]||{}),[id]:expectedRank};
      }
      return true;
    });
    if(saved)app.showToast?.(`✦ ${def.title} ${expectedRank} unlocked`);
    return saved;
  }
  function purchaseSynergy(id){
    const status=synergyStatus(id);
    if(!status?.purchasable)return false;
    const saved=mutateRewardSkills("s3-synergy-"+id,model=>{
      model.synergies||={};if(model.synergies[id]===true)return false;
      model.synergies[id]=true;return true;
    });
    if(saved)app.showToast?.(`✦ ${status.title} unlocked`);
    return saved;
  }
  function rewardSkillDetail(realm,def,points){
    const rank=rewardRank(realm,def),next=rank+1,done=def.max!==null&&rank>=def.max,cost=economy.rankCost(def.id,next);
    const blocked=masterySaveBlocked(),refundable=["fortune","ascension"].includes(def.id);
    const progress=def.id==="serendipity"?economy.dropProgress(app.getState()):null;
    return `<section class="talent-v3-node"><div class="talent-v3-node-top"><span class="talent-v3-node-icon">${def.icon}</span><div><small>${def.global?"GLOBAL":esc(realm.toUpperCase())} · ${refundable?"REFUNDABLE PASSIVE":"PERMANENT"}${def.max===null?" · REPEATABLE":""}</small><h3>${esc(def.title)} · Rank ${rank}${def.max===null?"":"/"+def.max}</h3></div></div>
      <p>${esc(def.copy)}</p><p><strong>${esc(def.effect(rank))}${done?"":" → "+esc(def.effect(next))}</strong></p>
      ${progress?`<p>Surprises found: ${progress.claimed} · ${Math.min(100,Math.max(0,Math.floor((1-progress.remaining/progress.threshold)*100)))}% to next surprise</p><p>Undo removes progress, but claimed surprises cannot be earned twice.</p>`:""}
      ${done?'<span class="talent-v3-owned">✓ Maxed</span>':`<button type="button" class="primary-button" data-s3-rank="${escAttr(realm)}|${def.id}|${next}" ${blocked||points.available<cost?"disabled":""}>${blocked?"Wait for save sync":points.available<cost?"Need "+cost+" "+realm+" points":"Unlock Rank "+next+" · "+cost+" "+realm+" SP"}</button>`}
    </section>`;
  }

  const pathFocus = new Map();
  function stageFor(node) {
    if(node.synergy||node.id.startsWith("world-outing-")||node.id.startsWith("dream-")||node.id.endsWith("-moments"))return "Milestone";
    if(node.id==="mastery"||node.id.endsWith("-mastery"))return "Mastery";
    return node.parents.length?"Specialization":"Foundation";
  }
  function pathName(realm,node) {
    return node.synergy?"Synergies":PATHS[realm]?.[node.path]?.[0]||"Foundation";
  }

  // The graph is a read-only projection of the existing catalog and ledger.
  // Stable purchase IDs and all persisted allocations remain unchanged.
  const selectedNodes = new Map();

  function graphNodes(realm, points = skills.getRealmPoints(realm), pointMap) {
    const meta = META[realm], nodes = [];
    const add = node => {
      node.parents ||= [];
      node.status = node.statusOverride || (node.planned ? "planned" : node.max !== null && node.rank >= node.max ? "bought" :
        !node.ready ? "locked" : points.available >= node.cost ? "available" : "short");
      node.path = node.synergy ? "synergy" : pathIndex(realm,node.id);
      node.stage = stageFor(node);
      nodes.push(node);
    };
    const core = (id, icon, title, max, parent, prereq, ready, permanent = false) => {
      const rank = v2.getRank(realm,id);
      const cfg = {icon,title,rank,max,permanent,requires:ready,prereq,branch:permanent?"REWARDS":"PASSIVE",copy:
        `Current: ${v2.getRankEffect(realm,id,rank)}${rank<max?` Next: ${v2.getRankEffect(realm,id,rank+1)}`:""}`};
      add({id,icon,title,rank,max,cost:1,ready,summary:cfg.copy,parents:parent?[parent]:[],requirements:prereq||"Available immediately",detail:()=>rankNode(realm,id,cfg)});
    };
    core("reward-cache","🎁","Reward Cache",5,null,null,true,true);
    core("resonance","✨","Resonance",5,null,null,true);
    core("momentum","⚡","Momentum",3,"resonance","Resonance I",v2.getRank(realm,"resonance")>=1);
    core(meta.special.id,meta.special.icon,meta.special.title,meta.special.max,"momentum","Momentum I",v2.getRank(realm,"momentum")>=1);
    add({id:"mastery",icon:"✦",title:MASTERY_TITLES[realm],rank:masteryRank(realm),max:null,cost:MASTERY_COST,ready:!masterySaveBlocked()&&Boolean(economy),requirements:"Repeatable · permanent",detail:()=>masteryNode(realm,points)});
    for (const item of meta.content) {
      add({id:item.id,icon:item.icon,title:item.title,summary:item.copy,rank:getContentRank(realm,item),max:item.rankable?item.maxRank:1,
        cost:item.cost,planned:item.planned,ready:prereqStatus(realm,item).ok,
        parents:[item.requires?.content,item.requires?.special?meta.special.id:null].filter(Boolean),
        requirements:requirementLabel(realm,item),detail:()=>contentNode(realm,item,0)});
    }
    const first = firstRealContent(realm);
    for (const target of [1,2]) {
      add({id:`dream-${target}`,icon:"🌙",title:`Dream Thread ${roman(target)}`,rank:Number(getDreamThreadRank(realm)>=target),
        max:1,cost:2,ready:dreamPrereqStatus(realm,target).ok,
        parents:[meta.special.id,first?.id,target===2?"dream-1":null].filter(Boolean),
        requirements:`${meta.special.title} ${roman(target+1)} + ${first?.title||"first content"}${target===2?" + Thread I":""}`,
        detail:()=>dreamBranchNodes(realm,target)});
    }
    if(economy)for(const def of REWARD_SKILLS){
      const rank=rewardRank(realm,def),cost=economy.rankCost(def.id,rank+1);
      const fullCost=def.max===null?0:Array.from({length:def.max},(_,i)=>economy.rankCost(def.id,i+1)).reduce((a,b)=>a+b,0);
      add({id:def.id,icon:def.icon,title:def.title,summary:def.copy,rank,max:def.max,cost,fullCost,counted:!def.global,
        ready:!masterySaveBlocked(),requirements:def.global?"Global · each rank may be paid from any Realm":"Independent · no exclusive paths",
        detail:()=>rewardSkillDetail(realm,def,points)});
    }
    for(const def of SYNERGIES.filter(def=>def.needs.some(row=>row[0]===realm))){
      const status=synergyStatus(def.id,pointMap);
      const local=status.rows.find(row=>row.realm===realm);
      add({id:"synergy-"+def.id,icon:status.revealed?def.icon:"✧",title:status.revealed?def.title:"Hidden synergy",
        rank:Number(status.owned),max:1,cost:local.cost,synergy:true,ready:status.requirementsMet,parents:[local.node],
        statusOverride:status.owned?"bought":!status.requirementsMet?"locked":status.affordable?"available":"short",
        requirements:status.rows.map(row=>row.realm).join(" + "),
        previewStatus:status.owned?"✓ Owned":status.eligible?"✦ Eligible":status.requirementsMet?"Need points":"🔒 Locked",
        detail:()=>synergyDetail(status)});
    }
    return nodes;
  }

  // Stable radial projection only: prerequisites, path metadata and purchases stay canonical.
  function graphLayout(nodes, realm) {
    const canvasWidth=1080,canvasHeight=480,cx=540,cy=239,gap=42;
    const byId=new Map(nodes.map(n=>[n.id,n])),positions=new Map([["$root",{x:cx,y:cy}]]);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const polar=(r,a)=>({x:cx+2.18*r*Math.cos(a*Math.PI/180),y:cy+r*Math.sin(a*Math.PI/180)});
    const depths=new Map();
    function depth(n,seen=new Set()){
      if(depths.has(n.id))return depths.get(n.id);
      if(seen.has(n.id))return 1;
      const d=1+Math.max(0,...n.parents.filter(id=>byId.has(id)).map(id=>depth(byId.get(id),new Set([...seen,n.id]))));
      depths.set(n.id,d);return d;
    }
    const dense=realm==="Hobbies"||nodes.length>40;
    const sectors=dense?[[175,265],[95,175],[-85,85]]:[[155,270],[35,150],[275,390]];
    const pathOf=n=>n.synergy?(byId.get(n.parents[0])?.path??0):n.path;
    for(const path of dense?[2,0,1]:[0,1,2]){
      const group=nodes.filter(n=>pathOf(n)===path);
      const [low,high]=sectors[path],mid=(low+high)/2,slots=[];
      for(const r of group.length>24?[79,125,170,214]:[80,137,202]){
        const count=Math.floor((high-low)/2)+1;
        const angles=Array.from({length:count},(_,i)=>low+(high-low)*i/(count-1)).sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid));
        const ring=[];
        for(const a of angles){
          const pt=polar(r,a);
          if(pt.x<26||pt.x>canvasWidth-26||pt.y<23||pt.y>canvasHeight-23)continue;
          if([...positions.values(),...slots.map(s=>s.pt),...ring.map(s=>s.pt)].every(q=>dist(pt,q)>=gap))ring.push({r,a,pt});
        }
        slots.push(...ring.sort((a,b)=>a.a-b.a));
      }
      const preferred=new Set(["resonance","reward-cache","coloring-studio","work-debrief"]);
      const order=[...group].sort((a,b)=>depth(a)-depth(b)||Number(!!a.synergy)-Number(!!b.synergy)||Number(!a.parents.length&&!preferred.has(a.id))-Number(!b.parents.length&&!preferred.has(b.id))||(a.id<b.id?-1:a.id>b.id?1:0));
      for(const [i,n] of order.entries()){
        const parent=n.parents.map(id=>positions.get(id)).find(Boolean);
        if(!slots.length)break;
        const r=slots[0].r;
        const wanted=n.synergy||depth(n)>=3?202:depth(n)===2?137:i<3?80:137;
        const target=parent||polar(dense?r:wanted,mid);
        const occupied=group.map(v=>positions.get(v.id)).filter(Boolean);
        const score=s=>dense?dist(s.pt,target):Math.abs(s.r-wanted)*2.8+(parent?dist(s.pt,target)*.8:Math.abs(s.a-mid)*.5-Math.min(80,...occupied.map(q=>dist(s.pt,q)))*.35);
        const candidate=(dense?slots.filter(s=>s.r===r):slots).reduce((best,s)=>!best||score(s)<score(best)?s:best,null);
        positions.set(n.id,candidate.pt);slots.splice(slots.indexOf(candidate),1);
      }
    }
    // A future catalog too large for these sectors must use the complete list,
    // never silently hide a talent or squeeze overlapping hit targets.
    return {positions,width:40,height:40,canvasWidth,canvasHeight,complete:nodes.every(n=>positions.has(n.id))};
  }

  function renderGraph(realm,nodes,selected,focus) {
    const meta=META[realm], layout=graphLayout(nodes,realm), {positions,canvasWidth,canvasHeight}=layout;
    const edges=nodes.flatMap(node=>(node.parents.length?node.parents:["$root"]).map(parent=>{
      const a=positions.get(parent), b=positions.get(node.id); if(!a||!b)return "";
      const classes=[parent==="$root"?"ux5-membership":node.synergy?"ux5-synergy":node.id.startsWith("color-card-")?"ux5-dense":"",node.status==="bought"?"is-owned":node.ready&&!node.planned?"is-open":"",selected===parent||selected===node.id?"ux5-highlight":""].join(" ");
      return `<path class="${classes}" data-from="${escAttr(parent)}" data-to="${escAttr(node.id)}" d="M${a.x} ${a.y} L${b.x} ${b.y}"/>`;
    })).join("");
    const rings=[79,125,170,214].map(r=>`<ellipse class="ux5-ring" cx="540" cy="239" rx="${2.18*r}" ry="${r}"/>`).join("");
    const style=id=>{const p=positions.get(id)||positions.get("$root");return `left:${p.x/canvasWidth*100}%;top:${p.y/canvasHeight*100}%;`;};
    const labels={bought:"✓ Owned",available:"✦ Ready",short:"Need points",locked:"🔒 Locked",planned:"Later"};
    const markers={bought:"✓",available:"",short:"◇",locked:"L",planned:"·"};
    const nodeMarkup=node=>{
      const counted=node.counted!==false&&!node.planned&&node.max!==null;
      const status=node.synergy?node.previewStatus:labels[node.status];
      const rank=node.max===null?`${node.rank}∞`:`${node.rank}/${node.max}`;
      const label=`${node.title} · ${pathName(realm,node)} · ${node.stage} · ${status} · ${node.max===null?`Rank ${node.rank}`:rank}${node.status==="bought"||node.planned?"":` · ${node.cost} pt`} · ${node.requirements}`;
      const p=positions.get(node.id)||positions.get("$root");
      return `<article id="talent-v3-content-${escAttr(realm)}-${escAttr(node.id)}" class="s1-node ${counted?"is-"+node.status:"s1-"+node.status} ${focus!=="all"&&String(node.path)!==focus?"s2-muted":""} ${node.synergy?"ux5-synergy-node":""} ${p.x>canvasWidth*.75?"ux5-tip-left":p.x<canvasWidth*.25?"ux5-tip-right":""} ${p.y>canvasHeight*.62?"ux5-tip-above":""}" data-s2-node-path="${node.path}" style="${style(node.id)}" ${counted?`data-talent-max-rank="${node.max}" data-talent-current-rank="${node.rank}" data-talent-full-cost="${node.fullCost??node.cost*node.max}" data-talent-next-cost="${node.cost}"`:""}>
          <h3 class="s1-sr">${esc(node.title)}</h3><span><button type="button" class="s1-node-button" data-s1-select="${escAttr(realm)}|${escAttr(node.id)}" aria-pressed="${selected===node.id}" aria-label="${escAttr(label)}"><span class="ux5-path-dot" aria-hidden="true"></span><span class="s1-icon" aria-hidden="true">${node.synergy?"◇":node.icon}</span><strong class="ux5-list-title">${esc(node.title)}</strong><small class="ux5-rank">${markers[node.status]} ${rank}</small><small class="ux5-list-status">${esc(status)}${node.status==="available"||node.status==="short"?` · ${node.cost} pt`:""}</small></button></span><span class="ux5-tip" aria-hidden="true"><b>${esc(node.title)}</b><span>${esc(status)} · ${rank}${node.status==="bought"||node.planned?"":` · ${node.cost} SP`}</span><span>${esc(node.summary||node.requirements)}</span></span>
        </article>`;
    };
    return `<div class="s1-scroll ux5-graph-wrap ${layout.complete?"":"ux5-list-only"}" aria-label="${escAttr(realm)} skill tree">
      <div class="s1-graph ux5-radial">
      <svg class="s1-edges" viewBox="0 0 ${canvasWidth} ${canvasHeight}" preserveAspectRatio="none" aria-hidden="true">${rings}${edges}</svg>
      <div class="s1-root" style="${style("$root")}"><span>${meta.icon}</span><strong>${esc(realm)}</strong></div>
      ${[0,1,2,"synergy"].map(path=>`<div class="ux5-list-group">${esc(path==="synergy"?"Synergies":PATHS[realm][path][0])}</div>${nodes.filter(n=>n.path===path).map(nodeMarkup).join("")}`).join("")}</div></div>`;
  }

  function renderRealm(realm,pointMap) {
    const section = document.getElementById(treeId(realm));
    if (!section) return;

    const meta = META[realm];
    const points = pointMap?.[realm]||skills.getRealmPoints(realm);
    const effects = [
      ...(v2.getActiveEffects?.(realm) || []),
      ...customContentDefs(realm).filter(item => isOwned(realm, item)).map(item => `${item.icon} ${item.title}${item.rankable ? ` ${roman(getContentRank(realm, item))}/${item.maxRank}` : ""} · permanently unlocked`)
    ];
    const mastery = masteryRank(realm);
    if(mastery)effects.push(`✦ ${MASTERY_TITLES[realm]} ${mastery} · +${masteryPercent(mastery)} eligible Coins`);
    const dreamRank = getDreamThreadRank(realm);
    if (dreamRank) effects.push(`🌙 Dream Thread ${dreamRank}/2 · ${meta.dream.title} pool · global cadence every ${dreamCadenceDays()} day${dreamCadenceDays() === 1 ? "" : "s"}`);

    if(economy){
      for(const def of REWARD_SKILLS){const rank=rewardRank(realm,def);if(rank)effects.push(`${def.icon} ${def.title} ${rank} · ${def.effect(rank)}`);}
      for(const def of SYNERGIES)if(def.needs.some(row=>row[0]===realm)&&economy.ownedSynergy(app.getState(),def.id))effects.push(`${def.icon} ${def.title} · ${def.effect}`);
    }
    const nodes=graphNodes(realm,points,pointMap);
    const focus=pathFocus.get(realm)||"all";
    const selected=nodes.find(node=>node.id===selectedNodes.get(realm));
    const focused=document.activeElement?.dataset?.s1Select;
    const focusedPath=document.activeElement?.dataset?.s2Path;
    const refund=v2.getBuildRefund(realm);
    const after=Math.max(0,points.earned-points.spent+refund);
    section.innerHTML=`
      <div class="talent-v3-head"><div><h2>${meta.icon} ${esc(realm)} · ${nodes.length} talents</h2></div>
        <div class="talent-v3-bank"><small>AVAILABLE POINTS</small><strong>${points.available}</strong><span>${points.spent} spent · ${points.earned} earned</span></div></div>
      <nav class="s2-paths" aria-label="Specialization paths">
        ${[["all","All paths"],...PATHS[realm].map((p,i)=>[String(i),p[0]]),["synergy","Synergies"]].map(([key,title])=>`<button type="button" data-s2-path="${escAttr(realm)}|${key}" data-s2-color="${key}" aria-pressed="${focus===key}">${esc(title)}</button>`).join("")}
      </nav>
      ${focus==="all"?"":`<p class="s2-path-description">${focus==="synergy"?"Unlock permanent cross-Realm synergies using the required points in each Realm.":esc(PATHS[realm][Number(focus)][1])}</p>`}
      <div class="s1-layout">${renderGraph(realm,nodes,selected?.id,focus)}
      ${selected?`<div class="s1-detail ux5-detail" data-s1-detail role="region" aria-label="Selected talent details"><button type="button" class="ux5-detail-close" data-ux5-close="${escAttr(realm)}" aria-label="Close talent details">×</button><p class="s1-requirements">${esc(pathName(realm,selected))} · ${esc(selected.stage)}<br>Path: ${esc(selected.requirements)}</p>${selected.detail().replace(/<article(?=[ >])/g,"<section").replace(/<\/article>/g,"</section>").replace(/ id="talent-v3-content-[^"]+"/g,"")}</div>`:""}</div>
      <div class="s1-legend"><span>✓ Owned</span><span>◎ Ready</span><span>◇ Need points</span><span>L Locked</span><span>· Later</span><span>– – Synergy</span><span>···· Realm membership, not prerequisite</span></div>
      <p class="ux5-realm-subtitle">${esc(meta.subtitle)}</p>
      <details class="talent-v3-active s1-effects"><summary>Active effects &amp; permanent unlocks (${effects.length})</summary><div class="talent-v3-effect-list">${effects.length?effects.map(effect=>`<span>${esc(effect)}</span>`).join(""):"<span>No purchased effects yet.</span>"}</div></details>
      <footer class="talent-v3-footer"><span>Keep your current build, or voluntarily release ${refund} passive points (available: ${points.available} → ${after}). Fortune and Ascension are refundable. Claimed rewards, permanent content, Dream Threads, Mastery, global talents, synergies and exchanges stay unchanged.</span><button class="text-button" type="button" data-talent-v3-reset="${escAttr(realm)}" ${refund?"":"disabled"}>Reset passive build</button></footer>`;
    if(focused)Array.from(section.querySelectorAll("[data-s1-select]")).find(el=>el.dataset.s1Select===focused)?.focus({preventScroll:true});
    if(focusedPath)Array.from(section.querySelectorAll("[data-s2-path]")).find(el=>el.dataset.s2Path===focusedPath)?.focus({preventScroll:true});
  }

  function rankNode(realm, id, cfg) {
    const rank = Number(cfg.rank || 0);
    const max = Number(cfg.max || 1);
    const complete = rank >= max;
    const prereqMet = cfg.requires !== false;
    const points = skills.getRealmPoints(realm);
    const canBuy = !complete && prereqMet && Number(points.available || 0) >= 1;
    const stateClass = complete ? "is-owned" : !prereqMet ? "is-locked" : canBuy ? "is-ready" : "is-poor";
    const button = complete
      ? `<span class="talent-v3-owned">✓ Maxed</span>`
      : `<button class="${canBuy ? "primary-button" : "secondary-button"}" type="button" data-talent-v3-core="${escAttr(realm)}|${escAttr(id)}" ${!prereqMet ? "disabled" : ""}>${!prereqMet ? `Requires ${esc(cfg.prereq || "previous node")}` : "Spend 1 point"}</button>`;

    return `<article class="talent-v3-node ${stateClass} ${cfg.permanent ? "is-permanent" : ""}">
      <div class="talent-v3-node-top">
        <span class="talent-v3-node-icon">${cfg.icon}</span>
        <div><small>${esc(cfg.branch)} · 1 POINT / RANK</small><h3>${esc(cfg.title)}</h3></div>
      </div>
      <div class="talent-v3-ranks" aria-label="${rank} of ${max} ranks">
        ${Array.from({ length: max }, (_, i) => `<i class="${i < rank ? "filled" : ""}"></i>`).join("")}
      </div>
      <p>${esc(cfg.copy)}</p>
      <div class="talent-v3-node-foot"><em>${rank}/${max}${cfg.permanent ? " · permanent" : cfg.prereq ? ` · path: ${esc(cfg.prereq)}` : ""}</em>${button}</div>
    </article>`;
  }


  function dreamBranchNodes(realm, only) {
    const rank = getDreamThreadRank(realm);
    const meta = META[realm];
    const points = skills.getRealmPoints(realm);
    const cadence = dreamCadenceDays();
    const firstReq = dreamPrereqStatus(realm, 1);
    const secondReq = dreamPrereqStatus(realm, 2);
    const gateList = target => {
      const special = Number(v2.getRank(realm, meta.special.id) || 0);
      const first = firstRealContent(realm);
      const needs = target === 1 ? 2 : 3;
      const steps = [{done:special>=needs,text:`${meta.special.title} ${roman(needs)} (${special}/${needs})`}];
      if (target === 2) steps.unshift({done:rank>=1,text:"Own Dream Thread I"});
      if (first) steps.push({done:isOwned(realm,first),text:`${target===1?"Unlock":"Keep"} ${first.title} unlocked`});
      steps.push({done:Number(points.available||0)>=2,text:`Have 2 unspent ${realm} points (${Number(points.available||0)}/2)`});
      return `<ul class="dream-prereqs-v314cw">${steps.map(x=>`<li class="${x.done?"is-met":"is-missing"}">${x.done?"✓":"○"} ${esc(x.text)}</li>`).join("")}</ul>`;
    };

    const make = (target, prereq, copy) => {
      const owned = rank >= target;
      const cost = 2;
      const canBuy = !owned && prereq.ok && Number(points.available || 0) >= cost && rank === target - 1;
      const locked = !owned && (!prereq.ok || rank !== target - 1);
      const stateClass = owned ? "is-owned" : locked ? "is-locked" : canBuy ? "is-ready" : "is-poor";
      const action = owned
        ? `<span class="talent-v3-owned">✓ Thread ${roman(target)}</span>`
        : `<button class="${canBuy ? "primary-button" : "secondary-button"}" type="button" data-talent-v3-dream="${escAttr(realm)}" ${locked ? "disabled" : ""}>${locked ? `Requires ${esc(prereq.label || `Dream Thread ${roman(target - 1)}`)}` : "Unlock for 2 points"}</button>`;
      return `<article class="talent-v3-node talent-v3-dream-node ${stateClass}">
        <div class="talent-v3-node-top">
          <span class="talent-v3-node-icon">🌙</span>
          <div><small>DREAM THREAD ${roman(target)} · 2 POINTS · PERMANENT</small><h3>${target === 1 ? `${esc(meta.dream.title)} Pool` : `${esc(meta.dream.title)} · Deeper Dreams`}</h3></div>
        </div>
        <p>${esc(copy)}</p>
        ${gateList(target)}
        <div class="talent-v3-node-foot"><em>${owned
          ? `Owned · Dreamscape cadence currently every ${cadence} day${cadence === 1 ? "" : "s"}`
          : `Path: ${esc(target === 1 ? `${meta.special.title} II + first content unlock` : `Thread I + ${meta.special.title} III + first content unlock`)}`}</em>${action}</div>
      </article>`;
    };

    if(only===1)return make(1,firstReq, "Unlock this Realm’s dream pool. The first Dream Thread anywhere also makes one dream available immediately.");
    if(only===2)return make(2,secondReq, "Adds more intimate dream variants and contributes toward the global 1-day Dreamscape cadence.");
    return make(1, firstReq, `Unlock this Realm's ${meta.dream.title} dream pool. The very first Dream Thread anywhere also makes one dream available immediately.`)
      + treeLink("Thread I + Realm Special III + first content unlock + 2 unspent points")
      + make(2, secondReq, `Adds more intimate variants to the ${meta.dream.title} pool and contributes another step toward the global 1-day Dreamscape cadence.`);
  }

  function contentNode(realm, item, index) {
    if (item.planned) {
      const prereq = prereqStatus(realm, item);
      return `${index ? treeLink(item.requires?.content ? `After ${contentTitle(realm, item.requires.content)}` : `Future expansion`) : ""}
        <article class="talent-v3-node talent-v3-content-node is-planned">
          <div class="talent-v3-node-top">
            <span class="talent-v3-node-icon">${item.icon}</span>
            <div><small>FUTURE CONTENT · VISIBLE PATH</small><h3>${esc(item.title)}</h3></div>
          </div>
          <p>${esc(item.copy)}</p>
          <div class="talent-v3-node-foot"><em>Planned path: ${esc(prereq.label || requirementLabel(realm, item))}</em><span class="talent-v3-owned is-later">Later</span></div>
        </article>`;
    }

    const rank = getContentRank(realm, item);
    const maxRank = item.rankable ? Number(item.maxRank || 1) : 1;
    const owned = rank > 0;
    const complete = rank >= maxRank;
    const prereq = prereqStatus(realm, item);
    const points = skills.getRealmPoints(realm);
    const cost = Number(item.cost || 1);
    const canBuy = !complete && prereq.ok && Number(points.available || 0) >= cost && (!(item.cosmetic||item.outing)||!masterySaveBlocked());
    const stateClass = complete ? "is-owned" : !prereq.ok ? "is-locked" : canBuy ? "is-ready" : "is-poor";

    const openButton = owned ? `<button class="secondary-button" type="button" data-talent-v3-open="${escAttr(realm)}|${escAttr(item.id)}">${esc(item.openLabel || "Open")}</button>` : "";
    const journalPreview = (realm==="Health" && (
      item.id==="journal-daily-mini-habit-tracker" || item.id==="journal-weekly-habit-tracker"))
      || (realm==="Knowledge" && item.id==="journal-reading-media-collection");
    const previewButton = journalPreview && !owned
      ? `<button class="secondary-button" type="button" data-talent-v3-preview="${escAttr(realm)}|${escAttr(item.id)}">Preview layout ↗</button>`
      : "";
    const buyButton = complete ? "" : `<button class="${canBuy ? "primary-button" : "secondary-button"}" type="button" data-talent-v3-content="${escAttr(realm)}|${escAttr(item.id)}" ${!prereq.ok || ((item.cosmetic||item.outing)&&!canBuy) ? "disabled" : ""}>${!prereq.ok ? `Requires ${esc(prereq.label)}` : item.rankable ? `Unlock Rank ${roman(rank + 1)} · ${cost} point` : `Unlock for ${cost} point${cost === 1 ? "" : "s"}`}</button>`;
    const action = complete ? openButton : `<span class="talent-v3-content-actions">${openButton}${previewButton}${buyButton}</span>`;

    const cardArt = realm === "Hobbies" && item.id.startsWith("color-card-") ?
      `assets/coloring/${item.id.slice("color-card-".length)}-line.png?v=${item.id.startsWith("color-card-luca-bakugo-kirishima-") ? "0.31.4du" : "0.31.4dt"}` : "";
    const art = cardArt ? `<div class="talent-card-art-v314dn ${owned ? "is-owned" : "is-locked"}"><img src="${escAttr(cardArt)}" alt="Preview of ${escAttr(item.title)}" loading="lazy">${owned ? "" : `<span aria-hidden="true">🔒</span>`}</div>` : "";
    const previewNote = journalPreview && !owned ?
      `<small class="talent-v3-journal-preview-note">Preview free · Unlock: ${cost} ${esc(realm)} point · Available: ${Number(points.available||0)}</small>`:"";
    return `${index ? treeLink(item.requires?.content ? `Previous unlock: ${contentTitle(realm, item.requires.content)}${item.requires.contentRank > 1 ? ` ${roman(item.requires.contentRank)}` : ""}` : `Content expansion`) : ""}
      <article id="talent-v3-content-${escAttr(realm)}-${escAttr(item.id)}" class="talent-v3-node talent-v3-content-node ${stateClass} ${cardArt ? "is-coloring-card" : ""}">
        <div class="talent-v3-node-top">
          <span class="talent-v3-node-icon">${item.icon}</span>
          <div><small>CONTENT ${item.rankable ? `RANK · 1 POINT / RANK` : `UNLOCK · ${cost} POINT${cost === 1 ? "" : "S"}`} · PERMANENT</small><h3>${esc(item.title)}</h3></div>
        </div>
        ${item.rankable ? `<div class="talent-v3-ranks" aria-label="${rank} of ${maxRank} ranks">${Array.from({ length: maxRank }, (_, i) => `<i class="${i < rank ? "filled" : ""}"></i>`).join("")}</div>` : ""}
        ${art}
        ${item.cosmetic?cosmetics.preview(item.cosmetic):""}
        ${item.outing?outings.preview(item.outing):""}
        <p>${esc(item.copy)}</p>
        ${previewNote}
        <div class="talent-v3-node-foot"><em>${owned ? item.rankable ? `Rank ${roman(rank)}/${roman(maxRank)} unlocked` : "Permanently unlocked" : `Path: ${esc(requirementLabel(realm, item))}`}</em>${action}</div>
      </article>`;
  }

  function contentTitle(realm, id) {
    return (META[realm]?.content || []).find(item => item.id === id)?.title || "previous content";
  }

  function requirementLabel(realm, item) {
    const req = item?.requires || {};
    const bits = [];
    if (req.special) bits.push(`${META[realm].special.title} ${roman(req.special)}`);
    if (req.content) bits.push(`${contentTitle(realm, req.content)}${Number(req.contentRank || 1) > 1 ? ` ${roman(req.contentRank)}` : ""}`);
    if (req.story) bits.push("Shared-apartment chapter completed");
    return bits.join(" + ") || "Available immediately";
  }

  function treeLink(label) {
    return `<div class="talent-v3-link" aria-hidden="true"><span></span><small>${esc(label)}</small><b>↓</b></div>`;
  }

  function specialCopy(realm) {
    const copy = {
      Work: "First completed Work focus block of at least 25 minutes: increasing Coin + Story Energy bonus.",
      Knowledge: "First rewarded logic/knowledge puzzle of the day: increasing Coin + Story Energy bonus.",
      Japanese: "First Japanese book/game immersion log of the day: increasing Coin + Story Energy bonus.",
      Health: "First rewarded Journal reflection or Daily Check-in: increasing Coin + Story Energy bonus.",
      Recovery: "First rewarded Recovery Studio completion creates a Rested charge for the next non-Recovery action.",
      Home: "First rewarded Home block of 15 minutes or less: increasing Coin + Story Energy bonus.",
      Hobbies: "First rewarded Hobbies activity of the day: increasing Coin + Story Energy bonus."
    };
    return copy[realm] || "Realm-specific daily bonus.";
  }

  function treeId(realm) {
    return `talentV2${realm.replace(/[^a-z0-9]/gi, "")}Tree`;
  }

  function closeDetails(realm){
    const id=selectedNodes.get(realm);selectedNodes.delete(realm);renderRealm(realm);
    document.getElementById(`talent-v3-content-${realm}-${id}`)?.querySelector("button")?.focus({preventScroll:true});
  }
  function bind() {
    document.addEventListener("keydown",event=>{
      if(event.key!=="Escape")return;
      const panel=document.querySelector('[data-skill-tree-realm]:not(.hidden) [data-ux5-close]');
      if(panel){event.preventDefault();closeDetails(panel.dataset.ux5Close);}
    });
    function highlight(event){
      const button=event.target.closest?.("[data-s1-select]");
      if(!button)return;
      const [realm,id]=button.dataset.s1Select.split("|");
      const graph=button.closest(".s1-graph");
      const leaving=event.type==="focusout"||event.type==="pointerout";
      if(leaving&&button.contains(event.relatedTarget))return;
      const current=leaving?selectedNodes.get(realm):id;
      graph?.querySelectorAll(".s1-edges path").forEach(edge=>edge.classList.toggle("ux5-highlight",edge.dataset.from===current||edge.dataset.to===current));
    }
    for(const name of ["focusin","focusout","pointerover","pointerout"])document.addEventListener(name,highlight);
    document.addEventListener("click", event => {
      const close=event.target.closest?.("[data-ux5-close]");
      if(close){closeDetails(close.dataset.ux5Close);return;}
      const path=event.target.closest?.("[data-s2-path]");
      if(path){
        const [realm,key]=path.dataset.s2Path.split("|");
        if(!META[realm]||!["all","0","1","2","synergy"].includes(key))return;
        pathFocus.set(realm,key);
        const nodes=graphNodes(realm);
        const first=nodes.find(node=>String(node.path)===key&&!node.planned)||nodes.find(node=>String(node.path)===key);
        if(first)selectedNodes.set(realm,first.id);
        renderRealm(realm);
        return;
      }
      const selected=event.target.closest?.("[data-s1-select]");
      if(selected){
        const [realm,id]=selected.dataset.s1Select.split("|");
        selectedNodes.set(realm,id);
        const node=graphNodes(realm).find(node=>node.id===id);
        const focus=pathFocus.get(realm);
        if(focus&&focus!=="all"&&String(node?.path)!==focus)pathFocus.set(realm,"all");
        renderRealm(realm);
        document.getElementById(treeId(realm))?.querySelector("[data-ux5-close]")?.focus({preventScroll:true});
        return;
      }
      const rewardSkill=event.target.closest?.("[data-s3-rank]");
      if(rewardSkill){event.preventDefault();const [realm,id,rank]=rewardSkill.dataset.s3Rank.split("|");purchaseRewardSkill(realm,id,Number(rank));return;}
      const synergy=event.target.closest?.("[data-s3-synergy]");
      if(synergy){event.preventDefault();purchaseSynergy(synergy.dataset.s3Synergy);return;}
      const mastery = event.target.closest?.("[data-talent-v3-mastery]");
      if(mastery){
        event.preventDefault();
        const [realm,rank]=String(mastery.dataset.talentV3Mastery||"").split("|");
        purchaseMastery(realm,Number(rank));
        return;
      }
      const core = event.target.closest?.("[data-talent-v3-core]");
      if (core) {
        event.preventDefault();
        const [realm, id] = String(core.dataset.talentV3Core || "").split("|");
        v2.purchase(realm, id);
        scheduleRender(80);
        return;
      }

      const preview = event.target.closest?.("[data-talent-v3-preview]");
      if(preview){
        event.preventDefault();
        const [realm,id]=String(preview.dataset.talentV3Preview||"").split("|");
        previewContent(realm,id);
        return;
      }

      const contentButton = event.target.closest?.("[data-talent-v3-content]");
      if (contentButton) {
        event.preventDefault();
        const [realm, id] = String(contentButton.dataset.talentV3Content || "").split("|");
        purchaseContent(realm, id);
        return;
      }

      const open = event.target.closest?.("[data-talent-v3-open]");
      if (open) {
        event.preventDefault();
        const [realm, id] = String(open.dataset.talentV3Open || "").split("|");
        openContent(realm, id);
        return;
      }

      const dream = event.target.closest?.("[data-talent-v3-dream]");
      if (dream) {
        event.preventDefault();
        purchaseDreamThread(dream.dataset.talentV3Dream);
        return;
      }

      const reset = event.target.closest?.("[data-talent-v3-reset]");
      if (reset) {
        event.preventDefault();
        v2.resetBuild?.(reset.dataset.talentV3Reset);
        scheduleRender(80);
      }
    });
  }

  function focusRealm(realm) {
    skills.open?.();
    skills.selectTalentRealm?.(realm);
    scheduleRender(20);
    window.setTimeout(() => {
      document.getElementById("skillsTalentHub")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }, 120);
  }

  function focusContent(realm, id) {
    if (!META[realm] || !(META[realm].content || []).some(item => item.id === id)) return false;
    selectedNodes.set(realm,id);
    pathFocus.set(realm,"all");
    focusRealm(realm);
    window.setTimeout(() => {
      const target = document.getElementById(`talent-v3-content-${realm}-${id}`);
      target?.scrollIntoView?.({behavior:"smooth",block:"nearest",inline:"center"});
      target?.querySelector("button")?.focus({preventScroll:true});
    }, 250);
    return true;
  }

  function roman(value) {
    return ["", "I", "II", "III", "IV", "V"][Number(value || 0)] || String(value || "");
  }

  function esc(value) {
    return app.escapeHtml ? app.escapeHtml(value) : String(value ?? "");
  }

  function escAttr(value) {
    return esc(value).replace(/`/g, "&#96;");
  }

  window.LifeRPGTalentTreeGraph = {
    version: VERSION,
    meta: META,
    isContentUnlocked: isOwned,
    getContentRank,
    purchaseContent,
    openContent,
    previewContent,
    extraSpent,
    getMasteryRank: masteryRank,
    purchaseMastery,
    getDreamThreadRank,
    getTotalDreamThreads: totalDreamThreads,
    getDreamCadenceDays: dreamCadenceDays,
    getDreamTheme: realm => META[realm]?.dream ? { ...META[realm].dream } : null,
    purchaseDreamThread,
    focusRealm,
    focusContent,
    graphNodes,
    synergyStatus,
    purchaseRewardSkill,
    purchaseSynergy,
    getPaths: realm => (PATHS[realm]||[]).map(([title,description])=>({title,description})),
    getSynergyIds: () => SYNERGIES.map(def=>def.id),
    graphLayout,
    scheduleRefresh: () => scheduleRender(0),
    refresh: renderAll
  };
})();