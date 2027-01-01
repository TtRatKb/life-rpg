(() => {
  "use strict";

  const STORAGE_KEY = "lifeRpgPrototypeV01";
  const CLOUD_META_KEY = "lifeRpgCloudMetaV01";
  const LOCAL_ROLLBACK_KEY = "lifeRpgLocalRollbackV01";
  const PENDING_SAVE_KEY = "lifeRpgPendingSaveV01";
  let localSavePending = false;
  let lastPersistedRaw = null;
  let localRecoveryAvailable = false;
  const LEGACY_SHADOW_KEYS = [
    "life-rpg-games-shadow-v1",
    "life-rpg-habits-shadow-v1",
    "life-rpg-side-adventures-shadow-v1",
    "life-rpg-book-library-shadow-v1",
    "life-rpg-daily-planner-shadow-v1"
  ];
  const OPTIONAL_CACHE_KEYS = [
    "life-rpg-book-lookup-cache-v2"
  ];
  const LOCAL_SAVE_COMPACTION_SCHEMA = 2;
  const LOCAL_SAVE_FORMAT = "life-rpg-local-compact-v2";
  const COMPRESSED_LOCAL_SAVE_FORMAT = "life-rpg-local-deflate-v3";
  let localSaveDecodeFailure = false;
  const LOCAL_KEY_DICTIONARY_LIMIT = 768;
  let localSaveKeyDictionaryCache = null;
  let localSaveMigratedFromLegacy = false;

  const LOCAL_REWARD_EVENT_FIELDS = [
    "id", "source", "sourceId", "label", "realm", "capability", "xp", "realmXP", "statXP", "coins",
    "rawStoryEnergy", "storyEnergy", "dedupeFamily", "duplicate", "duplicateOf", "progressionRelevant", "at", "metadata", "migrated"
  ];
  const LOCAL_GAME_GOAL_FIELDS = [
    "id", "text", "description", "done", "createdAt", "completedAt", "source", "steamApiName", "globalPercent", "steamGroup",
    "steamHidden", "importedAlreadyUnlocked", "rewardEventId", "steamAutoImported", "smartKey"
  ];
  const LOCAL_STEAM_ACHIEVEMENT_FIELDS = ["achieved", "unlockTime", "historical", "rewardEventId", "hidden", "globalPercent"];
  const LOCAL_HABIT_COMPLETION_FIELDS = [
    "rewardEventId", "stat", "deduped", "effort", "id", "realmXP", "timestamp", "multiplier", "baseReward", "reward", "streakAfter",
    "date", "habitId", "rawReward", "xp", "statXP", "periodKey", "rewardStreakAfter", "backfilled", "loggedAt", "coins", "coinRepairEventId"
  ];
  const LOCAL_TIME_ENTRY_FIELDS = [
    "id", "startAt", "endAt", "minutes", "categoryId", "subcategory", "label", "mode", "linkedQuestId", "targetMinutes", "rewardEventId",
    "reward", "rewardProcessed", "createdAt", "linkedAdventureId", "linkedRoadmapStepId", "durationSeconds", "weekPlannerRef", "weekPlannerAuto",
    "precise", "workIntervals", "manualDeductionSeconds", "correctionNote"
  ];
  const LOCAL_STEWARDSHIP_FINGERPRINT_FIELDS = ["type", "label", "firstSeenAt", "rewardedXP", "rewardedRawStoryEnergy", "rewardedDate"];
  const LOCAL_SOUND_GARDEN_TRACK_FIELDS = ["key", "title", "artist", "artistKey", "spotifyArtistId", "spotifyTrackId", "album", "cover", "storeUrl"];

  const STAT_META = {
    strength: { label: "Strength", icon: "💪" },
    knowledge: { label: "Knowledge", icon: "🧠" },
    creativity: { label: "Creativity", icon: "🎨" },
    confidence: { label: "Confidence", icon: "✨" },
    social: { label: "Social", icon: "💬" },
    wellbeing: { label: "Wellbeing", icon: "🌿" },
    japanese: { label: "Japanese Skill", icon: "🇯🇵" }
  };

  const REALM_META = {
    Work: { icon: "📎" },
    Health: { icon: "🌱" },
    Recovery: { icon: "🛋️" },
    Home: { icon: "🏠" },
    Japanese: { icon: "🌸" },
    Knowledge: { icon: "📚" },
    Hobbies: { icon: "🎨" }
  };

  const ENERGY_RANK = {
    "Low Energy": 0,
    "Normal": 1,
    "Boss": 2
  };

  const REWARD_LEDGER_SCHEMA = 1;
  const COIN_ECONOMY_SCHEMA = 2;
  const LEGACY_COIN_SCALE = 10;
  const LEGACY_STEWARDSHIP_BONUS_CAP = 500;
  const MAX_REWARD_EVENTS = 3000;
  const REWARD_DEDUPE_WINDOW_MS = 10 * 60 * 1000;
  const STORY_ENERGY_TIERS = [
    { until: 4, multiplier: 1 },
    { until: 8, multiplier: 0.72 },
    { until: 12, multiplier: 0.42 },
    { until: Infinity, multiplier: 0.12 }
  ];

  const IMPORTED_QUESTS = (window.LIFE_RPG_QUESTS || []).map(normalizeImportedQuest);
  const IMPORTED_QUEST_LEGACY_ID_MAP = new Map();
  IMPORTED_QUESTS.forEach(quest => {
    (Array.isArray(quest.legacyIds) ? quest.legacyIds : []).forEach(legacyId => {
      if (legacyId) IMPORTED_QUEST_LEGACY_ID_MAP.set(legacyId, quest.id);
    });
  });

  const LEGACY_QUEST_ID_MAP = {
    "q-work-focus": "🧠 Focus Work",
    "q-recovery-gaming": "🎮 Intentional Gaming Session",
    "q-home-clean": "🧹 10-Minute Clean",
    "q-japanese-grammar": "🧠 Grammar Echo",
    "q-read": "📖 Read 10 Pages",
    "q-music-reset": "🎵 Music Reset",
    "q-creative": "🎨 25-Minute Aesthetic Build"
  };

  function normalizeImportedQuest(quest) {
    const stat = deriveImportedStat(quest);

    return {
      ...quest,
      custom: false,
      stat,
      statAtTarget: Math.max(1, Math.round(Number(quest.xp || 0) * .65))
    };
  }

  function deriveImportedStat(quest) {
    const name = String(quest.name || "").toLowerCase();

    if (quest.realm === "Japanese") return "japanese";
    if (quest.realm === "Knowledge") return "knowledge";
    if (quest.realm === "Work") return "confidence";
    if (quest.realm === "Recovery" || quest.realm === "Home") return "wellbeing";

    if (quest.realm === "Health") {
      return /(walk|workout|training|exercise|gym)/i.test(name)
        ? "strength"
        : "wellbeing";
    }

    if (quest.realm === "Hobbies") {
      if (quest.realmXpSource === "Book" || quest.hobbyLane === "Reading" || /(book|read|reading)/i.test(name)) {
        return "knowledge";
      }

      if (quest.hobbyLane === "Gaming" || /(game|gaming)/i.test(name)) {
        return "wellbeing";
      }

      return "creativity";
    }

    return "knowledge";
  }

  function importedQuestIdByName(name) {
    return IMPORTED_QUESTS.find(quest => quest.name === name)?.id || null;
  }

  function migrateLegacyQuestId(id) {
    if (!id) return id;
    const stableImportedId = IMPORTED_QUEST_LEGACY_ID_MAP.get(id);
    if (stableImportedId) return stableImportedId;
    const mappedName = LEGACY_QUEST_ID_MAP[id];
    return mappedName ? importedQuestIdByName(mappedName) || id : id;
  }

  function migratePlannerSourceKey(key) {
    if (typeof key !== "string" || !key.startsWith("quest:")) return key;
    const migrated = migrateLegacyQuestId(key.slice("quest:".length));
    return `quest:${migrated || ""}`;
  }

  function migrateQuestReferencesInState() {
    state.selectedQuestIds = (Array.isArray(state.selectedQuestIds) ? state.selectedQuestIds : [])
      .map(migrateLegacyQuestId)
      .filter((id, index, ids) => id && ids.indexOf(id) === index)
      .filter(id => Boolean(getQuestById(id)));

    state.completionLog = (Array.isArray(state.completionLog) ? state.completionLog : []).map(log => ({
      ...log,
      questId: migrateLegacyQuestId(log.questId)
    }));

    if (Array.isArray(state.rewardLedger?.events)) {
      state.rewardLedger.events = state.rewardLedger.events.map(event => (
        event?.source === "quest" && event.sourceId
          ? { ...event, sourceId: migrateLegacyQuestId(event.sourceId) }
          : event
      ));
    }

    const planner = state.dailyPlanner;
    if (planner && typeof planner === "object") {
      Object.values(planner.days || {}).forEach(day => {
        if (!day || typeof day !== "object") return;
        const migratePick = pick => (
          pick?.sourceType === "quest" && pick.sourceId
            ? { ...pick, sourceId: migrateLegacyQuestId(pick.sourceId) }
            : pick
        );
        if (Array.isArray(day.picks)) day.picks = day.picks.map(migratePick);
        if (Array.isArray(day.batchHistory)) {
          day.batchHistory = day.batchHistory.map(batch => ({
            ...batch,
            picks: Array.isArray(batch?.picks) ? batch.picks.map(migratePick) : batch?.picks
          }));
        }
        if (day.rerollHistory && typeof day.rerollHistory === "object") {
          Object.keys(day.rerollHistory).forEach(slot => {
            if (Array.isArray(day.rerollHistory[slot])) {
              day.rerollHistory[slot] = day.rerollHistory[slot].map(migratePlannerSourceKey);
            }
          });
        }
      });

      if (planner.rerollMemory && typeof planner.rerollMemory === "object") {
        const migratedMemory = {};
        Object.entries(planner.rerollMemory).forEach(([key, value]) => {
          migratedMemory[migratePlannerSourceKey(key)] = value;
        });
        planner.rerollMemory = migratedMemory;
      }
      planner.migrations ||= {};
      planner.migrations.stableBuiltInQuestIdsV0284 = true;
    }
  }

  function migrateLegacyCustomQuest(quest) {
    if (!quest || !String(quest.id || "").startsWith("q-custom-")) return null;

    return {
      id: quest.id,
      custom: true,
      name: quest.name || "Custom Quest",
      realm: quest.realm || "Hobbies",
      xpMode: quest.xpMode || (quest.mode === "variable" ? "Variable by Units" : "Fixed"),
      units: Number(quest.units ?? quest.target ?? 1),
      unitLabel: quest.unitLabel || "task",
      xp: Number(quest.xp ?? quest.xpAtTarget ?? 20),
      frequency: quest.frequency || "Repeatable",
      cooldownDays: Number(quest.cooldownDays || 0) || null,
      energy: quest.energy || legacyPriorityToEnergy(quest.priority),
      planningEffort: quest.planningEffort || planningEffortFromEnergy(quest.energy || legacyPriorityToEnergy(quest.priority)),
      planningMinutes: questPlanningMinutes(quest),
      manualStatus: "Available",
      sessionSize: quest.sessionSize || planningSessionLabel(questPlanningMinutes(quest)),
      offDutyDeck: false,
      hobbyLane: null,
      planningThemes: [],
      coinMultiplier: Number(quest.coinMultiplier || 1),
      questType: quest.questType || null,
      storyEnergyAtTarget: Number(quest.storyEnergyAtTarget || 0),
      batchCarryOver: Boolean(quest.batchCarryOver),
      realmXpSource: "Quest",
      stat: quest.stat || "knowledge",
      statAtTarget: Number(quest.statAtTarget || Math.max(1, Math.round(Number(quest.xpAtTarget || 20) * .65)))
    };
  }

  function legacyPriorityToEnergy(priority) {
    if (priority === "Low Energy") return "Low Energy";
    if (priority === "Main" || priority === "Must Do") return "Boss";
    return "Normal";
  }

  function planningEffortFromEnergy(energy) {
    if (energy === "Low Energy") return "low";
    if (energy === "Boss") return "high";
    return "medium";
  }

  function planningMinutesFromSessionSize(sessionSize) {
    const text = String(sessionSize || "").toLowerCase();
    const numbers = [...text.matchAll(/\d+/g)].map(match => Number(match[0])).filter(Number.isFinite);
    if (numbers.length >= 2) return Math.round((numbers[0] + numbers[1]) / 2);
    if (numbers.length === 1) return numbers[0];
    if (text.includes("tiny")) return 10;
    if (text.includes("short")) return 25;
    if (text.includes("medium")) return 45;
    if (text.includes("long")) return 75;
    return 0;
  }

  function questPlanningMinutes(quest) {
    const explicit = Number(quest?.planningMinutes || 0);
    if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
    const fromSession = planningMinutesFromSessionSize(quest?.sessionSize);
    if (fromSession > 0) return fromSession;
    const target = Number(quest?.units ?? quest?.target ?? 0);
    const unit = String(quest?.unitLabel || "").toLowerCase();
    if (target > 0 && /(min|minute)/.test(unit)) return Math.max(1, Math.round(target));
    if (target > 0 && /(page|seite)/.test(unit)) return Math.max(5, Math.round(target * 2));
    if (target > 0 && /(hour|stunde)/.test(unit)) return Math.max(5, Math.round(target * 60));
    return planningEffortFromEnergy(quest?.energy) === "low" ? 10 : planningEffortFromEnergy(quest?.energy) === "high" ? 45 : 25;
  }

  function planningSessionLabel(minutes) {
    const value = Math.max(1, Number(minutes || 0));
    if (value <= 10) return "Tiny (≤10 min)";
    if (value <= 20) return "Short (10-20 min)";
    if (value <= 45) return "Medium (20-45 min)";
    if (value <= 60) return "Long (45-60 min)";
    return "Long (60+ min)";
  }

  function getAllQuests() {
    return [...IMPORTED_QUESTS, ...(state.customQuests || [])];
  }

  function getQuestById(questId) {
    return getAllQuests().find(quest => quest.id === questId) || null;
  }

  function questTarget(quest) {
    const value = Number(quest.units);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  function isVariableQuest(quest) {
    return quest?.xpMode === "Variable by Units";
  }

  function isBatchQuest(quest) {
    return quest?.xpMode === "Batch by Units" || quest?.questType === "Unit Batch";
  }

  function isUnitQuest(quest) {
    return isVariableQuest(quest) || isBatchQuest(quest);
  }

  function questUnitLabel(quest) {
    return quest.unitLabel || (isUnitQuest(quest) ? "units" : "completion");
  }

  function batchQuestProgress(quest, addedUnits = 0) {
    const batchSize = questTarget(quest);
    const previousUnits = (state.completionLog || [])
      .filter(log => log.questId === quest.id)
      .reduce((sum, log) => sum + Math.max(0, Number(log.units || 0)), 0);
    const added = Math.max(0, Number(addedUnits || 0));
    const beforeBatches = Math.floor((previousUnits + 1e-9) / batchSize);
    const afterTotal = previousUnits + added;
    const afterBatches = Math.floor((afterTotal + 1e-9) / batchSize);
    const earnedBatches = Math.max(0, afterBatches - beforeBatches);
    const remainder = Math.max(0, afterTotal - afterBatches * batchSize);
    const beforeRemainder = Math.max(0, previousUnits - beforeBatches * batchSize);
    return { batchSize, previousUnits, added, beforeRemainder, earnedBatches, afterTotal, remainder, afterBatches };
  }

  function questCoinBase(quest) {
    const hasMultiplier = quest.coinMultiplier !== null && quest.coinMultiplier !== undefined && quest.coinMultiplier !== "";
    const multiplier = hasMultiplier && Number.isFinite(Number(quest.coinMultiplier))
      ? Number(quest.coinMultiplier)
      : 1;
    const base = quest?.energy === "Boss" ? 40 : quest?.energy === "Low Energy" ? 10 : 20;
    return Math.max(0, Math.round(base * multiplier));
  }

  function energyStyleKey(quest) {
    if (quest.energy === "Boss") return "Main";
    if (quest.energy === "Low Energy") return "Low Energy";
    return "Optional";
  }

  const LOCATION_META = {
    currentHome: {
      label: "Current Apartment",
      icon: "🏠",
      art: "assets/story/backgrounds/home_morning.png",
      description: "Familiar, private, and much too far from work."
    },
    school: {
      label: "School",
      icon: "🏫",
      art: "assets/story/backgrounds/school_hallway.webp",
      description: "Luca's real daily world: lessons, colleagues, students and everything that comes with teaching."
    },
    station: {
      label: "Station",
      icon: "🚉",
      art: "assets/story/backgrounds/station_evening.png",
      description: "A familiar part of the commute — sometimes just a transfer point, sometimes where the day changes direction."
    },
    sharedApartment: {
      label: "Shared Apartment",
      icon: "🛋️",
      art: "assets/story/backgrounds/shared_apartment_living_room.webp",
      description: "A place that can only become home after the story makes it part of Luca's life."
    },
    agency: {
      label: "DynaRiot Agency",
      icon: "💥",
      art: "assets/story/backgrounds/dynariot_agency_reception.webp",
      description: "Katsuki and Eijiro’s newly opened agency — a real workplace with its own reception, office space and meeting room, still growing into itself."
    },
    gym: {
      label: "Pro Hero Training Gym",
      icon: "🏋️",
      art: "assets/story/backgrounds/gym_training_space.webp",
      description: "A Pro Hero-only training facility — professional equipment, more privacy than a public gym, and a place Luca can access through Katsuki and Eijiro."
    },
    konbini: {
      label: "Neighborhood Konbini",
      icon: "🥤",
      art: "assets/story/backgrounds/konbini.webp",
      description: "A five-minute stop that keeps becoming part of ordinary household life."
    },
    grocery: {
      label: "Neighborhood Supermarket",
      icon: "🛒",
      art: "assets/story/backgrounds/grocery_store.webp",
      description: "The less glamorous side of living together: lists, produce, forgotten extras and carrying bags home."
    },
    park: {
      label: "Riverside Park",
      icon: "🌿",
      art: "assets/story/backgrounds/riverside_park.webp",
      description: "A slower route through the neighborhood for walks, air and conversations that do not need a destination."
    },
    cafe: {
      label: "Koharu Café",
      icon: "☕",
      art: "assets/story/backgrounds/koharu_cafe.webp",
      description: "A small café Mina introduced — easy to reach, low-pressure, and starting to feel like a shared spot."
    },
    district: {
      label: "Collector District",
      icon: "🌙",
      art: "assets/story/backgrounds/city_dusk.png",
      description: "Shops, side streets and little detours that are starting to become part of Luca's own map."
    }
  };


  function defaultRewardLedger() {
    return {
      schemaVersion: REWARD_LEDGER_SCHEMA,
      events: []
    };
  }

  var archivingSkillRows;
  function archiveSkillRows(kind, rows) {
    if (archivingSkillRows || !rows?.length || !state.skills) return;
    archivingSkillRows = true;
    try {
      const ids = new Set(rows.map(r => String(r?.id || "")));
      const saved = state.skills.events || [];
      let candidates=saved;
      try {
        const derived=window.LifeRPGSkills?.deriveForArchive?.() || [];
        const byId=new Map(derived.map(e=>[e.id,e]));
        for(const e of saved)byId.set(e.id,e);
        candidates=[...byId.values()];
      } catch(error){console.warn("Skill archive uses last saved practice",error);}
      const archive = state.skills.archivedPracticeV1 || {};
      for (const e of candidates) {
        const match = kind === "reward" ? e.id?.startsWith("reward:") && ids.has(String(e.metadata?.rewardEventId || e.id.slice(7))) && e.source !== "book-journal"
          : (e.source === kind || (kind==="game"&&e.source==="steam-playtime")) && (ids.has(String(e.sourceId)) || ids.has(String(e.id).slice(kind.length+1)));
        if (match && e.id && e.skillId && Number(e.xp)>0 && !Object.hasOwn(archive,e.id)){
          archive[e.id]=[e.skillId,Number(e.xp),e.at];
          state.skills.archivedPracticeV1Version=Number(state.skills.archivedPracticeV1Version||0)+1;
          state.skills.archivedPracticeV1=archive;
        }
      }
    } finally { archivingSkillRows = false; }
  }

  function ensureProgressionState() {
    if (!state.rewardLedger || typeof state.rewardLedger !== "object" || Array.isArray(state.rewardLedger)) {
      state.rewardLedger = defaultRewardLedger();
    }
    state.rewardLedger.schemaVersion = REWARD_LEDGER_SCHEMA;
    if (!Array.isArray(state.rewardLedger.events)) state.rewardLedger.events = [];
    if (state.rewardLedger.events.length > MAX_REWARD_EVENTS) {
      const ordered=state.rewardLedger.events.slice().sort((a,b)=>new Date(a.at||0)-new Date(b.at||0));
      archiveSkillRows("reward",ordered.slice(0,-MAX_REWARD_EVENTS));
      state.rewardLedger.events=ordered.slice(-MAX_REWARD_EVENTS);
    }

    const defaults = defaultState();
    state.stats = { ...defaults.stats, ...(state.stats || {}) };
    state.realms = { ...defaults.realms, ...(state.realms || {}) };
    state.characterXP = Math.max(0, Number(state.characterXP || 0));
    state.coins = Math.max(0, Number(state.coins || 0));
    state.storyEnergy = floor2(Math.max(0, Number(state.storyEnergy || 0)));
  }

  function getProgressionSnapshot() {
    ensureProgressionState();

    const capabilities = {};
    Object.keys(STAT_META).forEach(key => {
      capabilities[key] = statLevelInfo(state.stats?.[key] || 0).level;
    });

    const realmRanks = {};
    Object.keys(REALM_META).forEach(realm => {
      realmRanks[realm] = realmRankInfo(state.realms?.[realm] || 0).level;
    });

    const activity = {
      total: 0,
      byCapability: {},
      byRealm: {},
      bySource: {},
      byFamily: {}
    };

    for (const event of state.rewardLedger.events || []) {
      if (!event || event.duplicate || event.progressionRelevant === false) continue;
      activity.total += 1;
      if (event.capability) activity.byCapability[event.capability] = Number(activity.byCapability[event.capability] || 0) + 1;
      if (event.realm) activity.byRealm[event.realm] = Number(activity.byRealm[event.realm] || 0) + 1;
      if (event.source) activity.bySource[event.source] = Number(activity.bySource[event.source] || 0) + 1;
      if (event.dedupeFamily) activity.byFamily[event.dedupeFamily] = Number(activity.byFamily[event.dedupeFamily] || 0) + 1;
    }

    return {
      schemaVersion: 1,
      capturedAt: new Date().toISOString(),
      characterLevel: getLevelInfo(state.characterXP).level,
      capabilities,
      realmRanks,
      activity
    };
  }

  function getActivityCount(criteria = {}, snapshot = null) {
    const normalized = criteria && typeof criteria === "object" ? criteria : {};
    const filters = ["capability", "realm", "source", "dedupeFamily"].filter(key => normalized[key]);
    const hasTimeFilter = Boolean(normalized.sinceAt || normalized.sinceDays != null);

    // Story snapshots deliberately keep only small aggregate counters so saves do not
    // balloon as the reward ledger grows. The common hidden-check cases (e.g. three
    // Strength activities) can therefore stay stable for the whole scene.
    if (snapshot?.activity && !hasTimeFilter && filters.length <= 1) {
      if (!filters.length) return Number(snapshot.activity.total || 0);
      const key = filters[0];
      if (key === "capability") return Number(snapshot.activity.byCapability?.[normalized.capability] || 0);
      if (key === "realm") return Number(snapshot.activity.byRealm?.[normalized.realm] || 0);
      if (key === "source") return Number(snapshot.activity.bySource?.[normalized.source] || 0);
      if (key === "dedupeFamily") return Number(snapshot.activity.byFamily?.[normalized.dedupeFamily] || 0);
    }

    ensureProgressionState();
    const sinceAt = normalized.sinceAt ? new Date(normalized.sinceAt) : null;
    const sinceMs = sinceAt && Number.isFinite(sinceAt.getTime())
      ? sinceAt.getTime()
      : normalized.sinceDays != null
        ? Date.now() - Math.max(0, Number(normalized.sinceDays || 0)) * 86400000
        : null;

    return (state.rewardLedger.events || []).filter(event => {
      if (!event || event.duplicate || event.progressionRelevant === false) return false;
      if (normalized.capability && event.capability !== normalized.capability) return false;
      if (normalized.realm && event.realm !== normalized.realm) return false;
      if (normalized.source && event.source !== normalized.source) return false;
      if (normalized.dedupeFamily && event.dedupeFamily !== normalized.dedupeFamily) return false;
      if (sinceMs != null) {
        const at = new Date(event.at || 0).getTime();
        if (!Number.isFinite(at) || at < sinceMs) return false;
      }
      return true;
    }).length;
  }

  function progressionComparison(actual, requirement = {}) {
    if (requirement.equals != null && actual !== requirement.equals) return false;
    if (requirement.min != null && Number(actual) < Number(requirement.min)) return false;
    if (requirement.max != null && Number(actual) > Number(requirement.max)) return false;
    return true;
  }

  function evaluateProgressionCondition(condition, options = {}) {
    if (condition == null) return true;
    if (typeof condition === "boolean") return condition;
    if (Array.isArray(condition)) return condition.every(item => evaluateProgressionCondition(item, options));
    if (typeof condition !== "object") return true;

    const snapshot = options.snapshot && typeof options.snapshot === "object" ? options.snapshot : null;

    if (Array.isArray(condition.all)) {
      if (!condition.all.every(item => evaluateProgressionCondition(item, options))) return false;
    }
    if (Array.isArray(condition.any)) {
      if (!condition.any.some(item => evaluateProgressionCondition(item, options))) return false;
    }
    if (condition.not != null && evaluateProgressionCondition(condition.not, options)) return false;

    let requirement = condition;
    let type = condition.type || null;

    if (!type && condition.capability) {
      type = "capability";
      requirement = typeof condition.capability === "object"
        ? { ...condition, ...condition.capability, key: condition.capability.key || condition.key }
        : { ...condition, key: condition.capability };
    } else if (!type && condition.realmRank) {
      type = "realmRank";
      requirement = typeof condition.realmRank === "object"
        ? { ...condition, ...condition.realmRank, key: condition.realmRank.key || condition.key }
        : { ...condition, key: condition.realmRank };
    } else if (!type && condition.activityCount) {
      type = "activityCount";
      requirement = typeof condition.activityCount === "object"
        ? { ...condition, ...condition.activityCount }
        : { ...condition, min: Number(condition.activityCount || 0) };
    }

    if (!type) return true;

    switch (type) {
      case "capability": {
        const key = requirement.key || requirement.capability;
        if (!key) return true;
        const actual = Number(snapshot?.capabilities?.[key] ?? statLevelInfo(state.stats?.[key] || 0).level);
        return progressionComparison(actual, requirement);
      }
      case "realmRank": {
        const key = requirement.key || requirement.realm || requirement.realmRank;
        if (!key) return true;
        const actual = Number(snapshot?.realmRanks?.[key] ?? realmRankInfo(state.realms?.[key] || 0).level);
        return progressionComparison(actual, requirement);
      }
      case "characterLevel": {
        const actual = Number(snapshot?.characterLevel ?? getLevelInfo(state.characterXP).level);
        return progressionComparison(actual, requirement);
      }
      case "activityCount": {
        const actual = getActivityCount(requirement, snapshot);
        return progressionComparison(actual, requirement);
      }
      case "flag": {
        const key = requirement.key || requirement.flag;
        if (!key) return true;
        const expected = Object.prototype.hasOwnProperty.call(requirement, "value") ? requirement.value : true;
        return state.flags?.[key] === expected;
      }
      case "storyCompleted": {
        const id = requirement.key || requirement.sceneId || requirement.storyCompleted;
        if (!id) return true;
        return Boolean(state.story?.completedSceneIds?.includes?.(id) || state.story?.legacyV1?.completedSceneIds?.includes?.(id));
      }
      default:
        return true;
    }
  }

  function migrateLegacyRewardLedger() {
    ensureProgressionState();
    const events = state.rewardLedger.events;
    const ids = new Set(events.map(event => event?.id).filter(Boolean));

    const addLegacy = (id, data) => {
      if (!id || ids.has(id)) return id;
      events.push({ id, migrated: true, ...data });
      ids.add(id);
      return id;
    };

    (state.completionLog || []).forEach((log, index) => {
      const id = log.rewardEventId || `legacy-quest-${log.id || index}`;
      log.rewardEventId = id;
      addLegacy(id, {
        source: "quest",
        sourceId: log.questId || null,
        label: log.questName || "Quest",
        realm: REALM_META[log.realm] ? log.realm : null,
        capability: STAT_META[log.stat] ? log.stat : null,
        xp: Math.max(0, Number(log.xp || 0)),
        realmXP: Math.max(0, Number(log.xp || 0)),
        statXP: Math.max(0, Number(log.statXP || 0)),
        coins: Math.max(0, Number(log.coins || 0)),
        rawStoryEnergy: Math.max(0, Number(log.rawStoryEnergy ?? log.storyEnergy ?? 0)),
        storyEnergy: Math.max(0, Number(log.storyEnergy || 0)),
        dedupeFamily: dedupeFamilyForQuest(getQuestById(log.questId)),
        duplicate: Boolean(log.deduped),
        duplicateOf: null,
        at: log.at || new Date(0).toISOString()
      });
    });

    (state.externalCompletionLog || []).forEach((log, index) => {
      const id = log.rewardEventId || `legacy-external-${log.id || index}`;
      log.rewardEventId = id;
      addLegacy(id, {
        source: "external",
        sourceId: log.id || null,
        label: log.name || "External task",
        realm: REALM_META[log.realm] ? log.realm : null,
        capability: STAT_META[log.stat] ? log.stat : null,
        xp: Math.max(0, Number(log.xp || 0)),
        realmXP: Math.max(0, Number(log.xp || 0)),
        statXP: Math.max(0, Number(log.statXP || 0)),
        coins: Math.max(0, Number(log.coins || 0)),
        rawStoryEnergy: Math.max(0, Number(log.rawStoryEnergy ?? log.storyEnergy ?? 0)),
        storyEnergy: Math.max(0, Number(log.storyEnergy || 0)),
        dedupeFamily: null,
        duplicate: Boolean(log.deduped),
        duplicateOf: null,
        at: log.at || new Date(0).toISOString()
      });
    });

    const habitCompletions = state.habits?.completions;
    if (Array.isArray(habitCompletions)) {
      habitCompletions.forEach((log, index) => {
        const paid = Math.max(0, Number(log.reward || 0));
        if (paid <= 0 && !log.rewardEventId) return;
        const habit = state.habits?.items?.find?.(item => item.id === log.habitId) || null;
        const id = log.rewardEventId || `legacy-habit-${log.id || index}`;
        log.rewardEventId = id;
        addLegacy(id, {
          source: "habit",
          sourceId: log.habitId || null,
          label: habit?.name || "Habit",
          realm: REALM_META[habit?.realm] ? habit.realm : null,
          capability: inferCapability({ realm: habit?.realm, label: habit?.name, kind: "habit" }),
          xp: Math.max(0, Number(log.xp || 0)),
          realmXP: Math.max(0, Number(log.realmXP ?? log.xp ?? 0)),
          statXP: Math.max(0, Number(log.statXP || 0)),
          coins: 0,
          rawStoryEnergy: Math.max(0, Number(log.rawReward ?? paid)),
          storyEnergy: paid,
          dedupeFamily: null,
          duplicate: Boolean(log.deduped),
          duplicateOf: null,
          at: log.timestamp ? new Date(Number(log.timestamp)).toISOString() : `${log.date || "1970-01-01"}T12:00:00`
        });
      });
    }

    const ordered=events.slice().sort((a,b)=>new Date(a.at||0)-new Date(b.at||0));
    if(ordered.length>MAX_REWARD_EVENTS) archiveSkillRows("reward",ordered.slice(0,-MAX_REWARD_EVENTS));
    state.rewardLedger.events=ordered.slice(-MAX_REWARD_EVENTS);
  }

  function inferCapability({ realm, label = "", kind = "", role = "" } = {}) {
    const text = `${label} ${kind} ${role}`.toLowerCase();
    if (realm === "Japanese") return "japanese";
    if (realm === "Knowledge") return "knowledge";
    if (realm === "Work") return kind === "book" ? "knowledge" : "confidence";
    if (realm === "Recovery" || realm === "Home") return "wellbeing";
    if (realm === "Health") {
      return /(walk|run|workout|training|exercise|gym|strength|sport|yoga|pilates|swim|cycle|bike|climb|hike)/i.test(text)
        ? "strength"
        : "wellbeing";
    }
    if (realm === "Hobbies") {
      if (kind === "book" || /(book|read|reading)/i.test(text)) return "knowledge";
      if (role === "social") return "social";
      if (role === "challenge") return "confidence";
      if (kind === "game" || /(game|gaming|play)/i.test(text)) return "wellbeing";
      return "creativity";
    }
    return "knowledge";
  }

  function dedupeFamilyForQuest(quest) {
    if (!quest) return null;
    const name = String(quest.name || "").toLowerCase();
    const isBookAdmin = /(rate|review|log\s+a\s+book|book\s+log)/i.test(name);
    if (!isBookAdmin && (quest.hobbyLane === "Reading" || /(\bread\b|\breading\b|\bpages?\b|continue current book)/i.test(name))) {
      return "reading";
    }
    if (/comfort episode|watch.*episode/i.test(name)) return "watching";
    if (quest.hobbyLane === "Gaming" || /(\bgame\b|\bgaming\b|play session)/i.test(name)) return "gaming";
    return null;
  }

  function rewardEventDateKey(event) {
    const date = new Date(event?.at || 0);
    return Number.isFinite(date.getTime()) ? localDateKey(date) : null;
  }

  function storyEnergyEarnedOnDate(dateLike = new Date()) {
    ensureProgressionState();
    const date = dateLike instanceof Date ? dateLike : new Date(dateLike);
    const key = localDateKey(Number.isFinite(date.getTime()) ? date : new Date());
    return floor2(state.rewardLedger.events
      .filter(event => rewardEventDateKey(event) === key)
      .reduce((sum, event) => sum + Math.max(0, Number(event.storyEnergy || 0)), 0));
  }

  function applyStoryEnergyDiminishing(rawStoryEnergy, alreadyEarned = 0, exact = false) {
    let rawRemaining = Math.max(0, Number(rawStoryEnergy || 0));
    let earned = Math.max(0, Number(alreadyEarned || 0));
    let payout = 0;

    for (const tier of STORY_ENERGY_TIERS) {
      if (rawRemaining <= 0) break;
      if (earned >= tier.until) continue;
      const actualRoom = tier.until === Infinity ? Infinity : Math.max(0, tier.until - earned);
      const rawRoom = actualRoom === Infinity ? Infinity : actualRoom / tier.multiplier;
      const rawTaken = Math.min(rawRemaining, rawRoom);
      const gained = rawTaken * tier.multiplier;
      payout += gained;
      earned += gained;
      rawRemaining -= rawTaken;
    }

    return exact ? payout : floor2(payout);
  }

  function recentCrossSourceDuplicate(dedupeFamily, source, atMs) {
    if (!dedupeFamily) return null;
    const allowedSources = dedupeFamily === "reading"
      ? new Set(["quest", "library"])
      : dedupeFamily === "gaming"
        ? new Set(["quest", "game"])
        : dedupeFamily === "watching" ? new Set(["quest", "series", "time"]) : null;
    if (!allowedSources?.has(source)) return null;

    ensureProgressionState();
    return state.rewardLedger.events
      .slice()
      .reverse()
      .find(event => {
        if (event.duplicate || event.dedupeFamily !== dedupeFamily) return false;
        if (event.source === source || !allowedSources.has(event.source)) return false;
        const eventMs = new Date(event.at || 0).getTime();
        return Number.isFinite(eventMs) && Math.abs(atMs - eventMs) <= REWARD_DEDUPE_WINDOW_MS;
      }) || null;
  }

  function calculateActivityReward(spec = {}, { mutate = false } = {}) {
    ensureProgressionState();
    const atDate = spec.at ? new Date(spec.at) : new Date();
    const safeDate = Number.isFinite(atDate.getTime()) ? atDate : new Date();
    const atMs = safeDate.getTime();
    const source = String(spec.source || "activity");
    const dedupeFamily = spec.dedupeFamily || null;
    const duplicateOf = recentCrossSourceDuplicate(dedupeFamily, source, atMs);
    const duplicate = Boolean(duplicateOf);

    spec = window.LifeRPGEconomy?.apply(state, spec, safeDate) || spec;
    const requestedXP = Math.max(0, Math.round(Number(spec.xp ?? spec.characterXP ?? 0)));
    const requestedRealmXP = Math.max(0, Math.round(Number(spec.realmXP ?? requestedXP)));
    const requestedStatXP = Math.max(0, Math.round(Number(spec.statXP ?? spec.capabilityXP ?? 0)));
    const requestedCoins = Math.max(0, Math.round(Number(spec.coins || 0)));
    const rawStoryEnergy = floor2(Math.max(0, Number(spec.storyEnergyBase ?? spec.rawStoryEnergy ?? 0)));
    const earnedToday = storyEnergyEarnedOnDate(safeDate);
    // Fractional energy survives small legitimate actions even past the final
    // diminishing tier. Existing historical payouts are never repriced.
    const carry = Math.max(0,state.rewardLedger.events.reduce((sum,e)=>
      !e.duplicate && e.metadata?.economyEnergyExact!=null && rewardEventDateKey(e)===localDateKey(safeDate)
        ? sum + Number(e.metadata.economyEnergyExact)-Number(e.storyEnergy||0) : sum,0));
    const exactEnergy=duplicate?0:applyStoryEnergyDiminishing(rawStoryEnergy,earnedToday+carry,true);
    const storyEnergy=duplicate?0:floor2(exactEnergy+carry);

    const reward = {
      xp: duplicate ? 0 : requestedXP,
      realmXP: duplicate ? 0 : requestedRealmXP,
      statXP: duplicate ? 0 : requestedStatXP,
      coins: duplicate ? 0 : requestedCoins,
      rawStoryEnergy,
      storyEnergy,
      deduped: duplicate,
      duplicateOf: duplicateOf?.id || null,
      ...(spec.metadata?.skillXP != null ? {skillXP: duplicate ? 0 : spec.metadata.skillXP} : {})
    };

    if (!mutate) return reward;

    const realm = REALM_META[spec.realm] ? spec.realm : null;
    const capability = STAT_META[spec.capability] ? spec.capability : null;
    state.characterXP += reward.xp;
    state.coins += reward.coins;
    state.storyEnergy = floor2(Number(state.storyEnergy || 0) + reward.storyEnergy);
    refreshRewardResourceNumbers();
    if (realm) state.realms[realm] = Math.max(0, Number(state.realms[realm] || 0)) + reward.realmXP;
    if (capability) state.stats[capability] = Math.max(0, Number(state.stats[capability] || 0)) + reward.statXP;

    const event = {
      id: `reward-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      source,
      sourceId: spec.sourceId || null,
      label: String(spec.label || "Activity"),
      realm,
      capability,
      xp: reward.xp,
      realmXP: reward.realmXP,
      statXP: reward.statXP,
      coins: reward.coins,
      rawStoryEnergy,
      storyEnergy: reward.storyEnergy,
      dedupeFamily,
      duplicate,
      duplicateOf: reward.duplicateOf,
      progressionRelevant: spec.progressionRelevant !== false,
      at: safeDate.toISOString(),
      metadata: { ...(spec.metadata || {}), ...(duplicate?{}:{economyEnergyExact:exactEnergy}) }
    };

    state.rewardLedger.events.push(event);
    if (state.rewardLedger.events.length > MAX_REWARD_EVENTS) {
      archiveSkillRows("reward",state.rewardLedger.events.slice(0,-MAX_REWARD_EVENTS));
      state.rewardLedger.events = state.rewardLedger.events.slice(-MAX_REWARD_EVENTS);
    }
    reward.eventId = event.id;
    return reward;
  }

  function awardActivity(spec = {}) {
    const stableSources = /^(?:external|habit|time|daily-checkin|daily-pick-bonus|daily-plan-clear|sound-garden-artist|sound-garden-reflection|recovery-studio|schulcockpit-completion|todoist-completion|kotoba-quest)$/;
    const prior = spec.sourceId && stableSources.test(spec.source || "") &&
      state.rewardLedger?.events?.find(e => !e.duplicate && e.source === spec.source && e.sourceId === spec.sourceId);
    if (prior) return {...prior, eventId:prior.id, deduped:true, duplicateOf:prior.id};
    let effectiveSpec = spec;
    try {
      const at = spec.at ? new Date(spec.at) : new Date();
      const balanced = window.LifeRPGEconomy?.apply(state,spec,Number.isFinite(at.getTime())?at:new Date()) || spec;
      effectiveSpec = spec.skipAddOnRewards ? balanced : (window.LifeRPGTalentV2?.modifyRewardSpec?.(balanced) || balanced);
    } catch (error) {
      console.error("Talent V2 reward pre-hook failed", error);
      effectiveSpec = spec;
    }

    const reward = calculateActivityReward(effectiveSpec, { mutate: true });

    // Serendipity is a separate permanent milestone, not a second activity.
    // Calculate only after the canonical non-duplicate receipt exists.
    if(!reward.deduped&&window.LifeRPGEconomy?.collectSerendipity){
      const event=state.rewardLedger.events.find(e=>e.id===reward.eventId);
      if(event?.metadata?.s3SerendipityUnits){
        const gifts=window.LifeRPGGifts;
        const pool=gifts?.isUnlocked?.()&&gifts?.grantGift
          ?(gifts.catalog?.()||[]).filter(g=>!g.seasonalOnly).map(g=>g.id):[];
        const drops=window.LifeRPGEconomy.collectSerendipity(state,event,pool);
        let dropCoins=0,dropEnergy=0;const dropGifts=[];
        for(const drop of drops){
          let gift=null;
          if(drop.kind==="gift"){
            gift=gifts?.grantGift?.(drop.giftId,{source:"serendipity",sourceLabel:"Serendipity",sourceEventId:"serendipity:"+drop.ordinal,silent:true,deferSave:true});
          }
          if(gift)dropGifts.push(gift.name||"Gift");
          else{
            const payout=calculateActivityReward({source:"serendipity-drop",sourceId:"serendipity:"+drop.ordinal,label:"Serendipity ✦",
              realm:effectiveSpec.realm,coins:drop.kind==="gift"?70:drop.coins||0,storyEnergyBase:drop.storyEnergyBase||0,
              progressionRelevant:false,skipAddOnRewards:true,at:effectiveSpec.at,metadata:{serendipityOrdinal:drop.ordinal}}, {mutate:true});
            dropCoins+=payout.coins;dropEnergy+=payout.storyEnergy;
          }
        }
        if(drops.length){
          reward.serendipityDrops=drops.length;
          const summary=[dropCoins?`+${dropCoins} Coins`:null,dropEnergy?`+${floor2(dropEnergy)} Story Energy`:null,...dropGifts].filter(Boolean).join(" · ");
          window.setTimeout?.(()=>showToast(`🎁 Serendipity · ${summary||"Surprise claimed"}`),350);
        }
      }
    }

    try {
      const talent = spec.skipAddOnRewards ? null : window.LifeRPGTalentV2?.afterActivityReward?.(effectiveSpec, reward);
      if (talent?.messages?.length) {
        reward.talentBonuses = [...talent.messages];
        window.setTimeout(() => showToast(talent.messages.join(" · ")), 650);
      }
      // Talent post-hooks can add Coins / Story Energy directly, so refresh the
      // tiny resource readouts once more after the hook.
      refreshRewardResourceNumbers();
    } catch (error) {
      console.error("Talent V2 reward post-hook failed", error);
    }

    try {
      const giftFind = spec.skipAddOnRewards ? null : window.LifeRPGGifts?.afterActivityReward?.(effectiveSpec, reward);
      if (giftFind?.item) reward.giftFind = { ...giftFind.item };
    } catch (error) {
      console.error("Gift reward post-hook failed", error);
    }

    applyHiddenEngineChecks();
    return reward;
  }

  function revokeActivityReward(eventId) {
    ensureProgressionState();
    const index = state.rewardLedger.events.findIndex(event => event?.id === eventId);
    if (index < 0) return false;
    const event = state.rewardLedger.events[index];
    window.LifeRPGEconomy?.undoSerendipity?.(state,event);
    state.characterXP = Math.max(0, Number(state.characterXP || 0) - Math.max(0, Number(event.xp || 0)));
    state.coins = Math.max(0, Number(state.coins || 0) - Math.max(0, Number(event.coins || 0)));
    state.storyEnergy = floor2(Math.max(0, Number(state.storyEnergy || 0) - Math.max(0, Number(event.storyEnergy || 0))));
    if (event.realm && REALM_META[event.realm]) {
      state.realms[event.realm] = Math.max(0, Number(state.realms[event.realm] || 0) - Math.max(0, Number(event.realmXP || 0)));
    }
    if (event.capability && STAT_META[event.capability]) {
      state.stats[event.capability] = Math.max(0, Number(state.stats[event.capability] || 0) - Math.max(0, Number(event.statXP || 0)));
    }
    state.rewardLedger.events.splice(index, 1);
    if(state.skills?.archivedPracticeV1 && Object.hasOwn(state.skills.archivedPracticeV1,"reward:"+eventId)){delete state.skills.archivedPracticeV1["reward:"+eventId];state.skills.archivedPracticeV1Version=Number(state.skills.archivedPracticeV1Version||0)+1;}
    refreshRewardResourceNumbers();
    return true;
  }

  function refreshRewardResourceNumbers() {
    try {
      const coins = Math.max(0, Number(state.coins || 0));
      const storyEnergy = floor2(Math.max(0, Number(state.storyEnergy || 0)));
      const coinsValue = document.getElementById("coinsValue");
      const coinsMoneyValue = document.getElementById("coinsMoneyValue");
      const storyEnergyValue = document.getElementById("storyEnergyValue");
      const storyEnergyValueLarge = document.getElementById("storyEnergyValueLarge");
      if (coinsValue) coinsValue.textContent = String(coins);
      if (coinsMoneyValue) coinsMoneyValue.textContent = formatCoinValue(coins);
      if (storyEnergyValue) storyEnergyValue.textContent = formatEnergy(storyEnergy);
      if (storyEnergyValueLarge) storyEnergyValueLarge.textContent = formatEnergy(storyEnergy);
    } catch {
      // Reward state remains canonical even if a surface is not mounted yet.
    }
  }

  function previewActivityReward(spec = {}) {
    return calculateActivityReward(spec, { mutate: false });
  }


  function defaultState() {
    return {
      version: 9,
      progressionSchemaVersion: 1,
      coinEconomyVersion: 0,
      profile: {
        birthDate: ""
      },
      characterXP: 0,
      coins: 0,
      storyEnergy: 0,
      rewardLedger: defaultRewardLedger(),
      stats: {
        strength: 0,
        knowledge: 0,
        creativity: 0,
        confidence: 0,
        social: 0,
        wellbeing: 0,
        japanese: 0
      },
      realms: {
        Work: 0,
        Health: 0,
        Recovery: 0,
        Home: 0,
        Japanese: 0,
        Knowledge: 0,
        Hobbies: 0
      },
      customQuests: [],
      selectedQuestIds: [
        importedQuestIdByName("🧠 Focus Work"),
        importedQuestIdByName("🧹 10-Minute Clean"),
        importedQuestIdByName("🎮 Intentional Gaming Session")
      ].filter(Boolean),
      completionLog: [],
      externalCompletionLog: [],
      memories: [],
      journal: {
        schemaVersion: 1,
        entries: {},
        migrations: {}
      },
      timeTracking: {
        schemaVersion: 1,
        entries: [],
        active: null,
        settings: {
          tone: true,
          notifications: false,
          focusPreset: "50/10"
        }
      },
      flags: {
        STORY_ENGINE_READY: true
      },
      contacts: {},
      locations: {
        currentHome: true,
        school: true,
        station: false,
        sharedApartment: false,
        agency: false,
        gym: false,
        konbini: false,
        grocery: false,
        park: false,
        cafe: false,
        district: false
      },
      devMode: false
    };
  }


  // World rendering can run during startup with an already-unlocked location.
  const WORLD_ROOM_ART = {
    sharedApartment: {
      living: "assets/story/backgrounds/shared_apartment_living_room.webp",
      kitchen: "assets/story/backgrounds/shared_apartment_kitchen.webp"
    }
  };

  const WORLD_ROOM_TIME_ART = {
    sharedApartment: {
      living: {
        dawn: "assets/story/backgrounds/time/shared_apartment_dawn.webp",
        day: "assets/story/backgrounds/time/shared_apartment_day.webp",
        sunset: "assets/story/backgrounds/time/shared_apartment_sunset.webp",
        night: "assets/story/backgrounds/time/shared_apartment_night.webp"
      },
      kitchen: {
        dawn: "assets/story/backgrounds/time/shared_apartment_kitchen_dawn.webp",
        day: "assets/story/backgrounds/time/shared_apartment_kitchen_day.webp",
        sunset: "assets/story/backgrounds/time/shared_apartment_kitchen_sunset.webp",
        night: "assets/story/backgrounds/time/shared_apartment_kitchen_night.webp"
      }
    }
  };

  const WORLD_LOCATION_TIME_ART = {
    currentHome: {
      dawn: "assets/story/backgrounds/home_morning.png",
      day: "assets/story/backgrounds/home_morning.png",
      sunset: "assets/story/backgrounds/home_morning.png",
      night: "assets/story/backgrounds/home_morning.png"
    },
    school: {
      dawn: "assets/story/backgrounds/time/school_dawn.webp",
      sunset: "assets/story/backgrounds/time/school_sunset.webp",
      night: "assets/story/backgrounds/time/school_night.webp"
    },
    station: {
      dawn: "assets/story/backgrounds/time/station_dawn.webp",
      day: "assets/story/backgrounds/station_evening.png",
      sunset: "assets/story/backgrounds/time/station_sunset.webp",
      night: "assets/story/backgrounds/time/station_night.webp"
    },
    agency: {
      dawn: "assets/story/backgrounds/time/dynariot_agency_dawn.webp",
      sunset: "assets/story/backgrounds/time/dynariot_agency_sunset.webp",
      night: "assets/story/backgrounds/time/dynariot_agency_night.webp"
    },
    gym: {
      dawn: "assets/story/backgrounds/time/gym_dawn.webp",
      sunset: "assets/story/backgrounds/time/gym_sunset.webp",
      night: "assets/story/backgrounds/time/gym_night.webp"
    },
    konbini: {
      dawn: "assets/story/backgrounds/time/konbini_dawn.webp",
      sunset: "assets/story/backgrounds/time/konbini_sunset.webp",
      night: "assets/story/backgrounds/time/konbini_night.webp"
    },
    park: {
      dawn: "assets/story/backgrounds/time/riverside_park_dawn.webp",
      sunset: "assets/story/backgrounds/time/riverside_park_sunset.webp",
      night: "assets/story/backgrounds/time/riverside_park_night.webp"
    },
    cafe: {
      dawn: "assets/story/backgrounds/time/koharu_cafe_dawn.webp",
      day: "assets/story/backgrounds/koharu_cafe.webp",
      sunset: "assets/story/backgrounds/time/koharu_cafe_sunset.webp",
      night: "assets/story/backgrounds/time/koharu_cafe_night.webp"
    },
    district: {
      dawn: "assets/story/backgrounds/time/city_dawn.webp",
      day: "assets/story/backgrounds/time/city_dawn.webp",
      sunset: "assets/story/backgrounds/time/city_sunset.webp",
      night: "assets/story/backgrounds/time/city_night.webp"
    }
  };

  const SOLAR_TIMEZONE_FALLBACKS = {
    "Europe/Berlin": { lat: 52.52, lon: 13.405, label: "Europe/Berlin solar fallback" }
  };

  let state = loadState();
  let activeRealmFilter = "All";
  let activeQuestSearch = "";
  // Declared before init() can reach quota-recovery paths. Older placement near
  // showToast() left this binding in the temporal dead zone during startup.
  let toastTimer = null;

  const els = {
    levelValue: byId("levelValue"),
    storyEnergyValue: byId("storyEnergyValue"),
    storyEnergyValueLarge: byId("storyEnergyValueLarge"),
    coinsValue: byId("coinsValue"),
    coinsMoneyValue: byId("coinsMoneyValue"),
    xpLabel: byId("xpLabel"),
    xpBar: byId("xpBar"),
    dateLine: byId("dateLine"),
    greeting: byId("greeting"),
    homeSubtitle: byId("homeSubtitle"),
    characterStatusLine: byId("characterStatusLine"),
    rhythmLine: byId("rhythmLine"),

    loadout: byId("loadout"),
    emptyLoadout: byId("emptyLoadout"),
    loadoutCount: byId("loadoutCount"),

    homeName: byId("homeName"),
    homeDescription: byId("homeDescription"),
    homeHouseholdStatus: byId("homeHouseholdStatus"),
    roomGrid: byId("roomGrid"),
    roomMessage: byId("roomMessage"),
    socialPulse: byId("socialPulse"),
    externalTaskTodaySummary: byId("externalTaskTodaySummary"),

    miniStats: byId("miniStats"),
    questLibrary: byId("questLibrary"),
    realmFilters: byId("realmFilters"),
    questSearch: byId("questSearch"),
    locationGrid: byId("locationGrid"),
    worldLocationOverlay: byId("worldLocationOverlay"),
    worldLocationHero: byId("worldLocationHero"),
    worldLocationIcon: byId("worldLocationIcon"),
    worldLocationTitle: byId("worldLocationTitle"),
    worldLocationDescription: byId("worldLocationDescription"),
    worldLocationStatus: byId("worldLocationStatus"),
    worldLocationPresenceList: byId("worldLocationPresenceList"),
    worldLocationActions: byId("worldLocationActions"),
    memoryList: byId("memoryList"),
    realmCards: byId("realmCards"),
    fullStats: byId("fullStats"),

    profileLevel: byId("profileLevel"),
    profileXP: byId("profileXP"),
    profileEnergy: byId("profileEnergy"),
    profileDays: byId("profileDays"),
    growthProfileMeta: byId("growthProfileMeta"),
    navProfileMeta: byId("navProfileMeta"),
    profileBirthDate: byId("profileBirthDate"),
    profileAgePreview: byId("profileAgePreview"),

    devModeToggle: byId("devModeToggle"),
    devControls: byId("devControls"),
    devOutput: byId("devOutput"),

    questDialog: byId("questDialog"),
    questForm: byId("questForm"),
    completeDialog: byId("completeDialog"),
    completeForm: byId("completeForm"),
    completeQuestId: byId("completeQuestId"),
    completeActivityDate: byId("completeActivityDate"),
    completeQuestTitle: byId("completeQuestTitle"),
    actualUnits: byId("actualUnits"),
    completePreview: byId("completePreview"),

    externalTaskDialog: byId("externalTaskDialog"),
    externalTaskForm: byId("externalTaskForm"),
    externalTaskName: byId("externalTaskName"),
    externalTaskEffort: byId("externalTaskEffort"),
    externalTaskRealm: byId("externalTaskRealm"),
    externalTaskSkill: byId("externalTaskSkill"),
    externalTaskPreview: byId("externalTaskPreview"),
    externalTaskChainStatus: byId("externalTaskChainStatus"),


    clearOverlay: byId("clearOverlay"),
    clearQuestName: byId("clearQuestName"),
    clearRewards: byId("clearRewards"),

    toast: byId("toast")
  };

  init();

  function init() {
    populateFormOptions();
    renderDateAndGreeting();
    bindNavigation();
    bindActions();
    window.addEventListener("beforeunload", event => {
      if (!localSavePending) return;
      event.preventDefault();
      event.returnValue = "";
    });
    migrateLegacyState();
    renderAll();
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function uiThumb(src) {
    return window.LifeRPGVisuals?.thumbnail?.(src) || String(src || "");
  }

  function loadState() {
    prepareStorageBeforeLoad();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      lastPersistedRaw = raw;
      let pending = null;
      try { pending = sessionStorage.getItem(PENDING_SAVE_KEY); } catch { /* optional recovery storage */ }
      if (pending) {
        const recovery = JSON.parse(pending);
        // Never overwrite a save updated by another tab with an older recovery.
        if (raw !== recovery.baseRaw && raw !== recovery.raw) {
          throw new Error("Local save changed since the pending recovery was created.");
        }
        if (raw) deserializeLocalState(raw); // Preserve decode protection for the main save.
        localSavePending = true;
        localRecoveryAvailable = true;
        return mergeState(defaultState(), deserializeLocalState(recovery.raw));
      }
      if (!raw) return defaultState();
      return mergeState(defaultState(), deserializeLocalState(raw));
    } catch (error) {
      // An undecodable save must NEVER be overwritten with a fresh default.
      localSaveDecodeFailure = true;
      console.error("Life RPG local save could not be decoded; write protection enabled", error);
      window.addEventListener("DOMContentLoaded", () => {
        const message = "Life RPG could not decode the local save. Existing browser data was NOT overwritten. Check that pako.min.js loaded, then reload. Do not clear site data.";
        const toast = document.getElementById("toast");
        if (toast) { toast.textContent = message; toast.classList.add("show"); }
        window.alert?.(message);
      }, { once: true });
      return defaultState();
    }
  }

  function prepareStorageBeforeLoad() {
    // Older cloud metadata accidentally stored the *entire stable save JSON* as
    // "lastSyncedFingerprint". Together with the main save, the game shadow and
    // rollback copy this could exhaust Safari/localStorage and make unrelated
    // buttons look broken because every save threw QuotaExceededError. Compact
    // that legacy fingerprint before the app starts writing again.
    compactLegacyCloudMeta();
    try {
      if (localStorage.getItem(STORAGE_KEY)) {
        LEGACY_SHADOW_KEYS.forEach(key => localStorage.removeItem(key));
      }
    } catch { /* storage cleanup is best-effort */ }
  }

  function compactLegacyCloudMeta() {
    try {
      const raw = localStorage.getItem(CLOUD_META_KEY);
      if (!raw) return false;
      const meta = JSON.parse(raw);
      if (!meta || typeof meta !== "object") return false;
      const fingerprint = String(meta.lastSyncedFingerprint || "");
      if (!fingerprint || /^fnv1a32:[0-9a-f]{8}$/i.test(fingerprint)) return false;
      if (fingerprint.length < 160 && !fingerprint.startsWith("{") && !fingerprint.startsWith("[")) return false;
      meta.lastSyncedFingerprint = hashTextFNV1a32(fingerprint);
      meta.fingerprintSchema = 2;
      localStorage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
      return true;
    } catch {
      return false;
    }
  }

  function hashTextFNV1a32(value) {
    let hash = 2166136261 >>> 0;
    const text = String(value || "");
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return `fnv1a32:${hash.toString(16).padStart(8, "0")}`;
  }

  function compactSteamSyncRecord(record) {
    if (!record || typeof record !== "object") return record;
    const out = {
      achieved: Boolean(record.achieved),
      unlockTime: Math.max(0, Number(record.unlockTime || 0)),
      historical: Boolean(record.historical),
      rewardEventId: record.rewardEventId || "",
      hidden: Boolean(record.hidden),
      globalPercent: Number.isFinite(Number(record.globalPercent)) ? Number(record.globalPercent) : null
    };
    return out;
  }

  function packLocalRecord(record, fields, knownFields = null) {
    if (!record || typeof record !== "object" || Array.isArray(record)) return [-1, record];
    let mask = 0;
    const row = [0];
    const known = knownFields || new Set(fields);
    fields.forEach((field, index) => {
      if (!Object.prototype.hasOwnProperty.call(record, field)) return;
      mask |= (1 << index);
      row.push(record[field]);
    });
    row[0] = mask;
    const extras = {};
    Object.entries(record).forEach(([key, value]) => {
      if (!known.has(key)) extras[key] = value;
    });
    if (Object.keys(extras).length) row.push({ $extra: extras });
    return row;
  }

  function unpackLocalRecord(row, fields) {
    if (!Array.isArray(row)) return row;
    if (row[0] === -1) return row[1];
    const mask = Number(row[0] || 0);
    const out = {};
    let cursor = 1;
    fields.forEach((field, index) => {
      if (!(mask & (1 << index))) return;
      out[field] = row[cursor];
      cursor += 1;
    });
    const extraWrapper = row[cursor];
    if (extraWrapper?.$extra && typeof extraWrapper.$extra === "object" && !Array.isArray(extraWrapper.$extra)) {
      Object.assign(out, extraWrapper.$extra);
    }
    return out;
  }

  function packLocalRecordArray(records, fields, kind) {
    if (!Array.isArray(records)) return records;
    const known = new Set(fields);
    return { $packed: kind, $rows: records.map(record => packLocalRecord(record, fields, known)) };
  }

  function unpackLocalRecordArray(value, fields, kind) {
    if (!value || value.$packed !== kind || !Array.isArray(value.$rows)) return value;
    return value.$rows.map(row => unpackLocalRecord(row, fields));
  }

  function packLocalRecordMap(records, fields, kind) {
    if (!records || typeof records !== "object" || Array.isArray(records)) return records;
    const known = new Set(fields);
    return {
      $packed: kind,
      $rows: Object.entries(records).map(([key, record]) => [key, ...packLocalRecord(record, fields, known)])
    };
  }

  function unpackLocalRecordMap(value, fields, kind) {
    if (!value || value.$packed !== kind || !Array.isArray(value.$rows)) return value;
    const out = {};
    value.$rows.forEach(row => {
      if (!Array.isArray(row) || !row.length) return;
      const [key, ...packedRecord] = row;
      out[key] = unpackLocalRecord(packedRecord, fields);
    });
    return out;
  }

  function packLocalPersistenceSections(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return snapshot;

    if (Array.isArray(snapshot.rewardLedger?.events)) {
      snapshot.rewardLedger.events = packLocalRecordArray(snapshot.rewardLedger.events, LOCAL_REWARD_EVENT_FIELDS, "reward-events-v1");
    }

    (snapshot.gameLibrary?.items || []).forEach(game => {
      if (Array.isArray(game?.goals)) game.goals = packLocalRecordArray(game.goals, LOCAL_GAME_GOAL_FIELDS, "game-goals-v1");
      const achievements = game?.steamAchievementSync?.achievements;
      if (achievements && typeof achievements === "object" && !Array.isArray(achievements)) {
        game.steamAchievementSync.achievements = packLocalRecordMap(achievements, LOCAL_STEAM_ACHIEVEMENT_FIELDS, "steam-achievements-v1");
      }
    });

    if (Array.isArray(snapshot.habits?.completions)) {
      snapshot.habits.completions = packLocalRecordArray(snapshot.habits.completions, LOCAL_HABIT_COMPLETION_FIELDS, "habit-completions-v1");
    }
    if (Array.isArray(snapshot.timeTracking?.entries)) {
      snapshot.timeTracking.entries = packLocalRecordArray(snapshot.timeTracking.entries, LOCAL_TIME_ENTRY_FIELDS, "time-entries-v1");
    }
    if (snapshot.stewardship?.fingerprints && typeof snapshot.stewardship.fingerprints === "object" && !Array.isArray(snapshot.stewardship.fingerprints)) {
      snapshot.stewardship.fingerprints = packLocalRecordMap(snapshot.stewardship.fingerprints, LOCAL_STEWARDSHIP_FINGERPRINT_FIELDS, "stewardship-fingerprints-v1");
    }
    if (snapshot.soundGarden?.catalog && typeof snapshot.soundGarden.catalog === "object" && !Array.isArray(snapshot.soundGarden.catalog)) {
      Object.keys(snapshot.soundGarden.catalog).forEach(artistKey => {
        const tracks = snapshot.soundGarden.catalog[artistKey];
        if (Array.isArray(tracks)) snapshot.soundGarden.catalog[artistKey] = packLocalRecordArray(tracks, LOCAL_SOUND_GARDEN_TRACK_FIELDS, "sound-garden-tracks-v1");
      });
    }
    return snapshot;
  }

  function unpackLocalPersistenceSections(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return snapshot;

    if (snapshot.rewardLedger?.events) {
      snapshot.rewardLedger.events = unpackLocalRecordArray(snapshot.rewardLedger.events, LOCAL_REWARD_EVENT_FIELDS, "reward-events-v1");
    }

    (snapshot.gameLibrary?.items || []).forEach(game => {
      if (game?.goals) game.goals = unpackLocalRecordArray(game.goals, LOCAL_GAME_GOAL_FIELDS, "game-goals-v1");
      if (game?.steamAchievementSync?.achievements) {
        game.steamAchievementSync.achievements = unpackLocalRecordMap(game.steamAchievementSync.achievements, LOCAL_STEAM_ACHIEVEMENT_FIELDS, "steam-achievements-v1");
      }
    });

    if (snapshot.habits?.completions) {
      snapshot.habits.completions = unpackLocalRecordArray(snapshot.habits.completions, LOCAL_HABIT_COMPLETION_FIELDS, "habit-completions-v1");
    }
    if (snapshot.timeTracking?.entries) {
      snapshot.timeTracking.entries = unpackLocalRecordArray(snapshot.timeTracking.entries, LOCAL_TIME_ENTRY_FIELDS, "time-entries-v1");
    }
    if (snapshot.stewardship?.fingerprints) {
      snapshot.stewardship.fingerprints = unpackLocalRecordMap(snapshot.stewardship.fingerprints, LOCAL_STEWARDSHIP_FINGERPRINT_FIELDS, "stewardship-fingerprints-v1");
    }
    if (snapshot.soundGarden?.catalog && typeof snapshot.soundGarden.catalog === "object" && !Array.isArray(snapshot.soundGarden.catalog)) {
      Object.keys(snapshot.soundGarden.catalog).forEach(artistKey => {
        snapshot.soundGarden.catalog[artistKey] = unpackLocalRecordArray(snapshot.soundGarden.catalog[artistKey], LOCAL_SOUND_GARDEN_TRACK_FIELDS, "sound-garden-tracks-v1");
      });
    }
    return snapshot;
  }

  function buildLocalKeyDictionary(value) {
    const counts = new Map();
    const stack = [value];
    while (stack.length) {
      const current = stack.pop();
      if (Array.isArray(current)) {
        for (let index = 0; index < current.length; index += 1) stack.push(current[index]);
        continue;
      }
      if (!current || typeof current !== "object") continue;
      Object.keys(current).forEach(key => {
        counts.set(key, (counts.get(key) || 0) + 1);
        stack.push(current[key]);
      });
    }
    return [...counts.entries()]
      .filter(([key, count]) => count >= 2 && key.length >= 4)
      .map(([key, count]) => ({ key, score: count * Math.max(1, key.length - 2) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, LOCAL_KEY_DICTIONARY_LIMIT)
      .map(item => item.key);
  }

  function localKeyAlias(index) {
    return `~${Number(index).toString(36)}`;
  }

  function encodeLocalKeys(value, keyToIndex) {
    if (Array.isArray(value)) return value.map(item => encodeLocalKeys(item, keyToIndex));
    if (!value || typeof value !== "object") return value;
    const out = {};
    Object.entries(value).forEach(([key, child]) => {
      const knownIndex = keyToIndex.get(key);
      const encodedKey = knownIndex === undefined
        ? (key.startsWith("~") ? `~${key}` : key)
        : localKeyAlias(knownIndex);
      out[encodedKey] = encodeLocalKeys(child, keyToIndex);
    });
    return out;
  }

  function decodeLocalKeys(value, keys) {
    if (Array.isArray(value)) return value.map(item => decodeLocalKeys(item, keys));
    if (!value || typeof value !== "object") return value;
    const out = {};
    Object.entries(value).forEach(([key, child]) => {
      let decodedKey = key;
      if (key.startsWith("~~")) {
        decodedKey = key.slice(1);
      } else if (/^~[0-9a-z]+$/i.test(key)) {
        const index = Number.parseInt(key.slice(1), 36);
        if (Number.isInteger(index) && index >= 0 && index < keys.length) decodedKey = keys[index];
      }
      out[decodedKey] = decodeLocalKeys(child, keys);
    });
    return out;
  }

  function deflateLocalSave(plain) {
    if (!window.pako?.deflate || !window.pako?.inflate || typeof btoa !== "function") return null;
    const compressed = window.pako.deflate(plain, { level: 1 });
    let encoded = "";
    const chunk = 16384;
    for (let i = 0; i < compressed.length; i += chunk) {
      encoded += String.fromCharCode.apply(null, compressed.subarray(i, i + chunk));
    }
    const payload = btoa(encoded);
    const wrapper = JSON.stringify({
      __lifeRpgLocalSaveFormat: COMPRESSED_LOCAL_SAVE_FORMAT,
      length: plain.length,
      check: hashTextFNV1a32(plain),
      payload
    });
    // Compression is only useful when it saves considerable browser storage.
    return wrapper.length < plain.length * 0.94 ? wrapper : null;
  }

  function inflateLocalSave(wrapper) {
    if (!window.pako?.inflate || typeof atob !== "function") {
      throw new Error("Local save is compressed but its decoder did not load");
    }
    if (typeof wrapper.payload !== "string" || !wrapper.payload) throw new Error("Invalid compressed save payload");
    const binary = atob(wrapper.payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const plain = window.pako.inflate(bytes, { to: "string" });
    if (plain.length !== wrapper.length || hashTextFNV1a32(plain) !== wrapper.check) {
      throw new Error("Compressed local save failed length/checksum verification");
    }
    return plain;
  }

  function serializeLocalState(snapshot) {
    const packed = packLocalPersistenceSections(snapshot);
    const keys = Array.isArray(localSaveKeyDictionaryCache) && localSaveKeyDictionaryCache.length
      ? localSaveKeyDictionaryCache
      : buildLocalKeyDictionary(packed);
    localSaveKeyDictionaryCache = keys.slice();
    const keyToIndex = new Map(keys.map((key, index) => [key, index]));
    const compact = JSON.stringify({
      __lifeRpgLocalSaveFormat: LOCAL_SAVE_FORMAT,
      keys,
      state: encodeLocalKeys(packed, keyToIndex)
    });
    try { return deflateLocalSave(compact) || compact; }
    catch (error) {
      console.warn("Local compression failed; falling back to existing lossless compact format.", error);
      return compact;
    }
  }

  function deserializeLocalState(raw) {
    let parsed = JSON.parse(raw);
    if (parsed?.__lifeRpgLocalSaveFormat === COMPRESSED_LOCAL_SAVE_FORMAT) {
      parsed = JSON.parse(inflateLocalSave(parsed));
    }
    if (!parsed || parsed.__lifeRpgLocalSaveFormat !== LOCAL_SAVE_FORMAT || !Array.isArray(parsed.keys) || !parsed.state) {
      if (parsed && typeof parsed === "object") localSaveMigratedFromLegacy = true;
      return parsed;
    }
    localSaveKeyDictionaryCache = parsed.keys.slice(0, LOCAL_KEY_DICTIONARY_LIMIT);
    const decoded = decodeLocalKeys(parsed.state, parsed.keys);
    return unpackLocalPersistenceSections(decoded);
  }

  function persistenceStateSnapshot() {
    const snapshot = JSON.parse(JSON.stringify(state));
    snapshot.persistenceCompactionSchema = LOCAL_SAVE_COMPACTION_SCHEMA;

    // Skill events are a derived cache. They are reconstructed from canonical
    // Focus/Journal/Habit/Game/etc. logs on every load, so persisting thousands
    // of duplicate event objects only wastes browser and cloud quota.
    if (snapshot.skills && typeof snapshot.skills === "object") snapshot.skills.events = [];

    // Steam names/descriptions are already retained on the actual Game Goal when
    // an unlocked achievement becomes part of Life RPG. The sync baseline only
    // needs transition state to detect future locked -> unlocked changes.
    (snapshot.gameLibrary?.items || []).forEach(game => {
      const sync = game?.steamAchievementSync;
      if (!sync?.achievements || typeof sync.achievements !== "object") return;
      sync.achievements = Object.fromEntries(Object.entries(sync.achievements).map(([key, value]) => [key, compactSteamSyncRecord(value)]));
    });

    return snapshot;
  }

  function isQuotaError(error) {
    const name = String(error?.name || "").toLowerCase();
    const message = String(error?.message || "").toLowerCase();
    return name.includes("quota") || message.includes("quota") || error?.code === 22 || error?.code === 1014;
  }

  function reclaimStorage({ aggressive = false } = {}) {
    compactLegacyCloudMeta();
    LEGACY_SHADOW_KEYS.forEach(key => {
      try { localStorage.removeItem(key); } catch { /* no-op */ }
    });
    if (aggressive) {
      // Rollbacks are user data, not disposable caches.
      OPTIONAL_CACHE_KEYS.forEach(key => {
        try { localStorage.removeItem(key); } catch { /* no-op */ }
      });
    }
  }

  function mergeState(base, saved) {
    const legacyCustomQuests = Array.isArray(saved.quests)
      ? saved.quests.map(migrateLegacyCustomQuest).filter(Boolean)
      : [];

    const {
      quests: _legacyQuestLibrary,
      customQuests: savedCustomQuests,
      ...savedWithoutQuestLibrary
    } = saved;

    return {
      ...base,
      ...savedWithoutQuestLibrary,
      version: 9,
      progressionSchemaVersion: Number(saved.progressionSchemaVersion || 0),
      coinEconomyVersion: Number(saved.coinEconomyVersion || 0),
      profile: saved.profile && typeof saved.profile === "object" && !Array.isArray(saved.profile)
        ? { ...base.profile, ...saved.profile }
        : { ...base.profile },
      rewardLedger: saved.rewardLedger && typeof saved.rewardLedger === "object"
        ? { ...defaultRewardLedger(), ...saved.rewardLedger, events: Array.isArray(saved.rewardLedger.events) ? saved.rewardLedger.events : [] }
        : defaultRewardLedger(),
      stats: { ...base.stats, ...(saved.stats || {}) },
      realms: { ...base.realms, ...(saved.realms || {}) },
      flags: { ...base.flags, ...(saved.flags || {}) },
      contacts: { ...base.contacts, ...(saved.contacts || {}) },
      locations: { ...base.locations, ...(saved.locations || {}) },
      customQuests: Array.isArray(savedCustomQuests)
        ? savedCustomQuests.map(migrateLegacyCustomQuest).filter(Boolean)
        : legacyCustomQuests,
      selectedQuestIds: Array.isArray(saved.selectedQuestIds)
        ? saved.selectedQuestIds
        : base.selectedQuestIds,
      completionLog: Array.isArray(saved.completionLog) ? saved.completionLog : [],
      externalCompletionLog: Array.isArray(saved.externalCompletionLog) ? saved.externalCompletionLog : [],
      memories: Array.isArray(saved.memories) ? saved.memories : [],
      journal: saved.journal && typeof saved.journal === "object" && !Array.isArray(saved.journal)
        ? {
            ...base.journal,
            ...saved.journal,
            entries: saved.journal.entries && typeof saved.journal.entries === "object" && !Array.isArray(saved.journal.entries) ? saved.journal.entries : {},
            migrations: saved.journal.migrations && typeof saved.journal.migrations === "object" && !Array.isArray(saved.journal.migrations) ? saved.journal.migrations : {}
          }
        : base.journal,
      timeTracking: saved.timeTracking && typeof saved.timeTracking === "object" && !Array.isArray(saved.timeTracking)
        ? {
            ...base.timeTracking,
            ...saved.timeTracking,
            entries: Array.isArray(saved.timeTracking.entries) ? saved.timeTracking.entries : [],
            active: saved.timeTracking.active && typeof saved.timeTracking.active === "object" ? saved.timeTracking.active : null,
            settings: saved.timeTracking.settings && typeof saved.timeTracking.settings === "object"
              ? { ...base.timeTracking.settings, ...saved.timeTracking.settings }
              : { ...base.timeTracking.settings }
          }
        : base.timeTracking
    };
  }

  function migrateCapabilityCurve() {
    if (Number(state.progressionSchemaVersion || 0) >= 1) return;

    Object.keys(STAT_META).forEach(key => {
      const oldXP = Math.max(0, Number(state.stats?.[key] || 0));
      const oldCompletedLevels = Math.floor(oldXP / 100);
      const oldProgress = (oldXP % 100) / 100;
      let migratedXP = 0;
      for (let level = 1; level <= oldCompletedLevels; level += 1) {
        migratedXP += capabilityXpRequiredForLevel(level);
      }
      migratedXP += oldProgress * capabilityXpRequiredForLevel(oldCompletedLevels + 1);
      state.stats[key] = Math.round(migratedXP);
    });

    state.progressionSchemaVersion = 1;
  }

  function migrateCoinEconomyV306() {
    if (Number(state.coinEconomyVersion || 0) >= COIN_ECONOMY_SCHEMA) return false;

    const scaleCoins = value => Math.max(0, Math.round(Number(value || 0) * LEGACY_COIN_SCALE));
    state.coins = scaleCoins(state.coins);

    (state.rewardLedger?.events || []).forEach(event => {
      if (event && Object.prototype.hasOwnProperty.call(event, "coins")) event.coins = scaleCoins(event.coins);
    });
    (state.completionLog || []).forEach(log => {
      if (log && Object.prototype.hasOwnProperty.call(log, "coins")) log.coins = scaleCoins(log.coins);
    });
    (state.externalCompletionLog || []).forEach(log => {
      if (log && Object.prototype.hasOwnProperty.call(log, "coins")) log.coins = scaleCoins(log.coins);
    });
    Object.values(state.dailyPlanner?.days || {}).forEach(day => {
      if (day?.batchReward && Object.prototype.hasOwnProperty.call(day.batchReward, "coins")) day.batchReward.coins = scaleCoins(day.batchReward.coins);
      (day?.batchHistory || []).forEach(batch => {
        if (batch?.reward && Object.prototype.hasOwnProperty.call(batch.reward, "coins")) batch.reward.coins = scaleCoins(batch.reward.coins);
      });
      if (day?.checkInReward && Object.prototype.hasOwnProperty.call(day.checkInReward, "coins")) day.checkInReward.coins = scaleCoins(day.checkInReward.coins);
    });

    const existingCollections = {
      books: Array.isArray(state.bookLibrary?.items) ? state.bookLibrary.items.length : 0,
      games: Array.isArray(state.gameLibrary?.items) ? state.gameLibrary.items.length : 0,
      adventures: Array.isArray(state.sideAdventures?.items) ? state.sideAdventures.items.length : 0,
      habits: Array.isArray(state.habits?.items) ? state.habits.items.length : 0
    };
    const legacyBonus = Math.min(LEGACY_STEWARDSHIP_BONUS_CAP,
      existingCollections.books * 5 + existingCollections.games * 5 + existingCollections.adventures * 10 + existingCollections.habits * 5
    );

    if (legacyBonus > 0) {
      const event = {
        id: `reward-legacy-stewardship-v0306`,
        source: "legacy-stewardship",
        sourceId: "v0.30.6",
        label: "Legacy Life RPG stewardship",
        realm: null,
        capability: null,
        xp: 0,
        realmXP: 0,
        statXP: 0,
        coins: legacyBonus,
        rawStoryEnergy: 0,
        storyEnergy: 0,
        dedupeFamily: null,
        duplicate: false,
        duplicateOf: null,
        progressionRelevant: false,
        at: new Date().toISOString(),
        metadata: { ...existingCollections, legacyStewardshipBonus: true, cap: LEGACY_STEWARDSHIP_BONUS_CAP }
      };
      if (!(state.rewardLedger.events || []).some(item => item?.id === event.id)) {
        state.rewardLedger.events.push(event);
        state.coins += legacyBonus;
      }
    }

    state.coinEconomyVersion = COIN_ECONOMY_SCHEMA;
    return true;
  }

  function migrateLegacyState() {
    // V0.1 used "apartment" for an already-shared home.
    // V0.2 corrected that story state; V0.3 preserves the correction.
    if ("apartment" in state.locations) {
      delete state.locations.apartment;
    }

    if (state.flags.LOCATION_SHARED_APARTMENT_INTRODUCED) {
      state.locations.sharedApartment = true;
    }
    if (state.flags.MINA_REAL_COFFEE_COMPLETE) {
      state.locations.cafe = true;
    }
    if (state.flags.MINA_KNOWS_COMMUTE_BAD) {
      state.locations.station = true;
    }
    if (state.flags.LOCATION_GYM_INTRODUCED) state.locations.gym = true;
    if (state.flags.LOCATION_AGENCY_INTRODUCED) state.locations.agency = true;
    if (state.flags.LOCATION_KONBINI_INTRODUCED) state.locations.konbini = true;
    if (state.flags.LOCATION_GROCERY_INTRODUCED) state.locations.grocery = true;
    if (state.flags.LOCATION_PARK_INTRODUCED) state.locations.park = true;

    // V0.31.4bf: the Atlas only contains places Luca has actually discovered.
    // Collector District existed as a placeholder before it had a narrative unlock.
    if (!state.flags.LOCATION_DISTRICT_INTRODUCED) state.locations.district = false;
    // The old apartment remains part of story history, but it is no longer an active visitable place after move-in.
    if (state.flags.SHARED_APARTMENT_IS_HOME || state.flags.DYNARIOT_MOVE_IN_COMPLETE) state.locations.currentHome = false;

    if (!Array.isArray(state.selectedQuestIds)) state.selectedQuestIds = defaultState().selectedQuestIds;
    migrateQuestReferencesInState();

    migrateCapabilityCurve();
    ensureProgressionState();
    migrateLegacyRewardLedger();
    migrateCoinEconomyV306();
    state.version = 9;
    saveState({ source: "v0306-migration" });
  }

  function saveState(options = {}) {
    if (localSaveDecodeFailure) {
      console.error("Life RPG save is write-protected after a local decode error. No changes will overwrite the original save.");
      return false;
    }
    const source = options.source || "app";
    const previousRaw = lastPersistedRaw, wasPending = localSavePending;
    let persisted = false;
    let lastError = null;
    let raw = null;

    const attempt = aggressive => {
      try {
        reclaimStorage({ aggressive });
        raw ||= serializeLocalState(persistenceStateSnapshot());
        localStorage.setItem(STORAGE_KEY, raw);
        lastPersistedRaw = raw;
        persisted = true;
        return true;
      } catch (error) {
        lastError = error;
        return false;
      }
    };

    if (!attempt(false) && isQuotaError(lastError)) attempt(true);

    if (!persisted) {
      if (options.recoverOnFailure !== false) {
        localSavePending = true;
        localRecoveryAvailable = false;
        try {
          raw ||= serializeLocalState(persistenceStateSnapshot());
          const recovery = JSON.stringify({ baseRaw: localStorage.getItem(STORAGE_KEY), raw });
          sessionStorage.setItem(PENDING_SAVE_KEY, recovery);
          localRecoveryAvailable = sessionStorage.getItem(PENDING_SAVE_KEY) === recovery;
        } catch { /* Keep the unsaved state in memory and warn before navigation. */ }
        showSaveWarning();
      }
      console.error("Life RPG local save failed", lastError);
      try {
        window.dispatchEvent(new CustomEvent("life-rpg:local-save-error", { detail: { source, error: String(lastError?.message || lastError || "Save failed") } }));
      } catch { /* no-op */ }
      if (typeof showToast === "function") showToast(options.recoverOnFailure === false
        ? "Save could not be replaced. Your previous progress is still active."
        : "Local save failed. Please export your progress before closing this tab.");
      return false;
    }

    localSavePending = false;
    localRecoveryAvailable = false;
    try { sessionStorage.removeItem(PENDING_SAVE_KEY); } catch { /* A matching main save remains authoritative. */ }
    document.getElementById("localSaveWarning")?.remove();

    try { renderDevOutput(); } catch (error) { console.warn("Save debug display failed", error); }

    if (localSaveMigratedFromLegacy) {
      localSaveMigratedFromLegacy = false;
      setTimeout(() => {
        if (typeof showToast === "function") showToast("Local save storage upgraded · your data is preserved in the new compact format.");
      }, 0);
    }

    if (!options.suppressCloud) {
      const detail = { source, background: Boolean(options.suppressUiRefresh), contentChanged: wasPending || raw !== previousRaw };
      // Cloud persistence must still hear about quiet/background saves, but most UI
      // modules should not rebuild themselves for metadata-only background syncs.
      window.dispatchEvent(new CustomEvent("life-rpg:state-persisted", { detail }));
      if (!options.suppressUiRefresh) {
        window.dispatchEvent(new CustomEvent("life-rpg:state-saved", { detail }));
      }
    }
    return true;
  }

  // P1d: a wallet adjustment is not an earned reward or a purchase.
  const COIN_RESET_ID = "refocus-p1d-coin-reset-v1";

  function coinResetContext() {
    const cloud = window.LifeRPGCloudStatus?.snapshot?.();
    if (localSavePending || localSaveDecodeFailure) throw new Error("Save your current progress first.");
    if (!cloud?.settled || window.LifeRPGCloudLocalOnly) throw new Error("Reconnect and wait for save sync before resetting.");
    if (cloud.uid && !cloud.ready) throw new Error("Resolve the cloud save conflict or wait for sync first.");
    if (localStorage.getItem(STORAGE_KEY) !== lastPersistedRaw) throw new Error("Another tab changed the save. Reload before resetting.");
    return { uid: cloud.uid || null, coins: state.coins };
  }

  function downloadCoinResetBackup(payload) {
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "life-rpg-before-coin-reset-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resetCoinsOnce(expected) {
    if (state.rewardLedger?.coinBalanceAdjustment != null) return { status: "already-applied" };
    const context = coinResetContext();
    if (!expected || expected.uid !== context.uid || expected.coins !== context.coins) throw new Error("Account or wallet changed. Review the current balance again.");
    if (!Number.isSafeInteger(context.coins) || context.coins < 0 || !Array.isArray(state.rewardLedger?.events)) throw new Error("Invalid wallet or reward history; no reset performed.");
    const before = state.coins;
    const at = new Date().toISOString();
    const backupPayload = JSON.stringify({ format: "LifeRPGSave", schemaVersion: 7, exportedAt: at, state: persistenceStateSnapshot() });
    // The full portable backup is downloaded, and a compressed recovery copy is
    // verified locally before touching the save. Never overwrite an earlier rollback.
    const backupKey = "lifeRpgCoinResetBackupV1:" + encodeURIComponent(context.uid || "local");
    const backupRaw = serializeLocalState(persistenceStateSnapshot());
    let backedUp = false;
    for (const storageName of ["localStorage", "sessionStorage"]) {
      try {
        const storage = window[storageName];
        storage.setItem(backupKey, backupRaw);
        if (storage.getItem(backupKey) === backupRaw) { backedUp = true; break; }
      } catch (_) { /* Try the other storage area before aborting. */ }
    }
    if (!backedUp) throw new Error("Could not verify a backup. No coins were changed. Export your save and free browser storage first.");
    downloadCoinResetBackup(backupPayload);
    // Recheck the confirmed balance/account and persisted revision synchronously.
    const finalContext = coinResetContext();
    if (finalContext.uid !== context.uid || finalContext.coins !== before) throw new Error("Account or wallet changed. Review again.");
    state.coins = 0;
    state.rewardLedger.coinBalanceAdjustment = { id: COIN_RESET_ID, type: "balance-adjustment", before, after: 0, delta: before ? -before : 0, at };
    if (!saveState({ source: "shop-coin-reset-p1d", recoverOnFailure: false, suppressUiRefresh: true })) {
      state.coins = before;
      delete state.rewardLedger.coinBalanceAdjustment;
      return { status: "save-failed" };
    }
    return { status: "applied", before };
  }

  function replaceState(nextState, options = {}) {
    if (!nextState || typeof nextState !== "object") return false;

    const previousState = state;
    try {
      // Migration may mutate nested fields; never share them with the old state.
      state = mergeState(defaultState(), JSON.parse(JSON.stringify(nextState)));

      if ("apartment" in state.locations) {
        delete state.locations.apartment;
      }

      if (state.flags.LOCATION_SHARED_APARTMENT_INTRODUCED) state.locations.sharedApartment = true;
      if (state.flags.MINA_REAL_COFFEE_COMPLETE) state.locations.cafe = true;
      if (state.flags.MINA_KNOWS_COMMUTE_BAD) state.locations.station = true;
      if (state.flags.LOCATION_GYM_INTRODUCED) state.locations.gym = true;
      if (state.flags.LOCATION_AGENCY_INTRODUCED) state.locations.agency = true;
      if (state.flags.LOCATION_KONBINI_INTRODUCED) state.locations.konbini = true;
      if (state.flags.LOCATION_GROCERY_INTRODUCED) state.locations.grocery = true;
      if (state.flags.LOCATION_PARK_INTRODUCED) state.locations.park = true;
      if (!state.flags.LOCATION_DISTRICT_INTRODUCED) state.locations.district = false;
      if (state.flags.SHARED_APARTMENT_IS_HOME || state.flags.DYNARIOT_MOVE_IN_COMPLETE) state.locations.currentHome = false;

      migrateQuestReferencesInState();
      migrateCapabilityCurve();
      ensureProgressionState();
      migrateLegacyRewardLedger();
      migrateCoinEconomyV306();
      state.version = 9;
      if (!saveState({ suppressCloud: Boolean(options.suppressCloud), source: options.source || "replace", recoverOnFailure: false })) {
        state = previousState;
        refreshRewardResourceNumbers();
        return false;
      }
    } catch (error) {
      state = previousState;
      refreshRewardResourceNumbers();
      console.error("Life RPG save replacement failed", error);
      return false;
    }
    renderAll();
    return true;
  }

  function showSaveWarning() {
    let notice = document.getElementById("localSaveWarning");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "localSaveWarning";
      notice.setAttribute("role", "alert");
      notice.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:10000;padding:12px;background:#fff0df;color:#3c2630;";
      const text = document.createElement("span");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Export current progress";
      button.addEventListener("click", () => {
        const payload = { format: "LifeRPGSave", schemaVersion: 7, exportedAt: new Date().toISOString(), state: persistenceStateSnapshot() };
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "life-rpg-recovery-save.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
      notice.append(text, button);
      document.body.append(notice);
    }
    notice.firstChild.textContent = localRecoveryAvailable
      ? "Your latest changes have a recovery copy for reloads in this tab. They are not saved permanently or synced. Export before closing. "
      : "Your latest changes are only in memory. Reloading or closing can lose them. Export now. ";
  }

  function populateFormOptions() {
    const realmSelect = byId("newQuestRealm");
    realmSelect.innerHTML = Object.keys(REALM_META)
      .map(realm => `<option>${escapeHtml(realm)}</option>`)
      .join("");

    const statSelect = byId("newQuestStat");
    statSelect.innerHTML = Object.entries(STAT_META)
      .map(([key, meta]) => `<option value="${key}">${meta.icon} ${meta.label}</option>`)
      .join("");

    if (els.externalTaskRealm) {
      els.externalTaskRealm.innerHTML = Object.keys(REALM_META)
        .map(realm => `<option>${escapeHtml(realm)}</option>`)
        .join("");
      els.externalTaskRealm.value = "Work";
    }
  }

  function bindNavigation() {
    document.querySelectorAll(".nav-button").forEach(button => {
      button.addEventListener("click", () => showView(button.dataset.view));
    });

    document.querySelectorAll("[data-view-target]").forEach(button => {
      button.addEventListener("click", () => showView(button.dataset.viewTarget));
    });
  }

  function showView(viewName) {
    if (!viewName || byId(`view-${viewName}`)?.classList.contains("active")) return;
    document.querySelectorAll(".view").forEach(view => view.classList.remove("active"));
    document.querySelectorAll(".nav-button").forEach(button => button.classList.remove("active"));

    byId(`view-${viewName}`)?.classList.add("active");
    document.querySelector(`.nav-button[data-view="${viewName}"]`)?.classList.add("active");
    window.dispatchEvent(new CustomEvent("life-rpg:view-changed", {detail:{view:viewName}}));

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function bindActions() {
    byId("addQuestButton").addEventListener("click", openCreateQuestDialog);

    byId("saveQuestButton").addEventListener("click", event => {
      event.preventDefault();
      createQuestFromForm(false);
    });

    byId("saveQuestAnotherButton")?.addEventListener("click", event => {
      event.preventDefault();
      createQuestFromForm(true);
    });

    byId("newQuestXPMode")?.addEventListener("change", updateQuestModeFields);

    byId("confirmCompleteButton").addEventListener("click", event => {
      event.preventDefault();
      if (!els.completeForm.reportValidity()) return;

      const result=completeQuest(
        els.completeQuestId.value,
        Number(els.actualUnits.value),
        {activityDate:els.completeActivityDate?.disabled?undefined:els.completeActivityDate?.value}
      );
      if(result)els.completeDialog.close();
    });

    els.actualUnits.addEventListener("input", updateCompletePreview);
    els.completeActivityDate?.addEventListener("change",updateCompletePreview);

    els.questSearch.addEventListener("input", () => {
      activeQuestSearch = els.questSearch.value.trim().toLowerCase();
      renderQuestLibrary();
    });

    els.profileBirthDate?.addEventListener("change", () => {
      const value = String(els.profileBirthDate.value || "").trim();
      if (value && !isValidBirthDate(value)) {
        showToast("Choose a valid birth date that is not in the future.");
        renderProfileMeta();
        return;
      }
      state.profile ||= { birthDate: "" };
      state.profile.birthDate = value;
      saveState({ source: "profile-birth-date" });
      renderProfileMeta();
      showToast(value ? `Profile updated · age ${calculateAge(value)}` : "Birth date cleared.");
    });

    els.devModeToggle.addEventListener("change", () => {
      state.devMode = els.devModeToggle.checked;
      saveState();
      renderDevArea();
    });

    byId("testHomeUpgrade").addEventListener("click", () => {
      state.flags.LOCATION_SHARED_APARTMENT_INTRODUCED = true;
      state.flags.SHARED_APARTMENT_IS_HOME = true;
      state.flags.DYNARIOT_MOVE_IN_COMPLETE = true;
      state.locations.currentHome = false;
      state.locations.sharedApartment = true;
      saveState();
      renderAll();
      showToast("Opaque narrative home flag simulated.");
    });

    byId("testMinaContact").addEventListener("click", () => {
      state.flags.CONTACT_A_UNLOCKED = true;
      state.contacts.CONTACT_A = true;
      saveState();
      renderAll();
      showToast("Opaque contact flag simulated.");
    });

    byId("externalTaskButton")?.addEventListener("click", openExternalTaskDialog);
    els.externalTaskEffort?.addEventListener("change", updateExternalTaskPreview);
    els.externalTaskRealm?.addEventListener("change", () => { populateExternalTaskSkills(); updateExternalTaskPreview(); });
    byId("confirmExternalTaskButton")?.addEventListener("click", event => {
      event.preventDefault();
      if (!els.externalTaskForm?.reportValidity()) return;
      const result = completeExternalTask({ showOverlay: false });
      if (!result) return;
      showExternalTaskChainStatus(result);
      els.externalTaskName.value = "";
      updateExternalTaskPreview();
      window.setTimeout(() => els.externalTaskName?.focus(), 20);
    });

    byId("confirmExternalTaskDoneButton")?.addEventListener("click", event => {
      event.preventDefault();
      if (!els.externalTaskForm?.reportValidity()) return;
      completeExternalTask({ showOverlay: true });
      els.externalTaskDialog?.close();
    });

    els.locationGrid?.addEventListener("click", event => {
      const button = event.target.closest?.("[data-world-location]");
      if (!button || button.disabled) return;
      openWorldLocation(button.dataset.worldLocation);
    });

    byId("closeWorldLocationOverlay")?.addEventListener("click", closeWorldLocation);
    els.worldLocationOverlay?.addEventListener("click", event => {
      if (event.target === els.worldLocationOverlay) closeWorldLocation();
      const action = event.target.closest?.("[data-world-interaction]");
      if (!action || action.disabled) return;
      const opened = window.LifeRPGStoryUI?.openWorldInteraction?.(
        action.dataset.worldInteraction,
        action.dataset.worldInteractionId,
        action.dataset.worldPersonId || null
      );
      if (opened) closeWorldLocation();
    });

    byId("closeClearOverlay").addEventListener("click", () => {
      els.clearOverlay.classList.add("hidden");
    });

    els.clearOverlay.addEventListener("click", event => {
      if (event.target === els.clearOverlay) {
        els.clearOverlay.classList.add("hidden");
      }
    });
  }

  function renderDateAndGreeting() {
    const now = new Date();

    els.dateLine.textContent = new Intl.DateTimeFormat("en", {
      weekday: "long",
      month: "long",
      day: "numeric"
    }).format(now).toUpperCase();

    const hour = now.getHours();

    if (hour < 12) {
      els.greeting.textContent = "Good morning.";
    } else if (hour < 18) {
      els.greeting.textContent = "Good afternoon.";
    } else {
      els.greeting.textContent = "Welcome home.";
    }
  }

  function renderAll() {
    renderResources();
    renderProfileMeta();
    renderLoadout();
    renderHome();
    renderSocialPulse();
    renderExternalTaskSummary();
    renderStats();
    renderRealmCards();
    renderRealmFilters();
    renderQuestLibrary();
    renderWorld();
    renderMemories();
    renderGrowthOverview();
    renderDevArea();
    window.dispatchEvent(new CustomEvent("life-rpg:render"));
  }

  function renderResources() {
    const levelInfo = getLevelInfo(state.characterXP);
    const todayCount = getTodayRewardActionCount();

    els.levelValue.textContent = levelInfo.level;
    els.storyEnergyValue.textContent = formatEnergy(state.storyEnergy);
    els.storyEnergyValueLarge.textContent = formatEnergy(state.storyEnergy);
    els.coinsValue.textContent = state.coins;
    if (els.coinsMoneyValue) els.coinsMoneyValue.textContent = formatCoinValue(state.coins);

    els.xpLabel.textContent = `${levelInfo.intoLevel} / ${levelInfo.required}`;
    els.xpBar.style.width = `${levelInfo.percent}%`;

    els.characterStatusLine.textContent =
      `Civilian · Teacher · Level ${levelInfo.level}`;

    if (todayCount === 0) {
      els.rhythmLine.textContent = "One meaningful action is enough to make today count.";
    } else if (todayCount === 1) {
      els.rhythmLine.textContent = "Today already counts. Everything after this is extra.";
    } else {
      els.rhythmLine.textContent = `${todayCount} meaningful actions today. You do not need to maximize the bar.`;
    }

    const sharedApartmentIsHome = Boolean(state.flags?.SHARED_APARTMENT_IS_HOME || state.flags?.DYNARIOT_MOVE_IN_COMPLETE);
    els.homeSubtitle.textContent = sharedApartmentIsHome
      ? "The shape of home has changed. Your real-life quests still decide how Luca grows."
      : "You do not have to win the whole day. Pick the next thing that fits the life you actually have.";
  }

  function renderLoadout() {
    const selected = getAllQuests()
      .filter(quest => state.selectedQuestIds.includes(quest.id))
      .sort((a, b) => (ENERGY_RANK[a.energy] ?? 99) - (ENERGY_RANK[b.energy] ?? 99));

    els.loadoutCount.textContent = `${selected.length} selected`;
    els.emptyLoadout.classList.toggle("hidden", selected.length > 0);
    els.loadout.classList.toggle("hidden", selected.length === 0);

    if (!selected.length) {
      els.loadout.innerHTML = "";
      return;
    }

    els.loadout.innerHTML = selected.map(loadoutQuestHtml).join("");
    bindQuestButtons(els.loadout);
  }

  function nativeQuestActionMarkup(quest) {
    const info = window.LifeRPGNativeActions?.actionInfoForQuest?.(quest);
    if (!info) return "";
    return `<button class="primary-button" data-native-quest-launch="${escapeHtml(quest.id)}" data-native-quest-origin="quest-board" type="button">${escapeHtml(info.label)}</button><span class="native-action-badge-v314s">${escapeHtml(info.badge || "IN-APP")}</span>`;
  }

  function loadoutQuestHtml(quest) {
    const todayUnits = getTodayUnitsForQuest(quest.id);
    const target = questTarget(quest);
    const batch = isBatchQuest(quest);
    const batchProgress = batch ? batchQuestProgress(quest) : null;
    const displayedUnits = batch ? batchProgress.remainder : todayUnits;
    const progress = Math.min(100, (displayedUnits / target) * 100);
    const availability = getQuestAvailability(quest);
    const stat = quest.stat;

    return `
      <article class="quest-row" data-priority="${escapeHtml(energyStyleKey(quest))}">
        <div class="quest-accent"></div>

        <div class="quest-main">
          <div class="quest-meta">
            <span>${escapeHtml(quest.energy || "Normal")}</span>
            <span>${escapeHtml(quest.realm)}</span>
            <span>${escapeHtml(quest.frequency || "Repeatable")}</span>
          </div>

          <div class="quest-title">${escapeHtml(quest.name)}</div>

          <div class="quest-reward-line">
            <span>${batch ? `${trimNumber(displayedUnits)} / ${trimNumber(target)} ${escapeHtml(questUnitLabel(quest))} to next reward` : `${trimNumber(todayUnits)} / ${trimNumber(target)} ${escapeHtml(questUnitLabel(quest))}`}</span>
            <span>⚔️ ${Number(quest.xp || 0)} XP${batch ? ` · ${formatEnergy(Number(quest.storyEnergyAtTarget || 0))} 🔥 / batch` : ""}</span>
            <span>${STAT_META[stat]?.icon || "✨"} ${escapeHtml(STAT_META[stat]?.label || stat)}</span>
            ${availability.available ? "" : `<span>⏳ ${escapeHtml(availability.reason)}</span>`}
          </div>

          <div class="progress" style="margin-top:9px">
            <span style="width:${progress}%"></span>
          </div>
        </div>

        <div class="quest-actions ${isMinuteQuestForTimer(quest) ? "universal-timer-actions-v311" : ""}">
          ${availability.available && nativeQuestActionMarkup(quest) ? nativeQuestActionMarkup(quest) : (isMinuteQuestForTimer(quest) && availability.available ? questTimerActionsMarkup(quest, availability, todayUnits, { compact: true }) : `<button class="primary-button complete-quest-button" data-quest-id="${quest.id}" ${availability.available || (canDateQuest(quest)&&(!quest.manualStatus||quest.manualStatus==="Available")&&quest.frequency!=="One-Time") ? "" : "disabled"}>${availability.available ? "Log" : canDateQuest(quest)&&(!quest.manualStatus||quest.manualStatus==="Available")&&quest.frequency!=="One-Time"?"Log past date":"Waiting"}</button>`)}
          ${availability.available && nativeQuestActionMarkup(quest) ? `<button class="text-button complete-quest-button" data-quest-id="${quest.id}">Log manually</button>` : (isMinuteQuestForTimer(quest) && availability.available ? `<button class="text-button complete-quest-button" data-quest-id="${quest.id}">Log manually</button>` : "")}
          <button class="secondary-button habit-promote-quest-v32" type="button" data-habit-promote-quest="${escapeHtml(quest.id)}">↻ Als Habit</button>
          ${window.LifeRPGDaily?.questPreferenceMarkup?.(quest.id)||""}
          <button class="secondary-button remove-loadout-button" data-quest-id="${quest.id}">Remove</button>
        </div>
      </article>
    `;
  }

  function renderHome() {
    const sharedHome = Boolean(state.flags?.SHARED_APARTMENT_IS_HOME || state.flags?.DYNARIOT_MOVE_IN_COMPLETE);

    if (sharedHome) {
      const hub = window.LifeRPGStoryUI?.getSharedApartmentHubDetails?.() || null;
      els.homeName.textContent = "Shared Apartment";
      els.homeDescription.textContent =
        "Home is becoming a living place, not a static card. Presence, little moments and room activity can change with the day.";

      if (els.homeHouseholdStatus) {
        els.homeHouseholdStatus.classList.remove("hidden");
        const residents = hub?.residents || [];
        els.homeHouseholdStatus.innerHTML = `
          <div class="home-household-summary-v314aw"><span>🏠</span><strong>${escapeHtml(hub?.summary || "Checking who's around…")}</strong><small>${escapeHtml(worldDaypartLabel())} · no obligation to interact</small><button class="mini-nav-button home-open-world-v314bf" type="button" data-home-world-open="sharedApartment">Open apartment ›</button></div>
          <div class="home-resident-row-v314aw">
            ${residents.map(person => `
              <span class="home-resident-chip-v314aw ${person.home ? "is-home" : "is-away"}">
                <i>${person.id === "bakugo" ? "✦" : "◆"}</i><b>${escapeHtml(person.name)}</b><small>${escapeHtml(person.label || (person.home ? "Home" : "Out"))}</small>
              </span>`).join("")}
          </div>
          ${(() => {
            const kept = window.LifeRPGGifts?.keptSummary?.() || [];
            return kept.length ? `<div class="home-keepsake-note-v314ay"><span>🎁</span><span><strong>Little things have started to stay.</strong><br>${kept.map(escapeHtml).join(" · ")}</span></div>` : "";
          })()}`;
      }

      els.homeHouseholdStatus?.querySelector?.("[data-home-world-open]")?.addEventListener("click", event => {
        event.preventDefault();
        openWorldLocation(event.currentTarget.dataset.homeWorldOpen || "sharedApartment");
      });

      const rooms = hub?.rooms || [
        { id:"living", icon:"🛋️", label:"Living Room", summary:"Shared space", actionCount:0, presences:[] },
        { id:"kitchen", icon:"☕", label:"Kitchen", summary:"Shared space", actionCount:0, presences:[] },
        { id:"bedroom", icon:"🌸", label:"Your Room", summary:"Private", actionCount:0, presences:[] },
        { id:"balcony", icon:"🌿", label:"Balcony", summary:"Shared space", actionCount:0, presences:[] }
      ];
      els.roomGrid.innerHTML = rooms.map(room => roomHtml(room.id, room.icon, room.label, room.summary, {
        people: (room.presences || []).map(person => person.name),
        actionCount: Number(room.actionCount || 0),
        live: Boolean(room.available || (room.presences || []).length)
      })).join("");
    } else {
      els.homeName.textContent = "Current Apartment";
      els.homeDescription.textContent =
        "Small, familiar, and unfortunately much too far from work.";
      els.homeHouseholdStatus?.classList.add("hidden");
      if (els.homeHouseholdStatus) els.homeHouseholdStatus.innerHTML = "";

      els.roomGrid.innerHTML = [
        roomHtml("current-main", "🛋️", "Living Space", "Home"),
        roomHtml("current-desk", "📚", "Desk", "Work / hobbies"),
        roomHtml("current-kitchen", "☕", "Kitchen", "Home"),
        roomHtml("current-bed", "🌙", "Bedroom", "Private")
      ].join("");
    }

    els.roomGrid.querySelectorAll(".room-button").forEach(button => {
      button.addEventListener("click", () => {
        if (sharedHome) {
          openWorldLocation("sharedApartment", { roomId: button.dataset.roomId });
          return;
        }
        els.roomMessage.classList.remove("hidden");
        els.roomMessage.textContent = "A familiar corner of the old apartment. The Shared Apartment becomes the real home hub after the move-in.";
      });
    });
  }

  function roomHtml(id, icon, name, stateLabel, options = {}) {
    const people = Array.isArray(options.people) ? options.people.filter(Boolean) : [];
    const actionCount = Math.max(0, Number(options.actionCount || 0));
    const live = Boolean(options.live);
    const detail = people.length
      ? people.join(" · ")
      : actionCount
        ? `${actionCount} moment${actionCount === 1 ? "" : "s"} available`
        : stateLabel;
    return `
      <button class="room-button ${live ? "is-live-v314aw" : ""}" data-room-id="${escapeHtml(id)}">
        <span class="room-icon">${icon}</span>
        <strong>${escapeHtml(name)}</strong>
        <small>${escapeHtml(detail)}</small>
        ${actionCount ? `<b class="room-live-badge-v314aw">${actionCount} ✦</b>` : ""}
      </button>
    `;
  }

  function renderSocialPulse() {
    const knownContacts = Object.keys(state.contacts).filter(key => state.contacts[key]);

    if (!knownContacts.length) {
      els.socialPulse.innerHTML = `
        <div class="pulse-card">
          <span class="pulse-icon">✦</span>
          <div>
            <strong>Your social world can grow.</strong>
            <p>Contacts, messages and spontaneous interactions unlock through story and relationship history.</p>
          </div>
        </div>
      `;
      return;
    }

    els.socialPulse.innerHTML = `
      <div class="pulse-card">
        <span class="pulse-icon">💬</span>
        <div>
          <strong>${knownContacts.length} contact ${knownContacts.length === 1 ? "is" : "are"} available.</strong>
          <p>${state.devMode
            ? `Opaque contact state: ${knownContacts.join(", ")}`
            : "Someone you know can now appear in social systems. Exact future interactions remain hidden."}</p>
        </div>
      </div>
    `;
  }

  function renderStats() {
    const sorted = Object.entries(state.stats)
      .sort((a, b) => b[1] - a[1]);

    const mini = sorted.slice(0, 4);

    els.miniStats.innerHTML = mini.map(([key, xp]) => statTileHtml(key, xp)).join("");
    els.fullStats.innerHTML = Object.entries(state.stats)
      .map(([key, xp]) => fullStatHtml(key, xp))
      .join("");
  }

  function statTileHtml(key, xp) {
    const meta = STAT_META[key];
    const info = statLevelInfo(xp);

    return `
      <article class="stat-tile">
        <div class="stat-tile-header">
          <span>${meta.icon} ${meta.label}</span>
          <strong>Lv. ${info.level}</strong>
        </div>
        <div class="progress"><span style="width:${info.percent}%"></span></div>
        <small>${info.intoLevel} / ${info.required} XP</small>
      </article>
    `;
  }

  function fullStatHtml(key, xp) {
    const meta = STAT_META[key];
    const info = statLevelInfo(xp);

    return `
      <article class="full-stat-card">
        <div class="full-stat-header">
          <span>${meta.icon} <strong>${meta.label}</strong></span>
          <span>Lv. ${info.level}</span>
        </div>
        <div class="progress"><span style="width:${info.percent}%"></span></div>
        <small>${info.intoLevel} / ${info.required} XP</small>
      </article>
    `;
  }

  function renderRealmCards() {
    els.realmCards.innerHTML = Object.entries(state.realms)
      .map(([realm, xp]) => {
        const info = window.LifeRPGSkills?.getEffectiveRealmRankInfo?.(realm) || realmRankInfo(xp);
        return `
          <article class="realm-card">
            <div class="realm-card-heading-v181">
              <span>${REALM_META[realm]?.icon || "✦"} ${escapeHtml(realm)}</span>
              <strong>Rank ${info.level}</strong>
            </div>
            <div class="progress"><span style="width:${info.percent}%"></span></div>
            <small>${info.blocked ? escapeHtml(info.nextLabel) : `${info.intoLevel} / ${info.required} XP to next rank${info.requirement?.needed ? ` · ${escapeHtml(info.requirement.label)}` : ""}`}</small>
          </article>
        `;
      })
      .join("");
  }

  function renderRealmFilters() {
    const realms = Object.keys(REALM_META);
    els.realmFilters.innerHTML = [
      `<button class="filter-chip ${activeRealmFilter === "All" ? "active" : ""}" data-realm-filter="All">All</button>`,
      ...realms.map(realm => `
        <button class="filter-chip ${activeRealmFilter === realm ? "active" : ""}" data-realm-filter="${escapeHtml(realm)}">
          ${REALM_META[realm].icon} ${escapeHtml(realm)}
        </button>
      `)
    ].join("");

    els.realmFilters.querySelectorAll("[data-realm-filter]").forEach(button => {
      button.addEventListener("click", () => {
        activeRealmFilter = button.dataset.realmFilter;
        renderRealmFilters();
        renderQuestLibrary();
      });
    });
  }

  function isMinuteQuestForTimer(quest) {
    const unit = String(quest?.unitLabel || "").toLowerCase();
    return /(?:^|\b)(?:min|minute|minutes)(?:\b|$)/.test(unit) && questTarget(quest) > 0;
  }

  function formatActionTimerClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return hours ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function questTimerActionsMarkup(quest, availability, todayUnits = 0, { compact = false } = {}) {
    if (!isMinuteQuestForTimer(quest) || !availability?.available) return "";
    const active = window.LifeRPGTime?.getActive?.();
    const target = Math.max(1, Number(questTarget(quest) || 1));
    const remaining = Math.max(1, target - Math.max(0, Number(todayUnits || 0)));
    const same = active?.linkedQuestId === quest.id && ["action", "focus"].includes(active?.mode);
    if (same) {
      const activeTarget = Math.max(1, Number(active.targetMinutes || remaining));
      return `<div class="daily-action-timer-v306a universal-action-timer-v311 ${compact ? "compact" : ""}" data-universal-timer-live="quest:${escapeHtml(quest.id)}">
        <div><small data-universal-timer-kicker>MINIMUM REMAINING</small><strong data-universal-timer-clock>${formatActionTimerClock(activeTarget * 60)}</strong><span data-universal-timer-status>${trimNumber(activeTarget)} minutes completes this Quest.</span></div>
        <button class="primary-button" data-universal-timer-finish type="button">Stop & log time</button>
        <button class="text-button" data-universal-timer-cancel type="button">Cancel</button>
      </div>`;
    }
    if (active) return `<button class="secondary-button" type="button" disabled>◷ Another timer is running</button>`;
    const label = quest.systemRole === "focus-work" ? `▶ Start Focus ${trimNumber(remaining)}m` : `▶ Start ${trimNumber(remaining)}m`;
    return `<button class="primary-button universal-timer-start-v311" data-universal-quest-timer-start="${escapeHtml(quest.id)}" data-universal-timer-minutes="${remaining}" type="button">${label}</button>`;
  }

  function renderQuestLibrary() {
    const filtered = getAllQuests()
      .filter(quest => quest.manualStatus !== "Archived")
      .filter(quest => activeRealmFilter === "All" || quest.realm === activeRealmFilter)
      .filter(quest => !activeQuestSearch || quest.name.toLowerCase().includes(activeQuestSearch))
      .sort((a, b) => {
        const energyDiff = (ENERGY_RANK[a.energy] ?? 99) - (ENERGY_RANK[b.energy] ?? 99);
        return energyDiff || a.name.localeCompare(b.name);
      });

    if (!filtered.length) {
      els.questLibrary.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">🔎</span>
          <strong>No matching quests.</strong>
          <p>Try another Realm or search term.</p>
        </div>
      `;
      return;
    }

    els.questLibrary.innerHTML = filtered.map(quest => {
      const selected = state.selectedQuestIds.includes(quest.id);
      const todayUnits = getTodayUnitsForQuest(quest.id);
      const target = questTarget(quest);
      const availability = getQuestAvailability(quest);
      const variable = isVariableQuest(quest);
      const batch = isBatchQuest(quest);
      const coinPreview = questCoinBase(quest);
      const planningMinutes = questPlanningMinutes(quest);
      const effortLabel = planningEffortFromEnergy(quest.energy) === "low" ? "Low effort" : planningEffortFromEnergy(quest.energy) === "high" ? "High effort" : "Medium effort";
      const extraMeta = [effortLabel, planningMinutes ? `~${planningMinutes} min` : null, quest.hobbyLane, quest.questType].filter(Boolean);

      return `
        <article class="library-card ${selected ? "selected" : ""}">
          <div class="quest-meta">
            <span>${escapeHtml(quest.energy || "Normal")}</span>
            <span>${escapeHtml(quest.realm)}</span>
            <span>${escapeHtml(quest.frequency || "Repeatable")}</span>
            <span>${batch ? "Reward every N units" : variable ? "Variable by Units" : "Fixed"}</span>
          </div>

          <h3>${escapeHtml(quest.name)}</h3>

          <p class="card-copy">
            ${batch
              ? `${Number(quest.xp || 0)} XP + ${formatEnergy(Number(quest.storyEnergyAtTarget || 0))} 🔥 every ${trimNumber(target)} ${escapeHtml(questUnitLabel(quest))}. Partial progress carries over.`
              : variable
                ? `${Number(quest.xp || 0)} XP at ${trimNumber(target)} ${escapeHtml(questUnitLabel(quest))}. Actual XP scales with the units you log.`
                : `${Number(quest.xp || 0)} XP for completing the quest.`}
            ${quest.cooldownDays ? ` Cooldown: ${trimNumber(quest.cooldownDays)} day${Number(quest.cooldownDays) === 1 ? "" : "s"}.` : ""}
            ${extraMeta.length ? ` ${escapeHtml(extraMeta.join(" · "))}.` : ""}
          </p>

          <div class="quest-reward-line">
            <span>Today: ${trimNumber(todayUnits)} ${escapeHtml(questUnitLabel(quest))}</span>
            ${batch ? `<span>Next reward: ${trimNumber(batchQuestProgress(quest).remainder)} / ${trimNumber(target)}</span>` : ""}
            <span>🪙 ~${batch ? 0 : coinPreview}</span>
            <span>${STAT_META[quest.stat]?.icon || "✨"} ${escapeHtml(STAT_META[quest.stat]?.label || quest.stat)}</span>
            ${quest.offDutyDeck ? `<span>🌙 Off-Duty</span>` : ""}
          </div>

          <footer>
            <small class="muted">${availability.available
              ? (selected ? "In today's loadout" : "Ready")
              : escapeHtml(availability.reason)}</small>
            <div class="library-actions ${isMinuteQuestForTimer(quest) ? "universal-timer-actions-v311" : ""}">
              <button type="button" class="secondary-button habit-promote-quest-v32" data-habit-promote-quest="${escapeHtml(quest.id)}">↻ Als Habit</button>
          ${window.LifeRPGDaily?.questPreferenceMarkup?.(quest.id)||""}
              <button
                class="secondary-button toggle-loadout-button ${selected ? "selected-button" : ""}"
                data-quest-id="${quest.id}">
                ${selected ? "✓ Today" : "+ Today"}
              </button>
              ${availability.available && nativeQuestActionMarkup(quest) ? nativeQuestActionMarkup(quest) : (isMinuteQuestForTimer(quest) && availability.available ? questTimerActionsMarkup(quest, availability, todayUnits, { compact: true }) : `<button class="primary-button complete-quest-button" data-quest-id="${quest.id}" ${availability.available || (canDateQuest(quest)&&(!quest.manualStatus||quest.manualStatus==="Available")&&quest.frequency!=="One-Time") ? "" : "disabled"}>${availability.available ? "Log" : canDateQuest(quest)&&(!quest.manualStatus||quest.manualStatus==="Available")&&quest.frequency!=="One-Time"?"Log past date":"Waiting"}</button>`)}
              ${availability.available && nativeQuestActionMarkup(quest) ? `<button class="text-button complete-quest-button" data-quest-id="${quest.id}">Log manually</button>` : (isMinuteQuestForTimer(quest) && availability.available ? `<button class="text-button complete-quest-button" data-quest-id="${quest.id}">Log manually</button>` : "")}
            </div>
          </footer>
        </article>
      `;
    }).join("");

    bindQuestButtons(els.questLibrary);
  }

  function bindQuestButtons(container) {
    container.querySelectorAll(".complete-quest-button").forEach(button => {
      button.addEventListener("click", () => openCompleteDialog(button.dataset.questId));
    });

    container.querySelectorAll(".toggle-loadout-button").forEach(button => {
      button.addEventListener("click", () => toggleLoadout(button.dataset.questId));
    });

    container.querySelectorAll(".remove-loadout-button").forEach(button => {
      button.addEventListener("click", () => toggleLoadout(button.dataset.questId, false));
    });
  }

  function toggleLoadout(questId, forceState = null) {
    const currentlySelected = state.selectedQuestIds.includes(questId);
    const shouldSelect = forceState === null ? !currentlySelected : forceState;

    if (shouldSelect && !currentlySelected) {
      state.selectedQuestIds.push(questId);
    }

    if (!shouldSelect) {
      state.selectedQuestIds = state.selectedQuestIds.filter(id => id !== questId);
    }

    saveState();
    renderLoadout();
    renderQuestLibrary();
  }

  function resetCreateQuestForm(defaults = {}) {
    els.questForm.reset();
    byId("newQuestTarget").value = 1;
    byId("newQuestXP").value = 20;
    byId("newQuestUnitLabel").value = defaults.unitLabel || "task";
    byId("newQuestEnergy").value = defaults.energy || "Normal";
    byId("newQuestPlanningMinutes").value = Number.isFinite(Number(defaults.planningMinutes)) ? String(defaults.planningMinutes) : "20";
    byId("newQuestFrequency").value = defaults.frequency || "Repeatable";
    byId("newQuestXPMode").value = defaults.xpMode || "Fixed";
    byId("newQuestStoryEnergy").value = Number.isFinite(Number(defaults.storyEnergyAtTarget)) ? String(defaults.storyEnergyAtTarget) : "0.5";
    if (defaults.realm) byId("newQuestRealm").value = defaults.realm;
    if (defaults.stat) byId("newQuestStat").value = defaults.stat;
    updateQuestModeFields();
  }

  function updateQuestModeFields() {
    const mode = byId("newQuestXPMode")?.value || "Fixed";
    byId("newQuestBatchFields")?.classList.toggle("hidden", mode !== "Batch by Units");
  }

  function openCreateQuestDialog() {
    resetCreateQuestForm();
    els.questDialog.showModal();
    window.setTimeout(() => byId("newQuestName")?.focus(), 20);
  }

  function createQuestFromForm(addAnother = false) {
    if (!els.questForm.reportValidity()) return;

    const target = Number(byId("newQuestTarget").value);
    const xp = Number(byId("newQuestXP").value);

    const quest = {
      id: `q-custom-${Date.now()}`,
      custom: true,
      name: byId("newQuestName").value.trim(),
      realm: byId("newQuestRealm").value,
      xpMode: byId("newQuestXPMode").value,
      units: target,
      unitLabel: byId("newQuestUnitLabel").value.trim(),
      xp,
      frequency: byId("newQuestFrequency").value,
      cooldownDays: null,
      energy: byId("newQuestEnergy").value,
      planningEffort: planningEffortFromEnergy(byId("newQuestEnergy").value),
      planningMinutes: Math.max(1, Number(byId("newQuestPlanningMinutes")?.value || 20)),
      manualStatus: "Available",
      sessionSize: planningSessionLabel(Math.max(1, Number(byId("newQuestPlanningMinutes")?.value || 20))),
      offDutyDeck: false,
      hobbyLane: null,
      planningThemes: [],
      coinMultiplier: 1,
      questType: byId("newQuestXPMode").value === "Batch by Units" ? "Unit Batch" : null,
      storyEnergyAtTarget: byId("newQuestXPMode").value === "Batch by Units" ? Math.max(0, Number(byId("newQuestStoryEnergy")?.value || 0)) : 0,
      batchCarryOver: byId("newQuestXPMode").value === "Batch by Units",
      realmXpSource: "Quest",
      stat: byId("newQuestStat").value,
      statAtTarget: Math.max(1, Math.round(xp * .65))
    };

    state.customQuests.push(quest);
    state.selectedQuestIds.push(quest.id);

    saveState();
    renderAll();
    showToast("Quest created and added to today's loadout.");
    if (addAnother) {
      resetCreateQuestForm({
        realm: quest.realm,
        stat: quest.stat,
        energy: quest.energy,
        planningMinutes: quest.planningMinutes,
        frequency: quest.frequency,
        xpMode: quest.xpMode,
        unitLabel: quest.unitLabel,
        storyEnergyAtTarget: quest.storyEnergyAtTarget
      });
      window.setTimeout(() => byId("newQuestName")?.focus(), 20);
    } else {
      els.questDialog.close();
    }
  }

  function canDateQuest(quest) {
    // Guided/native and batch actions retain their own completion contracts.
    return Boolean(quest&&!quest.systemRole&&!isBatchQuest(quest));
  }

  function questActivityDate(value) {
    if(value===undefined||value===null||value==="")return new Date();
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
    const date=new Date(value+"T12:00:00"),today=localDateKey(new Date());
    if(!Number.isFinite(date.getTime())||localDateKey(date)!==value||value>today)return null;
    return value===today?new Date():date;
  }

  function openCompleteDialog(questId) {
    const quest = getQuestById(questId);
    if (!quest) return;

    const availability = getQuestAvailability(quest);
    if (!availability.available && !(canDateQuest(quest)&&(!quest.manualStatus||quest.manualStatus==="Available")&&quest.frequency!=="One-Time")) {
      showToast(availability.reason);
      return;
    }

    const target = questTarget(quest);
    const isVariable = isUnitQuest(quest);

    els.completeQuestId.value = quest.id;
    els.completeQuestTitle.textContent = quest.name;
    if(els.completeActivityDate){
      els.completeActivityDate.value=localDateKey(new Date());
      els.completeActivityDate.max=els.completeActivityDate.value;
      els.completeActivityDate.disabled=!canDateQuest(quest);
      els.completeActivityDate.closest("label")?.classList.toggle("hidden",!canDateQuest(quest));
    }
    els.actualUnits.value = target;
    els.actualUnits.min = target < 1 ? "0.1" : "1";
    els.actualUnits.step = target < 1 ? "0.1" : "1";
    els.actualUnits.disabled = !isVariable;

    updateCompletePreview();
    els.completeDialog.showModal();
  }

  function updateCompletePreview() {
    const quest = getQuestById(els.completeQuestId.value);
    if (!quest) return;

    const target = questTarget(quest);
    const units = Math.max(.1, Number(els.actualUnits.value) || target);
    const activityDate=els.completeActivityDate?.disabled?undefined:els.completeActivityDate?.value;
    const at=questActivityDate(activityDate);
    const availability=getQuestAvailability(quest,{activityDate});
    if(!at||!availability.available){els.completePreview.textContent=availability.reason||"Choose a valid date.";return;}
    const reward = calculateQuestReward(quest, units, at);
    const progress = isBatchQuest(quest) ? reward.batchProgress : null;
    const batchNote = progress
      ? `<div class="library-minimal-note-v16"><span>↻</span><div><strong>${progress.earnedBatches ? `${progress.earnedBatches} reward batch${progress.earnedBatches === 1 ? "" : "es"} reached` : "Progress saved toward the next reward"}</strong><p>${trimNumber(progress.remainder)} / ${trimNumber(progress.batchSize)} ${escapeHtml(questUnitLabel(quest))} will remain after this log.</p></div></div>`
      : "";

    els.completePreview.innerHTML = `
      <div class="reward-box"><strong>${reward.xp}</strong><small>⚔️ XP</small></div>
      <div class="reward-box"><strong>${formatEnergy(reward.storyEnergy)}</strong><small>🔥 Story</small></div>
      <div class="reward-box"><strong>${reward.coins}</strong><small>🪙 Coins</small></div>
      <div class="reward-box"><strong>${reward.statXP}</strong><small>${STAT_META[quest.stat]?.icon || "✨"} Capability XP</small></div>
      ${batchNote}
    `;
  }

  function questStoryEnergyBase(quest, units) {
    if (isBatchQuest(quest)) {
      const progress = batchQuestProgress(quest, units);
      return floor2(Math.max(0, Number(quest.storyEnergyAtTarget || 0)) * progress.earnedBatches);
    }
    const base = {
      "Low Energy": 0.8,
      "Normal": 1.4,
      "Boss": 2.1
    }[quest.energy] ?? 1.4;
    if (!isVariableQuest(quest)) return base;
    const ratio = Math.max(0, Number(units || 0) / questTarget(quest));
    return floor2(base * (window.LifeRPGEconomy?.weighted(ratio, 1) ?? ratio));
  }

  function calculateQuestReward(quest, units, at = new Date()) {
    const target = questTarget(quest);
    const batchProgress = isBatchQuest(quest) ? batchQuestProgress(quest, units) : null;
    const multiplier = batchProgress
      ? batchProgress.earnedBatches
      : isVariableQuest(quest)
        ? Math.max(0, units / target)
        : 1;

    const xp = Math.max(0, Math.round(Number(quest.xp || 0) * (batchProgress ? multiplier : (window.LifeRPGEconomy?.weighted(multiplier,1) ?? multiplier))));
    const statXP = Math.max(0, Math.round(Number(quest.statAtTarget || 1) * multiplier));
    const coins = batchProgress
      ? Math.max(0, Math.round(questCoinBase(quest) * Number(batchProgress.earnedBatches || 0)))
      : Math.max(1, Math.round(questCoinBase(quest) * (window.LifeRPGEconomy?.weighted(multiplier,1) ?? multiplier)));
    const preview = previewActivityReward({
      source: "quest",
      sourceId: quest.id,
      label: quest.name,
      realm: quest.realm,
      capability: quest.stat,
      xp,
      realmXP: xp,
      statXP,
      coins,
      storyEnergyBase: questStoryEnergyBase(quest, units),
      dedupeFamily: dedupeFamilyForQuest(quest),
      at: at.toISOString()
    });

    return { ...preview, requestedXP: xp, requestedStatXP: statXP, requestedCoins: coins, batchProgress };
  }

  function completeQuest(questId, units, options = {}) {
    const quest = getQuestById(questId);
    if (!quest) return null;

    const activityAt=questActivityDate(options.activityDate);
    if(!activityAt){showToast("Choose a valid activity date.");return null;}
    const backfilled=!isSameLocalDay(activityAt,new Date());
    if(backfilled&&!canDateQuest(quest)){showToast("This activity uses its own logging workflow.");return null;}
    const availability = getQuestAvailability(quest,options);
    if (!availability.available) {
      showToast(availability.reason);
      return;
    }

    const normalizedUnits = isUnitQuest(quest)
      ? Math.max(.1, Number(units) || questTarget(quest))
      : questTarget(quest);
    if (window.LifeRPGSmartQuests?.interceptQuestCompletion?.(quest, normalizedUnits, options)) {
      return { pending: true, quest: { ...quest }, units: normalizedUnits };
    }
    const baseReward = calculateQuestReward(quest, normalizedUnits, activityAt);
    // A just-logged household quick action may describe this exact existing
    // cleaning Quest. Keep the Quest completion but never pay twice for one job.
    const recentHomeQuick = !backfilled && quest.realm === "Home" && /10-minute clean/i.test(String(quest.name || ""))
      ? (state.homeQuickActionsV1?.entries || []).slice().reverse().find(entry =>
          entry && !entry.undone && entry.rewardEventId &&
          ["clear-kitchen", "vacuum"].includes(entry.actionId) &&
          Math.abs(Date.now() - new Date(entry.at || 0).getTime()) < 10 * 60 * 1000
        ) || null
      : null;
    const shouldAward = !options.suppressReward && !recentHomeQuick && (!isBatchQuest(quest) || Number(baseReward.batchProgress?.earnedBatches || 0) > 0);
    const reward = shouldAward ? awardActivity({
      source: "quest",
      sourceId: quest.id,
      label: quest.name,
      realm: quest.realm,
      capability: quest.stat,
      xp: baseReward.requestedXP,
      realmXP: baseReward.requestedXP,
      statXP: baseReward.requestedStatXP,
      coins: baseReward.requestedCoins,
      storyEnergyBase: questStoryEnergyBase(quest, normalizedUnits),
      dedupeFamily: dedupeFamilyForQuest(quest),
      at:activityAt.toISOString(),
      metadata: { units: normalizedUnits, unitLabel: questUnitLabel(quest), batchCount: baseReward.batchProgress?.earnedBatches || 0 }
    }) : { xp: 0, realmXP: 0, statXP: 0, storyEnergy: 0, rawStoryEnergy: 0, coins: 0, eventId: null, deduped: false, suppressed: Boolean(options.suppressReward) };
    if (baseReward.batchProgress) reward.batchProgress = baseReward.batchProgress;

    state.completionLog.push({
      id: `log-${Date.now()}`,
      questId: quest.id,
      questName: quest.name,
      realm: quest.realm,
      units: normalizedUnits,
      unitLabel: questUnitLabel(quest),
      xp: reward.xp,
      stat: quest.stat,
      statXP: reward.statXP,
      storyEnergy: reward.storyEnergy,
      rawStoryEnergy: reward.rawStoryEnergy,
      coins: reward.coins,
      rewardEventId: reward.eventId,
      deduped: reward.deduped,
      batchCount: Number(reward.batchProgress?.earnedBatches || 0),
      batchRemainder: Number(reward.batchProgress?.remainder || 0),
      recommendationId: options.completedInspirationId || options.recommendationId || (quest.systemRole==="curiosity-dive"?window.LifeRPGSmartQuests?.activeCuriosityId?.():null) || null,
      nativeActionKey: options.nativeActionKey || (recentHomeQuick ? `home-quick:${recentHomeQuick.actionId}` : null),
      nativeRewardEventId: options.nativeRewardEventId || recentHomeQuick?.rewardEventId || null,
      nativeSource: options.nativeSource || (recentHomeQuick ? "home-quick-action" : null),
      rewardSuppressed: Boolean(options.suppressReward || recentHomeQuick),
      at: activityAt.toISOString(),
      date: localDateKey(activityAt),
      loggedAt: new Date().toISOString()
    });

    window.LifeRPGSmartQuests?.afterQuestComplete?.({
      quest,
      units: normalizedUnits,
      reward: { ...reward },
      log: { ...(state.completionLog[state.completionLog.length - 1] || {}) }
    });
    applyHiddenEngineChecks();
    saveState();
    renderAll();
    if (options.silent) {
      // Native/guided activities can satisfy the Quest without paying or showing a second reward toast.
    } else if (options.showOverlay === false) {
      showToast(`${quest.name} · +${formatEnergy(reward.storyEnergy)} 🔥 · +${reward.xp} XP · +${reward.coins} 🪙 logged.`);
    } else {
      showQuestClear(quest, reward);
    }
    return { quest: { ...quest }, reward: { ...reward }, units: normalizedUnits };
  }

  function openExternalTaskDialog() {
    if (!els.externalTaskDialog) return;
    els.externalTaskName.value = "";
    els.externalTaskEffort.value = "Normal";
    els.externalTaskRealm.value = "Work";
    populateExternalTaskSkills();
    if (els.externalTaskChainStatus) {
      els.externalTaskChainStatus.textContent = "";
      els.externalTaskChainStatus.classList.add("hidden");
    }
    updateExternalTaskPreview();
    els.externalTaskDialog.showModal();
  }

  function showExternalTaskChainStatus({ label, reward }) {
    if (!els.externalTaskChainStatus || !reward) return;
    els.externalTaskChainStatus.textContent = `✓ ${label} saved · +${formatEnergy(reward.storyEnergy)} 🔥 · +${reward.xp} XP · +${reward.coins} 🪙. Ready for another.`;
    els.externalTaskChainStatus.classList.remove("hidden");
  }

  function populateExternalTaskSkills() {
    const field = els.externalTaskSkill;
    if (!field) return;
    const realm = els.externalTaskRealm?.value || "Work";
    const options = window.LifeRPGSkills?.registry || [];
    const keep = field.value;
    field.replaceChildren(new Option("Automatically from task/Realm", ""));
    options.filter(skill => skill.realm === realm && !skill.legacy).forEach(skill =>
      field.add(new Option(skill.label, skill.id)));
    field.value = options.some(skill => skill.id === keep && skill.realm === realm) ? keep : "";
  }

  function externalTaskStatForRealm(realm) {
    const map = {
      Work: "confidence",
      Health: "wellbeing",
      Recovery: "wellbeing",
      Home: "wellbeing",
      Japanese: "japanese",
      Knowledge: "knowledge",
      Hobbies: "creativity"
    };
    return map[realm] || "confidence";
  }

  function calculateExternalTaskReward(effort, realm = "Work") {
    const base = {
      "Low Energy": { xp: 10, statXP: 7, coins: 10, storyEnergyBase: 0.8 },
      "Normal": { xp: 20, statXP: 13, coins: 20, storyEnergyBase: 1.4 },
      "Boss": { xp: 35, statXP: 23, coins: 40, storyEnergyBase: 2.1 }
    }[effort] || { xp: 20, statXP: 13, coins: 20, storyEnergyBase: 1.4 };
    const stat = externalTaskStatForRealm(realm);
    return {
      ...base, requestedCoins: base.coins,
      ...previewActivityReward({
        source: "external",
        label: `${effort} external task`,
        realm,
        capability: stat,
        xp: base.xp,
        realmXP: base.xp,
        statXP: base.statXP,
        coins: base.coins,
        storyEnergyBase: base.storyEnergyBase
      })
    };
  }

  function updateExternalTaskPreview() {
    if (!els.externalTaskPreview) return;
    const effort = els.externalTaskEffort?.value || "Normal";
    const realm = els.externalTaskRealm?.value || "Work";
    const stat = externalTaskStatForRealm(realm);
    const reward = calculateExternalTaskReward(effort, realm);

    els.externalTaskPreview.innerHTML = `
      <div class="reward-box"><strong>${reward.xp}</strong><small>⚔️ XP</small></div>
      <div class="reward-box"><strong>${formatEnergy(reward.storyEnergy)}</strong><small>🔥 Story</small></div>
      <div class="reward-box"><strong>${reward.coins}</strong><small>🪙 Coins</small></div>
      <div class="reward-box"><strong>${reward.statXP}</strong><small>${STAT_META[stat]?.icon || "✨"} Capability XP</small></div>
    `;
  }

  function completeExternalTask({ showOverlay = true } = {}) {
    const effort = els.externalTaskEffort?.value || "Normal";
    const realm = els.externalTaskRealm?.value || "Work";
    const stat = externalTaskStatForRealm(realm);
    const baseReward = calculateExternalTaskReward(effort, realm);
    const label = els.externalTaskName?.value.trim() || `${effort} external task`;
    const sourceId = `external-${Date.now()}`;
    const chosenSkill = (window.LifeRPGSkills?.registry || []).find(skill =>
      skill.id === els.externalTaskSkill?.value && skill.realm === realm && !skill.legacy)?.id || null;
    const reward = awardActivity({
      source: "external",
      sourceId,
      label,
      realm,
      capability: stat,
      xp: baseReward.xp,
      realmXP: baseReward.xp,
      statXP: baseReward.statXP,
      coins: baseReward.requestedCoins,
      storyEnergyBase: baseReward.storyEnergyBase,
      metadata: { effort, ...(chosenSkill ? {skillId:chosenSkill} : {}) }
    });

    state.externalCompletionLog.push({
      id: sourceId,
      name: label,
      effort,
      realm,
      ...(chosenSkill ? {skillId:chosenSkill} : {}),
      xp: reward.xp,
      stat,
      statXP: reward.statXP,
      storyEnergy: reward.storyEnergy,
      rawStoryEnergy: reward.rawStoryEnergy,
      coins: reward.coins,
      rewardEventId: reward.eventId,
      source: "manual-external",
      at: new Date().toISOString()
    });

    applyHiddenEngineChecks();
    saveState();
    renderAll();
    if (showOverlay) showQuestClear({ name: label, stat }, reward);
    return { label, reward, stat };
  }

  function renderExternalTaskSummary() {
    if (!els.externalTaskTodaySummary) return;
    const today = getTodayExternalCompletions();

    if (!today.length) {
      els.externalTaskTodaySummary.innerHTML = `<span class="external-task-zero">No external task rewards claimed today.</span>`;
      return;
    }

    const xp = today.reduce((sum, item) => sum + Number(item.xp || 0), 0);
    els.externalTaskTodaySummary.innerHTML = `<strong>${today.length} task${today.length === 1 ? "" : "s"}</strong><span> · +${xp} XP claimed today</span>`;
  }

  function applyHiddenEngineChecks() {
    ensureProgressionState();
    const rewarded = state.rewardLedger.events.filter(event => !event.duplicate);
    const strengthActivityCount = rewarded.filter(event => event.capability === "strength").length;
    if (strengthActivityCount >= 3) state.flags.ACTIVITY_PATTERN_A = true;

    const japaneseCount = rewarded.filter(event => event.realm === "Japanese").length;
    if (japaneseCount >= 3) state.flags.ACTIVITY_PATTERN_B = true;

    // Growth can influence future story checks, but locations remain narrative unlocks.
    if (state.flags.LOCATION_SHARED_APARTMENT_INTRODUCED) state.locations.sharedApartment = true;
    if (state.flags.MINA_REAL_COFFEE_COMPLETE) state.locations.cafe = true;
    if (state.flags.MINA_KNOWS_COMMUTE_BAD) state.locations.station = true;
    if (state.flags.LOCATION_GYM_INTRODUCED) state.locations.gym = true;
    if (state.flags.LOCATION_AGENCY_INTRODUCED) state.locations.agency = true;
    if (state.flags.LOCATION_KONBINI_INTRODUCED) state.locations.konbini = true;
    if (state.flags.LOCATION_GROCERY_INTRODUCED) state.locations.grocery = true;
    if (state.flags.LOCATION_PARK_INTRODUCED) state.locations.park = true;
    if (!state.flags.LOCATION_DISTRICT_INTRODUCED) state.locations.district = false;
    if (state.flags.SHARED_APARTMENT_IS_HOME || state.flags.DYNARIOT_MOVE_IN_COMPLETE) state.locations.currentHome = false;
  }

  function showQuestClear(quest, reward) {
    els.clearQuestName.textContent = quest.name;
    els.clearRewards.innerHTML = `
      <span>+${reward.xp} ⚔️ XP</span>
      <span>+${formatEnergy(reward.storyEnergy)} 🔥 Story</span>
      <span>+${reward.coins} 🪙</span>
      <span>+${reward.statXP} ${STAT_META[quest.stat]?.icon || "✨"} ${escapeHtml(STAT_META[quest.stat]?.label || quest.stat)}</span>
      ${reward.deduped ? `<span>↺ Already counted from a linked activity log.</span>` : ""}
      ${reward.batchProgress ? `<span>↻ ${trimNumber(reward.batchProgress.remainder)} / ${trimNumber(reward.batchProgress.batchSize)} ${escapeHtml(questUnitLabel(quest))} toward the next batch</span>` : ""}
    `;
    els.clearOverlay.classList.remove("hidden");
  }

  function normalizedDegrees(value) {
    return ((value % 360) + 360) % 360;
  }

  function normalizedHours(value) {
    return ((value % 24) + 24) % 24;
  }

  function degreesToRadians(value) {
    return value * Math.PI / 180;
  }

  function radiansToDegrees(value) {
    return value * 180 / Math.PI;
  }

  function dayOfYear(date) {
    const start = new Date(date.getFullYear(), 0, 0);
    return Math.floor((date - start) / 86400000);
  }

  function solarEventHour(date, latitude, longitude, sunrise) {
    const zenith = 90.833;
    const n = dayOfYear(date);
    const lngHour = longitude / 15;
    const t = n + (((sunrise ? 6 : 18) - lngHour) / 24);
    const m = (0.9856 * t) - 3.289;
    let l = m + (1.916 * Math.sin(degreesToRadians(m))) + (0.020 * Math.sin(degreesToRadians(2 * m))) + 282.634;
    l = normalizedDegrees(l);

    let ra = radiansToDegrees(Math.atan(0.91764 * Math.tan(degreesToRadians(l))));
    ra = normalizedDegrees(ra);
    const lQuadrant = Math.floor(l / 90) * 90;
    const raQuadrant = Math.floor(ra / 90) * 90;
    ra = (ra + (lQuadrant - raQuadrant)) / 15;

    const sinDec = 0.39782 * Math.sin(degreesToRadians(l));
    const cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(degreesToRadians(zenith)) - (sinDec * Math.sin(degreesToRadians(latitude))))
      / (cosDec * Math.cos(degreesToRadians(latitude)));
    if (!Number.isFinite(cosH) || cosH > 1 || cosH < -1) return null;

    let h = sunrise
      ? 360 - radiansToDegrees(Math.acos(cosH))
      : radiansToDegrees(Math.acos(cosH));
    h /= 15;

    const localMean = h + ra - (0.06571 * t) - 6.622;
    const utcHour = normalizedHours(localMean - lngHour);
    const tzOffsetHours = -new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTimezoneOffset() / 60;
    return normalizedHours(utcHour + tzOffsetHours);
  }

  function solarCoordinates() {
    const weather = state.story?.social?.weatherContext || {};
    const lat = Number(weather.lat);
    const lon = Number(weather.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return { lat, lon, source: "saved-weather-location" };
    }

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const fallback = SOLAR_TIMEZONE_FALLBACKS[timezone];
    return fallback ? { ...fallback, source: "timezone-fallback" } : null;
  }

  function legacyClockDaypart(now = new Date()) {
    const hour = now.getHours() + now.getMinutes() / 60;
    if (hour >= 5 && hour < 8) return "dawn";
    if (hour >= 8 && hour < 17) return "day";
    if (hour >= 17 && hour < 20) return "sunset";
    return "night";
  }

  function getSolarDaypart(now = new Date()) {
    const coords = solarCoordinates();
    if (!coords) return { part: legacyClockDaypart(now), source: "legacy-clock" };

    const sunrise = solarEventHour(now, coords.lat, coords.lon, true);
    const sunset = solarEventHour(now, coords.lat, coords.lon, false);
    if (!Number.isFinite(sunrise) || !Number.isFinite(sunset)) {
      return { part: legacyClockDaypart(now), source: "legacy-clock" };
    }

    const currentMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    const sunriseMinutes = sunrise * 60;
    const sunsetMinutes = sunset * 60;
    const dawnStart = sunriseMinutes - 75;
    const dawnEnd = sunriseMinutes + 75;
    const sunsetStart = sunsetMinutes - 75;
    const sunsetEnd = sunsetMinutes + 75;

    let part = "night";
    if (currentMinutes >= dawnStart && currentMinutes < dawnEnd) part = "dawn";
    else if (currentMinutes >= dawnEnd && currentMinutes < sunsetStart) part = "day";
    else if (currentMinutes >= sunsetStart && currentMinutes < sunsetEnd) part = "sunset";

    return {
      part,
      sunriseHour: sunrise,
      sunsetHour: sunset,
      source: coords.source,
      latitude: coords.lat,
      longitude: coords.lon
    };
  }

  function worldBackgroundTimePart() {
    return getSolarDaypart(new Date()).part;
  }

  function worldLocationArt(locationKey, roomId, fallbackArt) {
    const part = worldBackgroundTimePart();
    const timedRoom = WORLD_ROOM_TIME_ART?.[locationKey]?.[roomId]?.[part];
    const timedLocation = WORLD_LOCATION_TIME_ART?.[locationKey]?.[part];
    return timedRoom || timedLocation || WORLD_ROOM_ART?.[locationKey]?.[roomId] || fallbackArt || "";
  }

  function worldDaypartLabel() {
    const part = worldBackgroundTimePart();
    if (part === "dawn") return "Dawn";
    if (part === "day") return "Daytime";
    if (part === "sunset") return "Sunset";
    return "Night";
  }

  function closeWorldLocation() {
    els.worldLocationOverlay?.classList.add("hidden");
    document.body.classList.remove("world-location-open");
  }

  function openWorldLocation(locationKey, options = {}) {
    const meta = LOCATION_META[locationKey];
    if (!meta || !state.locations?.[locationKey]) return false;
    const details = window.LifeRPGStoryUI?.getWorldLocationDetails?.(locationKey, options) || { available: false, presences: [], actions: [] };
    window.LifeRPGStoryUI?.recordWorldVisit?.(locationKey);

    const movedIntoSharedHome = Boolean(state.flags?.SHARED_APARTMENT_IS_HOME || state.flags?.DYNARIOT_MOVE_IN_COMPLETE);
    let displayMeta = locationKey === "currentHome" && movedIntoSharedHome
      ? { ...meta, label: "Previous Apartment", description: "Luca’s old apartment — familiar, inconveniently far away, and no longer home." }
      : meta;
    if (locationKey === "sharedApartment" && details.roomMeta) {
      displayMeta = { ...displayMeta, label: `Shared Apartment · ${details.roomMeta.label}`, description: details.roomMeta.description || displayMeta.description };
    }
    displayMeta = { ...displayMeta, art: worldLocationArt(locationKey, details.roomId, displayMeta.art) };

    if (els.worldLocationHero) {
      els.worldLocationHero.style.backgroundImage = displayMeta.art
        ? `linear-gradient(180deg, rgba(45,25,42,.04), rgba(45,25,42,.52)), url("${displayMeta.art}")`
        : "";
    }
    if (els.worldLocationIcon) els.worldLocationIcon.textContent = displayMeta.icon || "✦";
    if (els.worldLocationTitle) els.worldLocationTitle.textContent = displayMeta.label;
    if (els.worldLocationDescription) els.worldLocationDescription.textContent = displayMeta.description;
    if (els.worldLocationStatus) {
      els.worldLocationStatus.textContent = `${worldDaypartLabel()} · ${details.roomId ? details.summary : details.presences?.length ? `${details.presences.length} familiar ${details.presences.length === 1 ? "face" : "faces"} around` : details.available ? "something is happening" : "quiet right now"}`;
    }

    if (els.worldLocationPresenceList) {
      const presences = details.presences || [];
      els.worldLocationPresenceList.innerHTML = presences.length
        ? presences.map(person => `
            <article class="world-presence-card">
              ${person.cardAsset ? `<img src="${escapeHtml(uiThumb(person.cardAsset))}" alt="" loading="lazy" decoding="async" />` : `<span class="world-presence-fallback">${escapeHtml(person.icon || "♡")}</span>`}
              <div><small>HERE NOW</small><strong>${escapeHtml(person.name)}</strong><p>${escapeHtml(person.hint || "You could say hi.")}</p></div>
            </article>
          `).join("")
        : `<div class="world-location-quiet"><span>☁</span><div><strong>No familiar faces right now.</strong><p>You can still stop by. The world changes with story, time of day and what has already happened.</p></div></div>`;
    }

    if (els.worldLocationActions) {
      const actions = details.actions || [];
      els.worldLocationActions.innerHTML = actions.length
        ? actions.map((action, index) => `
            <button class="${index === 0 ? "primary-button" : "secondary-button"} world-location-action" type="button"
              data-world-interaction="${escapeHtml(action.kind)}"
              data-world-interaction-id="${escapeHtml(action.id || "")}" 
              data-world-person-id="${escapeHtml(action.personId || "")}">
              <span>${escapeHtml(action.icon || "✦")}</span>
              <span><strong>${escapeHtml(action.label)}</strong><small>${escapeHtml(action.note || "Free · autosaved")}</small></span>
            </button>
          `).join("")
        : `<div class="world-location-no-actions"><strong>Nothing you need to do.</strong><span>This place is part of your world even when it is quiet.</span></div>`;
    }

    els.worldLocationOverlay?.classList.remove("hidden");
    document.body.classList.add("world-location-open");
    return true;
  }

  function renderWorld() {
    if (!els.locationGrid) return;
    const movedIntoSharedHome = Boolean(state.flags?.SHARED_APARTMENT_IS_HOME || state.flags?.DYNARIOT_MOVE_IN_COMPLETE);
    const visibleLocations = Object.entries(LOCATION_META).filter(([key]) => {
      if (!state.locations?.[key]) return false;
      if (key === "currentHome" && movedIntoSharedHome) return false;
      return true;
    });

    if (!visibleLocations.length) {
      els.locationGrid.innerHTML = `<div class="empty-state compact">Places enter the Atlas when Luca actually discovers them in the story.</div>`;
      return;
    }

    els.locationGrid.innerHTML = visibleLocations.map(([key, meta]) => {
      const worldStatus = window.LifeRPGStoryUI?.getWorldLocationDetails?.(key) || null;
      const presences = worldStatus?.presences || [];
      const hasActivity = Boolean(worldStatus?.available);
      const art = meta.art ? `<div class="location-card-art"><img src="${escapeHtml(uiThumb(meta.art))}" alt="" loading="lazy" decoding="async" /></div>` : "";
      const presence = presences.length
        ? `<div class="location-presence is-active"><div class="location-presence-stack">${presences.slice(0, 3).map(person => person.cardAsset ? `<img src="${escapeHtml(uiThumb(person.cardAsset))}" alt="" loading="lazy" decoding="async" />` : `<span>${escapeHtml(person.icon || "♡")}</span>`).join("")}</div><span><strong>${escapeHtml(presences.map(person => person.name).join(" · "))}</strong><small>${escapeHtml(worldStatus.summary || "Someone familiar is here right now.")}</small></span></div>`
        : hasActivity
          ? `<div class="location-presence is-active"><span>✦</span><span><strong>Something is happening</strong><small>${escapeHtml(worldStatus.summary || "A small free moment is available here.")}</small></span></div>`
          : `<div class="location-presence is-quiet"><span>☁</span><span><strong>Quiet right now</strong><small>This place is still here even when nobody familiar is around.</small></span></div>`;

      return `
        <article class="location-card unlocked">
          ${art}
          <div class="location-card-copy">
            <span class="location-icon">${meta.icon}</span>
            <strong>${escapeHtml(meta.label)}</strong>
            <small>${escapeHtml(meta.description)}</small>
            ${presence}
            <button class="secondary-button location-visit-button" type="button" data-world-location="${escapeHtml(key)}">${hasActivity ? "Visit · something's here" : "Visit"}</button>
          </div>
        </article>
      `;
    }).join("");
  }

  function renderMemories() {
    if (!state.memories.length) {
      els.memoryList.className = "empty-state compact";
      els.memoryList.textContent = "Nothing has been added to Memories yet.";
      return;
    }

    els.memoryList.className = "";
    els.memoryList.innerHTML = state.memories
      .map(memoryId => `
        <div class="soft-callout" style="margin-top:8px">
          ${state.devMode ? escapeHtml(memoryId) : "✦ Unlocked memory"}
        </div>
      `)
      .join("");
  }

  function renderProfileMeta() {
    state.profile ||= { birthDate: "" };
    const birthDate = String(state.profile.birthDate || "");
    const age = birthDate && isValidBirthDate(birthDate) ? calculateAge(birthDate) : null;
    const line = `${age == null ? "30" : age} · Math Teacher`;
    if (els.growthProfileMeta) els.growthProfileMeta.textContent = line;
    if (els.navProfileMeta) els.navProfileMeta.textContent = line;
    if (els.profileBirthDate) {
      els.profileBirthDate.value = birthDate;
      els.profileBirthDate.max = localDateKey(new Date());
    }
    if (els.profileAgePreview) {
      els.profileAgePreview.textContent = age == null
        ? "Set your real birth date once and Life RPG will update Luca's age automatically."
        : `Current age: ${age} · updates automatically on your birthday.`;
    }
  }

  function parseBirthDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  function isValidBirthDate(value) {
    const birth = parseBirthDate(value);
    if (!birth) return false;
    const today = new Date();
    const earliest = new Date(1900, 0, 1, 12);
    return birth >= earliest && birth <= today;
  }

  function calculateAge(value, now = new Date()) {
    const birth = parseBirthDate(value);
    if (!birth) return null;
    let age = now.getFullYear() - birth.getFullYear();
    const beforeBirthday = now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
    if (beforeBirthday) age -= 1;
    return Math.max(0, age);
  }

  function renderGrowthOverview() {
    const info = getLevelInfo(state.characterXP);
    els.profileLevel.textContent = info.level;
    els.profileXP.textContent = state.characterXP;
    els.profileEnergy.textContent = formatEnergy(state.storyEnergy);
    els.profileDays.textContent = getAdventureDayCount();
  }

  function renderDevArea() {
    els.devModeToggle.checked = Boolean(state.devMode);
    els.devControls.classList.toggle("hidden", !state.devMode);

    if (!state.devMode) {
      els.devOutput.classList.add("hidden");
      els.devOutput.textContent = "";
      return;
    }

    els.devOutput.classList.remove("hidden");
    renderDevOutput();
  }

  function renderDevOutput() {
    if (!state.devMode) return;

    els.devOutput.textContent = JSON.stringify({
      engineVersion: state.version,
      flags: state.flags,
      locations: state.locations,
      contacts: state.contacts,
      opaqueMemories: state.memories,
      questCatalogCount: getAllQuests().length,
      importedQuestCount: IMPORTED_QUESTS.length,
      customQuestCount: state.customQuests.length,
      selectedQuestIds: state.selectedQuestIds,
      completionCount: state.completionLog.length,
      externalCompletionCount: state.externalCompletionLog.length,
      rewardLedgerCount: state.rewardLedger?.events?.length || 0,
      todayRewardActionCount: getTodayRewardActionCount(),
      todayStoryEnergyEarned: storyEnergyEarnedOnDate(new Date()),
      storyProgression: {
        schemaVersion: 1,
        characterLevel: getLevelInfo(state.characterXP).level,
        capabilities: Object.fromEntries(Object.keys(STAT_META).map(key => [key, statLevelInfo(state.stats?.[key] || 0).level])),
        realmRanks: Object.fromEntries(Object.keys(REALM_META).map(realm => [realm, realmRankInfo(state.realms?.[realm] || 0).level]))
      },
      progressionSchemaVersion: state.progressionSchemaVersion,
      todayCompletionCount: getTodayCompletions().length,
      todayExternalCompletionCount: getTodayExternalCompletions().length
    }, null, 2);
  }

  function renderQuestLibraryAfterAction() {
    renderQuestLibrary();
    renderLoadout();
  }

  function getQuestAvailability(quest, options={}) {
    if (!quest) return { available: false, reason: "Quest unavailable" };
    const activityAt=questActivityDate(options.activityDate);
    if(!activityAt)return {available:false,reason:"Choose today or a valid past date"};
    const backfilled=!isSameLocalDay(activityAt,new Date());
    if(backfilled&&!canDateQuest(quest))return {available:false,reason:"Use the activity's own logging workflow"};
    if (quest.manualStatus && quest.manualStatus !== "Available") {
      return { available: false, reason: quest.manualStatus };
    }

    const smartAvailability = window.LifeRPGSmartQuests?.availabilityForQuest?.(quest);
    const completedReference=options.smartBypass && options.completedInspirationId && window.LifeRPGInspirations?.getItems?.().some(i=>i.id===options.completedInspirationId && i.triedAt && i.type===(quest.systemRole==="new-hairstyle"?"hairstyle":quest.systemRole==="makeup-look"?"makeup":""));
    if (smartAvailability && smartAvailability.available === false && !completedReference) return smartAvailability;

    const logs = state.completionLog
      .filter(log => log.questId === quest.id)
      .sort((a, b) => new Date(b.at) - new Date(a.at));

    if (quest.frequency === "One-Time" && logs.length > 0) {
      return { available: false, reason: "Completed" };
    }

    if (quest.frequency === "Daily") {
      const todayLogs = logs.filter(log => isSameLocalDay(new Date(log.at), activityAt));
      if (todayLogs.length > 0) {
        if (isUnitQuest(quest)) {
          const totalUnits = todayLogs.reduce((sum, log) => sum + Math.max(0, Number(log.units || 0)), 0);
          if (totalUnits >= questTarget(quest) - 1e-9) return { available: false, reason: backfilled?"Done on this date":"Done today" };
        } else {
          return { available: false, reason: backfilled?"Done on this date":"Done today" };
        }
      }
    }

    if (quest.frequency === "Weekly" && logs.some(log => localWeekKey(new Date(log.at)) === localWeekKey(activityAt))) {
      return { available: false, reason: backfilled?"Done during this week":"Done this week" };
    }

    if (Number(quest.cooldownDays) > 0 && logs.length > 0) {
      if(backfilled){
        // Check both sides of the chosen day so a backfill cannot bypass cooldown.
        const dayNumber=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
        if(logs.some(log=>Math.abs(dayNumber(new Date(log.at))-dayNumber(activityAt))<Number(quest.cooldownDays)))return {available:false,reason:"Another completion is within this quest's cooldown"};
        return {available:true,reason:"Ready"};
      }
      const ready = startOfLocalDay(new Date(logs[0].at));
      ready.setDate(ready.getDate() + Number(quest.cooldownDays));

      if (startOfLocalDay(new Date()) < ready) {
        const label = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(ready);
        return { available: false, reason: `Ready ${label}` };
      }
    }

    return { available: true, reason: "Ready" };
  }

  function isSameLocalDay(a, b) {
    return localDateKey(a) === localDateKey(b);
  }

  function startOfLocalDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function localWeekKey(date) {
    const d = startOfLocalDay(date);
    const day = d.getDay() || 7;
    d.setDate(d.getDate() + 4 - day);
    const yearStart = new Date(d.getFullYear(), 0, 1);
    const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
  }

  function progressionLevelInfo(totalXP, requirementFn) {
    let level = 1;
    let remaining = Math.max(0, Number(totalXP || 0));
    let required = requirementFn(level);

    while (remaining >= required && level < 999) {
      remaining -= required;
      level += 1;
      required = requirementFn(level);
    }

    return {
      level,
      intoLevel: Math.round(remaining),
      required,
      percent: Math.min(100, required > 0 ? (remaining / required) * 100 : 0)
    };
  }

  function getLevelInfo(totalXP) {
    return progressionLevelInfo(totalXP, xpRequiredForLevel);
  }

  function xpRequiredForLevel(level) {
    return 100 + (level - 1) * 35;
  }

  function roundToFive(value) {
    return Math.max(5, Math.round(Number(value || 0) / 5) * 5);
  }

  function capabilityXpRequiredForLevel(level) {
    const n = Math.max(0, Number(level || 1) - 1);
    return roundToFive(100 * Math.pow(1.30, n));
  }

  function statLevelInfo(xp) {
    return progressionLevelInfo(xp, capabilityXpRequiredForLevel);
  }

  function realmXpRequiredForRank(rank) {
    const n = Math.max(0, Number(rank || 1) - 1);
    return roundToFive(120 * Math.pow(1.25, n));
  }

  function realmRankInfo(xp) {
    return progressionLevelInfo(xp, realmXpRequiredForRank);
  }

  function getTodayCompletions() {
    const today = localDateKey(new Date());

    return state.completionLog.filter(log =>
      localDateKey(new Date(log.at)) === today
    );
  }

  function getTodayExternalCompletions() {
    const today = localDateKey(new Date());
    return state.externalCompletionLog.filter(log =>
      localDateKey(new Date(log.at)) === today
    );
  }

  function getTodayRewardActionCount() {
    ensureProgressionState();
    const today = localDateKey(new Date());
    return state.rewardLedger.events.filter(event => {
      if (rewardEventDateKey(event) !== today || event.duplicate || event.progressionRelevant === false) return false;
      return Number(event.xp || 0) > 0 || Number(event.storyEnergy || 0) > 0 || Number(event.coins || 0) > 0;
    }).length;
  }

  function getTodayUnitsForQuest(questId) {
    return getTodayCompletions()
      .filter(log => log.questId === questId)
      .reduce((sum, log) => sum + Number(log.units || 0), 0);
  }

  function allActivityDateKeys() {
    const values = [];
    const pushAt = value => {
      const date = new Date(value || 0);
      if (Number.isFinite(date.getTime())) values.push(localDateKey(date));
    };
    (state.completionLog || []).forEach(log => pushAt(log.at));
    (state.externalCompletionLog || []).forEach(log => pushAt(log.at));
    (state.habits?.completions || []).forEach(log => pushAt(log.timestamp || `${log.date}T12:00:00`));
    (state.sideAdventures?.logs || []).forEach(log => pushAt(log.at));
    (state.bookLibrary?.logs || []).forEach(log => pushAt(log.at));
    (state.gameLibrary?.logs || []).forEach(log => pushAt(log.at));
    return values;
  }

  function getAdventureDayCount() {
    return new Set(allActivityDateKeys()).size;
  }

  function localDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function trimNumber(value) {
    const number = Number(value);
    return number % 1 === 0 ? String(number) : number.toFixed(1);
  }

  function floor2(value) {
    return Math.floor((Number(value || 0) + 1e-9) * 100) / 100;
  }

  function formatEnergy(value) {
    const number = floor2(value);
    return number % 1 === 0 ? String(number) : number.toFixed(2).replace(/0$/, "");
  }

  function formatCoinValue(coins) {
    return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(Math.max(0, Number(coins || 0)) / 100);
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add("show");
    toastTimer = setTimeout(() => {
      els.toast.classList.remove("show");
    }, 2600);
  }

  window.LifeRPGApp = {
    getState: () => state,
    getStorageKey: () => STORAGE_KEY,
    getQuestCatalog: () => getAllQuests().map(quest => ({ ...quest })),
    getQuestById,
    migrateQuestId: migrateLegacyQuestId,
    getQuestAvailability,
    previewQuestReward: (questId, units) => {
      const quest = getQuestById(questId);
      if (!quest || !getQuestAvailability(quest).available) return null;
      const n = Number(units ?? questTarget(quest));
      return Number.isFinite(n) && n > 0 ? calculateQuestReward(quest, n) : null;
    },
    getCapabilityInfo: key => statLevelInfo(state.stats?.[key] || 0),
    getRawRealmRankInfo: realm => realmRankInfo(state.realms?.[realm] || 0),
    // Existing story milestones continue using legacy XP-based prerequisites;
    // visible Realm rank and future Talent Points follow Skill breadth gates.
    getLegacyRealmRankInfo: realm => realmRankInfo(state.realms?.[realm] || 0),
    getRealmRankInfo: realm => window.LifeRPGSkills?.getEffectiveRealmRankInfo?.(realm)
      || realmRankInfo(state.realms?.[realm] || 0),
    getProgressionSnapshot,
    getProfileAge: () => {
      const birthDate = String(state.profile?.birthDate || "");
      return birthDate && isValidBirthDate(birthDate) ? calculateAge(birthDate) : null;
    },
    getProfileBirthDate: () => String(state.profile?.birthDate || ""),
    getActivityCount,
    evaluateProgressionCondition,
    capabilityXpRequiredForLevel,
    realmXpRequiredForRank,
    inferCapability,
    dedupeFamilyForQuest,
    previewActivityReward,
    awardActivity,
    revokeActivityReward,
    archiveSkillRows,
    logQuestProgress: (questId, units, options = {}) => completeQuest(questId, units, { showOverlay: false, ...options }),
    getTodayStoryEnergyEarned: () => storyEnergyEarnedOnDate(new Date()),
    getTodayRewardActionCount,
    formatEnergy,
    formatCoinValue,
    saveState,
    refreshResources: () => { renderResources(); if (els.profileXP) els.profileXP.textContent = state.characterXP; },
    hasPendingLocalSave: () => localSavePending || localSaveDecodeFailure,
    coinResetContext,
    resetCoinsOnce,
    replaceState,
    renderAll,
    renderWorld,
    getSolarDaypart,
    showView,
    showToast,
    escapeHtml
  };
})();

