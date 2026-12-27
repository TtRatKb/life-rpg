(() => {
  "use strict";

  const engine = window.LifeRPGStoryEngine;
  const app = window.LifeRPGApp;

  if (!engine || !app) {
    console.error("Life RPG story modules could not initialize.");
    return;
  }

  const CURRENT_PACK_ID = "SP_004";
  const LEGACY_PACK_IDS = new Set(["SP_001", "SP_002"]);

  let pack = null;
  let runtime = null;
  let loadError = null;
  const novel = window.LifeRPGNovel;
  let novelPack = null, novelLoadError = false, importPlan = null;
  const prefetchedStoryAssets = new Set();
  const STORY_PREFETCH_LOOKAHEAD = 1;
  // Real-time story cadence is allowed to create atmosphere, not multi-day lockouts.
  // Authored gaps can still distinguish later-today from next-day beats, but the
  // reader never has to wait more than one calendar day for story-time alone.
  const MAX_STORY_CALENDAR_GAP_DAYS = 1;
  let storyPrefetchTimer = null;
  let messageSchedulerTimer = null;
  let messageTypingTimer = null;
  let weatherRefreshPromise = null;

  const els = {
    arcTitle: byId("storyArcTitle"),
    arcDescription: byId("storyArcDescription"),
    statusEyebrow: byId("storyStatusEyebrow"),
    progressLabel: byId("storyProgressLabel"),
    progressDots: byId("storyProgressDots"),
    progressHint: byId("storyProgressHint"),
    nextTitle: byId("storyNextTitle"),
    nextBadge: byId("storyNextBadge"),
    nextIcon: byId("storyNextIcon"),
    nextTeaser: byId("storyNextTeaser"),
    energyNeed: byId("storyEnergyNeed"),
    actionButton: byId("storyActionButton"),
    actionHint: byId("storyActionHint"),
    peopleList: byId("storyPeopleList"),
    memoryList: byId("memoryList"),
    phoneBadge: byId("storyPhoneBadge"),
    phonePreview: byId("storyPhonePreview"),
    phoneOpen: byId("storyOpenPhoneButton"),
    phoneDialog: byId("storyPhoneDialog"),
    phoneContacts: byId("storyPhoneContacts"),
    phoneThreadHeader: byId("storyPhoneThreadHeader"),
    phoneThread: byId("storyPhoneThread"),
    peopleDirectory: byId("peopleDirectory"),
    peopleProfileHero: byId("peopleProfileHero"),
    peopleProfileActions: byId("peopleProfileActions"),
    peopleProfileDetails: byId("peopleProfileDetails"),
    phonePageContacts: byId("phonePageContacts"),
    phonePageThreadHeader: byId("phonePageThreadHeader"),
    phonePageThread: byId("phonePageThread"),
    phonePageUnreadLabel: byId("phonePageUnreadLabel"),
    navPhoneUnread: byId("navPhoneUnread"),
    navStoryPulse: byId("navStoryPulse"),
    weatherToggle: byId("phoneWeatherToggle"),
    weatherCity: byId("phoneWeatherCity"),
    weatherSave: byId("phoneWeatherSave"),
    weatherStatus: byId("phoneWeatherStatus"),
    worldPulseBadge: byId("storyWorldPulseBadge"),
    worldPulseTitle: byId("storyWorldPulseTitle"),
    worldPulseCopy: byId("storyWorldPulseCopy"),
    worldPulseAction: byId("storyWorldPulseAction"),
    dashboardSocialPulse: byId("socialPulse"),

    readerPage: byId("storyReaderPage"),
    shell: byId("storyReaderShell"),
    close: byId("storyReaderClose"),
    exitSide: byId("storyReaderExitSide"),
    chapterLabel: byId("storyReaderChapterLabel"),
    sceneTitle: byId("storyReaderSceneTitle"),
    location: byId("storyReaderLocation"),
    beatLabel: byId("storyBeatLabel"),
    beatContent: byId("storyBeatContent"),
    choices: byId("storyChoices"),
    previous: byId("storyPreviousButton"),
    advance: byId("storyAdvanceButton"),
    saveStatus: byId("storyReaderSaveStatus"),
    energy: byId("storyReaderEnergy"),
    energySide: byId("storyReaderEnergySide"),
    progressReaderLabel: byId("storyReaderProgressLabel"),
    progressReaderBar: byId("storyReaderProgressBar"),
    visualStage: byId("storyVisualStage"),
    visualBackdrop: byId("storyVisualBackdrop"),
    spriteLeft: byId("storySpriteLeft"),
    spriteCenter: byId("storySpriteCenter"),
    spriteRight: byId("storySpriteRight"),
    textboxPortrait: byId("storyTextboxPortrait"),
    textboxPortraitImg: byId("storyTextboxPortraitImg"),
    backlog: byId("storyBacklog"),
    backlogOpen: byId("storyBacklogOpen"),
    backlogClose: byId("storyBacklogClose"),
    backlogScrim: byId("storyBacklogScrim"),
    backlogList: byId("storyBacklogList"),
    miniProgressBar: byId("storyReaderMiniProgressBar")
  };

  init();

  function byId(id) {
    return document.getElementById(id);
  }

  function uiThumb(src) {
    return window.LifeRPGVisuals?.thumbnail?.(src) || String(src || "");
  }

  async function init() {
    bindEvents();
    ensureStoryState();

    try {
      pack = await engine.loadPack();
      migrateLegacyStoryIfNeeded();
      ensurePackState();
      syncMessageScheduler({ allowDelivery: true });
      refreshWeatherContextIfNeeded();
      app.renderAll?.();
    } catch (error) {
      loadError = error;
      console.error(error);
    }

    renderStoryHub();
    if (novel) novel.loadPublished().then(value => { novelPack = value; renderNovelPane(); })
      .catch(() => { novelLoadError = true; renderNovelPane(); });
  }

  function bindEvents() {
    document.addEventListener("click", event => {
      const action = event.target.closest?.("#storyActionButton");
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      handleStoryAction();
    });
    document.addEventListener("click", event => {
      const dynamicNav = event.target.closest?.("#socialPulse [data-view-target], #peopleProfileActions [data-view-target]");
      if (!dynamicNav) return;
      app.showView?.(dynamicNav.dataset.viewTarget);
    });
    document.getElementById("novelChapterList")?.addEventListener("click", event => {
      const button = event.target.closest("[data-novel-id]");
      if (button && !button.disabled) openNovelChapter(button.dataset.novelId, { replay: button.dataset.replay === "true" });
    });
    document.getElementById("novelDraftList")?.addEventListener("click", event => {
      const button = event.target.closest("[data-novel-draft]");
      if (button) { try { const c = novel.readLocal().draft.chapters[button.dataset.novelDraft]; if(c) openNovelChapter(c.id,{draft:c,replay:true}); }
        catch(error){ novelImportStatus(error.message); } }
    });
    document.getElementById("novelImportPreview")?.addEventListener("click", previewNovelImport);
    document.getElementById("novelImportCommit")?.addEventListener("click", commitNovelImport);
    document.getElementById("novelImportText")?.addEventListener("input", invalidateNovelImport);
    document.getElementById("novelImportMode")?.addEventListener("change", invalidateNovelImport);
    document.getElementById("novelDraftExport")?.addEventListener("click", exportNovelDrafts);
    els.close?.addEventListener("click", closeReader);
    els.exitSide?.addEventListener("click", closeReader);
    els.previous?.addEventListener("click", previousReader);
    els.advance?.addEventListener("click", advanceReader);
    els.backlogOpen?.addEventListener("click", openBacklog);
    els.backlogClose?.addEventListener("click", closeBacklog);
    els.backlogScrim?.addEventListener("click", closeBacklog);
    els.visualStage?.addEventListener("click", () => {
      if (!runtime || runtime.finished || !els.backlog?.classList.contains("hidden")) return;
      if (els.advance?.classList.contains("hidden")) return;
      advanceReader();
    });

    els.memoryList?.addEventListener("click", event => {
      const button = event.target.closest("[data-replay-scene]");
      if (!button) return;
      openScene(button.dataset.replayScene, { replay: true });
    });

    els.peopleList?.addEventListener("click", event => {
      const talkButton = event.target.closest("[data-talk-person]");
      if (talkButton) {
        openNextTalk(talkButton.dataset.talkPerson);
        return;
      }

      const hangoutButton = event.target.closest("[data-hangout-person]");
      if (hangoutButton && !hangoutButton.disabled) {
        openNextHangout(hangoutButton.dataset.hangoutPerson);
        return;
      }

      const phoneButton = event.target.closest("[data-message-person]");
      if (phoneButton) openPhone(phoneButton.dataset.messagePerson);
    });

    els.peopleDirectory?.addEventListener("click", event => {
      const button = event.target.closest("[data-people-select]");
      if (!button) return;
      selectPeoplePerson(button.dataset.peopleSelect);
    });

    els.peopleProfileDetails?.addEventListener("click", event => {
      const button = event.target.closest("[data-replay-talk]");
      if (!button) return;
      event.preventDefault();
      openTalk(button.dataset.replayTalk, { replay: true });
    });

    els.peopleProfileActions?.addEventListener("click", event => {
      const talkButton = event.target.closest("[data-talk-person]");
      if (talkButton) { openNextTalk(talkButton.dataset.talkPerson); return; }
      const hangoutButton = event.target.closest("[data-hangout-person]");
      if (hangoutButton && !hangoutButton.disabled) { openNextHangout(hangoutButton.dataset.hangoutPerson); return; }
      const messageButton = event.target.closest("[data-profile-message-person]");
      if (messageButton) {
        const personId = messageButton.dataset.profileMessagePerson;
        const state = app.getState();
        state.story.social.selectedPhonePersonId = personId;
        app.saveState({ source: "social-phone-select" });
        renderPhoneSurfaces(personId);
      }
    });

    els.phonePageContacts?.addEventListener("click", event => {
      const button = event.target.closest("[data-phone-person]");
      if (!button) return;
      selectPhonePerson(button.dataset.phonePerson, { markRead: true });
    });

    els.phonePageThread?.addEventListener("click", event => {
      const button = event.target.closest("[data-message-reply-group][data-message-reply-id]");
      if (!button) return;
      chooseMessageReply(button.dataset.messageReplyGroup, button.dataset.messageReplyId, button.dataset.messageReplyPath || "root");
    });

    els.worldPulseAction?.addEventListener("click", () => {
      const moment = currentWorldMoment();
      if (moment) {
        openRandomEvent(moment.id);
        return;
      }
      app.showView?.("people");
    });

    els.phoneOpen?.addEventListener("click", () => openPhone());
    els.phoneContacts?.addEventListener("click", event => {
      const button = event.target.closest("[data-phone-person]");
      if (!button) return;
      selectPhonePerson(button.dataset.phonePerson, { markRead: true });
    });

    els.phoneThread?.addEventListener("click", event => {
      const button = event.target.closest("[data-message-reply-group][data-message-reply-id]");
      if (!button) return;
      chooseMessageReply(button.dataset.messageReplyGroup, button.dataset.messageReplyId, button.dataset.messageReplyPath || "root");
    });

    els.weatherToggle?.addEventListener("change", () => {
      const state = app.getState();
      ensureStoryState();
      state.story.social.weatherContext.enabled = Boolean(els.weatherToggle.checked);
      app.saveState({ source: "social-weather-toggle" });
      if (state.story.social.weatherContext.enabled) refreshWeatherContext(true);
      renderWeatherContext();
    });

    els.weatherSave?.addEventListener("click", event => {
      event.preventDefault();
      const state = app.getState();
      ensureStoryState();
      state.story.social.weatherContext.query = String(els.weatherCity?.value || "").trim();
      app.saveState({ source: "social-weather-city" });
      refreshWeatherContext(true);
    });

    window.addEventListener("life-rpg:render", () => {
      if (pack) {
        migrateLegacyStoryIfNeeded();
        ensurePackState();
        advanceDueMessageAnimations();
        syncMessageScheduler({ allowDelivery: true });
      }
      renderStoryHub();
      if (runtime) renderReaderChrome();
    });

    document.addEventListener("keydown", event => {
      if (!runtime || els.readerPage?.classList.contains("hidden")) return;

      const tag = document.activeElement?.tagName;
      const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(tag);

      if (!els.backlog?.classList.contains("hidden")) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeBacklog();
        }
        return;
      }

      if (event.key === "Escape") {
        closeReader();
        return;
      }

      if (!typing && event.key.toLowerCase() === "b") {
        event.preventDefault();
        openBacklog();
        return;
      }

      if (event.key === "ArrowLeft") {
        if (typing) return;
        event.preventDefault();
        previousReader();
        return;
      }

      if ((event.key === "Enter" || event.key === " ") && !els.advance?.classList.contains("hidden")) {
        if (["BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;
        event.preventDefault();
        advanceReader();
      }
    });
  }

  function ensureStoryState() {
    const state = app.getState();
    const previous = state.story || {};

    state.story = {
      packId: CURRENT_PACK_ID,
      unlockedSceneIds: [],
      completedSceneIds: [],
      choiceSelections: {},
      bonds: {},
      relationships: {},
      traits: {},
      social: {},
      progressionSnapshots: {},
      momentumGates: {},
      sceneCompletedAt: {},
      activeSceneId: null,
      readerStep: 0,
      ...previous
    };

    state.story.unlockedSceneIds = array(state.story.unlockedSceneIds);
    state.story.completedSceneIds = array(state.story.completedSceneIds);
    state.story.choiceSelections = object(state.story.choiceSelections);
    state.story.bonds = object(state.story.bonds);
    state.story.relationships = object(state.story.relationships);
    state.story.traits = object(state.story.traits);
    state.story.progressionSnapshots = object(state.story.progressionSnapshots);
    state.story.momentumGates = object(state.story.momentumGates);
    state.story.sceneCompletedAt = object(state.story.sceneCompletedAt);
    ensureSocialState();
  }

  function ensureSocialState() {
    const state = app.getState();
    const previous = object(state.story?.social);
    state.story.social = {
      seenTalkIds: [],
      talkCounts: {},
      choiceSelections: {},
      readMessageIds: [],
      messageReplies: {},
      messageSchedule: {},
      messageThreads: {},
      messageDeliveryHistory: [],
      lastMessageDeliveryAt: null,
      weatherContext: { enabled: false, query: "", lat: null, lon: null, place: "", timezone: "", updatedAt: null, rain: false, summary: "" },
      completedHangoutIds: [],
      hangoutCounts: {},
      recentTalkIdsByPerson: {},
      recentHangoutIdsByPerson: {},
      lastInteractionByPerson: {},
      dailyTalkBondDatesByPerson: {},
      completedRandomEventIds: [],
      randomEventHistory: [],
      queuedRandomEventId: null,
      queuedRandomEventAt: null,
      lastWorldMomentOfferDate: null,
      activeRandomEventId: null,
      randomEventStep: 0,
      activeRandomEventProgressionSnapshot: null,
      activeHangoutId: null,
      hangoutStep: 0,
      activeHangoutProgressionSnapshot: null,
      activeTalkId: null,
      talkStep: 0,
      activeTalkProgressionSnapshot: null,
      lastTalkId: null,
      selectedPhonePersonId: null,
      selectedPeoplePersonId: null,
      worldVisitHistory: [],
      lastWorldVisitByLocation: {},
      ...previous
    };
    state.story.social.seenTalkIds = array(state.story.social.seenTalkIds);
    state.story.social.talkCounts = object(state.story.social.talkCounts);
    state.story.social.choiceSelections = object(state.story.social.choiceSelections);
    state.story.social.readMessageIds = array(state.story.social.readMessageIds);
    state.story.social.messageReplies = object(state.story.social.messageReplies);
    state.story.social.messageSchedule = object(state.story.social.messageSchedule);
    state.story.social.messageThreads = object(state.story.social.messageThreads);
    state.story.social.messageDeliveryHistory = array(state.story.social.messageDeliveryHistory).filter(item => item && item.groupId);
    state.story.social.weatherContext = { enabled: false, query: "", lat: null, lon: null, place: "", timezone: "", updatedAt: null, rain: false, summary: "", ...object(state.story.social.weatherContext) };
    state.story.social.completedHangoutIds = array(state.story.social.completedHangoutIds);
    state.story.social.hangoutCounts = object(state.story.social.hangoutCounts);
    state.story.social.recentTalkIdsByPerson = object(state.story.social.recentTalkIdsByPerson);
    state.story.social.recentHangoutIdsByPerson = object(state.story.social.recentHangoutIdsByPerson);
    state.story.social.lastInteractionByPerson = object(state.story.social.lastInteractionByPerson);
    state.story.social.dailyTalkBondDatesByPerson = object(state.story.social.dailyTalkBondDatesByPerson);
    state.story.social.completedRandomEventIds = array(state.story.social.completedRandomEventIds);
    state.story.social.randomEventHistory = array(state.story.social.randomEventHistory)
      .filter(item => item && typeof item === "object" && item.id);
    state.story.social.worldVisitHistory = array(state.story.social.worldVisitHistory)
      .filter(item => item && typeof item === "object" && item.locationKey);
    state.story.social.lastWorldVisitByLocation = object(state.story.social.lastWorldVisitByLocation);
  }

  function migrateLegacyStoryIfNeeded() {
    const state = app.getState();
    const oldPackId = state.story?.packId;
    if (!oldPackId || oldPackId === CURRENT_PACK_ID) return;

    // DZ15 · Story Mode V2 continuity migration. SP_003 was not discarded: we
    // preserve the player's exact old canon snapshot, carry forward all world /
    // relationship state, and convert already-paid story progress into free
    // entitlement for the rewritten chapters. The player can reread from Chapter
    // 01 without paying Story Energy a second time.
    if (oldPackId === "SP_003") {
      const oldCompleted = array(state.story.completedSceneIds);
      const oldUnlocked = array(state.story.unlockedSceneIds);
      const oldChoices = { ...object(state.story.choiceSelections) };
      const paidIds = [...new Set([...oldCompleted, ...oldUnlocked])];
      const legacyOrder = id => {
        const match = String(id || "").match(/^SC_(\d+)$/);
        return match ? Number(match[1]) : 0;
      };
      const paidThroughOldOrder = paidIds.reduce((max, id) => Math.max(max, legacyOrder(id)), 0);

      state.story.legacyV1 = {
        packId: oldPackId,
        completedSceneIds: [...oldCompleted],
        unlockedSceneIds: [...oldUnlocked],
        choiceSelections: oldChoices,
        progressionSnapshots: { ...object(state.story.progressionSnapshots) },
        momentumGates: { ...object(state.story.momentumGates) },
        sceneCompletedAt: { ...object(state.story.sceneCompletedAt) },
        migratedAt: new Date().toISOString(),
        paidThroughOldOrder
      };

      const mappedChoices = {};
      for (const [legacyKey, optionId] of Object.entries(oldChoices)) {
        const splitAt = legacyKey.indexOf(":");
        if (splitAt <= 0) continue;
        const legacySceneId = legacyKey.slice(0, splitAt);
        const nodeId = legacyKey.slice(splitAt + 1);
        const rewrittenScene = engine.orderedScenes(pack).find(scene => array(scene.legacySourceSceneIds).includes(legacySceneId));
        if (rewrittenScene && nodeId) mappedChoices[`${rewrittenScene.id}:${nodeId}`] = optionId;
      }

      state.story.packId = CURRENT_PACK_ID;
      state.story.unlockedSceneIds = [];
      state.story.completedSceneIds = [];
      state.story.choiceSelections = mappedChoices;
      state.story.progressionSnapshots = {};
      state.story.momentumGates = {};
      state.story.sceneCompletedAt = {};
      state.story.activeSceneId = null;
      state.story.readerStep = 0;
      state.story.storyV2 = {
        version: 2,
        migratedAt: new Date().toISOString(),
        legacyPaidThroughOldOrder: paidThroughOldOrder,
        legacyCompletedCount: oldCompleted.length,
        legacyUnlockedCount: oldUnlocked.length
      };
      state.flags = object(state.flags);
      state.flags.STORY_V2_CONTINUITY_MIGRATED = true;
      app.saveState({ source: "story-v2-continuity-migration" });
      return;
    }

    if (LEGACY_PACK_IDS.has(oldPackId)) {
      const oldCompleted = array(state.story.completedSceneIds).length;

      // V0.4–V0.6 were story-reader prototypes. Keep real-life progress and
      // currencies, but remove effects created by those obsolete story packs.
      [
        "HOME_SHARED_APARTMENT_ACTIVE",
        "HOUSING_LEAD_EXISTS",
        "HOUSING_VIEWING_ACCEPTED",
        "LOCATION_SHARED_APARTMENT_INTRODUCED",
        "PERSON_A_KNOWN",
        "PERSON_B_KNOWN",
        "PERSON_C_KNOWN",
        "ROOMMATES_MET",
        "SCHOOL_OUTREACH_COMPLETE",
        "STORY_INTRO_COMPLETE",
        "STORY_MET_MINA",
        "STORY_MET_KIRISHIMA",
        "STORY_MET_BAKUGO",
        "STORY_MINA_FRIENDSHIP_STARTED",
        "STORY_MINA_KNOWS_HOUSING",
        "STORY_APARTMENT_VIEWING_PENDING",
        "LOCATION_AGENCY_INTRODUCED"
      ].forEach(key => delete state.flags?.[key]);

      ["mina", "CONTACT_A", "CONTACT_B", "CONTACT_C"].forEach(key => delete state.contacts?.[key]);
      if (state.locations) {
        state.locations.agency = false;
        state.locations.sharedApartment = false;
      }

      state.memories = array(state.memories).filter(id => {
        const value = String(id);
        return !/^MEM_(00[1-5]|SP1_|SP2_)/.test(value) && !value.startsWith("MEMORY_");
      });

      state.story = {
        packId: CURRENT_PACK_ID,
        unlockedSceneIds: [],
        completedSceneIds: [],
        choiceSelections: {},
        bonds: {},
        relationships: {},
        traits: {},
        progressionSnapshots: {},
        activeSceneId: null,
        readerStep: 0,
        migratedFrom: oldPackId,
        legacySummary: {
          completedCount: oldCompleted,
          migratedAt: new Date().toISOString()
        }
      };

      app.saveState({ source: "story-v07-migration" });
      app.renderAll();
      return;
    }

    state.story.packId = CURRENT_PACK_ID;
    state.story.unlockedSceneIds = [];
    state.story.completedSceneIds = [];
    state.story.choiceSelections = {};
    state.story.bonds = {};
    state.story.relationships = {};
    state.story.traits = {};
    state.story.progressionSnapshots = {};
    state.story.activeSceneId = null;
    state.story.readerStep = 0;
    app.saveState({ source: "story-pack-reset" });
  }

  function ensurePackState() {
    const state = app.getState();
    if (!pack) return;

    ensureStoryState();

    if (state.story.packId !== pack.packId) {
      state.story.packId = pack.packId;
      state.story.unlockedSceneIds = [];
      state.story.completedSceneIds = [];
      state.story.choiceSelections = {};
      state.story.bonds = {};
      state.story.relationships = {};
      state.story.traits = {};
      state.story.progressionSnapshots = {};
      state.story.activeSceneId = null;
      state.story.readerStep = 0;
    }

    repairStoryV2Dz16ChapterCut();

    state.story.completedSceneIds = state.story.completedSceneIds.filter(id => Boolean(engine.sceneById(pack, id)));
    state.story.unlockedSceneIds = state.story.unlockedSceneIds.filter(id => Boolean(engine.sceneById(pack, id)));

    if (state.story.activeSceneId && !engine.sceneById(pack, state.story.activeSceneId)) {
      state.story.activeSceneId = null;
      state.story.readerStep = 0;
    }

    const social = state.story.social;
    social.completedRandomEventIds = array(social.completedRandomEventIds).filter(id => Boolean(randomEventById(id)));
    social.randomEventHistory = array(social.randomEventHistory).filter(entry => entry?.id && Boolean(randomEventById(entry.id)));
    if (social.queuedRandomEventId && !randomEventById(social.queuedRandomEventId)) {
      social.queuedRandomEventId = null;
      social.queuedRandomEventAt = null;
    }
    if (social.activeRandomEventId && !randomEventById(social.activeRandomEventId)) {
      social.activeRandomEventId = null;
      social.randomEventStep = 0;
      social.activeRandomEventProgressionSnapshot = null;
    }

    repairAccidentalFreeSceneUnlock();
    repairV024CanonAlignment();
  }

  function repairStoryV2Dz16ChapterCut() {
    if (pack?.packId !== "SP_004") return;
    const state = app.getState();
    ensureStoryState();
    state.story.storyV2 = object(state.story.storyV2);
    if (Number(state.story.storyV2.chapterCutRevision || 0) >= 1) return;

    const openingScene = engine.sceneById(pack, "V2_001");
    const coffeeScene = engine.sceneById(pack, "V2_001B");
    if (!openingScene || !coffeeScene) return;

    // DZ15 originally shipped the first school-day thread and the later café
    // follow-up as one long chapter. DZ16 splits them at the natural hinge.
    // Move the one choice that belongs to the new follow-up chapter without
    // touching any of the player's existing answers.
    const oldCoffeeChoiceKey = choiceKey("V2_001", "s3_choice");
    const newCoffeeChoiceKey = choiceKey("V2_001B", "s3_choice");
    if (state.story.choiceSelections[oldCoffeeChoiceKey] != null && state.story.choiceSelections[newCoffeeChoiceKey] == null) {
      state.story.choiceSelections[newCoffeeChoiceKey] = state.story.choiceSelections[oldCoffeeChoiceKey];
      delete state.story.choiceSelections[oldCoffeeChoiceKey];
    }

    const openingSnapshot = state.story.progressionSnapshots?.V2_001;
    if (openingSnapshot && !state.story.progressionSnapshots?.V2_001B) {
      try {
        state.story.progressionSnapshots.V2_001B = JSON.parse(JSON.stringify(openingSnapshot));
      } catch (_) {
        state.story.progressionSnapshots.V2_001B = openingSnapshot;
      }
    }

    const openingWasCompleted = state.story.completedSceneIds.includes("V2_001");
    const openingWasUnlocked = state.story.unlockedSceneIds.includes("V2_001");
    const wasReadingOpening = state.story.activeSceneId === "V2_001";
    const oldReaderStep = Math.max(0, Number(state.story.readerStep || 0));

    // Preserve an in-progress DZ15 reader position. buildSequence() now sees
    // only the shortened Chapter 1, so its length is exactly the split point in
    // the old combined runtime sequence (including any choice-after beats).
    if (wasReadingOpening) {
      const prefixRuntime = {
        kind: "main",
        sceneId: "V2_001",
        scene: openingScene,
        replay: false,
        replaySelections: {},
        progressionSnapshot: openingSnapshot || null
      };
      const prefixLength = buildSequence(prefixRuntime).length;
      if (oldReaderStep >= prefixLength) {
        state.story.activeSceneId = "V2_001B";
        state.story.readerStep = Math.max(0, oldReaderStep - prefixLength);
        if (!state.story.unlockedSceneIds.includes("V2_001B")) state.story.unlockedSceneIds.push("V2_001B");
      }
    }

    // Anyone who already finished the old combined chapter has already read and
    // paid for both halves. Mark the inserted chapter complete too so the cut
    // cannot create a regression, another energy cost, or duplicate effects.
    if (openingWasCompleted) {
      if (!state.story.completedSceneIds.includes("V2_001B")) state.story.completedSceneIds.push("V2_001B");
      if (!state.story.unlockedSceneIds.includes("V2_001B")) state.story.unlockedSceneIds.push("V2_001B");
      state.story.sceneCompletedAt = object(state.story.sceneCompletedAt);
      if (!state.story.sceneCompletedAt.V2_001B) {
        state.story.sceneCompletedAt.V2_001B = state.story.sceneCompletedAt.V2_001 || new Date().toISOString();
      }
      state.memories = array(state.memories);
      if (coffeeScene.memory?.id && !state.memories.includes(coffeeScene.memory.id)) state.memories.push(coffeeScene.memory.id);
    } else if (openingWasUnlocked && state.story.activeSceneId === "V2_001B") {
      if (!state.story.unlockedSceneIds.includes("V2_001B")) state.story.unlockedSceneIds.push("V2_001B");
    }

    state.story.storyV2.chapterCutRevision = 1;
    state.story.storyV2.chapterCutMigratedAt = new Date().toISOString();
    app.saveState({ source: "story-v2-dz16-chapter-cut-migration" });
  }

  function repairV024CanonAlignment() {
    // SP_004 is the Story V2 continuity rewrite. Old SP_003-specific repairs must
    // never mutate the rewritten chapter state after migration.
    if (pack?.packId === "SP_004") return;
    const state = app.getState();
    const repairKey = "V024_CANON_ALIGNMENT";
    state.flags = object(state.flags);
    if (state.flags[repairKey]) return;

    const prematureHousing = [
      "MINA_HOUSING_LEAD_SHARED",
      "HOUSING_LEAD_DYNARIOT",
      "STORY_BAKUGO_KIRISHIMA_MENTIONED",
      "DYNARIOT_MEETING_POSSIBLE"
    ].some(key => Boolean(state.flags[key]));

    [
      "MINA_HOUSING_LEAD_SHARED",
      "HOUSING_LEAD_DYNARIOT",
      "STORY_BAKUGO_KIRISHIMA_MENTIONED",
      "DYNARIOT_MEETING_POSSIBLE"
    ].forEach(key => delete state.flags[key]);

    [
      "ROOMMATE_PRIORITY_RULES",
      "ROOMMATE_PRIORITY_SAFETY",
      "ROOMMATE_PRIORITY_DIRECT_TERMS",
      "MSG_M5_MEETING_GO",
      "MSG_M5_DETAILS_FIRST",
      "MSG_M5_TWO_GUYS",
      "MSG_M8_TAKE_TIME",
      "MSG_M8_ENTHUSIASM_PROBATION",
      "MSG_M8_TRUE_CRIME"
    ].forEach(key => delete state.story.traits?.[key]);

    const social = state.story.social;
    social.readMessageIds = array(social.readMessageIds).filter(id => !["MG_M_005", "MG_M_008"].includes(id));
    social.seenTalkIds = array(social.seenTalkIds).filter(id => id !== "TK_M_SUPPORT_STYLE");
    delete social.messageReplies?.MG_M_005;
    delete social.messageReplies?.MG_M_008;

    if (prematureHousing && state.story.completedSceneIds.includes("SC_005")) {
      state.story.completedSceneIds = state.story.completedSceneIds.filter(id => id !== "SC_005");
      if (!state.story.unlockedSceneIds.includes("SC_005")) state.story.unlockedSceneIds.push("SC_005");
      state.memories = array(state.memories).filter(id => id !== "MEM_SP3_005");
      delete state.story.choiceSelections?.s5_choice;
      delete state.story.progressionSnapshots?.SC_005;
      if (state.story.activeSceneId === "SC_005") state.story.readerStep = 0;
    } else if (prematureHousing && state.story.unlockedSceneIds.includes("SC_005")) {
      state.story.readerStep = state.story.activeSceneId === "SC_005" ? 0 : state.story.readerStep;
      delete state.story.choiceSelections?.s5_choice;
      delete state.story.progressionSnapshots?.SC_005;
    }

    state.flags[repairKey] = true;
    app.saveState({ source: "story-v024-canon-alignment" });
  }

  function repairAccidentalFreeSceneUnlock() {
    // This repair targeted an early SP_003 unlock bug only. Story V2 handles
    // legacy entitlement through its dedicated migration instead.
    if (pack?.packId === "SP_004") return;
    const state = app.getState();
    const repairKey = "V0121_SC002_ENERGY_GATE_REPAIR";

    if (state.flags?.[repairKey]) return;

    const unlocked = array(state.story?.unlockedSceneIds);
    const completed = array(state.story?.completedSceneIds);
    const noRealLifeClears = array(state.completionLog).length === 0;
    const noEnergy = Number(state.storyEnergy || 0) <= 0;
    const sceneWasAccidentallyOpened = unlocked.includes("SC_002") && !completed.includes("SC_002");

    // V0.11.0 accidentally shipped SC_002 with a zero Story Energy cost.
    // Only revoke that accidental unlock for untouched real-life saves.
    // Completed story remains preserved, and any save with real-life clears is left alone.
    if (sceneWasAccidentallyOpened && noRealLifeClears && noEnergy) {
      state.story.unlockedSceneIds = unlocked.filter(id => id !== "SC_002");
      if (state.story.progressionSnapshots) delete state.story.progressionSnapshots.SC_002;
      if (state.story.activeSceneId === "SC_002") {
        state.story.activeSceneId = null;
        state.story.readerStep = 0;
      }
    }

    state.flags = object(state.flags);
    state.flags[repairKey] = true;
    app.saveState({ source: "story-v0121-energy-gate-repair" });
  }

  function legacyPaidThroughOldOrder() {
    const state = app.getState();
    return Math.max(0, Number(state.story?.storyV2?.legacyPaidThroughOldOrder || state.story?.legacyV1?.paidThroughOldOrder || 0));
  }

  function isLegacyCoveredScene(scene) {
    if (!scene || pack?.packId !== "SP_004") return false;
    const paidThrough = legacyPaidThroughOldOrder();
    const startsAt = Math.max(0, Number(scene.legacyStartOldOrder || 0));
    return paidThrough > 0 && startsAt > 0 && startsAt <= paidThrough;
  }

  function chapterReadingLabel(scene) {
    const minutes = Math.max(0, Number(scene?.readingMinutes || 0));
    return minutes ? `≈ ${minutes} min read` : "";
  }

  function renderStoryHub() {
    if (!els.arcTitle) return;

    if (loadError) {
      els.arcTitle.textContent = "Story pack unavailable";
      els.arcDescription.textContent = "The story file could not be loaded. Open Life RPG through GitHub Pages rather than as a local file.";
      els.actionButton.disabled = true;
      els.actionButton.textContent = "Story unavailable";
      els.nextBadge.textContent = "Error";
      return;
    }

    if (!pack) {
      els.arcTitle.textContent = "Loading story...";
      els.arcDescription.textContent = "Preparing the current story pack.";
      return;
    }

    ensureStoryState();

    const state = app.getState();
    const story = state.story;
    const scenes = engine.orderedScenes(pack);
    const completed = new Set(story.completedSceneIds);
    const next = engine.nextScene(pack, story.completedSceneIds);

    els.arcTitle.textContent = pack.arc?.title || "Main Story";
    els.arcDescription.textContent = pack.arc?.description || "Your story is ready.";
    els.statusEyebrow.textContent = "CURRENT ARC";
    els.progressLabel.textContent = story.completedSceneIds.length
      ? `${story.completedSceneIds.length} chapter${story.completedSceneIds.length === 1 ? "" : "s"} completed`
      : "Story beginning";
    const legacyCoveredCount = scenes.filter(scene => isLegacyCoveredScene(scene)).length;
    els.progressHint.textContent = legacyCoveredCount
      ? `${legacyCoveredCount} rewritten chapter${legacyCoveredCount === 1 ? " is" : "s are"} already earned from your previous Main Story progress. Reading position autosaves; completed V2 chapters appear in Memories.`
      : "Reading position autosaves. Completed chapters can be replayed from Memories.";

    els.progressDots.innerHTML = scenes.map(scene => {
      const isComplete = completed.has(scene.id);
      const isUnlocked = story.unlockedSceneIds.includes(scene.id) || isLegacyCoveredScene(scene);
      const isCurrent = next?.id === scene.id;
      const stateClass = isComplete ? "complete" : isUnlocked ? "unlocked" : isCurrent ? "current" : "locked";
      return `<span class="story-progress-dot ${stateClass}" aria-label="${stateClass}"></span>`;
    }).join("");

    renderNextScene(next);
    renderNovelPane();
    renderPeople();
    renderPeoplePage();
    renderMemories();
    renderPhonePreview();
    renderPhoneSurfaces();
    renderWorldPulse();
    app.renderWorld?.();
  }

  function progressionRequirementMatches(requirement, snapshot = null) {
    if (!requirement || typeof requirement !== "object") return true;
    if (typeof app.evaluateProgressionCondition === "function") {
      return app.evaluateProgressionCondition(requirement, { snapshot });
    }

    const type = requirement.type || (requirement.capability ? "capability" : requirement.realmRank ? "realmRank" : null);
    const key = requirement.key || requirement.capability || requirement.realmRank;
    if (!type || !key) return true;

    let value = 0;
    if (type === "capability") value = Number(app.getCapabilityInfo?.(key)?.level || 1);
    else if (type === "realmRank") value = Number(app.getLegacyRealmRankInfo?.(key)?.level || 1);
    else return true;

    if (requirement.min != null && value < Number(requirement.min)) return false;
    if (requirement.max != null && value > Number(requirement.max)) return false;
    return true;
  }

  function sceneRequirementsMet(scene, snapshot = null) {
    const requirements = Array.isArray(scene?.requirements) ? scene.requirements : [];
    if (!requirements.every(requirement => progressionRequirementMatches(requirement, snapshot))) return false;
    if (scene?.readiness && typeof app.evaluateProgressionCondition === "function") {
      return app.evaluateProgressionCondition(scene.readiness, { snapshot });
    }
    return true;
  }

  /* V0.31.4r · Real-time story cadence
     Only chapters whose installed prose explicitly needs a later real day/daypart
     use this gate. Story Energy and Momentum can be ready in parallel. */
  function temporalDaypartBounds(part) {
    if (part === "morning") return [6, 11.5];
    if (part === "day") return [11, 16.5];
    if (part === "evening") return [17, 22];
    if (part === "night") return [20, 23.75];
    return [0, 24];
  }

  function sceneCompletionDate(sceneId) {
    const state = app.getState();
    const raw = state.story?.sceneCompletedAt?.[sceneId];
    const parsed = raw ? new Date(raw) : null;
    return parsed && Number.isFinite(parsed.getTime()) ? parsed : null;
  }

  function temporalGateInfo(scene, { createFallback = false } = {}) {
    const temporal = object(scene?.temporal);
    if (!Object.keys(temporal).length) return { required: false, met: true, availableAt: null, label: "" };
    const state = app.getState();
    ensureStoryState();
    const afterScene = temporal.afterScene || null;
    let completedAt = afterScene ? sceneCompletionDate(afterScene) : null;

    // Older saves did not record story timestamps. Anchor missing timing to migration
    // time rather than pretending the chapter was completed on an invented date.
    if (!completedAt && afterScene && array(state.story.completedSceneIds).includes(afterScene) && createFallback) {
      const stamp = new Date().toISOString();
      state.story.sceneCompletedAt[afterScene] = stamp;
      completedAt = new Date(stamp);
      app.saveState({ source: "story-temporal-migration" });
    }
    if (afterScene && !completedAt) return { required: true, met: false, availableAt: null, label: temporal.ui || "available later" };

    const base = completedAt ? new Date(completedAt) : new Date();
    const authoredMinDays = Math.max(0, Number(temporal.minCalendarDays || 0));
    const minDays = Math.min(MAX_STORY_CALENDAR_GAP_DAYS, authoredMinDays);
    const availableAt = new Date(base);
    availableAt.setHours(0, 0, 0, 0);
    availableAt.setDate(availableAt.getDate() + minDays);
    const [startHour] = temporalDaypartBounds(temporal.daypart);
    availableAt.setHours(Math.floor(startHour), Math.round((startHour % 1) * 60), 0, 0);

    // Dayparts are an earliest-opening window, not a miss-it-and-wait-another-day
    // appointment. Once the appropriate part of that story day has begun, the beat
    // stays available so immersion never turns into schedule anxiety.
    const now = new Date();
    const met = now.getTime() >= availableAt.getTime();
    let label = temporal.ui || "available later";
    if (!met) {
      const sameDay = localDateKey(availableAt) === localDateKey(now);
      const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
      const dayWord = sameDay ? "today" : localDateKey(availableAt) === localDateKey(tomorrow) ? "tomorrow" : availableAt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      const partLabel = temporal.daypart === "morning" ? "morning" : temporal.daypart === "evening" ? "evening" : temporal.daypart === "night" ? "night" : "";
      label = `Ready · available ${dayWord}${partLabel ? ` ${partLabel}` : ""}`;
    }
    return { required: true, met, availableAt, label };
  }

  function temporalGateMarkup(info) {
    if (!info?.required) return "";
    return `<section class="story-temporal-gate-v314r ${info.met ? "ready" : "waiting"}">
      <div class="story-momentum-kicker-v309">${info.met ? "STORY TIME READY" : "STORY TIME"}</div>
      <strong>${escapeHtml(info.met ? "The next story beat fits the current time." : info.label)}</strong>
      <p>${escapeHtml(info.met ? "Your Story Energy and other requirements can be used now." : "Some story beats open later today or tomorrow when a small time shift helps the pacing. Story-time alone never creates a multi-day wait.")}</p>
    </section>`;
  }

  /* V0.30.9 · Story Momentum
     Main-story costs now follow a gentle non-decreasing ladder, and a small
     number of chapters can ask for one spoiler-safe real-life nudge. Gates are
     OR-based and snapshot the player's current level when they become the next
     chapter, so "next level" always means one step beyond where they are now. */
  function effectiveSceneCost(scene) {
    const order = Math.max(1, Number(scene?.order || 1));
    if (order <= 1) return 0;

    const costFor = candidate => {
      const candidateOrder = Math.max(1, Number(candidate?.order || 1));
      if (candidateOrder <= 1) return 0;
      const authored = Math.max(0, Number(candidate?.cost || 0));
      const ladder = 5 + Math.floor(candidateOrder * 0.75);
      return Math.min(20, Math.max(authored, ladder));
    };

    // Authored scene costs are allowed to set a higher floor, but a later
    // chapter must never become cheaper again. Looking back across installed
    // chapters makes the curve genuinely non-decreasing even when an older
    // story pack contains a temporary authored spike.
    const ordered = pack ? engine.orderedScenes(pack) : [];
    const priorAndCurrent = ordered.filter(candidate => Number(candidate?.order || 0) <= order);
    const legacyCost=Math.min(20, Math.max(costFor(scene), ...priorAndCurrent.map(costFor)));
    return window.LifeRPGEconomy?.chapterCost(legacyCost) ?? legacyCost;
  }

  function momentumGateDefinition(scene) {
    if (scene?.momentum && typeof scene.momentum === "object") return scene.momentum;
    if (pack?.packId === "SP_004") return null;

    const order = Number(scene?.order || 0);

    // V0.31.3: Story Momentum can now use one or more requirement groups.
    // Every group is required, while the options inside a group are always OR-based.
    // This lets later chapters ask for a little more lived momentum without ever
    // forcing one exact hobby, workout or productivity route.
    const gate = (key, title, copy, groups) => ({ key, title, copy, groups });
    const group = (key, title, options, copy = "Choose any one option.") => ({ key, title, copy, options });

    if (order === 6) {
      return gate(
        "personal-interest-momentum-v1",
        "Bring one small piece of your own interests with you.",
        "One option is enough. This is simply a nudge to spend a little time on something you genuinely like.",
        [group("interest", "Personal-interest momentum", [
          { type: "realmActivity", realms: ["Hobbies", "Knowledge"], label: "Complete one Hobbies or Knowledge action" },
          { type: "time", categories: ["hobby", "gaming", "reading"], minutes: 10, label: "Spend 10 minutes on a hobby, game or reading" },
          { type: "adventure", realms: ["Hobbies"], label: "Move one active hobby / craft Adventure forward" }
        ])]
      );
    }

    if (order === 7) {
      return gate(
        "low-battery-momentum-v1",
        "Give your battery one small kindness first.",
        "Pick whichever version fits the day. Rest counts; this is not a productivity gate.",
        [group("recovery", "Low-battery momentum", [
          { type: "realmActivity", realms: ["Recovery", "Health"], label: "Complete one Recovery or gentle Health action" },
          { type: "time", categories: ["recovery", "reading", "gaming", "hobby"], minutes: 15, label: "Log 15 minutes of recovery or quiet off-duty time" }
        ])]
      );
    }

    if (order === 8) {
      return gate(
        "something-yours-momentum-v1",
        "Spend a little time on something that is yours.",
        "Any one route works. The point is personal interest, not performance.",
        [group("personal", "Something-for-you momentum", [
          { type: "realmActivity", realms: ["Hobbies", "Knowledge"], label: "Complete one Hobbies or Knowledge action" },
          { type: "time", categories: ["hobby", "reading", "gaming"], minutes: 15, label: "Spend 15 minutes on a hobby, reading or gaming" },
          { type: "adventure", realms: ["Hobbies"], label: "Log progress on a hobby / creative Adventure" }
        ])]
      );
    }

    if (order === 9) {
      return gate(
        "home-thinking-momentum-v1",
        "Bring one small bit of Home momentum with you.",
        "Choose whatever makes your actual living space or life admin a little easier.",
        [group("home", "Home momentum", [
          { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" },
          { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
          { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes on a home / life-admin reset" }
        ])]
      );
    }

    if (order === 10) {
      return gate(
        "home-momentum-v1",
        "Bring one small bit of Home momentum with you.",
        "Any one option is enough. Pick the one that fits the day you actually have.",
        [group("home", "Home momentum", [
          { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" },
          { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
          { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes on a home / life-admin reset" }
        ])]
      );
    }

    if (order === 11) {
      return gate(
        "home-prep-momentum-v1",
        "Prepare one small piece of Home first.",
        "This can be tiny. One concrete home action is enough, and timed actions count automatically through the same Life RPG log.",
        [group("home-prep", "Home preparation", [
          { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
          { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes cleaning, tidying or on home / life admin" },
          { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" }
        ])]
      );
    }

    if (order === 12) {
      return gate(
        "daily-rhythm-momentum-v1",
        "Make one small part of your daily rhythm easier.",
        "Choose a practical or gentle option. It does not need to be impressive.",
        [group("rhythm", "Daily-rhythm momentum", [
          { type: "realmActivity", realms: ["Home", "Health", "Recovery"], label: "Complete one Home, Health or Recovery action" },
          { type: "time", categories: ["life_admin", "recovery"], minutes: 10, label: "Log 10 minutes of practical setup or recovery" }
        ])]
      );
    }

    if (order === 13) {
      return gate(
        "household-and-self-momentum-v1",
        "Bring two small pieces of real-life momentum with you.",
        "Later chapters can ask for more than one requirement, but every requirement keeps flexible routes and can be completed while Story Energy is still building.",
        [
          group("household", "1 · Household momentum", [
            { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
            { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes on cleaning, tidying or life admin" },
            { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" }
          ]),
          group("own-life", "2 · Something for your own life", [
            { type: "realmActivity", realms: ["Hobbies", "Knowledge", "Recovery", "Health"], label: "Complete one Hobbies, Knowledge, Recovery or Health action" },
            { type: "time", categories: ["hobby", "gaming", "reading", "recovery"], minutes: 10, label: "Log 10 minutes of off-duty or recovery time" },
            { type: "adventure", realms: ["Hobbies"], label: "Move one hobby / creative Adventure forward" }
          ])
        ]
      );
    }

    if (order === 14) {
      return gate(
        "off-duty-momentum-v1",
        "Give yourself one small off-duty signal first.",
        "This is not a gym gate. Rest, gentle movement, reading, gaming, a hobby or another recovery action can all count.",
        [group("off-duty", "Off-duty momentum", [
          { type: "capabilityAdvance", capability: "wellbeing", label: "Reach your next Wellbeing level" },
          { type: "realmActivity", realms: ["Recovery", "Health"], label: "Complete one Recovery or gentle Health action" },
          { type: "time", categories: ["recovery", "hobby", "gaming", "reading"], minutes: 15, label: "Log 15 minutes of recovery or off-duty hobby time" },
          { type: "adventure", realms: ["Hobbies"], label: "Move one active hobby / craft Adventure forward" }
        ])]
      );
    }

    if (order === 15) {
      return gate(
        "common-space-momentum-v1",
        "Make a little room for something that is yours.",
        "One small off-duty action is enough. Reading, gaming, hobbies and curiosity all count.",
        [group("personal", "Something-for-you momentum", [
          { type: "realmActivity", realms: ["Hobbies", "Knowledge"], label: "Complete one Hobbies or Knowledge action" },
          { type: "time", categories: ["hobby", "gaming", "reading"], minutes: 10, label: "Spend 10 minutes on a hobby, game or reading" },
          { type: "adventure", realms: ["Hobbies"], label: "Move one hobby / creative Adventure forward" }
        ])]
      );
    }

    if (order === 18) {
      return gate(
        "shared-dinner-home-momentum-v1",
        "Bring one small bit of Home momentum with you.",
        "A tiny household or life-admin action is enough; this is about lived rhythm, not cleaning performance.",
        [group("home", "Home momentum", [
          { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
          { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes on household or life admin" },
          { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" }
        ])]
      );
    }

    if (order === 21) {
      return gate(
        "play-momentum-v1",
        "Make a little room for play first.",
        "This can be gaming, reading, a hobby or any other Hobbies action. The point is enjoyment, not productivity.",
        [group("play", "Play momentum", [
          { type: "realmActivity", realms: ["Hobbies"], label: "Complete one Hobbies action" },
          { type: "time", categories: ["gaming", "hobby", "reading"], minutes: 10, label: "Spend 10 minutes gaming, reading or on a hobby" },
          { type: "adventure", realms: ["Hobbies"], label: "Move one hobby / creative Adventure forward" }
        ])]
      );
    }

    if (order === 24) {
      return gate(
        "home-and-off-duty-momentum-v1",
        "Bring two small pieces of ordinary life with you.",
        "One household step and one off-duty step are enough. Every group keeps flexible routes.",
        [
          group("home", "1 · Home momentum", [
            { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
            { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes on household or life admin" },
            { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" }
          ]),
          group("off-duty", "2 · Off-duty momentum", [
            { type: "realmActivity", realms: ["Hobbies", "Recovery", "Health"], label: "Complete one Hobbies, Recovery or gentle Health action" },
            { type: "time", categories: ["recovery", "hobby", "gaming", "reading"], minutes: 10, label: "Spend 10 minutes on rest, reading, gaming or a hobby" },
            { type: "adventure", realms: ["Hobbies"], label: "Move one hobby / creative Adventure forward" }
          ])
        ]
      );
    }

    if (order === 28) {
      return gate(
        "workday-release-momentum-v1",
        "Close one small loop from the day — or deliberately put the day down.",
        "Work and recovery are equally valid routes. The scene should meet the day you actually had, not force more productivity after a hard one.",
        [group("release", "Workday release", [
          { type: "realmActivity", realms: ["Work", "Recovery"], label: "Complete one Work or Recovery action" },
          { type: "time", categories: ["work_home", "focus"], minutes: 10, label: "Spend 10 minutes closing one work loop" },
          { type: "time", categories: ["recovery", "reading", "gaming", "hobby"], minutes: 10, label: "Spend 10 minutes deliberately off duty" }
        ])]
      );
    }

    if (order === 29) {
      return gate(
        "ordinary-errand-momentum-v1",
        "Bring one small bit of ordinary-life momentum with you.",
        "A Home action or a few minutes of practical life admin is enough.",
        [group("home", "Ordinary-life momentum", [
          { type: "realmActivity", realms: ["Home"], label: "Complete one Home action" },
          { type: "time", categories: ["life_admin"], minutes: 10, label: "Spend 10 minutes on errands, household or life admin" },
          { type: "realmAdvance", realm: "Home", label: "Reach your next Home rank" }
        ])]
      );
    }

    if (order === 31) {
      return gate(
        "soft-evening-momentum-v1",
        "Make a little room for an actual off-duty evening first.",
        "Gaming, reading, hobbies and recovery all count. This is a permission-to-stop gate, not a performance gate.",
        [group("off-duty", "Off-duty momentum", [
          { type: "realmActivity", realms: ["Hobbies", "Recovery"], label: "Complete one Hobbies or Recovery action" },
          { type: "time", categories: ["recovery", "hobby", "gaming", "reading"], minutes: 10, label: "Spend 10 minutes on rest, reading, gaming or a hobby" }
        ])]
      );
    }

    return null;
  }

  function getMomentumGateState(scene, { create = false } = {}) {
    const definition = momentumGateDefinition(scene);
    if (!definition) return null;
    const state = app.getState();
    ensureStoryState();
    const current = state.story.momentumGates?.[scene.id];
    if (current && current.key === definition.key && current.activatedAt) return current;
    if (!create) return null;

    const snapshot = typeof app.getProgressionSnapshot === "function" ? app.getProgressionSnapshot() : null;
    const gateState = {
      key: definition.key,
      activatedAt: new Date().toISOString(),
      baselineCapabilities: { ...(snapshot?.capabilities || {}) },
      baselineRealmRanks: { ...(snapshot?.realmRanks || {}) }
    };
    state.story.momentumGates[scene.id] = gateState;
    app.saveState?.({ source: "story-momentum-gate-arm" });
    return gateState;
  }

  function rewardEventsSince(activatedAt) {
    const state = app.getState();
    const since = new Date(activatedAt || 0).getTime();
    return Array.isArray(state.rewardLedger?.events)
      ? state.rewardLedger.events.filter(event => {
          if (!event || event.duplicate || event.progressionRelevant === false) return false;
          const at = new Date(event.at || 0).getTime();
          return Number.isFinite(at) && at >= since;
        })
      : [];
  }

  function timeMinutesSince(activatedAt, categories = []) {
    const api = window.LifeRPGTime;
    if (!api?.getEntries) return 0;
    const since = new Date(activatedAt || 0).getTime();
    const allowed = new Set(categories || []);
    return api.getEntries().reduce((sum, entry) => {
      if (!entry || (allowed.size && !allowed.has(entry.categoryId))) return sum;
      const start = new Date(entry.startAt || entry.endAt || 0).getTime();
      const end = new Date(entry.endAt || entry.startAt || 0).getTime();
      if (!Number.isFinite(end) || end < since) return sum;
      const exactMinutes = Math.max(0, Number(entry.durationSeconds || 0) > 0 ? Number(entry.durationSeconds) / 60 : Number(entry.minutes || 0));
      if (!Number.isFinite(start)) return sum + exactMinutes;
      const overlapStart = Math.max(start, since);
      const overlapMinutes = Math.max(0, Math.min(exactMinutes, (end - overlapStart) / 60000));
      return sum + overlapMinutes;
    }, 0);
  }

  function adventureProgressSince(activatedAt, realms = []) {
    const api = window.LifeRPGAdventures;
    if (!api?.getLogs || !api?.getItem) return false;
    const since = new Date(activatedAt || 0).getTime();
    const allowed = new Set(realms || []);
    return api.getLogs().some(log => {
      const at = new Date(log?.at || 0).getTime();
      if (!Number.isFinite(at) || at < since) return false;
      const item = api.getItem(log.adventureId);
      return item && (!allowed.size || allowed.has(item.realm));
    });
  }

  function momentumOptionStatus(option, gateState) {
    if (!option || !gateState) return { met: false, detail: "" };

    if (option.type === "realmAdvance") {
      const baseline = Number(gateState.baselineRealmRanks?.[option.realm] || app.getLegacyRealmRankInfo?.(option.realm)?.level || 1);
      const current = Number(app.getLegacyRealmRankInfo?.(option.realm)?.level || 1);
      return { met: current > baseline, detail: `Rank ${current} · target ${baseline + 1}` };
    }

    if (option.type === "capabilityAdvance") {
      const baseline = Number(gateState.baselineCapabilities?.[option.capability] || app.getCapabilityInfo?.(option.capability)?.level || 1);
      const current = Number(app.getCapabilityInfo?.(option.capability)?.level || 1);
      return { met: current > baseline, detail: `Level ${current} · target ${baseline + 1}` };
    }

    if (option.type === "realmActivity") {
      const allowed = new Set(option.realms || []);
      const count = rewardEventsSince(gateState.activatedAt).filter(event => allowed.has(event.realm)).length;
      return { met: count > 0, detail: count ? `${count} logged` : "0 logged since this appeared" };
    }

    if (option.type === "time") {
      const minutes = timeMinutesSince(gateState.activatedAt, option.categories || []);
      const target = Math.max(1, Number(option.minutes || 15));
      return { met: minutes + 0.01 >= target, detail: `${Math.min(target, Math.floor(minutes))} / ${target} min` };
    }

    if (option.type === "adventure") {
      const met = adventureProgressSince(gateState.activatedAt, option.realms || []);
      return { met, detail: met ? "Progress logged" : "No new project step yet" };
    }

    return { met: false, detail: "" };
  }

  function momentumGateInfo(scene, { create = false } = {}) {
    const definition = momentumGateDefinition(scene);
    if (!definition) return { required: false, met: true, definition: null, state: null, groups: [], options: [] };
    const gateState = getMomentumGateState(scene, { create });
    if (!gateState) return { required: true, met: false, definition, state: null, groups: [], options: [] };

    const rawGroups = Array.isArray(definition.groups) && definition.groups.length
      ? definition.groups
      : [{ key: "default", title: "Story momentum", copy: definition.copy || "Choose any one option.", options: array(definition.options) }];
    const groups = rawGroups.map((entry, index) => {
      const options = array(entry.options).map(option => ({ ...option, ...momentumOptionStatus(option, gateState) }));
      return {
        ...entry,
        key: entry.key || `group-${index + 1}`,
        options,
        met: options.some(option => option.met)
      };
    });
    const options = groups.flatMap(entry => entry.options);
    return { required: true, met: groups.every(entry => entry.met), definition, state: gateState, groups, options };
  }

  function momentumGateMarkup(info) {
    if (!info?.required || !info.definition) return "";
    const groups = array(info.groups);
    const groupMarkup = groups.map((group, index) => {
      const options = array(group.options).map(option => `
        <li class="story-momentum-option-v309 ${option.met ? "done" : ""}">
          <span>${option.met ? "✓" : "○"}</span>
          <div><strong>${escapeHtml(option.label)}</strong>${option.detail ? `<small>${escapeHtml(option.detail)}</small>` : ""}</div>
        </li>`).join("");
      return `
        <div class="story-momentum-group-v313 ${group.met ? "ready" : ""}">
          ${groups.length > 1 ? `<div class="story-momentum-group-head-v313"><strong>${escapeHtml(group.title || `Requirement ${index + 1}`)}</strong><span>${group.met ? "✓ READY" : "CHOOSE ONE"}</span></div>` : ""}
          ${group.copy && groups.length > 1 ? `<p>${escapeHtml(group.copy)}</p>` : ""}
          <ul>${options}</ul>
        </div>`;
    }).join("");
    const completeCount = groups.filter(group => group.met).length;
    const status = groups.length > 1 ? `${completeCount} / ${groups.length} READY` : (info.met ? "MOMENTUM READY" : "ONE SMALL REAL-LIFE NUDGE");
    return `
      <section class="story-momentum-gate-v309 ${info.met ? "ready" : ""}">
        <div class="story-momentum-kicker-v309">${status}</div>
        <strong>${escapeHtml(info.definition.title)}</strong>
        <p>${escapeHtml(info.definition.copy)}</p>
        <div class="story-momentum-groups-v313">${groupMarkup}</div>
      </section>`;
  }

  function progressionRequirementInfo(scene) {
    const snapshot = null;
    const requirements = array(scene?.requirements).map((requirement, index) => {
      const met = progressionRequirementMatches(requirement, snapshot);
      let detail = "";
      const type = requirement?.type || (requirement?.capability ? "capability" : requirement?.realmRank ? "realmRank" : "");
      const key = requirement?.key || requirement?.capability || requirement?.realmRank;
      if (type === "capability" && key) {
        const current = Number(app.getCapabilityInfo?.(key)?.level || 1);
        detail = requirement.min != null ? `Level ${current} · target ${Number(requirement.min)}` : `Level ${current}`;
      } else if (type === "realmRank" && key) {
        const current = Number(app.getLegacyRealmRankInfo?.(key)?.level || 1);
        detail = requirement.min != null ? `Rank ${current} · target ${Number(requirement.min)}` : `Rank ${current}`;
      }
      return {
        met,
        label: requirement?.uiLabel || requirement?.label || `Real-life readiness ${index + 1}`,
        detail
      };
    });
    if (scene?.readiness) {
      requirements.push({
        met: typeof app.evaluateProgressionCondition === "function" ? app.evaluateProgressionCondition(scene.readiness) : true,
        label: scene.readiness?.uiLabel || scene.readiness?.label || "Story readiness",
        detail: ""
      });
    }
    return { required: requirements.length > 0, met: requirements.every(item => item.met), requirements };
  }

  function progressionRequirementMarkup(info) {
    if (!info?.required) return "";
    return `
      <section class="story-readiness-gate-v313 ${info.met ? "ready" : ""}">
        <div class="story-momentum-kicker-v309">${info.met ? "READINESS READY" : "REAL-LIFE READINESS"}</div>
        <strong>Additional chapter requirements</strong>
        <p>These stay visible while you build Story Energy, so progress can happen in parallel.</p>
        <ul>${array(info.requirements).map(item => `
          <li class="story-momentum-option-v309 ${item.met ? "done" : ""}">
            <span>${item.met ? "✓" : "○"}</span>
            <div><strong>${escapeHtml(item.label)}</strong>${item.detail ? `<small>${escapeHtml(item.detail)}</small>` : ""}</div>
          </li>`).join("")}</ul>
      </section>`;
  }

  function getSceneProgressionSnapshot(sceneId, { create = false } = {}) {
    const state = app.getState();
    ensureStoryState();
    const existing = state.story.progressionSnapshots?.[sceneId];
    if (existing && typeof existing === "object") return existing;
    if (!create || typeof app.getProgressionSnapshot !== "function") return null;

    const snapshot = app.getProgressionSnapshot();
    state.story.progressionSnapshots[sceneId] = snapshot;
    return snapshot;
  }

  function getSocialProgressionSnapshot(kind, sceneId, { create = false } = {}) {
    const state = app.getState();
    ensureStoryState();
    const keys = {
      talk: ["activeTalkId", "activeTalkProgressionSnapshot"],
      hangout: ["activeHangoutId", "activeHangoutProgressionSnapshot"],
      event: ["activeRandomEventId", "activeRandomEventProgressionSnapshot"]
    };
    const [idKey, snapshotKey] = keys[kind] || keys.talk;
    const existing = state.story.social?.[snapshotKey];

    if (state.story.social?.[idKey] === sceneId && existing && typeof existing === "object") return existing;
    if (!create || typeof app.getProgressionSnapshot !== "function") return null;

    const snapshot = app.getProgressionSnapshot();
    state.story.social[snapshotKey] = snapshot;
    return snapshot;
  }

  function renderNextScene(scene) {
    const state = app.getState();
    const story = state.story;

    if (!scene) {
      const completedScenes = engine.orderedScenes(pack).filter(item => story.completedSceneIds.includes(item.id));
      const latestCompleted = completedScenes.at(-1) || null;

      els.nextTitle.textContent = "Current arc complete";
      els.nextBadge.textContent = "Complete";
      els.nextIcon.textContent = "✓";
      els.nextTeaser.textContent = "You have reached the end of the story currently installed in Life RPG. Finished chapters remain replayable at any time.";
      els.energyNeed.innerHTML = `<span class="story-energy-pill ready">Choices saved</span><span class="story-energy-pill ready">Memories unlocked</span>`;
      els.actionButton.disabled = !latestCompleted;
      els.actionButton.textContent = latestCompleted ? "Replay latest chapter" : "No chapter available";
      els.actionHint.textContent = latestCompleted
        ? "Replay mode is sandboxed: rereading or trying different choices will never overwrite your canon save."
        : "Real-life progress can keep accumulating while the story grows.";
      return;
    }

    const unlocked = story.unlockedSceneIds.includes(scene.id);
    const legacyCovered = isLegacyCoveredScene(scene);
    const active = story.activeSceneId === scene.id;
    const step = Number(story.readerStep || 0);
    const cost = legacyCovered ? 0 : effectiveSceneCost(scene);
    const enoughEnergy = Number(state.storyEnergy || 0) >= cost;
    const progression = (unlocked || legacyCovered) ? { required: false, met: true, requirements: [] } : progressionRequirementInfo(scene);
    const momentum = (unlocked || legacyCovered) ? { required: false, met: true, groups: [] } : momentumGateInfo(scene, { create: true });
    const temporal = legacyCovered ? { required: false, met: true, availableAt: null, label: "" } : temporalGateInfo(scene, { createFallback: true });
    const readyForScene = progression.met && momentum.met && temporal.met;
    const readingLabel = chapterReadingLabel(scene);

    if (unlocked) {
      els.nextTitle.textContent = scene.title;
      els.nextBadge.textContent = active && step > 0 ? "In progress" : "Unlocked";
      els.nextIcon.textContent = active && step > 0 ? "▶" : "✦";
      els.nextTeaser.textContent = active && step > 0
        ? "Continue exactly where you stopped reading."
        : "This chapter is unlocked and ready to read.";
      els.energyNeed.innerHTML = `<span class="story-energy-pill ready">✓ Whole chapter unlocked</span>${readingLabel ? `<span class="story-energy-pill">${escapeHtml(readingLabel)}</span>` : ""}${temporalGateMarkup(temporal)}`;
      els.actionButton.disabled = !temporal.met;
      els.actionButton.textContent = temporal.met ? (active && step > 0 ? "Continue chapter" : "Read chapter") : temporal.label;
      els.actionHint.textContent = temporal.met
        ? "Choices change hidden story state. There is no paid 'correct' answer."
        : "The chapter is already yours; it is only waiting for a later-today or next-day story beat.";
      return;
    }

    if (legacyCovered) {
      els.nextTitle.textContent = scene.title;
      els.nextBadge.textContent = "Already earned";
      els.nextIcon.textContent = `V2-${String(scene.order || 1).padStart(2, "0")}`;
      els.nextTeaser.textContent = "This rewritten chapter is covered by Story Energy you already spent in the previous Main Story. Read it freely; old relationship progress will not be paid twice.";
      els.energyNeed.innerHTML = `<span class="story-energy-pill ready">✓ Previous progress covers this chapter</span>${readingLabel ? `<span class="story-energy-pill">${escapeHtml(readingLabel)}</span>` : ""}`;
      els.actionButton.disabled = false;
      els.actionButton.textContent = active && step > 0 ? "Continue rewritten chapter" : "Read rewritten chapter";
      els.actionHint.textContent = "Your earlier canon choices were carried into the rewrite where the same decision still exists. New material can still remember new details without duplicating relationship rewards.";
      return;
    }

    const first = Number(scene.order || 0) === 1;
    els.nextTitle.textContent = first ? scene.title : "Next chapter";
    els.nextBadge.textContent = cost === 0 ? "Free" : `${cost} 🔥`;
    els.nextIcon.textContent = first ? "01" : "?";
    els.nextTeaser.textContent = first
      ? "Start at the beginning of my ordinary life, before anything changes."
      : "The next chapter stays spoiler-free until you unlock it.";

    const energyMarkup = cost === 0
      ? `<span class="story-energy-pill ready">No Story Energy required</span>${readingLabel ? `<span class="story-energy-pill">${escapeHtml(readingLabel)}</span>` : ""}`
      : enoughEnergy
        ? `<span class="story-energy-pill ready">${app.formatEnergy?.(state.storyEnergy) ?? state.storyEnergy} 🔥 available</span><span class="story-energy-pill">${cost} 🔥 to unlock chapter</span>${readingLabel ? `<span class="story-energy-pill">${escapeHtml(readingLabel)}</span>` : ""}`
        : `<span class="story-energy-pill">${app.formatEnergy?.(state.storyEnergy) ?? state.storyEnergy} 🔥 available</span><span class="story-energy-pill locked">Need ${app.formatEnergy?.(Math.max(0, cost - Number(state.storyEnergy || 0))) ?? Math.max(0, cost - Number(state.storyEnergy || 0))} more</span>${readingLabel ? `<span class="story-energy-pill">${escapeHtml(readingLabel)}</span>` : ""}`;
    const requirementMarkup = `${progressionRequirementMarkup(progression)}${momentumGateMarkup(momentum)}${temporalGateMarkup(temporal)}`;
    els.energyNeed.innerHTML = `${energyMarkup}${requirementMarkup}`;

    if (!readyForScene) {
      els.actionButton.disabled = true;
      els.actionButton.textContent = !temporal.met
        ? temporal.label
        : momentum.required && !momentum.met
          ? (array(momentum.groups).length > 1 ? "Complete the chapter requirements" : "Choose one small momentum option")
          : "Not quite ready yet";
      els.actionHint.textContent = !temporal.met
        ? "Story time is a light immersion gate only: later today or, at most, tomorrow. Energy and other requirements can still be completed in parallel."
        : "Requirements stay visible even before you have enough Story Energy, so you can complete them in parallel. Flexible OR-options are meant to nudge, not force one exact activity.";
      return;
    }

    if (cost === 0) {
      els.actionButton.disabled = false;
      els.actionButton.textContent = "Begin story";
      els.actionHint.textContent = "The opening chapter is free.";
      return;
    }

    if (enoughEnergy) {
      els.actionButton.disabled = false;
      els.actionButton.textContent = `Unlock next chapter · ${cost} 🔥`;
      els.actionHint.textContent = "All requirements are ready. Unlocking pays for the complete chapter; reading, Previous and choices are free after that.";
    } else {
      const missing = Math.max(0, cost - Number(state.storyEnergy || 0));
      els.actionButton.disabled = true;
      els.actionButton.textContent = `Need ${app.formatEnergy?.(missing) ?? missing} more Story Energy`;
      els.actionHint.textContent = "Your non-energy requirements are already tracked while you build Story Energy. Daily check-ins, habits, quests, reading, tracked game goals, Side Adventures and useful Life RPG upkeep can all help fund the next chapter.";
    }
  }

  function renderPeople() {
    const visible = knownPeople();

    if (!visible.length) {
      els.peopleList.innerHTML = `<div class="empty-state compact">For now, my social orbit is still my ordinary life.</div>`;
      return;
    }

    els.peopleList.innerHTML = visible.map(person => {
      const schedule = personScheduleStatus(person.id);
      const talk = nextTalkForPerson(person.id);
      const hangout = nextHangoutForPerson(person.id);
      const hangoutUnlocked = !person.hangoutUnlockFlag || Boolean(app.getState().flags?.[person.hangoutUnlockFlag]);
      const messagesUnlocked = !person.messageUnlockFlag || Boolean(app.getState().flags?.[person.messageUnlockFlag]);
      const unread = messagesUnlocked ? unreadMessageCount(person.id) : 0;
      const pending = messagesUnlocked ? pendingReplyCount(person.id) : 0;
      const avatar = person.cardAsset
        ? `<span class="story-person-avatar"><img src="${escapeHtml(uiThumb(person.cardAsset))}" alt="" loading="lazy" decoding="async" /></span>`
        : `<span class="story-person-initial">${escapeHtml(person.name?.charAt(0) || "✦")}</span>`;
      const dailyBondDone = talkBondEarnedToday(person.id);
      const talkLabel = talk ? (dailyBondDone ? "New Talk · ✓ today" : "New Talk ✦") : "Talk · caught up";

      return `
        <article class="story-person-card ${escapeClass(person.tone || "default")}">
          ${avatar}
          <div class="story-person-copy">
            <strong>${escapeHtml(person.name)}</strong>
            <small>${escapeHtml(personRole(person))}</small>
            <span class="story-person-now-v314bf">${escapeHtml(schedule.label)}</span>
            <span class="story-person-social-note">Talk and Hang Out follow where people actually are. Messages stay asynchronous.</span>
          </div>
          <div class="story-person-actions">
            <button class="secondary-button" type="button" data-talk-person="${escapeHtml(person.id)}" ${talk ? "" : "disabled"}>${escapeHtml(talkLabel)}</button>
            <button class="ghost-button" type="button" data-message-person="${escapeHtml(person.id)}" ${messagesUnlocked ? "" : "disabled"}>${messagesUnlocked ? `Messages${unread ? ` · ${unread} new` : pending ? " · reply open" : ""}` : "Messages · Not exchanged"}</button>
            <button class="ghost-button hangout-button ${hangoutUnlocked && hangout ? "ready" : "locked"}" type="button" data-hangout-person="${escapeHtml(person.id)}" ${hangoutUnlocked && hangout ? "" : "disabled"}>${hangoutUnlocked ? (hangout ? "Hang Out" : "Hang Out · More later") : "Hang Out · Locked"}</button>
          </div>
        </article>
      `;
    }).join("");
  }

  function relationshipLabel(person) {
    const state = app.getState();
    if (person.id === "mina") {
      if (state.flags?.MINA_CLOSE_FRIEND) return "Close friend";
      if (state.flags?.MINA_CHOSEN_FRIENDSHIP_CONFIRMED) return "Good friend";
      if (state.flags?.MINA_FRIENDSHIP_ESTABLISHED) return "Friend";
      if (state.flags?.MINA_HANGOUTS_UNLOCKED) return "Making plans";
      if (state.flags?.STORY_MINA_FRIENDSHIP_STARTED) return "New connection";
    }
    if (person.id === "izuku") {
      if (state.flags?.IZUKU_DYNA_COOP_STARTED && state.flags?.IZUKU_CONTACT_ESTABLISHED) return "Familiar acquaintance";
      if (state.flags?.IZUKU_CONTACT_ESTABLISHED) return "New contact";
      if (state.flags?.IZUKU_DYNA_COOP_STARTED) return "Acquaintance · temporary DynaRiot overlap";
      if (state.flags?.STORY_MET_IZUKU) return "New acquaintance";
    }
    if (["kirishima", "bakugo"].includes(person.id)) {
      if (state.flags?.HOUSEHOLD_FORMATION_PHASE_ONE_COMPLETE) return "Roommate · getting familiar";
      if (state.flags?.DYNARIOT_MOVE_IN_COMPLETE) return "Roommate";
      if (state.flags?.DYNARIOT_ROOMMATE_ACCEPTED) return "Future roommate";
      if (state.flags?.DYNARIOT_ROOMMATE_MEETING_COMPLETE) return "New acquaintance";
    }
    return "Known person";
  }

  function knownDetailsForPerson(person) {
    const state = app.getState();
    const details = [];
    if (person.id === "mina") {
      if (state.flags?.STORY_MET_MINA) details.push("You met through the hero outreach program at school.");
      if (state.flags?.STORY_MINA_FRIENDSHIP_STARTED) details.push("She chose to keep talking after the formal introductions were over.");
      if (state.flags?.MINA_REAL_COFFEE_COMPLETE) details.push("Coffee stopped being a vague someday-plan and became part of your actual off-duty life.");
      if (state.flags?.MINA_BOOKSTORE_HANGOUT_COMPLETE) details.push("Bookstores and small detours have become plausible plans together.");
      if (state.flags?.MINA_NERD_SIDE_VISIBLE) details.push("She has met the version of you who can happily over-explain books, games, figures and collector nonsense.");
      if (state.flags?.MINA_KNOWS_HOUSING_PROBLEM) details.push("She knows the commute and housing situation are genuinely wearing you down.");
      if (state.flags?.MINA_CHOSEN_FRIENDSHIP_CONFIRMED) details.push("Plans no longer need a practical excuse; you see each other because you want to.");
      if (state.flags?.MINA_KNOWS_RR_DYNAMIGHT_FAN) details.push("She knows Red Riot and Dynamight are a private fandom topic and has promised not to make it weird.");
      if (state.flags?.DYNARIOT_ROOMMATE_MEETING_COMPLETE) details.push("She knows exactly how much information she omitted before that roommate viewing.");
      if (state.locations?.cafe) details.push("Koharu Café has become one of the places you can naturally end up together.");
    }
    if (person.id === "kirishima") {
      if (state.flags?.STORY_MET_KIRISHIMA) details.push("Mina introduced you during a possible-roommate viewing.");
      if (state.flags?.STORY_MET_KIRISHIMA) details.push("You knew Red Riot’s public hero work for years before meeting Eijiro privately. He does not know how much.");
      if (state.flags?.DYNARIOT_ROOMMATE_MEETING_COMPLETE) details.push("He was warm, practical and unexpectedly easy to talk to in person.");
      if (state.flags?.DYNARIOT_MOVE_IN_COMPLETE) details.push("You now share a home, which means ordinary routines matter more than first impressions.");
      if (state.flags?.HOUSEHOLD_ROUTINE_STARTED) details.push("Shared errands, kitchen overlap and low-pressure downtime are becoming normal instead of notable.");
    }
    if (person.id === "bakugo") {
      if (state.flags?.STORY_MET_BAKUGO) details.push("Mina introduced you during a possible-roommate viewing.");
      if (state.flags?.STORY_MET_BAKUGO) details.push("You knew Dynamight’s public hero work for years before meeting Katsuki privately. He does not know how much.");
      if (state.flags?.DYNARIOT_ROOMMATE_MEETING_COMPLETE) details.push("He made it clear that the spare room comes with rules, not instant friendship.");
      if (state.flags?.DYNARIOT_MOVE_IN_COMPLETE) details.push("You now share a home. Reliability and respecting each other’s space are doing more work than small talk.");
      if (state.flags?.HOUSEHOLD_ROUTINE_STARTED) details.push("Household standards, schedules and practical care are becoming a language you can both understand.");
    }
    if (person.id === "izuku") {
      if (state.flags?.STORY_MET_IZUKU) details.push("Mina introduced you after an accidental encounter during an ordinary shopping afternoon.");
      if (state.flags?.IZUKU_INTRO_VIA_MINA) details.push("You met him through Mina rather than through DynaRiot, which means the connection has its own starting point.");
      if (state.flags?.IZUKU_CONTACT_ESTABLISHED) details.push("Contact details were exchanged only after Mina checked with you first.");
      if (state.flags?.IZUKU_DYNA_COOP_STARTED) details.push("A temporary DynaRiot collaboration means you sometimes cross paths at the agency as well.");
    }
    if (!details.length) details.push("You are still learning what this connection might become.");
    return details;
  }

  function renderPeoplePage() {
    if (!els.peopleDirectory || !els.peopleProfileHero || !els.peopleProfileActions || !els.peopleProfileDetails) return;
    const people = knownPeople();
    const state = app.getState();

    if (!people.length) {
      els.peopleDirectory.innerHTML = `<div class="empty-state compact">No social contacts yet.</div>`;
      els.peopleProfileHero.innerHTML = `<div class="people-profile-empty"><span>✿</span><strong>Your social world will grow through the story.</strong><p>People appear here only after Luca has actually met them.</p></div>`;
      els.peopleProfileActions.innerHTML = `<div class="empty-state compact">Nothing to do here yet.</div>`;
      els.peopleProfileDetails.innerHTML = `<div class="empty-state compact">No shared history yet.</div>`;
      return;
    }

    let selectedId = state.story.social.selectedPeoplePersonId;
    if (!people.some(person => person.id === selectedId)) selectedId = people[0].id;
    state.story.social.selectedPeoplePersonId = selectedId;
    const selected = people.find(person => person.id === selectedId) || people[0];

    els.peopleDirectory.innerHTML = people.map(person => {
      const active = person.id === selected.id;
      const unread = unreadMessageCount(person.id);
      return `
        <button class="people-directory-card ${active ? "active" : ""}" type="button" data-people-select="${escapeHtml(person.id)}">
          <span class="people-directory-avatar">${person.cardAsset ? `<img src="${escapeHtml(uiThumb(person.cardAsset))}" alt="" loading="lazy" decoding="async" />` : escapeHtml(person.name?.charAt(0) || "✦")}</span>
          <span class="people-directory-copy"><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(relationshipLabel(person))}</small></span>
          ${unread ? `<span class="people-directory-unread">${unread}</span>` : ""}
        </button>`;
    }).join("");

    const label = relationshipLabel(selected);
    const schedule = personScheduleStatus(selected.id);
    els.peopleProfileHero.innerHTML = `
      <div class="people-profile-art ${escapeClass(selected.tone || "default")}">
        ${selected.cardAsset ? `<img src="${escapeHtml(uiThumb(selected.cardAsset))}" alt="${escapeHtml(selected.name)}" loading="lazy" decoding="async" />` : `<span>${escapeHtml(selected.name?.charAt(0) || "✦")}</span>`}
      </div>
      <div class="people-profile-copy">
        <p class="eyebrow">${escapeHtml(label)}</p>
        <h2>${escapeHtml(selected.name)}</h2>
        <p class="people-profile-role">${escapeHtml(personRole(selected))}</p>
        <div class="people-profile-status"><span>✿</span><strong>${escapeHtml(label)}</strong><small>Relationship state is shown through access and behavior — never a love meter.</small></div>
        <div class="people-profile-now-v314bf"><span>◷</span><strong>${escapeHtml(schedule.label)}</strong><small>${schedule.talkReachable ? "You can talk if there is a fitting conversation here." : schedule.working ? "They have their own workday. Messages can still wait for them." : "Not every moment is available on demand."}</small></div>
      </div>`;

    const talk = nextTalkForPerson(selected.id);
    const hangout = nextHangoutForPerson(selected.id);
    const hangoutUnlocked = !selected.hangoutUnlockFlag || Boolean(state.flags?.[selected.hangoutUnlockFlag]);
    const messagesUnlocked = !selected.messageUnlockFlag || Boolean(state.flags?.[selected.messageUnlockFlag]);
    const unread = messagesUnlocked ? unreadMessageCount(selected.id) : 0;
    const pending = messagesUnlocked ? pendingReplyCount(selected.id) : 0;
    els.peopleProfileActions.innerHTML = `
      <button class="social-action-card" type="button" data-talk-person="${escapeHtml(selected.id)}" ${talk ? "" : "disabled"}>
        <span class="social-action-icon">💬</span><span><strong>New Talk</strong><small>${talk ? (reactivityScore(talk) > 0 ? "Conversation can pick up on what you’ve been doing lately · free" : talkBondEarnedToday(selected.id) ? "Today’s relationship gain is already earned · keep chatting for fun" : "First completed chat today grows familiarity · extra chats are just for fun") : schedule.working ? "Not available right now · they are working" : schedule.locationKey && !schedule.unlocked ? "They are out somewhere you cannot visit yet" : "No new Talk here right now · previous conversations are in the Archive below"}</small></span><b>${talk ? (talkBondEarnedToday(selected.id) ? "✓ TODAY" : "NEW") : "LATER"}</b>
      </button>
      <button class="social-action-card" type="button" data-profile-message-person="${escapeHtml(selected.id)}" data-view-target="phone" ${messagesUnlocked ? "" : "disabled"}>
        <span class="social-action-icon">${messagesUnlocked ? "✉" : "🔒"}</span><span><strong>Messages</strong><small>${messagesUnlocked ? (unread ? `${unread} unread conversation${unread === 1 ? "" : "s"}` : pending ? `${pending} ${pending === 1 ? "reply is" : "replies are"} still open whenever you want` : "Story-linked threads · no expiry") : "Contact details have not been exchanged."}</small></span>${messagesUnlocked && unread ? `<b class="message-count">${unread} NEW</b>` : messagesUnlocked && pending ? `<b class="message-count reply-waiting">REPLY</b>` : ""}
      </button>
      <button class="social-action-card ${hangoutUnlocked && hangout ? "ready" : "locked"}" type="button" data-hangout-person="${escapeHtml(selected.id)}" ${hangoutUnlocked && hangout ? "" : "disabled"}>
        <span class="social-action-icon">${hangoutUnlocked ? "☕" : "🔒"}</span><span><strong>Hang Out</strong><small>${hangoutUnlocked ? (hangout ? "Spend time together · free" : schedule.working ? "Not now · they are working" : "No hangout fits right now; try another part of the day") : "Unlocks naturally through the story"}</small></span><b>${hangoutUnlocked && hangout ? "FREE" : hangoutUnlocked ? "LATER" : "???"}</b>
      </button>`;

    const details = knownDetailsForPerson(selected);
    const readTalks = array(state.story.social.seenTalkIds)
      .map(talkById).filter(item => item?.personId === selected.id).reverse();
    const talkArchiveMarkup = `<details class="talk-archive-v314cy">
      <summary>✿ Talk Archive <span>${readTalks.length} remembered · replay any time</span></summary>
      <p>Only conversations you have already finished appear here. Replay choices are just for fun and never overwrite what Luca actually said.</p>
      <div class="talk-archive-list-v314cy">${readTalks.length
        ? readTalks.map(talk => `<button type="button" data-replay-talk="${escapeHtml(talk.id)}"><span>${escapeHtml(talk.title || "A conversation")}</span><small>Revisit · no rewards</small></button>`).join("")
        : "<p>Your conversations will collect here after you read them.</p>"}</div>
    </details>`;
    els.peopleProfileDetails.innerHTML = `
      <div class="people-known-summary">
        <strong>${escapeHtml(selected.name)}</strong>
        <p>${escapeHtml(personRole(selected))}</p>
      </div>
      <div class="people-social-rhythm"><small>CURRENT RHYTHM</small><p>${escapeHtml(socialRhythmForPerson(selected))}</p></div>
      <div class="people-known-list">${details.map(item => `<div><span>✿</span><p>${escapeHtml(item)}</p></div>`).join("")}</div>
      ${window.LifeRPGRelationshipMemory?.sharedThreadMarkup?.(selected.id) || ""}
      ${talkArchiveMarkup}
      <div class="people-known-footnote">No meter. No optimization math. Shared history shows up through what people remember and how they behave.</div>`;
  }

  function selectPeoplePerson(personId) {
    const state = app.getState();
    const person = knownPeople().find(item => item.id === personId);
    if (!person) return;
    state.story.social.selectedPeoplePersonId = personId;
    app.saveState({ source: "social-people-select" });
    renderPeoplePage();
  }

  function renderMemories() {
    const state = app.getState();
    const completed = state.story.completedSceneIds || [];

    if (!completed.length) {
      els.memoryList.className = "empty-state compact";
      els.memoryList.innerHTML = "Nothing has been added to Memories yet.";
      return;
    }

    els.memoryList.className = "story-memory-list";
    els.memoryList.innerHTML = completed.map(sceneId => {
      const scene = engine.sceneById(pack, sceneId);
      const memory = scene?.memory;
      if (!scene || !memory) return "";

      return `
        <article class="story-memory-card">
          <div class="story-memory-mark">${String(scene.order || 0).padStart(2, "0")}</div>
          <div class="story-memory-copy">
            <small>Memory · Replay</small>
            <strong>${escapeHtml(memory.title)}</strong>
            <p>${escapeHtml(memory.subtitle || "")}</p>
            <span class="memory-replay-note">Replay choices are sandboxed and never overwrite your canon save.</span>
          </div>
          <button class="secondary-button" data-replay-scene="${escapeHtml(scene.id)}">Replay</button>
        </article>
      `;
    }).join("");
  }

  function knownPeople() {
    const state = app.getState();
    return Object.entries(pack?.people || {})
      .map(([id, person]) => ({ id, ...person }))
      .filter(person => !person.revealFlag || Boolean(state.flags?.[person.revealFlag]));
  }

  function socialTalks() {
    return Array.isArray(pack?.social?.talks) ? pack.social.talks : [];
  }

  function socialMessages() {
    return Array.isArray(pack?.social?.messages) ? pack.social.messages : [];
  }

  /* V0.31.4r · Social immersion scheduler
     Story flags make a thread eligible; local time decides when it actually arrives.
     Nothing expires, no push notification is required, and only one new thread is
     delivered per cooldown window so the phone feels lived-in instead of dumped. */
  function messageGroupId(message) {
    return message?.groupId || message?.id || "";
  }

  function candidateMessages() {
    const groups = new Map();
    socialMessages()
      .filter(message => conditionMatches(message))
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
      .forEach(message => {
        const key = messageGroupId(message);
        if (key && !groups.has(key)) groups.set(key, message);
      });
    return [...groups.values()];
  }

  function messageByGroup(groupId) {
    const state = app.getState();
    const scheduledId = state.story?.social?.messageSchedule?.[groupId]?.messageId;
    if (scheduledId) {
      const scheduled = socialMessages().find(message => message.id === scheduledId);
      if (scheduled) return scheduled;
    }
    return candidateMessages().find(message => messageGroupId(message) === groupId)
      || socialMessages().find(message => messageGroupId(message) === groupId)
      || null;
  }

  function messageDaypartFor(date = new Date()) {
    const hour = date.getHours() + date.getMinutes() / 60;
    if (hour >= 6 && hour < 11) return "morning";
    if (hour >= 11 && hour < 16) return "day";
    if (hour >= 16 && hour < 21) return "evening";
    if (hour >= 21 && hour < 24) return "night";
    return "late";
  }

  function messageDaypartBounds(part) {
    if (part === "morning") return [6, 11];
    if (part === "day") return [11, 16];
    if (part === "evening") return [16, 21];
    if (part === "night") return [21, 23.75];
    return [6, 23.75];
  }

  function isMessageDaypartAllowed(date, parts) {
    const allowed = array(parts);
    if (!allowed.length) return true;
    const part = messageDaypartFor(date);
    return allowed.includes(part);
  }

  function stableMinuteJitter(groupId, max = 17) {
    let hash = 2166136261;
    for (const ch of String(groupId || "")) {
      hash ^= ch.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash >>> 0) % Math.max(1, max + 1);
  }

  function nextAllowedMessageTime(baseDate, parts, groupId) {
    const allowed = array(parts);
    if (!allowed.length) return new Date(baseDate);
    const date = new Date(baseDate);
    if (isMessageDaypartAllowed(date, allowed)) return date;

    for (let dayOffset = 0; dayOffset <= 2; dayOffset += 1) {
      for (const part of ["morning", "day", "evening", "night"]) {
        if (!allowed.includes(part)) continue;
        const [start] = messageDaypartBounds(part);
        const candidate = new Date(date);
        candidate.setDate(date.getDate() + dayOffset);
        candidate.setHours(Math.floor(start), stableMinuteJitter(groupId, 16), 0, 0);
        if (candidate.getTime() >= date.getTime()) return candidate;
      }
    }
    return date;
  }

  function cleanChatText(value) {
    let text = String(value || "").trim();
    if ((text.startsWith("“") && text.endsWith("”")) || (text.startsWith('"') && text.endsWith('"'))) {
      text = text.slice(1, -1).trim();
    }
    return text;
  }

  function messageSnapshotFor(message) {
    const state = app.getState();
    const weather = state.story?.social?.weatherContext || {};
    const variant = weather.enabled && weather.rain ? message?.weatherVariants?.rain : null;
    const bubbles = array(variant).length ? variant : array(message?.messages);
    return {
      messageId: message?.id || "",
      label: message?.label || "",
      bubbles: bubbles.map(bubble => ({ from: bubble?.from || message?.personId || "npc", text: String(bubble?.text || "") }))
    };
  }

  function initializeLegacyMessageSchedule() {
    const state = app.getState();
    const social = state.story.social;
    const read = new Set(array(social.readMessageIds));
    const replies = object(social.messageReplies);
    const now = Date.now();
    let changed = false;
    const candidates = candidateMessages();
    const maxOrder = Math.max(1, ...candidates.map(message => Number(message.order || 0)));

    for (const message of candidates) {
      const groupId = messageGroupId(message);
      if (!groupId || social.messageSchedule[groupId]) continue;
      const legacyVisible = read.has(groupId) || Boolean(replies[groupId]);
      const delivery = object(message.delivery);
      const eligibleAt = new Date().toISOString();
      if (legacyVisible) {
        const order = Number(message.order || 0);
        const deliveredAt = new Date(now - Math.max(0, maxOrder - order) * 60000).toISOString();
        const snapshot = messageSnapshotFor(message);
        social.messageSchedule[groupId] = {
          groupId,
          personId: message.personId,
          messageId: message.id,
          status: "delivered",
          eligibleAt,
          deliverAt: deliveredAt,
          deliveredAt,
          priority: Number(delivery.priority || 50),
          snapshot,
          initialRevealed: array(snapshot.bubbles).length,
          initialPendingDueAt: null,
          initialBurstVersion: 1,
          legacy: true
        };
      } else {
        const delay = Math.max(0, Number(delivery.earliestDelayMinutes || 30));
        const base = new Date(now + delay * 60000);
        const deliverAt = nextAllowedMessageTime(base, delivery.dayparts, groupId).toISOString();
        social.messageSchedule[groupId] = {
          groupId,
          personId: message.personId,
          messageId: message.id,
          status: "queued",
          eligibleAt,
          deliverAt,
          priority: Number(delivery.priority || 50)
        };
      }
      changed = true;
    }
    return changed;
  }

  function threadState(groupId) {
    const state = app.getState();
    ensureStoryState();
    const existing = object(state.story.social.messageThreads[groupId]);
    const next = {
      selections: {},
      revealedAfter: {},
      pending: null,
      completedAt: null,
      legacyComplete: false,
      ...existing
    };
    next.selections = object(next.selections);
    next.revealedAfter = object(next.revealedAfter);

    // Pre-V0.31.4r replies were one-tap conversations whose NPC response appeared
    // immediately. Preserve that visible history during migration: do not make an old
    // reply "type again", and do not suddenly append a newly-authored follow-up turn
    // to a conversation the player already finished in an older build.
    if (!next.selections.root && state.story.social.messageReplies?.[groupId]) {
      next.selections.root = state.story.social.messageReplies[groupId];
      const message = messageByGroup(groupId);
      const selected = array(message?.replyOptions).find(option => option.id === next.selections.root);
      next.revealedAfter.root = array(selected?.after).length;
      next.pending = null;
      next.legacyComplete = true;
      next.completedAt = next.completedAt || new Date().toISOString();
    }
    state.story.social.messageThreads[groupId] = next;
    return next;
  }

  function branchOptionsForPath(message, path = "root", stateOverride = null) {
    if (path === "root") return array(message?.replyOptions);
    const thread = stateOverride || threadState(messageGroupId(message));
    const parts = String(path).split("/").filter(Boolean);
    let options = array(message?.replyOptions);
    let currentPath = "root";
    for (const selectedId of parts.slice(1)) {
      const selection = thread.selections[currentPath] || selectedId;
      const selected = options.find(option => option.id === selection);
      if (!selected?.followUp) return [];
      currentPath = `${currentPath}/${selection}`;
      options = array(selected.followUp.options);
    }
    return options;
  }

  function selectedOptionAtPath(message, path, thread) {
    const id = thread.selections?.[path];
    if (!id) return null;
    return branchOptionsForPath(message, path, thread).find(option => option.id === id) || null;
  }

  function nextFollowUpPath(path, option) {
    return option?.followUp ? `${path}/${option.id}` : null;
  }

  function messageThreadStatus(message) {
    const groupId = messageGroupId(message);
    const thread = threadState(groupId);
    const entry = app.getState().story?.social?.messageSchedule?.[groupId];
    const snapshot = entry?.snapshot || messageSnapshotFor(message);
    const initialTotal = array(snapshot?.bubbles).length;
    const initialRevealed = entry?.initialRevealed == null ? initialTotal : Math.max(0, Number(entry.initialRevealed || 0));
    if (entry?.status === "delivered" && (initialRevealed < initialTotal || entry.initialPendingDueAt)) {
      return { resolved: false, awaitingReply: false, path: null, initialTyping: true };
    }
    if (thread.legacyComplete) return { resolved: true, awaitingReply: false, path: null };
    let path = "root";
    let safety = 0;
    while (safety++ < 8) {
      const options = branchOptionsForPath(message, path, thread);
      if (!options.length) return { resolved: true, awaitingReply: false, path: null };
      const selected = selectedOptionAtPath(message, path, thread);
      if (!selected) return { resolved: false, awaitingReply: true, path };
      const after = array(selected.after);
      const revealed = Math.max(0, Number(thread.revealedAfter?.[path] || 0));
      if (revealed < after.length || (thread.pending && thread.pending.path === path)) {
        return { resolved: false, awaitingReply: false, path };
      }
      const nextPath = nextFollowUpPath(path, selected);
      if (!nextPath) return { resolved: true, awaitingReply: false, path: null };
      path = nextPath;
    }
    return { resolved: true, awaitingReply: false, path: null };
  }

  function deliveredMessagesForPerson(personId) {
    const state = app.getState();
    const social = state.story.social;
    return Object.values(object(social.messageSchedule))
      .filter(entry => entry?.status === "delivered" && entry.personId === personId)
      .map(entry => ({ entry, message: socialMessages().find(item => item.id === entry.messageId) || messageByGroup(entry.groupId) }))
      .filter(item => item.message)
      .sort((a, b) => {
        const at = new Date(a.entry.deliveredAt || a.entry.deliverAt || 0).getTime() - new Date(b.entry.deliveredAt || b.entry.deliverAt || 0).getTime();
        if (at) return at;
        return Number(a.message.order || 0) - Number(b.message.order || 0);
      });
  }

  function firstOpenThreadForPerson(personId) {
    return deliveredMessagesForPerson(personId).find(({ message }) => !messageThreadStatus(message).resolved) || null;
  }

  function replyAllowedForMessage(personId, groupId) {
    const first = firstOpenThreadForPerson(personId);
    return !first || messageGroupId(first.message) === groupId;
  }

  function typingDelayForBubble(bubble) {
    const text = String(bubble?.text || "");
    return Math.max(800, Math.min(3500, 700 + text.length * 34));
  }

  function findOptionForPending(message, pending, thread) {
    if (!pending?.path) return null;
    return selectedOptionAtPath(message, pending.path, thread);
  }

  function advanceDueMessageAnimations() {
    const state = app.getState();
    if (!pack) return false;
    let changed = false;
    const now = Date.now();

    // Newly delivered NPC messages arrive as small bubble bursts while the phone is
    // open. If the app was closed, overdue bubbles simply catch up immediately on
    // the next render; there is never a pressure-producing real-time obligation.
    for (const entry of Object.values(object(state.story.social.messageSchedule))) {
      if (entry?.status !== "delivered" || !entry.initialPendingDueAt) continue;
      const snapshot = entry.snapshot || messageSnapshotFor(messageByGroup(entry.groupId));
      const bubbles = array(snapshot?.bubbles);
      let due = new Date(entry.initialPendingDueAt).getTime();
      let revealed = Math.max(0, Number(entry.initialRevealed || 0));
      let safety = 0;
      while (Number.isFinite(due) && due <= now && revealed < bubbles.length && safety++ < 12) {
        revealed += 1;
        entry.initialRevealed = revealed;
        changed = true;
        if (revealed >= bubbles.length) {
          entry.initialPendingDueAt = null;
          break;
        }
        due += typingDelayForBubble(bubbles[revealed]);
        entry.initialPendingDueAt = new Date(due).toISOString();
      }
    }

    for (const [groupId] of Object.entries(object(state.story.social.messageThreads))) {
      const thread = threadState(groupId);
      let pending = thread.pending;
      let safety = 0;
      while (pending && Number(new Date(pending.dueAt).getTime()) <= now && safety++ < 12) {
        const message = messageByGroup(groupId);
        const option = message ? findOptionForPending(message, pending, thread) : null;
        const after = array(option?.after);
        const current = Math.max(0, Number(thread.revealedAfter[pending.path] || 0));
        if (!option || current >= after.length) {
          thread.pending = null;
          pending = null;
          changed = true;
          break;
        }
        thread.revealedAfter[pending.path] = current + 1;
        changed = true;
        if (current + 1 >= after.length) {
          thread.pending = null;
          pending = null;
        } else {
          const nextBubble = after[current + 1];
          const nextDue = new Date(Number(new Date(pending.dueAt).getTime()) + typingDelayForBubble(nextBubble));
          thread.pending = { ...pending, dueAt: nextDue.toISOString() };
          pending = thread.pending;
        }
      }
      state.story.social.messageThreads[groupId] = thread;
    }
    if (changed) app.saveState({ source: "social-message-arrival" });
    scheduleTypingWakeup();
    return changed;
  }

  function scheduleTypingWakeup() {
    if (messageTypingTimer) clearTimeout(messageTypingTimer);
    messageTypingTimer = null;
    const state = app.getState();
    const threadTimes = Object.values(object(state.story?.social?.messageThreads))
      .map(thread => thread?.pending?.dueAt ? new Date(thread.pending.dueAt).getTime() : NaN);
    const initialTimes = Object.values(object(state.story?.social?.messageSchedule))
      .map(entry => entry?.initialPendingDueAt ? new Date(entry.initialPendingDueAt).getTime() : NaN);
    const pendingTimes = [...threadTimes, ...initialTimes].filter(Number.isFinite);
    if (!pendingTimes.length) return;
    const delay = Math.max(60, Math.min(2147483000, Math.min(...pendingTimes) - Date.now() + 25));
    messageTypingTimer = setTimeout(() => {
      advanceDueMessageAnimations();
      renderPhoneSurfaces(app.getState().story?.social?.selectedPhonePersonId || null);
      renderPhonePreview();
      renderPeople();
      renderPeoplePage();
    }, delay);
  }

  function deliveryConstraintMet(entry, message) {
    const state = app.getState();
    const social = state.story.social;
    const delivery = object(message?.delivery);
    if (delivery.requiresMessage) {
      const required = social.messageSchedule?.[delivery.requiresMessage];
      if (!required || required.status !== "delivered") return false;
      if (delivery.requiresResolved) {
        const requiredMessage = messageByGroup(delivery.requiresMessage);
        if (requiredMessage && !messageThreadStatus(requiredMessage).resolved) return false;
      }
    }

    // Preserve each person's authored chronology even when several story flags become
    // true in the same chapter. A later, higher-priority text may wait behind an
    // earlier queued thread; this prevents timeline inversions like a "first night"
    // check appearing before a moving-day check.
    const order = Number(message?.order || 0);
    const earlierWaiting = Object.values(object(social.messageSchedule)).some(other => {
      if (!other || other.groupId === entry.groupId || other.personId !== entry.personId) return false;
      const otherMessage = messageByGroup(other.groupId);
      if (!otherMessage || Number(otherMessage.order || 0) >= order) return false;
      return other.status === "queued";
    });
    if (earlierWaiting) return false;

    const open = firstOpenThreadForPerson(entry.personId);
    if (open && messageGroupId(open.message) !== entry.groupId) return false;
    return true;
  }

  function syncMessageScheduler({ allowDelivery = true } = {}) {
    if (!pack) return;
    const state = app.getState();
    ensureStoryState();
    const social = state.story.social;
    let changed = initializeLegacyMessageSchedule();
    const now = Date.now();

    // A save created by an intermediate/older build may already contain delivered
    // scheduler entries without progressive-burst metadata. Keep those bubbles fully
    // visible rather than hiding history during migration.
    for (const entry of Object.values(object(social.messageSchedule))) {
      if (entry?.status !== "delivered" || entry.initialBurstVersion) continue;
      const message = messageByGroup(entry.groupId);
      entry.snapshot = entry.snapshot || messageSnapshotFor(message);
      entry.initialRevealed = array(entry.snapshot?.bubbles).length;
      entry.initialPendingDueAt = null;
      entry.initialBurstVersion = 1;
      changed = true;
    }

    for (const message of candidateMessages()) {
      const groupId = messageGroupId(message);
      if (social.messageSchedule[groupId]) continue;
      const delivery = object(message.delivery);
      const delay = Math.max(0, Number(delivery.earliestDelayMinutes || 30));
      const base = new Date(now + delay * 60000);
      social.messageSchedule[groupId] = {
        groupId,
        personId: message.personId,
        messageId: message.id,
        status: "queued",
        eligibleAt: new Date(now).toISOString(),
        deliverAt: nextAllowedMessageTime(base, delivery.dayparts, groupId).toISOString(),
        priority: Number(delivery.priority || 50)
      };
      changed = true;
    }

    if (allowDelivery) {
      // A dependency or earlier conversation may keep a message queued past its
      // originally calculated window. Re-check the current daypart before delivery
      // so an evening/dinner text never spills into the next morning just because it
      // was waiting behind another thread.
      for (const entry of Object.values(object(social.messageSchedule))) {
        if (entry?.status !== "queued" || new Date(entry.deliverAt || 0).getTime() > now) continue;
        const message = messageByGroup(entry.groupId);
        const allowed = array(message?.delivery?.dayparts);
        if (message && allowed.length && !isMessageDaypartAllowed(new Date(now), allowed)) {
          entry.deliverAt = nextAllowedMessageTime(new Date(now + 60000), allowed, entry.groupId).toISOString();
          changed = true;
        }
      }

      const queued = Object.values(object(social.messageSchedule))
        .filter(entry => entry?.status === "queued" && new Date(entry.deliverAt || 0).getTime() <= now)
        .map(entry => ({ entry, message: messageByGroup(entry.groupId) }))
        .filter(item => item.message && deliveryConstraintMet(item.entry, item.message))
        .sort((a, b) => Number(b.entry.priority || 0) - Number(a.entry.priority || 0) || new Date(a.entry.deliverAt).getTime() - new Date(b.entry.deliverAt).getTime());

      const lastAt = social.lastMessageDeliveryAt ? new Date(social.lastMessageDeliveryAt).getTime() : 0;
      const next = queued[0];
      if (next) {
        const cooldown = Math.max(15, Number(next.message?.delivery?.globalCooldownMinutes || 35)) * 60000;
        if (!lastAt || now - lastAt >= cooldown) {
          next.entry.status = "delivered";
          next.entry.deliveredAt = new Date(now).toISOString();
          next.entry.snapshot = messageSnapshotFor(next.message);
          const initialBubbles = array(next.entry.snapshot?.bubbles);
          next.entry.initialRevealed = initialBubbles.length ? 1 : 0;
          next.entry.initialPendingDueAt = initialBubbles.length > 1
            ? new Date(now + typingDelayForBubble(initialBubbles[1])).toISOString()
            : null;
          next.entry.initialBurstVersion = 1;
          social.lastMessageDeliveryAt = next.entry.deliveredAt;
          social.messageDeliveryHistory = [...array(social.messageDeliveryHistory), { groupId: next.entry.groupId, personId: next.entry.personId, at: next.entry.deliveredAt }].slice(-160);
          changed = true;
        }
      }
    }

    if (changed) app.saveState({ source: "social-message-scheduler" });
    scheduleMessageWakeup();
    scheduleTypingWakeup();
    return changed;
  }

  function scheduleMessageWakeup() {
    if (messageSchedulerTimer) clearTimeout(messageSchedulerTimer);
    messageSchedulerTimer = null;
    const state = app.getState();
    const social = state.story?.social;
    if (!social) return;
    const now = Date.now();
    const queued = Object.values(object(social.messageSchedule))
      .filter(entry => entry?.status === "queued")
      .map(entry => new Date(entry.deliverAt || 0).getTime())
      .filter(Number.isFinite);
    if (!queued.length) return;
    const lastAt = social.lastMessageDeliveryAt ? new Date(social.lastMessageDeliveryAt).getTime() : 0;
    const nextCooldown = lastAt ? lastAt + 35 * 60000 : now;
    const target = Math.max(Math.min(...queued), nextCooldown);
    const delay = Math.max(500, Math.min(2147483000, target - now + 50));
    messageSchedulerTimer = setTimeout(() => {
      syncMessageScheduler({ allowDelivery: true });
      renderPhoneSurfaces(app.getState().story?.social?.selectedPhonePersonId || null);
      renderPhonePreview();
      renderPeople();
      renderPeoplePage();
    }, delay);
  }

  function messageTimestamp(entry) {
    const at = new Date(entry?.deliveredAt || entry?.deliverAt || Date.now());
    if (!Number.isFinite(at.getTime())) return "";
    const today = localDateKey();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateLabel = localDateKey(at) === today ? "Today" : localDateKey(at) === localDateKey(yesterday) ? "Yesterday" : at.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `${dateLabel} · ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  }

  function renderWeatherContext() {
    const state = app.getState();
    const weather = state.story?.social?.weatherContext || {};
    if (els.weatherToggle) els.weatherToggle.checked = Boolean(weather.enabled);
    if (els.weatherCity && document.activeElement !== els.weatherCity) els.weatherCity.value = weather.query || weather.place || "";
    if (els.weatherStatus) {
      els.weatherStatus.textContent = !weather.enabled
        ? "Off · weather-specific texts use neutral wording"
        : weather.summary || (weather.place ? `${weather.place} · waiting for weather` : "Add a city to use weather-aware message variants");
    }
  }

  async function refreshWeatherContext(force = false) {
    const state = app.getState();
    ensureStoryState();
    const weather = state.story.social.weatherContext;
    if (!weather.enabled || !String(weather.query || "").trim()) { renderWeatherContext(); return false; }
    const age = weather.updatedAt ? Date.now() - new Date(weather.updatedAt).getTime() : Infinity;
    if (!force && age < 45 * 60000) { renderWeatherContext(); return true; }
    if (weatherRefreshPromise) return weatherRefreshPromise;

    weatherRefreshPromise = (async () => {
      try {
        if (els.weatherStatus) els.weatherStatus.textContent = "Checking local weather…";
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(weather.query)}&count=1&language=en&format=json`;
        const geoResponse = await fetch(geoUrl);
        if (!geoResponse.ok) throw new Error("City lookup failed");
        const geo = await geoResponse.json();
        const place = array(geo?.results)[0];
        if (!place) throw new Error("City not found");
        const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(place.latitude)}&longitude=${encodeURIComponent(place.longitude)}&current=precipitation,rain,showers,weather_code&timezone=auto`;
        const response = await fetch(forecastUrl);
        if (!response.ok) throw new Error("Weather lookup failed");
        const data = await response.json();
        const current = data?.current || {};
        const precipitation = Number(current.precipitation || 0) + Number(current.rain || 0) + Number(current.showers || 0);
        const code = Number(current.weather_code || 0);
        const rainyCode = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
        weather.lat = Number(place.latitude);
        weather.lon = Number(place.longitude);
        weather.place = [place.name, place.admin1].filter(Boolean).join(", ");
        weather.timezone = data?.timezone || place.timezone || "";
        weather.updatedAt = new Date().toISOString();
        weather.rain = precipitation > 0.05 || rainyCode;
        weather.summary = `${weather.place} · ${weather.rain ? "rainy context" : "dry context"} · updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        app.saveState({ source: "social-weather-refresh" });
        renderWeatherContext();
        return true;
      } catch (error) {
        weather.summary = "Weather unavailable · neutral message wording will be used";
        app.saveState({ source: "social-weather-error" });
        renderWeatherContext();
        return false;
      } finally {
        weatherRefreshPromise = null;
      }
    })();
    return weatherRefreshPromise;
  }

  function refreshWeatherContextIfNeeded() {
    const weather = app.getState().story?.social?.weatherContext || {};
    renderWeatherContext();
    if (weather.enabled) refreshWeatherContext(false);
  }

  function socialHangouts() {
    return Array.isArray(pack?.social?.hangouts) ? pack.social.hangouts : [];
  }

  function socialRandomEvents() {
    return Array.isArray(pack?.social?.randomEvents) ? pack.social.randomEvents : [];
  }

  function randomEventById(eventId) {
    return socialRandomEvents().find(event => event.id === eventId) || null;
  }

  function reactivityRuleMatches(rule) {
    if (!rule || typeof rule !== "object") return false;
    if (rule.progression && typeof app.evaluateProgressionCondition === "function") {
      return app.evaluateProgressionCondition(rule.progression);
    }
    const criteria = rule.activity && typeof rule.activity === "object" ? rule.activity : null;
    if (criteria && typeof app.getActivityCount === "function") {
      const count = Number(app.getActivityCount(criteria) || 0);
      const min = Number(rule.min ?? criteria.min ?? 1);
      const max = rule.max ?? criteria.max;
      if (count < min) return false;
      if (max != null && count > Number(max)) return false;
      return true;
    }

    const checkInRule = rule.checkIn && typeof rule.checkIn === "object" ? rule.checkIn : null;
    if (checkInRule) {
      const today = app.getState()?.dailyPlanner?.days?.[localDateKey()]?.checkIn;
      if (!today) return false;
      return Object.entries(checkInRule).every(([key, expected]) => {
        const actual = today[key];
        if (Array.isArray(expected)) return expected.includes(actual);
        return actual === expected;
      });
    }
    return false;
  }

  function reactivityScore(item) {
    return array(item?.reactivity).reduce((score, rule) => {
      if (!reactivityRuleMatches(rule)) return score;
      return score + Math.max(1, Number(rule.weight || 1));
    }, 0);
  }

  function weightedPick(items, weightForItem = () => 1) {
    if (!items.length) return null;
    const weighted = items.map(item => ({ item, weight: Math.max(0.01, Number(weightForItem(item) || 1)) }));
    const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
    let cursor = Math.random() * total;
    for (const entry of weighted) {
      cursor -= entry.weight;
      if (cursor <= 0) return entry.item;
    }
    return weighted.at(-1)?.item || items[0];
  }

  function randomEventAvailable(event) {
    const state = app.getState();
    const social = state.story?.social || {};
    if (!event || !conditionMatches(event)) return false;
    const locationKey = inferWorldLocation(event);
    if (locationKey && state.locations?.[locationKey] === false) return false;
    if (event.personId && !knownPeople().some(person => person.id === event.personId)) return false;
    if (event.once && array(social.completedRandomEventIds).includes(event.id)) return false;

    const cooldownDays = Math.max(0, Number(event.cooldownDays || 0));
    if (cooldownDays > 0) {
      const latest = array(social.randomEventHistory)
        .filter(entry => entry?.id === event.id && entry.at)
        .map(entry => new Date(entry.at).getTime())
        .filter(Number.isFinite)
        .sort((a, b) => b - a)[0];
      if (latest && Date.now() - latest < cooldownDays * 86400000) return false;
    }
    return true;
  }

  function worldEventsForLocation(locationKey) {
    const state = app.getState();
    const activeId = state.story?.social?.activeRandomEventId;
    const candidates = socialRandomEvents()
      .filter(event => event?.worldLocation === locationKey)
      .filter(event => event.id === activeId || randomEventAvailable(event));

    return candidates.sort((a, b) => {
      if (a.id === activeId) return -1;
      if (b.id === activeId) return 1;
      const reactive = reactivityScore(b) - reactivityScore(a);
      if (reactive) return reactive;
      const weight = Number(b.weight || 1) - Number(a.weight || 1);
      if (weight) return weight;
      return String(a.id).localeCompare(String(b.id));
    });
  }

  function socialItemParticipantIds(item) {
    const ids = new Set(array(item?.participants));
    if (item?.personId) ids.add(item.personId);
    for (const node of array(item?.nodes)) {
      for (const character of array(node?.visual?.characters)) {
        if (character?.id) ids.add(character.id);
      }
    }
    return [...ids];
  }

  function worldEventsForSurface(locationKey, roomId = null) {
    const candidates = worldEventsForLocation(locationKey).filter(event => {
      if (roomId && inferHomeRoom(event) !== roomId) return false;
      const participants = socialItemParticipantIds(event);
      if (!participants.length) return true;
      return participants.every(personId => {
        const schedule = personScheduleStatus(personId);
        if (schedule.locationKey !== locationKey) return false;
        if (locationKey === "sharedApartment") {
          const eventRoom = inferHomeRoom(event);
          if (eventRoom && schedule.roomId !== eventRoom) return false;
          if (roomId && schedule.roomId !== roomId) return false;
        }
        return true;
      });
    });
    if (candidates.length <= 1) return candidates;
    const activeId = app.getState().story?.social?.activeRandomEventId;
    const active = candidates.find(event => event.id === activeId);
    if (active) return [active];

    const maxReactive = Math.max(0, ...candidates.map(reactivityScore));
    let pool = maxReactive > 0 ? candidates.filter(event => reactivityScore(event) === maxReactive) : candidates;
    const total = pool.reduce((sum,event) => sum + Math.max(.1, Number(event.weight || 1)), 0);
    let cursor = stableWorldFraction(`${localDateKey()}:${currentWorldDaypart()}:${locationKey}:${roomId || "all"}:world-event`) * total;
    for (const event of pool) {
      cursor -= Math.max(.1, Number(event.weight || 1));
      if (cursor <= 0) return [event];
    }
    return [pool[pool.length - 1]];
  }

  function inferWorldLocation(item) {
    if (!item) return null;
    if (item.worldLocation) return item.worldLocation;
    const value = String(item.location || "").toLowerCase();
    if (value.includes("collector") || value.includes("storefront") || value.includes("bookstore")) return "district";
    if (value.includes("koharu") || value.includes("café") || value.includes("cafe")) return "cafe";
    if (value.includes("shared apartment") || value.includes("near home")) return "sharedApartment";
    if (value.includes("nishikawa") || value.includes("school")) return "school";
    if (value.includes("station") || value.includes("commute")) return "station";
    if (value.includes("konbini") || value.includes("convenience store")) return "konbini";
    if (value.includes("supermarket") || value.includes("grocery") || value.includes("market")) return "grocery";
    if (value.includes("riverside") || value.includes("park")) return "park";
    if (value.includes("luca’s apartment") || value.includes("luca's apartment") || value.includes("current apartment")) return "currentHome";
    return null;
  }

  function inferHomeRoom(item) {
    if (!item) return null;
    if (item.homeRoom) return String(item.homeRoom);
    const value = String(item.location || "").toLowerCase();
    if (value.includes("kitchen")) return "kitchen";
    if (value.includes("living room") || value.includes("couch") || value.includes("sofa")) return "living";
    if (value.includes("balcony")) return "balcony";
    if (value.includes("luca's room") || value.includes("luca’s room") || value.includes("your room")) return "bedroom";
    return null;
  }

  const HOME_ROOM_META = {
    living: { label: "Living Room", icon: "🛋️", description: "The shared room where accidental company keeps turning into routine." },
    kitchen: { label: "Kitchen", icon: "☕", description: "Food, tea, schedules and the suspiciously domestic parts of living together." },
    bedroom: { label: "Your Room", icon: "🌸", description: "Luca's private space. The door can stay closed; home does not mean constant access." },
    balcony: { label: "Balcony", icon: "🌿", description: "A little air, city noise and the kind of conversations that happen when nobody planned one." },
    private: { label: "Their rooms", icon: "◌", description: "Home, but keeping to themselves for a while." }
  };

  function householdAmbientRoom(personId, part = currentWorldDaypart()) {
    const today = localDateKey();
    const tables = personId === "bakugo"
      ? {
          morning: [["kitchen", .56], ["living", .14], ["balcony", .12], ["private", .18]],
          day: [["kitchen", .22], ["living", .22], ["balcony", .12], ["private", .44]],
          evening: [["kitchen", .42], ["living", .33], ["balcony", .10], ["private", .15]],
          night: [["kitchen", .22], ["living", .34], ["balcony", .08], ["private", .36]],
          late: [["kitchen", .12], ["living", .18], ["private", .70]]
        }
      : {
          morning: [["kitchen", .34], ["living", .25], ["balcony", .23], ["private", .18]],
          day: [["kitchen", .18], ["living", .28], ["balcony", .18], ["private", .36]],
          evening: [["kitchen", .28], ["living", .46], ["balcony", .16], ["private", .10]],
          night: [["kitchen", .17], ["living", .43], ["balcony", .08], ["private", .32]],
          late: [["living", .22], ["private", .78]]
        };
    const options = tables[part] || tables.evening;
    let cursor = stableWorldFraction(`${today}:${part}:home-room:${personId}`);
    for (const [room, weight] of options) {
      cursor -= weight;
      if (cursor <= 0) return room;
    }
    return options[options.length - 1]?.[0] || "private";
  }

  function stableWorldFraction(key) {
    let hash = 2166136261;
    const text = String(key || "");
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967295;
  }

  function currentWorldDaypart() {
    const hour = new Date().getHours();
    if (hour < 6) return "late";
    if (hour < 11) return "morning";
    if (hour < 16) return "day";
    if (hour < 21) return "evening";
    return "night";
  }

  function currentWorldWeekday() {
    return new Date().getDay(); // 0 Sunday ... 6 Saturday
  }

  function weightedRoutinePick(personId, part, options) {
    const total = options.reduce((sum, item) => sum + Math.max(0, Number(item.weight || 0)), 0);
    if (!(total > 0)) return options[0] || { kind: "away" };
    let cursor = stableWorldFraction(`${localDateKey()}:${part}:schedule:${personId}`) * total;
    for (const item of options) {
      cursor -= Math.max(0, Number(item.weight || 0));
      if (cursor <= 0) return item;
    }
    return options[options.length - 1];
  }

  function authoredScheduleOverride(personId) {
    const state = app.getState();
    const candidates = socialRandomEvents()
      .filter(event => conditionMatches(event) && socialItemParticipantIds(event).includes(personId))
      .filter(event => !event.once || !array(state.story?.social?.completedRandomEventIds).includes(event.id))
      .map(event => ({
        event,
        locationKey: inferWorldLocation(event),
        roomId: inferHomeRoom(event),
        priority: 100 + Number(event.priority || 0) + reactivityScore(event) * 4
      }))
      .filter(item => item.locationKey);
    if (!candidates.length) return null;
    candidates.sort((a,b) => b.priority - a.priority || String(a.event.id).localeCompare(String(b.event.id)));
    const topScore = candidates[0].priority;
    const top = candidates.filter(item => item.priority === topScore);
    return top[Math.floor(stableWorldFraction(`${localDateKey()}:${currentWorldDaypart()}:authored:${personId}`) * top.length)] || top[0];
  }

  function routineForPerson(personId) {
    const state = app.getState();
    const part = currentWorldDaypart();
    const weekday = currentWorldWeekday();
    const weekend = weekday === 0 || weekday === 6;
    const movedIn = Boolean(state.flags?.DYNARIOT_MOVE_IN_COMPLETE || state.flags?.SHARED_APARTMENT_IS_HOME);

    const authored = authoredScheduleOverride(personId);
    if (authored) {
      const roomId = authored.locationKey === "sharedApartment" ? (authored.roomId || householdAmbientRoom(personId, part)) : null;
      return { kind: "location", locationKey: authored.locationKey, roomId, working: ["agency", "gym", "school"].includes(authored.locationKey), authored: true };
    }

    let options = [];
    if (["bakugo", "kirishima"].includes(personId)) {
      if (!movedIn) return { kind: "work", locationKey: null, roomId: null, working: true };
      if (!weekend) {
        if (part === "morning") options = [
          { kind:"location", locationKey:"sharedApartment", weight:.68 }, { kind:"location", locationKey:"agency", weight:.24, working:true }, { kind:"location", locationKey:"gym", weight:.08 }
        ];
        else if (part === "day") options = [
          { kind:"location", locationKey:"agency", weight:.72, working:true }, { kind:"work", weight:.18, working:true }, { kind:"location", locationKey:"gym", weight:.10 }
        ];
        else if (part === "evening") {
          const trainingDay = [1,3,5].includes(weekday);
          options = trainingDay
            ? [{ kind:"location", locationKey:"gym", weight:.38 }, { kind:"location", locationKey:"sharedApartment", weight:.40 }, { kind:"location", locationKey:"agency", weight:.17, working:true }, { kind:"work", weight:.05, working:true }]
            : [{ kind:"location", locationKey:"sharedApartment", weight:.58 }, { kind:"location", locationKey:"agency", weight:.20, working:true }, { kind:"location", locationKey:"gym", weight:.16 }, { kind:"work", weight:.06, working:true }];
        } else if (part === "night") options = [
          { kind:"location", locationKey:"sharedApartment", weight:.82 }, { kind:"location", locationKey:"konbini", weight:.06 }, { kind:"work", weight:.12, working:true }
        ];
        else options = [{ kind:"location", locationKey:"sharedApartment", weight:.92 }, { kind:"work", weight:.08, working:true }];
      } else if (weekday === 6) {
        if (part === "morning") options = [{ kind:"location", locationKey:"sharedApartment", weight:.56 }, { kind:"location", locationKey:"gym", weight:.27 }, { kind:"location", locationKey:"agency", weight:.12, working:true }, { kind:"work", weight:.05, working:true }];
        else if (part === "day") options = [{ kind:"location", locationKey:"sharedApartment", weight:.28 }, { kind:"location", locationKey:"gym", weight:.25 }, { kind:"location", locationKey:"agency", weight:.21, working:true }, { kind:"location", locationKey:"grocery", weight:.10 }, { kind:"location", locationKey:"park", weight:.08 }, { kind:"work", weight:.08, working:true }];
        else if (part === "evening") options = [{ kind:"location", locationKey:"sharedApartment", weight:.50 }, { kind:"location", locationKey:"park", weight:.13 }, { kind:"location", locationKey:"konbini", weight:.10 }, { kind:"location", locationKey:"agency", weight:.12, working:true }, { kind:"work", weight:.15, working:true }];
        else options = [{ kind:"location", locationKey:"sharedApartment", weight:.88 }, { kind:"work", weight:.12, working:true }];
      } else {
        if (part === "morning") options = [{ kind:"location", locationKey:"sharedApartment", weight:.76 }, { kind:"location", locationKey:"park", weight:.10 }, { kind:"work", weight:.14, working:true }];
        else if (part === "day") options = [{ kind:"location", locationKey:"sharedApartment", weight:.42 }, { kind:"location", locationKey:"grocery", weight:.16 }, { kind:"location", locationKey:"park", weight:.15 }, { kind:"location", locationKey:"gym", weight:.10 }, { kind:"location", locationKey:"agency", weight:.06, working:true }, { kind:"work", weight:.11, working:true }];
        else if (part === "evening") options = [{ kind:"location", locationKey:"sharedApartment", weight:.62 }, { kind:"location", locationKey:"park", weight:.13 }, { kind:"location", locationKey:"konbini", weight:.08 }, { kind:"work", weight:.17, working:true }];
        else options = [{ kind:"location", locationKey:"sharedApartment", weight:.91 }, { kind:"work", weight:.09, working:true }];
      }
    } else if (personId === "mina") {
      const closeMina = Boolean(state.flags?.MINA_FRIENDSHIP_ESTABLISHED || state.flags?.MINA_CLOSE_FRIEND);
      if (!closeMina) return { kind:"work", working:true };
      if (!weekend) {
        if (part === "morning" || part === "day") options = [{ kind:"work", weight:.72, working:true }, { kind:"location", locationKey:"cafe", weight:.10 }, { kind:"location", locationKey:"district", weight:.10 }, { kind:"private", weight:.08 }];
        else if (part === "evening") options = [{ kind:"work", weight:.28, working:true }, { kind:"location", locationKey:"cafe", weight:.27 }, { kind:"location", locationKey:"district", weight:.20 }, { kind:"location", locationKey:"park", weight:.10 }, { kind:"private", weight:.15 }];
        else options = [{ kind:"private", weight:.58 }, { kind:"location", locationKey:"cafe", weight:.15 }, { kind:"work", weight:.27, working:true }];
      } else {
        if (part === "morning") options = [{ kind:"private", weight:.42 }, { kind:"location", locationKey:"cafe", weight:.18 }, { kind:"location", locationKey:"park", weight:.16 }, { kind:"work", weight:.24, working:true }];
        else if (part === "day") options = [{ kind:"location", locationKey:"district", weight:.26 }, { kind:"location", locationKey:"cafe", weight:.24 }, { kind:"location", locationKey:"park", weight:.18 }, { kind:"private", weight:.17 }, { kind:"work", weight:.15, working:true }];
        else if (part === "evening") options = [{ kind:"location", locationKey:"cafe", weight:.23 }, { kind:"location", locationKey:"district", weight:.23 }, { kind:"private", weight:.27 }, { kind:"work", weight:.17, working:true }, { kind:"location", locationKey:"park", weight:.10 }];
        else options = [{ kind:"private", weight:.72 }, { kind:"work", weight:.18, working:true }, { kind:"location", locationKey:"cafe", weight:.10 }];
      }
    } else if (personId === "izuku") {
      const met = Boolean(state.flags?.STORY_MET_IZUKU);
      if (!met) return { kind:"unknown" };
      const coop = Boolean(state.flags?.IZUKU_DYNA_COOP_STARTED);
      if (!weekend && (part === "morning" || part === "day")) options = coop
        ? [{ kind:"work", weight:.58, working:true }, { kind:"location", locationKey:"agency", weight:.34, working:true }, { kind:"private", weight:.08 }]
        : [{ kind:"work", weight:.82, working:true }, { kind:"private", weight:.18 }];
      else if (part === "evening") options = [{ kind:"work", weight:.32, working:true }, { kind:"location", locationKey:"district", weight:.20 }, { kind:"location", locationKey:"cafe", weight:.15 }, { kind:"location", locationKey:"park", weight:.13 }, { kind:"private", weight:.20 }];
      else options = [{ kind:"private", weight:.60 }, { kind:"work", weight:.22, working:true }, { kind:"location", locationKey:"park", weight:.10 }, { kind:"location", locationKey:"konbini", weight:.08 }];
    } else {
      return { kind:"unknown" };
    }

    const picked = weightedRoutinePick(personId, part, options);
    const result = { ...picked, roomId: null };
    if (result.locationKey === "sharedApartment") result.roomId = householdAmbientRoom(personId, part);
    return result;
  }

  function personScheduleStatus(personId) {
    const state = app.getState();
    const result = routineForPerson(personId);
    const locationKey = result.locationKey || null;
    const unlocked = locationKey ? Boolean(state.locations?.[locationKey]) : false;
    const reachable = Boolean(locationKey && unlocked && !result.working);
    const talkReachable = Boolean(locationKey && unlocked && !result.working);
    const hangoutReachable = Boolean(!result.working && result.kind !== "private" && result.kind !== "unknown");
    let label = "Unavailable right now";
    if (locationKey === "sharedApartment") label = result.roomId === "private" ? "Home · private time" : `Home · ${HOME_ROOM_META[result.roomId]?.label || "around"}`;
    else if (locationKey && unlocked) label = result.working ? `At ${worldLocationLabel(locationKey)} · working` : `At ${worldLocationLabel(locationKey)}`;
    else if (result.working) label = "Out · working";
    else if (result.kind === "private") label = "Off doing their own thing";
    else if (locationKey) label = "Out right now";
    return { personId, ...result, locationKey, unlocked, reachable, talkReachable, hangoutReachable, label };
  }

  function worldLocationLabel(locationKey) {
    const labels = {
      sharedApartment:"Shared Apartment", agency:"DynaRiot Agency", gym:"Training Gym", konbini:"Neighborhood Konbini",
      grocery:"Neighborhood Supermarket", park:"Riverside Park", cafe:"Koharu Café", district:"Collector District",
      school:"School", station:"Station", currentHome:"Previous Apartment"
    };
    return labels[locationKey] || "somewhere nearby";
  }

  function householdResidentStatus(personId) {
    const status = personScheduleStatus(personId);
    const home = status.locationKey === "sharedApartment";
    return { home, room: home ? status.roomId : null, label: status.label, locationKey: status.locationKey, working: Boolean(status.working), unlocked: Boolean(status.unlocked) };
  }

  function presenceChance(personId, locationKey) {
    const status = personScheduleStatus(personId);
    return status.locationKey === locationKey ? 1 : 0;
  }

  function householdActiveRoomForPerson(personId) {
    const state = app.getState();
    const movedIn = Boolean(state.flags?.DYNARIOT_MOVE_IN_COMPLETE || state.flags?.SHARED_APARTMENT_IS_HOME);
    if (!movedIn || !["bakugo", "kirishima"].includes(personId)) return null;

    const candidates = [];
    worldEventsForLocation("sharedApartment")
      .filter(event => socialItemParticipantIds(event).includes(personId))
      .forEach(event => {
        const room = inferHomeRoom(event);
        if (room) candidates.push({ room, score: 20 + reactivityScore(event) * 4 + Number(event.weight || 1) });
      });
    socialTalks()
      .filter(talk => talk.personId === personId && inferWorldLocation(talk) === "sharedApartment" && conditionMatches(talk))
      .forEach(talk => {
        const room = inferHomeRoom(talk);
        if (room) candidates.push({ room, score: 10 + reactivityScore(talk) * 4 + Number(talk.priority || 0) });
      });
    socialHangouts()
      .filter(hangout => hangout.personId === personId && inferWorldLocation(hangout) === "sharedApartment" && conditionMatches(hangout))
      .filter(hangout => !hangout.once || !array(state.story?.social?.completedHangoutIds).includes(hangout.id))
      .forEach(hangout => {
        const room = inferHomeRoom(hangout);
        if (room) candidates.push({ room, score: 12 + Number(hangout.priority || 0) });
      });

    if (candidates.length) {
      const byRoom = new Map();
      for (const candidate of candidates) byRoom.set(candidate.room, Math.max(Number(byRoom.get(candidate.room) || 0), candidate.score));
      const ranked = [...byRoom.entries()].map(([room, score]) => ({ room, score })).sort((a,b) => b.score - a.score || a.room.localeCompare(b.room));
      const best = ranked[0]?.score ?? 0;
      const top = ranked.filter(item => item.score >= best - .001);
      if (top.length === 1) return top[0].room;
      const pick = Math.floor(stableWorldFraction(`${localDateKey()}:${currentWorldDaypart()}:active-room:${personId}`) * top.length);
      return top[Math.min(top.length - 1, pick)]?.room || ranked[0]?.room || null;
    }

    return householdResidentStatus(personId).room;
  }

  function selectTalkFromEligible(personId, eligible) {
    const state = app.getState();
    const social = state.story.social;
    if (!eligible.length) return null;

    if (social.activeTalkId) {
      const active = eligible.find(talk => talk.id === social.activeTalkId);
      if (active) return active;
    }

    const unseenOnce = eligible.filter(talk => talk.once && !social.seenTalkIds.includes(talk.id));
    if (unseenOnce.length) {
      const highestPriority = Math.max(...unseenOnce.map(talk => Number(talk.priority || 0)));
      const timely = unseenOnce.filter(talk => Number(talk.priority || 0) === highestPriority);
      return weightedPick(timely, talk => 1 + reactivityScore(talk) * 4);
    }

    // Talks 2.0: repeatables are *unread conversations* here, not an automatic
    // fallback loop. A previously seen Talk remains available from the archive.
    const neverRead = eligible.filter(talk => !talk.once && !social.seenTalkIds.includes(talk.id));
    return neverRead.length ? weightedPick(neverRead, talk => 1 + reactivityScore(talk) * 5) : null;
  }

  function talkLocationWeight(personId, talk) {
    const state = app.getState();
    const social = state.story?.social || {};
    const locationKey = inferWorldLocation(talk);
    const part = currentWorldDaypart();
    const lastLocation = social.lastInteractionByPerson?.[personId]?.locationKey || null;
    const knownLocation = !locationKey || ["school", "currentHome"].includes(locationKey) || state.locations?.[locationKey] !== false;

    let weight = knownLocation ? 1 : .35;

    if (personId === "mina") {
      const table = {
        school: { morning: 1.35, day: 1.20, evening: .18, night: .06, late: .03 },
        cafe: { morning: .48, day: 1.05, evening: 1.40, night: .55, late: .04 },
        district: { morning: .34, day: .78, evening: 1.12, night: .72, late: .04 },
        sharedApartment: { morning: .18, day: .24, evening: .62, night: .48, late: .05 },
        currentHome: { morning: .18, day: .22, evening: .38, night: .28, late: .04 }
      };
      weight *= table[locationKey]?.[part] ?? .62;
    } else if (personId === "izuku") {
      const table = {
        agency: { morning: .25, day: 1.30, evening: .62, night: .08, late: .02 },
        cafe: { morning: .22, day: .82, evening: 1.05, night: .28, late: .02 },
        district: { morning: .28, day: .92, evening: 1.08, night: .42, late: .03 },
        park: { morning: .28, day: .62, evening: 1.00, night: .46, late: .03 },
        konbini: { morning: .16, day: .46, evening: .72, night: .34, late: .03 }
      };
      weight *= table[locationKey]?.[part] ?? .55;
    } else if (["kirishima", "bakugo"].includes(personId)) {
      const table = {
        sharedApartment: { morning: 1.05, day: .62, evening: 1.35, night: 1.22, late: .32 },
        agency: { morning: .72, day: 1.12, evening: .78, night: .22, late: .05 },
        gym: { morning: .62, day: .92, evening: 1.02, night: .34, late: .05 },
        district: { morning: .30, day: .48, evening: .78, night: .55, late: .05 }
      };
      weight *= table[locationKey]?.[part] ?? .70;
    }

    if (locationKey && lastLocation === locationKey) weight *= .36;
    return Math.max(.03, weight);
  }

  function selectTalkWithLocationContext(personId, eligible) {
    const state = app.getState();
    const social = state.story.social;
    if (!eligible.length) return null;

    if (social.activeTalkId) {
      const active = eligible.find(talk => talk.id === social.activeTalkId);
      if (active) return active;
    }

    const unseenOnce = eligible.filter(talk => talk.once && !social.seenTalkIds.includes(talk.id));
    let pool = unseenOnce.length ? unseenOnce : eligible.filter(talk => !talk.once && !social.seenTalkIds.includes(talk.id));
    if (!pool.length) return null;
    // A fresh one-off or as-yet-unread repeatable beats a familiar filler Talk.
    // Re-reading remains an explicit, reward-free decision in the Talk Archive.

    // Keep authored priority meaningful, but allow place and time to matter.
    const maxPriority = Math.max(...pool.map(talk => Number(talk.priority || 0)));
    const nearPriority = pool.filter(talk => Number(talk.priority || 0) >= maxPriority - 2);
    if (nearPriority.length) pool = nearPriority;

    const locations = new Set(pool.map(inferWorldLocation).filter(Boolean));
    const part = currentWorldDaypart();

    // Mina should not keep teleporting back to a bright school at night when
    // an authored café/district/home-context Talk is already eligible.
    if (personId === "mina" && ["evening", "night", "late"].includes(part) && locations.size > 1) {
      const awayFromSchool = pool.filter(talk => inferWorldLocation(talk) !== "school");
      if (awayFromSchool.length) pool = awayFromSchool;
    }

    if (new Set(pool.map(inferWorldLocation).filter(Boolean)).size <= 1) {
      return selectTalkFromEligible(personId, pool);
    }

    return weightedPick(pool, talk => {
      const priority = Math.max(0, Number(talk.priority || 0));
      return talkLocationWeight(personId, talk) * (1 + priority * .12) * (1 + reactivityScore(talk) * 3.5);
    }) || selectTalkFromEligible(personId, pool);
  }

  function nextWorldTalkForPerson(personId, locationKey, roomId = null) {
    let eligible = socialTalks().filter(talk =>
      talk.personId === personId &&
      conditionMatches(talk) &&
      inferWorldLocation(talk) === locationKey
    );
    if (roomId && locationKey === "sharedApartment") {
      eligible = eligible.filter(talk => inferHomeRoom(talk) === roomId);
    }
    return selectTalkFromEligible(personId, eligible);
  }

  function nextWorldHangoutForPerson(personId, locationKey) {
    const state = app.getState();
    const social = state.story.social;
    const person = knownPeople().find(item => item.id === personId);
    if (!person) return null;
    if (person.hangoutUnlockFlag && !state.flags?.[person.hangoutUnlockFlag]) return null;
    const schedule = personScheduleStatus(personId);
    if (!schedule.hangoutReachable) return null;

    if (social.activeHangoutId) {
      const active = hangoutById(social.activeHangoutId);
      if (active && active.personId === personId && inferWorldLocation(active) === locationKey && conditionMatches(active)) return active;
    }

    const eligible = socialHangouts()
      .filter(hangout => hangout.personId === personId && inferWorldLocation(hangout) === locationKey && conditionMatches(hangout));
    const unseenOnce = eligible.filter(hangout => hangout.once && !social.completedHangoutIds.includes(hangout.id));
    if (unseenOnce.length) return unseenOnce[0];
    let repeatable = eligible.filter(hangout => !hangout.once);
    if (!repeatable.length) return null;
    const recent = new Set(array(social.recentHangoutIdsByPerson?.[personId]));
    const fresh = repeatable.filter(hangout => !recent.has(hangout.id));
    if (fresh.length) repeatable = fresh;
    return weightedPick(repeatable, hangout => 1 + Math.max(0, Number(hangout.priority || 0)) * .08) || repeatable[0] || null;
  }

  function worldPresenceForLocation(locationKey, roomId = null) {
    const people = knownPeople();
    const events = worldEventsForSurface(locationKey, roomId);
    const isHome = locationKey === "sharedApartment";

    return people.map(person => {
      const schedule = personScheduleStatus(person.id);
      if (schedule.locationKey !== locationKey) return null;
      if (isHome && roomId && schedule.roomId !== roomId) return null;

      const talk = nextWorldTalkForPerson(person.id, locationKey, isHome ? schedule.roomId : null);
      const hangout = nextWorldHangoutForPerson(person.id, locationKey);
      const event = events.find(item => socialItemParticipantIds(item).includes(person.id)) || null;
      const actions = [];
      if (event) actions.push({ kind:"event", id:event.id, personId:person.id, icon:"✦", label:event.actionLabel || "See what happened", note:"World moment · free", roomId:inferHomeRoom(event) });
      if (talk && !schedule.working) actions.push({ kind:"talk", id:talk.id, personId:person.id, icon:"💬", label:`Talk to ${person.name}`, note:talkBondEarnedToday(person.id) ? "Free · social progress already earned today" : "Free · first Talk today can deepen familiarity", roomId:inferHomeRoom(talk) });
      if (hangout && !schedule.working) actions.push({ kind:"hangout", id:hangout.id, personId:person.id, icon:"♡", label:`Spend time with ${person.name}`, note:"Hangout · free", roomId:inferHomeRoom(hangout) });

      const roomMeta = isHome && schedule.roomId ? HOME_ROOM_META[schedule.roomId] : null;
      const ambientHint = isHome
        ? schedule.roomId === "private"
          ? `${person.name} is home, but having some private time.`
          : `${person.name} is in the ${roomMeta?.label?.toLowerCase() || "apartment"}. ${actions.length ? "There is room for a small moment." : "Nothing needs your attention."}`
        : schedule.working
          ? `${person.name} is here, but currently working.`
          : "You could stop and talk for a minute.";

      return {
        id: person.id,
        name: person.name,
        cardAsset: person.cardAsset || null,
        icon: person.id === "mina" ? "✿" : person.id === "kirishima" ? "◆" : "✦",
        roomId: schedule.roomId || null,
        hint: event?.worldHint || (hangout ? "You have enough time for more than a quick hello." : talk ? "You could stop and talk for a minute." : ambientHint),
        actions
      };
    }).filter(Boolean);
  }

  function getWorldLocationDetails(locationKey, options = {}) {
    if (!pack || !locationKey) return { available: false, presences: [], actions: [], summary: "Quiet right now." };
    const roomId = typeof options === "string" ? options : options?.roomId || null;
    const events = worldEventsForSurface(locationKey, roomId);
    const presences = worldPresenceForLocation(locationKey, roomId);
    const actions = presences.flatMap(person => person.actions || []);

    // Some world moments are environmental or joint rather than tied to a visible person.
    events.filter(event => !event.personId).forEach(event => {
      actions.unshift({ kind: "event", id: event.id, personId: null, icon: "✦", label: event.actionLabel || "See what happened", note: "World moment · free", roomId: inferHomeRoom(event) });
    });

    const unique = [];
    const seen = new Set();
    actions.forEach(action => {
      const key = `${action.kind}:${action.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(action);
    });

    const roomName = roomId ? HOME_ROOM_META[roomId]?.label : null;
    const summary = presences.length
      ? presences.length === 1
        ? `${presences[0].name} is ${roomName ? `in the ${roomName.toLowerCase()}` : "around"}.`
        : `${presences.map(person => person.name).join(" · ")} are ${roomName ? `in the ${roomName.toLowerCase()}` : "around"}.`
      : unique.length
        ? "A small moment is waiting here."
        : roomId === "bedroom"
          ? "Your room is quiet and private."
          : "Quiet right now.";

    return { available: unique.length > 0, presences, actions: unique, summary, roomId, roomMeta: roomId ? HOME_ROOM_META[roomId] : null };
  }

  function getSharedApartmentHubDetails() {
    const state = app.getState();
    const movedIn = Boolean(state.flags?.DYNARIOT_MOVE_IN_COMPLETE || state.flags?.SHARED_APARTMENT_IS_HOME);
    if (!movedIn) return { active: false, residents: [], rooms: [] };

    const people = knownPeople();
    const rooms = ["living", "kitchen", "bedroom", "balcony"].map(roomId => {
      const details = getWorldLocationDetails("sharedApartment", { roomId });
      return {
        id: roomId,
        ...HOME_ROOM_META[roomId],
        presences: details.presences,
        actionCount: details.actions.length,
        summary: details.summary,
        available: details.available
      };
    });

    const residents = ["bakugo", "kirishima"].map(id => {
      const person = people.find(item => item.id === id);
      let status = householdResidentStatus(id);
      const authoredRoom = rooms.find(room => room.presences.some(presence => presence.id === id));
      if (authoredRoom) {
        status = { home: true, room: authoredRoom.id, label: `Home · ${HOME_ROOM_META[authoredRoom.id]?.label || "around"}` };
      }
      return { id, name: person?.name || (id === "bakugo" ? "Bakugo" : "Kirishima"), cardAsset: person?.cardAsset || null, ...status };
    });

    const contextSignals = [];
    const recentWork = typeof app.getActivityCount === "function" ? Number(app.getActivityCount({ realm: "Work", sinceDays: 1 }) || 0) : 0;
    const recentRecovery = typeof app.getActivityCount === "function" ? Number(app.getActivityCount({ realm: "Recovery", sinceDays: 1 }) || 0) : 0;
    const recentGaming = typeof app.getActivityCount === "function" ? Number(app.getActivityCount({ dedupeFamily: "gaming", sinceDays: 1 }) || 0) : 0;
    const checkIn = state.dailyPlanner?.days?.[localDateKey()]?.checkIn || null;
    if (recentWork) contextSignals.push("workday");
    if (recentRecovery || ["fumes", "low"].includes(checkIn?.energy)) contextSignals.push("low-battery");
    if (recentGaming) contextSignals.push("gaming");
    for (const signal of (window.LifeRPGSeasons?.contextSignals?.() || [])) {
      if (!contextSignals.includes(signal)) contextSignals.push(signal);
    }

    return {
      active: true,
      daypart: currentWorldDaypart(),
      residents,
      rooms,
      contextSignals,
      summary: residents.filter(item => item.home).length
        ? `${residents.filter(item => item.home).map(item => item.name).join(" · ")} ${residents.filter(item => item.home).length === 1 ? "is" : "are"} home.`
        : "The apartment is yours for a while."
    };
  }

  function recordWorldVisit(locationKey) {
    if (!locationKey) return false;
    const state = app.getState();
    ensureStoryState();
    const social = state.story.social;
    const entry = { locationKey, at: new Date().toISOString() };
    social.worldVisitHistory = [...array(social.worldVisitHistory), entry].slice(-250);
    social.lastWorldVisitByLocation = object(social.lastWorldVisitByLocation);
    social.lastWorldVisitByLocation[locationKey] = entry.at;
    app.saveState({ source: "world-location-visit" });
    return true;
  }

  function openWorldInteraction(kind, interactionId, personId = null) {
    if (kind === "event") return openRandomEvent(interactionId);
    if (kind === "talk") return interactionId ? openTalk(interactionId) : openNextTalk(personId);
    if (kind === "hangout") return interactionId ? openHangout(interactionId) : openNextHangout(personId);
    return false;
  }

  function getWorldLocationStatus(locationKey) {
    const details = getWorldLocationDetails(locationKey);
    const first = details.presences?.[0] || null;
    const firstEvent = details.actions?.find(action => action.kind === "event") || null;
    return {
      available: details.available,
      eventId: firstEvent?.id || null,
      personId: first?.id || null,
      personName: first?.name || null,
      cardAsset: first?.cardAsset || null,
      hint: first?.hint || details.summary,
      presences: details.presences,
      summary: details.summary
    };
  }

  function visitWorldLocation(locationKey) {
    const details = getWorldLocationDetails(locationKey);
    const first = details.actions?.[0];
    if (!first) return false;
    return openWorldInteraction(first.kind, first.id, first.personId);
  }

  function currentWorldMoment() {
    const state = app.getState();
    ensureStoryState();
    const social = state.story.social;

    if (social.queuedRandomEventId) {
      const queued = randomEventById(social.queuedRandomEventId);
      if (queued) return queued;
      social.queuedRandomEventId = null;
      social.queuedRandomEventAt = null;
    }

    const today = localDateKey();
    if (social.lastWorldMomentOfferDate === today) return null;

    const eligible = socialRandomEvents().filter(randomEventAvailable);
    if (!eligible.length) return null;

    const maxReactive = Math.max(0, ...eligible.map(reactivityScore));
    const contextual = maxReactive > 0 ? eligible.filter(event => reactivityScore(event) === maxReactive) : eligible;
    const selected = weightedPick(contextual, event => Math.max(1, Number(event.weight || 1)) + reactivityScore(event));
    if (!selected) return null;

    social.queuedRandomEventId = selected.id;
    social.queuedRandomEventAt = new Date().toISOString();
    social.lastWorldMomentOfferDate = today;
    app.saveState({ source: "social-world-moment-offer" });
    return selected;
  }

  function renderWorldPulse() {
    const moment = currentWorldMoment();
    const unread = unreadMessageCount();
    const pending = pendingReplyCount();
    const contextualTalk = knownPeople()
      .map(person => nextTalkForPerson(person.id))
      .find(talk => talk && reactivityScore(talk) > 0);

    if (els.navStoryPulse) {
      els.navStoryPulse.textContent = "✦";
      els.navStoryPulse.classList.toggle("hidden", !moment);
    }

    if (els.worldPulseBadge && els.worldPulseTitle && els.worldPulseCopy && els.worldPulseAction) {
      if (moment) {
        els.worldPulseBadge.textContent = "NEW · FREE";
        els.worldPulseBadge.classList.add("ready");
        els.worldPulseTitle.textContent = "A little moment is waiting";
        els.worldPulseCopy.textContent = "Something in your current life lined up with your social world. Open it when you feel like it — it will wait for you.";
        els.worldPulseAction.disabled = false;
        els.worldPulseAction.textContent = "See what happened";
      } else if (contextualTalk) {
        els.worldPulseBadge.textContent = "RESPONSIVE";
        els.worldPulseBadge.classList.remove("ready");
        els.worldPulseTitle.textContent = "Today can show up in conversation";
        els.worldPulseCopy.textContent = "An ordinary Talk can pick up on the things you have actually been doing lately. No Story Energy needed.";
        els.worldPulseAction.disabled = false;
        els.worldPulseAction.textContent = "Open People";
      } else {
        els.worldPulseBadge.textContent = "QUIET";
        els.worldPulseBadge.classList.remove("ready");
        els.worldPulseTitle.textContent = "The world is quiet, not empty";
        els.worldPulseCopy.textContent = "Talks, messages and spontaneous moments keep existing between main chapters. Nothing here needs Story Energy.";
        els.worldPulseAction.disabled = knownPeople().length === 0;
        els.worldPulseAction.textContent = knownPeople().length ? "Open People" : "No contacts yet";
      }
    }

    if (els.dashboardSocialPulse) {
      if (unread) {
        els.dashboardSocialPulse.innerHTML = `<div class="pulse-card living-world"><span class="pulse-icon">✉</span><div><strong>${unread} unread conversation${unread === 1 ? "" : "s"}.</strong><p>Your social world has something waiting. Messages never expire.</p></div><button class="mini-nav-button" data-view-target="phone" type="button">Phone ›</button></div>`;
      } else if (moment) {
        els.dashboardSocialPulse.innerHTML = `<div class="pulse-card living-world"><span class="pulse-icon">✦</span><div><strong>Something happened in your social world.</strong><p>A small free moment is waiting in Story. It stays spoiler-free until you open it.</p></div><button class="mini-nav-button" data-view-target="story" type="button">Story ›</button></div>`;
      } else if (contextualTalk) {
        els.dashboardSocialPulse.innerHTML = `<div class="pulse-card living-world"><span class="pulse-icon">💬</span><div><strong>Someone can pick up on today.</strong><p>Talks can now react to recent real-life activity instead of feeling like a shuffled list.</p></div><button class="mini-nav-button" data-view-target="people" type="button">People ›</button></div>`;
      } else if (knownPeople().length) {
        els.dashboardSocialPulse.innerHTML = `<div class="pulse-card living-world"><span class="pulse-icon">♡</span><div><strong>Your social world is available.</strong><p>${pending ? "A reply is still open, and " : ""}Talks and relationship-unlocked time together remain free between chapters.</p></div><button class="mini-nav-button" data-view-target="people" type="button">People ›</button></div>`;
      }
    }
  }

  function openRandomEvent(eventId) {
    const event = randomEventById(eventId);
    if (!event) return false;
    const state = app.getState();
    ensureStoryState();

    runtime = {
      kind: "event",
      sceneId: event.id,
      replay: false,
      scene: event,
      replaySelections: {},
      progressionSnapshot: getSocialProgressionSnapshot("event", event.id, { create: true }),
      step: 0,
      sequence: [],
      finished: false
    };
    runtime.sequence = buildSequence(runtime);
    resetVisualRenderState();
    scheduleRuntimeVisualPrefetch();
    const savedStep = state.story.social.activeRandomEventId === event.id
      ? Math.max(0, Number(state.story.social.randomEventStep || 0))
      : 0;
    runtime.step = Math.min(savedStep, Math.max(0, runtime.sequence.length - 1));
    state.story.social.activeRandomEventId = event.id;
    state.story.social.queuedRandomEventId = event.id;
    state.story.social.randomEventStep = runtime.step;
    app.saveState({ source: "social-world-moment-open" });

    els.readerPage.classList.remove("hidden");
    document.body.classList.add("story-mode-open");
    window.scrollTo({ top: 0, behavior: "instant" });
    renderReaderNode();
    return true;
  }

  function recordSocialInteraction(personId, kind, interactionId) {
    const state = app.getState();
    if (!personId || !state.story?.social) return;
    const social = state.story.social;
    social.lastInteractionByPerson = object(social.lastInteractionByPerson);
    social.recentTalkIdsByPerson = object(social.recentTalkIdsByPerson);
    social.recentHangoutIdsByPerson = object(social.recentHangoutIdsByPerson);

    const interaction = kind === "talk"
      ? talkById(interactionId)
      : kind === "hangout"
        ? hangoutById(interactionId)
        : kind === "event"
          ? randomEventById(interactionId)
          : null;
    const locationKey = inferWorldLocation(interaction);

    social.lastInteractionByPerson[personId] = {
      kind: kind || "social",
      id: interactionId || null,
      locationKey: locationKey || null,
      at: new Date().toISOString()
    };

    if (kind === "talk" && interactionId) {
      const previous = array(social.recentTalkIdsByPerson[personId]);
      social.recentTalkIdsByPerson[personId] = [interactionId, ...previous.filter(id => id !== interactionId)].slice(0, 3);
    }
    if (kind === "hangout" && interactionId) {
      const previous = array(social.recentHangoutIdsByPerson[personId]);
      social.recentHangoutIdsByPerson[personId] = [interactionId, ...previous.filter(id => id !== interactionId)].slice(0, 3);
    }
  }

  function localDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function talkBondEarnedToday(personId) {
    const social = app.getState().story?.social;
    if (!social || !personId) return false;
    const dates = array(social.dailyTalkBondDatesByPerson?.[personId]);
    return dates.includes(localDateKey());
  }

  function awardDailyTalkBond(personId) {
    if (!personId) return false;
    const state = app.getState();
    ensureStoryState();
    const social = state.story.social;
    social.dailyTalkBondDatesByPerson = object(social.dailyTalkBondDatesByPerson);
    const today = localDateKey();
    const dates = array(social.dailyTalkBondDatesByPerson[personId]);
    if (dates.includes(today)) return false;

    social.dailyTalkBondDatesByPerson[personId] = [...dates, today].slice(-400);
    state.story.relationships = object(state.story.relationships);
    state.story.relationships[personId] = object(state.story.relationships[personId]);
    state.story.relationships[personId].familiarity = Number(state.story.relationships[personId].familiarity || 0) + 1;
    return true;
  }

  function pendingReplyCount(personId = null) {
    const people = personId ? [personId] : knownPeople().map(person => person.id);
    return people.reduce((count, id) => {
      const open = firstOpenThreadForPerson(id);
      return count + (open && messageThreadStatus(open.message).awaitingReply ? 1 : 0);
    }, 0);
  }


  function personRole(person) {
    const state = app.getState();
    if (person.id === "mina" && state.flags?.MINA_CLOSE_FRIEND) return "Pro Hero · Close friend";
    if (person.id === "mina" && state.flags?.MINA_FRIENDSHIP_ESTABLISHED) return "Pro Hero · Friend";
    if (person.id === "izuku") {
      if (state.flags?.IZUKU_DYNA_COOP_STARTED) return "Pro Hero · Temporary DynaRiot collaborator";
      if (state.flags?.IZUKU_CONTACT_ESTABLISHED) return "Pro Hero · New contact";
      return "Pro Hero · New acquaintance";
    }
    if (["kirishima", "bakugo"].includes(person.id) && (state.flags?.DYNARIOT_MOVE_IN_COMPLETE || state.flags?.SHARED_APARTMENT_IS_HOME)) {
      return "Pro Hero · Roommate · DynaRiot co-founder";
    }
    if (person.id === "kirishima" && state.flags?.DYNARIOT_ROOMMATE_MEETING_COMPLETE) return "Pro Hero · Possible roommate";
    if (person.id === "bakugo" && state.flags?.DYNARIOT_ROOMMATE_MEETING_COMPLETE) return "Pro Hero · Possible roommate";
    return person.role || "Known person";
  }

  function recentInteractionPhrase(personId) {
    const interaction = app.getState().story?.social?.lastInteractionByPerson?.[personId];
    if (!interaction?.at) return "";
    const at = new Date(interaction.at);
    if (!Number.isFinite(at.getTime())) return "";
    const today = localDateKey();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const kind = interaction.kind === "message" ? "messaged" : interaction.kind === "hangout" ? "spent time together" : interaction.kind === "event" ? "crossed paths" : "talked";
    if (localDateKey(at) === today) return `You ${kind} today.`;
    if (localDateKey(at) === localDateKey(yesterday)) return `You ${kind} yesterday.`;
    return "";
  }

  function socialRhythmForPerson(person) {
    const state = app.getState();
    let base = "This connection is still finding its shape.";
    if (person.id === "mina") {
      if (state.flags?.MINA_CLOSE_FRIEND) base = "You can be low-energy, nerdy, quiet or ridiculous around each other without needing to turn it into an event.";
      else if (state.flags?.MINA_CHOSEN_FRIENDSHIP_CONFIRMED) base = "You make plans because you want to see each other, not because there is an event to justify it.";
      else if (state.flags?.MINA_FRIENDSHIP_ESTABLISHED) base = "Conversation has started to feel ordinary instead of scheduled.";
      else if (state.flags?.MINA_HANGOUTS_UNLOCKED) base = "The friendship is beginning to exist outside the original school context.";
      else if (state.flags?.STORY_MINA_FRIENDSHIP_STARTED) base = "She keeps finding reasons to continue the conversation.";
    } else if (person.id === "izuku") {
      if (state.flags?.IZUKU_DYNA_COOP_STARTED && state.flags?.IZUKU_CONTACT_ESTABLISHED) base = "You are still new to each other, but ordinary texts and repeated agency overlap are making the connection less formal.";
      else if (state.flags?.IZUKU_CONTACT_ESTABLISHED) base = "The connection is new and low-pressure. Conversation is happening because you both seem to enjoy it, not because anyone has named what it is.";
      else if (state.flags?.IZUKU_DYNA_COOP_STARTED) base = "You keep crossing paths through DynaRiot while the collaboration lasts. Familiarity can grow without turning it into a route or obligation.";
      else if (state.flags?.STORY_MET_IZUKU) base = "You have met once through Mina. Nothing about that meeting requires a sequel.";
    } else if (["kirishima", "bakugo"].includes(person.id)) {
      if (state.flags?.SHARED_APARTMENT_EMOTIONAL_HOME_STARTED) base = "You share enough ordinary life now that care, teasing and quiet coexistence can happen without turning every moment into an event.";
      else if (state.flags?.HOUSEHOLD_FORMATION_PHASE_TWO_COMPLETE) base = "Living together has moved beyond logistics. You have seen each other tired, playful, unwell and off-duty without the connection becoming fragile.";
      else if (state.flags?.HOUSEHOLD_ROUTINE_STARTED) base = "You live together now. Shared routines, errands and quiet time are doing more work than formal getting-to-know-you conversations.";
      else if (state.flags?.DYNARIOT_MOVE_IN_COMPLETE) base = "You share a home now, but the everyday relationship is still new enough that everyone is learning each other’s boundaries.";
      else base = "You have met once. An everyday relationship has not formed yet, so Talk and Hang Out remain locked.";
    }
    const recent = recentInteractionPhrase(person.id);
    return recent ? `${base} ${recent}` : base;
  }

  function hangoutById(hangoutId) {
    return socialHangouts().find(hangout => hangout.id === hangoutId) || null;
  }

  function nextHangoutForPerson(personId) {
    const state = app.getState();
    const social = state.story.social;
    const person = knownPeople().find(item => item.id === personId);
    if (!person) return null;
    if (person.hangoutUnlockFlag && !state.flags?.[person.hangoutUnlockFlag]) return null;

    if (social.activeHangoutId) {
      const active = hangoutById(social.activeHangoutId);
      if (active && active.personId === personId && conditionMatches(active)) return active;
    }

    const eligible = socialHangouts()
      .filter(hangout => hangout.personId === personId && conditionMatches(hangout));
    const unseenOnce = eligible.filter(hangout => hangout.once && !social.completedHangoutIds.includes(hangout.id));
    if (unseenOnce.length) return unseenOnce[0];
    let repeatable = eligible.filter(hangout => !hangout.once);
    if (!repeatable.length) return null;
    const recent = new Set(array(social.recentHangoutIdsByPerson?.[personId]));
    const fresh = repeatable.filter(hangout => !recent.has(hangout.id));
    if (fresh.length) repeatable = fresh;
    return weightedPick(repeatable, hangout => 1 + Math.max(0, Number(hangout.priority || 0)) * .08) || repeatable[0] || null;
  }

  function openNextHangout(personId) {
    const hangout = nextHangoutForPerson(personId);
    if (!hangout) return false;
    return openHangout(hangout.id);
  }

  function openHangout(hangoutId) {
    const hangout = hangoutById(hangoutId);
    if (!hangout || !conditionMatches(hangout)) return false;
    const state = app.getState();
    ensureStoryState();

    runtime = {
      kind: "hangout",
      sceneId: hangout.id,
      replay: false,
      scene: hangout,
      replaySelections: {},
      progressionSnapshot: getSocialProgressionSnapshot("hangout", hangout.id, { create: true }),
      step: 0,
      sequence: [],
      finished: false
    };
    runtime.sequence = buildSequence(runtime);
    resetVisualRenderState();
    scheduleRuntimeVisualPrefetch();
    const savedStep = state.story.social.activeHangoutId === hangout.id
      ? Math.max(0, Number(state.story.social.hangoutStep || 0))
      : 0;
    runtime.step = Math.min(savedStep, Math.max(0, runtime.sequence.length - 1));
    state.story.social.activeHangoutId = hangout.id;
    state.story.social.hangoutStep = runtime.step;
    app.saveState({ source: "social-hangout-open" });

    els.readerPage.classList.remove("hidden");
    document.body.classList.add("story-mode-open");
    window.scrollTo({ top: 0, behavior: "instant" });
    renderReaderNode();
    return true;
  }

  function talkById(talkId) {
    return socialTalks().find(talk => talk.id === talkId) || null;
  }

  function nextTalkForPerson(personId) {
    const status = personScheduleStatus(personId);
    if (!status.talkReachable || !status.locationKey) return null;
    let eligible = socialTalks().filter(talk => talk.personId === personId && conditionMatches(talk) && inferWorldLocation(talk) === status.locationKey);
    if (status.locationKey === "sharedApartment" && status.roomId) {
      eligible = eligible.filter(talk => inferHomeRoom(talk) === status.roomId);
    }
    return selectTalkFromEligible(personId, eligible);
  }

  function openNextTalk(personId) {
    if (!pack) return false;
    const talk = nextTalkForPerson(personId);
    if (!talk) return false;
    return openTalk(talk.id);
  }

  function openTalk(talkId, { replay = false } = {}) {
    const talk = talkById(talkId);
    if (!talk) return false;
    const state = app.getState();
    ensureStoryState();
    if (replay) {
      // A replay is allowed only after the original conversation was finished.
      // No location, cooldown, energy, affinity, trait or memory changes.
      if (!state.story.social.seenTalkIds.includes(talk.id)) return false;
    } else if (!conditionMatches(talk)) return false;

    runtime = {
      kind: "talk",
      sceneId: talk.id,
      replay: Boolean(replay),
      scene: talk,
      replaySelections: {},
      progressionSnapshot: replay ? null : getSocialProgressionSnapshot("talk", talk.id, { create: true }),
      step: 0,
      sequence: [],
      finished: false
    };
    runtime.sequence = buildSequence(runtime);
    resetVisualRenderState();
    scheduleRuntimeVisualPrefetch();
    const savedStep = !replay && state.story.social.activeTalkId === talk.id
      ? Math.max(0, Number(state.story.social.talkStep || 0))
      : 0;
    runtime.step = Math.min(savedStep, Math.max(0, runtime.sequence.length - 1));
    if (!replay) {
      state.story.social.activeTalkId = talk.id;
      state.story.social.talkStep = runtime.step;
      app.saveState({ source: "social-talk-open" });
    }

    els.readerPage.classList.remove("hidden");
    document.body.classList.add("story-mode-open");
    window.scrollTo({ top: 0, behavior: "instant" });
    renderReaderNode();
    return true;
  }

  function eligibleMessagesForPerson(personId) {
    syncMessageScheduler({ allowDelivery: true });
    return deliveredMessagesForPerson(personId).map(item => item.message);
  }


  function messageReadKey(message) {
    return message.groupId || message.id;
  }

  function unreadMessageCount(personId = null) {
    const state = app.getState();
    const read = new Set(state.story.social.readMessageIds || []);
    const people = personId ? [personId] : knownPeople().map(person => person.id);
    return people.reduce((count, id) => count + eligibleMessagesForPerson(id).filter(message => !read.has(messageReadKey(message))).length, 0);
  }

  function renderPhonePreview() {
    if (!els.phonePreview || !els.phoneOpen || !els.phoneBadge) return;
    syncMessageScheduler({ allowDelivery: true });
    const people = knownPeople();
    const unread = unreadMessageCount();
    const pending = pendingReplyCount();

    if (!people.length) {
      els.phoneBadge.textContent = "Locked";
      els.phonePreview.innerHTML = `
        <span class="phone-preview-icon">💬</span>
        <div class="phone-preview-copy">
          <strong>Messages unlock through relationships.</strong>
          <p>Your phone stays quiet until someone has a reason to text.</p>
        </div>
      `;
      els.phoneOpen.disabled = true;
      els.phoneOpen.textContent = "Open phone";
      return;
    }

    const latest = Object.values(object(app.getState().story?.social?.messageSchedule))
      .filter(entry => entry?.status === "delivered")
      .map(entry => ({ entry, message: messageByGroup(entry.groupId), person: people.find(person => person.id === entry.personId) }))
      .filter(item => item.message && item.person)
      .sort((a, b) => new Date(a.entry.deliveredAt || 0).getTime() - new Date(b.entry.deliveredAt || 0).getTime())
      .at(-1);

    els.phoneBadge.textContent = unread ? `${unread} new` : pending ? "Reply open" : "Online";
    els.phoneBadge.classList.toggle("has-unread", Boolean(unread));
    els.phoneOpen.disabled = false;
    els.phoneOpen.textContent = unread ? `Open phone · ${unread} new` : pending ? "Open phone · reply waiting" : "Open phone";

    if (!latest) {
      els.phonePreview.innerHTML = `
        <span class="phone-preview-icon">💬</span>
        <div class="phone-preview-copy">
          <strong>${escapeHtml(people[0].name)} is in your contacts.</strong>
          <p>No new story-linked messages right now. New threads can arrive later when the timing makes sense.</p>
        </div>
      `;
      return;
    }

    const snapshot = latest.entry.snapshot || messageSnapshotFor(latest.message);
    const lastBubble = array(snapshot.bubbles).at(-1);
    els.phonePreview.innerHTML = `
      <span class="phone-preview-icon">💬</span>
      <div class="phone-preview-copy">
        <strong>${escapeHtml(latest.person.name)}</strong>
        <p>${escapeHtml(lastBubble?.text || "A new message is waiting.")}</p>
      </div>
    `;
  }


  function openPhone(personId = null) {
    if (!els.phoneDialog) return;
    const people = knownPeople();
    if (!people.length) return;
    const state = app.getState();
    const preferred = personId || state.story.social.selectedPhonePersonId || people.find(person => unreadMessageCount(person.id))?.id || people.find(person => pendingReplyCount(person.id))?.id || people[0].id;
    renderPhoneDialog(preferred);
    if (!els.phoneDialog.open) els.phoneDialog.showModal();
    selectPhonePerson(preferred, { markRead: true });
  }

  function renderPhoneSurfaces(selectedPersonId = null) {
    syncMessageScheduler({ allowDelivery: true });
    advanceDueMessageAnimations();
    renderWeatherContext();
    const people = knownPeople();
    const state = app.getState();
    const unread = unreadMessageCount();
    const pending = pendingReplyCount();
    if (els.phonePageUnreadLabel) els.phonePageUnreadLabel.textContent = unread
      ? `${unread} new thread${unread === 1 ? "" : "s"}`
      : pending
        ? `${pending} ${pending === 1 ? "reply is" : "replies are"} waiting whenever you want`
        : "No new messages";
    if (els.navPhoneUnread) {
      els.navPhoneUnread.textContent = unread;
      els.navPhoneUnread.classList.toggle("hidden", !unread);
    }

    if (!people.length) {
      const emptyContacts = `<div class="story-phone-empty compact">No contacts yet.</div>`;
      const emptyThread = `<div class="phone-page-empty-state"><span>✉</span><strong>Your messages will live here.</strong><p>Once someone has a reason to text Luca, the conversation stays available until you want to read it.</p></div>`;
      if (els.phoneContacts) els.phoneContacts.innerHTML = emptyContacts;
      if (els.phonePageContacts) els.phonePageContacts.innerHTML = emptyContacts;
      if (els.phoneThread) els.phoneThread.innerHTML = emptyThread;
      if (els.phonePageThread) els.phonePageThread.innerHTML = emptyThread;
      return;
    }

    let selected = selectedPersonId || state.story.social.selectedPhonePersonId;
    if (!people.some(person => person.id === selected)) selected = people.find(person => unreadMessageCount(person.id))?.id || people.find(person => pendingReplyCount(person.id))?.id || people[0].id;
    state.story.social.selectedPhonePersonId = selected;

    const contactsHtml = people.map(person => {
      const count = unreadMessageCount(person.id);
      const replyOpen = pendingReplyCount(person.id);
      const active = person.id === selected;
      return `
        <button class="story-phone-contact ${active ? "active" : ""}" type="button" data-phone-person="${escapeHtml(person.id)}">
          <span class="story-phone-contact-avatar">${person.cardAsset ? `<img src="${escapeHtml(uiThumb(person.cardAsset))}" alt="" loading="lazy" decoding="async" />` : escapeHtml(person.name?.charAt(0) || "✦")}</span>
          <span><strong>${escapeHtml(person.name)}</strong><small>${count ? `${count} unread` : replyOpen ? "Reply open · no expiry" : "Messages"}</small></span>
          ${count ? `<b class="phone-contact-unread">${count}</b>` : replyOpen ? `<b class="phone-contact-unread reply-waiting">↩</b>` : ""}
        </button>`;
    }).join("");
    if (els.phoneContacts) els.phoneContacts.innerHTML = contactsHtml;
    if (els.phonePageContacts) els.phonePageContacts.innerHTML = contactsHtml;
    renderPhoneThread(selected);
  }


  function renderPhoneDialog(selectedPersonId) {
    renderPhoneSurfaces(selectedPersonId);
  }

  function selectPhonePerson(personId, { markRead = false } = {}) {
    const state = app.getState();
    const person = knownPeople().find(item => item.id === personId);
    if (!person) return;
    state.story.social.selectedPhonePersonId = personId;

    if (markRead) {
      const read = new Set(state.story.social.readMessageIds || []);
      eligibleMessagesForPerson(personId).forEach(message => read.add(messageReadKey(message)));
      state.story.social.readMessageIds = [...read];
      app.saveState({ source: "social-message-read" });
    }

    renderPhoneSurfaces(personId);
    renderPhonePreview();
    renderPeople();
    renderPeoplePage();
  }

  function renderMessageBranch(message, path, thread, allowReply) {
    const options = branchOptionsForPath(message, path, thread);
    if (!options.length) return "";
    const selected = selectedOptionAtPath(message, path, thread);
    if (!selected) {
      if (!allowReply) return `<div class="story-message-turn-wait"><span>↳</span><small>Finish the earlier open thread first. This reply will wait.</small></div>`;
      return `<div class="story-message-replies">
        <small>Reply when you want</small>
        ${options.map(option => `<button type="button" class="story-message-reply" data-message-reply-group="${escapeHtml(messageGroupId(message))}" data-message-reply-path="${escapeHtml(path)}" data-message-reply-id="${escapeHtml(option.id)}">${escapeHtml(cleanChatText(option.text))}</button>`).join("")}
      </div>`;
    }

    const after = array(selected.after);
    const revealed = Math.min(after.length, Math.max(0, Number(thread.revealedAfter?.[path] || 0)));
    const afterHtml = after.slice(0, revealed).map(bubble => `<div class="story-message-bubble ${bubble.from === "luca" ? "outgoing" : "incoming"}">${escapeHtml(cleanChatText(bubble.text || ""))}</div>`).join("");
    const typing = thread.pending?.path === path && revealed < after.length
      ? `<div class="story-message-bubble incoming story-typing-bubble" aria-label="Typing"><span></span><span></span><span></span></div>`
      : "";
    const outgoing = `<div class="story-message-bubble outgoing">${escapeHtml(cleanChatText(selected.text))}</div>`;
    if (revealed < after.length || typing) return `${outgoing}${afterHtml}${typing}`;
    const nextPath = thread.legacyComplete ? null : nextFollowUpPath(path, selected);
    return `${outgoing}${afterHtml}${nextPath ? renderMessageBranch(message, nextPath, thread, allowReply) : ""}`;
  }

  function renderPhoneThread(personId) {
    const state = app.getState();
    const person = knownPeople().find(item => item.id === personId);
    if (!person) return;
    const delivered = deliveredMessagesForPerson(personId);
    const headerHtml = `
      <div class="phone-thread-person">
        <span class="phone-thread-avatar">${person.cardAsset ? `<img src="${escapeHtml(uiThumb(person.cardAsset))}" alt="" loading="lazy" decoding="async" />` : escapeHtml(person.name?.charAt(0) || "✦")}</span>
        <div><small>Messages with</small><strong>${escapeHtml(person.name)}</strong></div>
      </div>
      <span class="story-phone-thread-status">Persistent chat · replies never expire</span>`;
    if (els.phoneThreadHeader) els.phoneThreadHeader.innerHTML = headerHtml;
    if (els.phonePageThreadHeader) els.phonePageThreadHeader.innerHTML = headerHtml;

    let threadHtml;
    if (!delivered.length) {
      const queued = Object.values(object(state.story.social.messageSchedule)).filter(entry => entry?.personId === personId && entry.status === "queued").length;
      threadHtml = `<div class="phone-page-empty-state"><span>✉</span><strong>${queued ? "Nothing new yet." : "No messages yet."}</strong><p>${queued ? "A conversation can arrive later when the timing fits. Nothing needs to be rushed." : "Story moments can unlock a conversation later. Once it appears, it will wait here for you."}</p></div>`;
    } else {
      threadHtml = delivered.map(({ entry, message }) => {
        const groupId = messageGroupId(message);
        const snapshot = entry.snapshot || messageSnapshotFor(message);
        const initialBubbles = array(snapshot.bubbles);
        const revealedInitial = entry.initialRevealed == null ? initialBubbles.length : Math.min(initialBubbles.length, Math.max(0, Number(entry.initialRevealed || 0)));
        const initialReady = revealedInitial >= initialBubbles.length && !entry.initialPendingDueAt;
        const thread = threadState(groupId);
        const allowReply = initialReady && replyAllowedForMessage(personId, groupId);
        const initialTyping = entry.initialPendingDueAt && revealedInitial < initialBubbles.length
          ? `<div class="story-message-bubble incoming story-typing-bubble" aria-label="Typing"><span></span><span></span><span></span></div>`
          : "";
        return `
          <section class="story-message-group" data-message-group="${escapeHtml(groupId)}">
            <div class="story-message-date"><span>${escapeHtml(snapshot.label || message.label || "")}</span><time>${escapeHtml(messageTimestamp(entry))}</time></div>
            ${initialBubbles.slice(0, revealedInitial).map(bubble => `<div class="story-message-bubble ${bubble.from === "luca" ? "outgoing" : "incoming"}">${escapeHtml(cleanChatText(bubble.text || ""))}</div>`).join("")}
            ${initialTyping}
            ${initialReady ? renderMessageBranch(message, "root", thread, allowReply) : ""}
          </section>`;
      }).join("");
    }

    if (els.phoneThread) els.phoneThread.innerHTML = threadHtml;
    if (els.phonePageThread) els.phonePageThread.innerHTML = threadHtml;
    requestAnimationFrame(() => {
      if (els.phoneThread) els.phoneThread.scrollTop = els.phoneThread.scrollHeight;
      if (els.phonePageThread) els.phonePageThread.scrollTop = els.phonePageThread.scrollHeight;
    });
    scheduleTypingWakeup();
  }


  function chooseMessageReply(groupId, optionId, path = "root") {
    const state = app.getState();
    ensureStoryState();
    const message = messageByGroup(groupId);
    if (!message || !replyAllowedForMessage(message.personId, groupId)) return;
    const thread = threadState(groupId);
    if (thread.selections[path]) return;

    const option = branchOptionsForPath(message, path, thread).find(item => item.id === optionId);
    if (!option) return;

    thread.selections[path] = option.id;
    thread.revealedAfter[path] = 0;
    if (path === "root") state.story.social.messageReplies[groupId] = option.id;
    applyEffects(option.effects || []);

    const after = array(option.after);
    if (after.length) {
      thread.pending = {
        path,
        dueAt: new Date(Date.now() + typingDelayForBubble(after[0])).toISOString()
      };
    } else {
      thread.pending = null;
    }
    state.story.social.messageThreads[groupId] = thread;

    const read = new Set(state.story.social.readMessageIds || []);
    read.add(groupId);
    state.story.social.readMessageIds = [...read];
    if (path === "root") recordSocialInteraction(message.personId, "message", groupId);
    app.saveState({ source: "social-message-reply" });
    advanceDueMessageAnimations();
    renderPhoneSurfaces(state.story.social.selectedPhonePersonId || message.personId);
    renderPhonePreview();
    renderPeople();
    renderPeoplePage();
    scheduleTypingWakeup();
  }


  function novelImportStatus(message) {
    const status = document.getElementById("novelImportStatus");
    if (status) status.textContent = message;
  }

  function invalidateNovelImport() {
    importPlan = null;
    const commit = document.getElementById("novelImportCommit");
    if (commit) commit.disabled = true;
  }

  function novelCoverage(chapter) {
    const original = engine.sceneById(pack, chapter.sourceSceneId);
    return original && isLegacyCoveredScene(original);
  }

  function novelAllowed(chapter) {
    return novel.entitled(app.getState().story, chapter, novelCoverage(chapter));
  }

  function renderNovelPane() {
    const list = document.getElementById("novelChapterList"), status = document.getElementById("novelStatus");
    if (!list || !status || !novel) return;
    if (!novelPack) { status.textContent = novelLoadError ? "Preview unavailable. Your original story is still playable." : "Preparing the Novel Edition…"; return; }
    try {
      const state = novel.view(app.getState().story);
      list.replaceChildren();
      for (const chapter of novelPack.chapters) {
        const row = document.createElement("div"); row.className = "row-between"; row.style.flexWrap = "wrap";
        const label = document.createElement("span");
        const allowed = novelAllowed(chapter);
        label.textContent = "Chapter " + String(chapter.order).padStart(2,"0") + (state.completed.includes(chapter.id) ? " · Read" : allowed ? " · Earned" : " · Locked");
        const button = document.createElement("button");button.type="button";button.className="secondary-button";
        button.dataset.novelId=chapter.id;button.disabled=!allowed;button.textContent=state.cursors[chapter.id]?"Resume":state.completed.includes(chapter.id)?"Read again":"Read";
        row.append(label,button);
        if(allowed&&state.completed.includes(chapter.id)){const replay=document.createElement("button");replay.type="button";replay.className="secondary-button";replay.dataset.novelId=chapter.id;replay.dataset.replay="true";replay.textContent="Try other choices";row.append(replay)}
        list.append(row);
      }
      status.textContent = state.completed.length + " / " + novelPack.chapters.length + " read · no extra Story Energy or rewards";
    } catch (error) {status.textContent=error.message;list.replaceChildren();}
    const local = document.getElementById("novelDraftList");
    if (!local) return;
    local.replaceChildren();
    try {const drafts=novel.readLocal().draft.chapters;for(const c of Object.values(drafts)){const b=document.createElement("button");b.type="button";b.className="secondary-button";b.dataset.novelDraft=c.id;b.textContent="Preview "+c.title;local.append(b)}}
    catch (_) { /* Account not ready or draft invalid: do not touch stored text. */ }
  }

  function previewNovelImport() {
    invalidateNovelImport();
    try {
      const snapshot=novel.readLocal();
      const plan=novel.previewImport(document.getElementById("novelImportText").value,document.getElementById("novelImportMode").value,snapshot.draft,novelPack);
      importPlan={snapshot,plan};
      const section=plan.sampleNode;
      const sample=section.content?.[0]?.text||section.prompt||"";
      novelImportStatus(plan.operation+" · "+plan.title+" · "+plan.sectionCount+" sections · local draft only. "+sample.slice(0,200));
      document.getElementById("novelImportCommit").disabled=false;
    } catch(error){novelImportStatus("Not imported: "+error.message)}
  }

  function commitNovelImport() {
    if(!importPlan)return;
    try{novel.commitLocal(importPlan.plan,importPlan.snapshot);invalidateNovelImport();document.getElementById("novelImportText").value="";novelImportStatus("Saved on this device. Original chapters and progress unchanged.");renderNovelPane()}
    catch(error){invalidateNovelImport();novelImportStatus("Not imported: "+error.message)}
  }

  function exportNovelDrafts() {
    try{const data=novel.readLocal().draft;const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="life-rpg-novel-local-drafts.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
    catch(error){novelImportStatus(error.message)}
  }

  function openNovelChapter(id,{replay=false,draft=null}={}) {
    try {
      if(!pack||!novelPack||runtime)return false;
      const scene=draft||novelPack.chapters.find(c=>c.id===id);
      if(!scene||(!draft&&!novelAllowed(scene)))return false;
      if(!draft&&!replay)novel.grant(app.getState().story,scene,novelCoverage(scene));
      runtime={kind:"novel",sceneId:scene.id,scene,replay:replay||!!draft,draft:!!draft,replaySelections:{},progressionSnapshot:null,step:0,sequence:[],finished:false};
      runtime.sequence=buildSequence(runtime);
      runtime.step=runtime.replay?0:novel.resume(app.getState().story,scene,runtime.sequence);
      if(!runtime.replay)persistReaderStep();
      resetVisualRenderState();
      els.readerPage.classList.remove("hidden");document.body.classList.add("story-mode-open");
      window.scrollTo({top:0,behavior:"instant"});renderReaderNode();return true;
    } catch(error){runtime=null;novelImportStatus("Preview could not be opened: "+error.message);return false}
  }

  function readerSelectionStore(activeRuntime=runtime) {
    const state=app.getState();
    if(activeRuntime?.kind==="novel") return activeRuntime.draft?{}:novel.selections(state.story,novelPack?.chapters);
    return ["talk","hangout","event"].includes(activeRuntime?.kind)?state.story.social.choiceSelections:state.story.choiceSelections;
  }

  function novelBlockText(block) {
    const selections=readerSelectionStore();
    return novel.textFor(block,runtime.replay?{...selections,...runtime.replaySelections}:selections);
  }

  function handleStoryAction() {
    if (!pack) return;

    try {
      const state = app.getState();
      const next = engine.nextScene(pack, state.story.completedSceneIds);

      if (!next) {
        const completedScenes = engine.orderedScenes(pack).filter(scene => state.story.completedSceneIds.includes(scene.id));
        const latestCompleted = completedScenes.at(-1);
        if (latestCompleted) openScene(latestCompleted.id, { replay: true });
        return;
      }

      const temporal = temporalGateInfo(next, { createFallback: true });
      if (!temporal.met) return;

      if (!state.story.unlockedSceneIds.includes(next.id)) {
        const legacyCovered = isLegacyCoveredScene(next);
        const cost = legacyCovered ? 0 : effectiveSceneCost(next);
        const momentum = legacyCovered ? { met: true } : momentumGateInfo(next, { create: true });
        if (!legacyCovered && (!sceneRequirementsMet(next) || !momentum.met || state.storyEnergy < cost)) return;

        state.storyEnergy = Math.max(0, Math.floor((Number(state.storyEnergy || 0) - cost + 1e-9) * 100) / 100);
        state.story.unlockedSceneIds.push(next.id);
        state.story.activeSceneId = next.id;
        state.story.readerStep = 0;
        getSceneProgressionSnapshot(next.id, { create: true });
        app.saveState({ source: "story-unlock" });
      }

      // Open first. A later dashboard render must never be able to block Story Mode.
      const opened = openScene(next.id, { replay: false });
      if (!opened) throw new Error("The story reader could not be opened.");

      // Refresh hub/resource chrome after the reader is already visible. If another
      // panel has a rendering problem, the story itself remains usable.
      queueMicrotask(() => {
        try {
          app.renderAll();
        } catch (error) {
          console.error("Non-critical dashboard render failed after opening Story Mode", error);
        }
      });
    } catch (error) {
      console.error("Story start failed", error);
      if (els.actionHint) {
        els.actionHint.textContent = "Story start hit a UI error. Reload once; your save is safe. If this persists, the reader will fall back to text-only mode.";
      }
      if (els.actionButton) els.actionButton.disabled = false;
    }
  }

  function openScene(sceneId, { replay = false } = {}) {
    const scene = engine.sceneById(pack, sceneId);
    if (!scene) return false;

    const state = app.getState();
    if (!replay && !state.story.unlockedSceneIds.includes(sceneId)) return false;
    if (!replay && !isLegacyCoveredScene(scene) && !temporalGateInfo(scene, { createFallback: true }).met) return false;
    if (replay && !state.story.completedSceneIds.includes(sceneId)) return false;
    if (!els.readerPage) throw new Error("Story reader markup is missing. Please refresh the updated index.html.");

    runtime = {
      kind: "main",
      sceneId,
      replay,
      scene,
      replaySelections: {},
      progressionSnapshot: getSceneProgressionSnapshot(sceneId, { create: !replay }),
      step: 0,
      sequence: [],
      finished: false
    };

    runtime.sequence = buildSequence(runtime);
    resetVisualRenderState();
    scheduleRuntimeVisualPrefetch();
    const savedStep = !replay && state.story.activeSceneId === sceneId
      ? Math.max(0, Number(state.story.readerStep || 0))
      : 0;
    runtime.step = Math.min(savedStep, Math.max(0, runtime.sequence.length - 1));

    if (!replay) {
      state.story.activeSceneId = sceneId;
      state.story.readerStep = runtime.step;
      app.saveState({ source: "story-open" });
    }

    els.readerPage.classList.remove("hidden");
    document.body.classList.add("story-mode-open");
    window.scrollTo({ top: 0, behavior: "instant" });
    renderReaderNode();
    return true;
  }

  function closeReader() {
    if (!runtime) return;
    closeBacklog();
    cancelRuntimeVisualPrefetch();
    prefetchedStoryAssets.clear();
    els.readerPage.classList.add("hidden");
    document.body.classList.remove("story-mode-open");
    resetVisualRenderState();
    runtime = null;
    renderStoryHub();
    renderNovelPane();
  }

  function buildSequence(activeRuntime) {
    const state = app.getState();
    const sequence = [];

    for (const originalNode of activeRuntime.scene.nodes || []) {
      if (!conditionMatches(originalNode, activeRuntime.progressionSnapshot)) continue;
      const node = resolveConditionalVariant(originalNode, activeRuntime.progressionSnapshot);
      sequence.push(node);

      if (node.type !== "choice") continue;

      const key = choiceKey(activeRuntime.sceneId, node.id);
      const selectionStore = readerSelectionStore(activeRuntime);
      const selectionId = activeRuntime.replay
        ? activeRuntime.replaySelections[key]
        : selectionStore[key];
      const option = (node.options || []).find(item => item.id === selectionId);

      for (const originalExtra of option?.after || []) {
        if (!conditionMatches(originalExtra, activeRuntime.progressionSnapshot)) continue;
        sequence.push(resolveConditionalVariant(originalExtra, activeRuntime.progressionSnapshot));
      }
    }

    return sequence;
  }

  function resolveConditionalVariant(node, snapshot = null) {
    const variants = array(node?.variants)
      .filter(variant => conditionMatches(variant, snapshot))
      .slice()
      .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));

    const selected = variants[0];
    if (!selected) return node;

    const resolved = {
      ...node,
      ...selected,
      id: node.id,
      type: selected.type || node.type
    };
    delete resolved.variants;
    delete resolved.when;
    delete resolved.unless;
    delete resolved.priority;
    return resolved;
  }

  function conditionMatches(node, snapshot = null) {
    const state = app.getState();
    const traits = state.story?.traits || {};
    const flags = state.flags || {};
    const relationships = state.story?.relationships || {};
    const relationshipMemory = window.LifeRPGRelationshipMemory;

    if (node.when?.memory && !relationshipMemory?.matches?.(node.when.memory)) return false;
    if (Array.isArray(node.when?.memories) && node.when.memories.some(req => !relationshipMemory?.matches?.(req))) return false;
    if (Array.isArray(node.when?.anyMemory) && !node.when.anyMemory.some(req => relationshipMemory?.matches?.(req))) return false;
    if (node.unless?.memory && relationshipMemory?.matches?.(node.unless.memory)) return false;
    if (Array.isArray(node.unless?.memories) && node.unless.memories.some(req => relationshipMemory?.matches?.(req))) return false;

    if (Array.isArray(node.dayparts) && node.dayparts.length && !node.dayparts.includes(currentWorldDaypart())) return false;
    if (Array.isArray(node.weekdays) && node.weekdays.length && !node.weekdays.includes(new Date().getDay())) return false;

    const seasonal = window.LifeRPGSeasons;
    if (node.when?.season && seasonal?.currentSeason?.() !== node.when.season) return false;
    if (Array.isArray(node.when?.seasons) && node.when.seasons.length && !node.when.seasons.includes(seasonal?.currentSeason?.())) return false;
    if (node.when?.specialDay) {
      const ids = seasonal?.activeSpecialEvents?.().map(item => item.id) || [];
      if (!ids.includes(node.when.specialDay)) return false;
    }
    if (Array.isArray(node.when?.specialDays) && node.when.specialDays.length) {
      const ids = seasonal?.activeSpecialEvents?.().map(item => item.id) || [];
      if (!node.when.specialDays.some(id => ids.includes(id))) return false;
    }
    if (node.unless?.season && seasonal?.currentSeason?.() === node.unless.season) return false;
    if (node.unless?.specialDay) {
      const ids = seasonal?.activeSpecialEvents?.().map(item => item.id) || [];
      if (ids.includes(node.unless.specialDay)) return false;
    }

    if (node.when?.trait && !traits[node.when.trait]) return false;
    if (Array.isArray(node.when?.traits) && node.when.traits.some(key => !traits[key])) return false;
    if (Array.isArray(node.when?.anyTrait) && !node.when.anyTrait.some(key => Boolean(traits[key]))) return false;
    if (node.when?.traitEquals && traits[node.when.traitEquals.key] !== node.when.traitEquals.value) return false;
    if (node.when?.flag && !flags[node.when.flag]) return false;
    if (Array.isArray(node.when?.flags) && node.when.flags.some(key => !flags[key])) return false;
    if (node.unless?.trait && traits[node.unless.trait]) return false;
    if (Array.isArray(node.unless?.traits) && node.unless.traits.some(key => Boolean(traits[key]))) return false;
    if (node.unless?.flag && flags[node.unless.flag]) return false;
    if (Array.isArray(node.unless?.flags) && node.unless.flags.some(key => Boolean(flags[key]))) return false;

    if (node.when?.capability && !progressionRequirementMatches({ type: "capability", ...node.when.capability }, snapshot)) return false;
    if (node.when?.realmRank && !progressionRequirementMatches({ type: "realmRank", ...node.when.realmRank }, snapshot)) return false;
    if (Array.isArray(node.when?.capabilities) && node.when.capabilities.some(req => !progressionRequirementMatches({ type: "capability", ...req }, snapshot))) return false;
    if (Array.isArray(node.when?.realmRanks) && node.when.realmRanks.some(req => !progressionRequirementMatches({ type: "realmRank", ...req }, snapshot))) return false;
    if (node.unless?.capability && progressionRequirementMatches({ type: "capability", ...node.unless.capability }, snapshot)) return false;
    if (node.unless?.realmRank && progressionRequirementMatches({ type: "realmRank", ...node.unless.realmRank }, snapshot)) return false;

    if (node.when?.progression && typeof app.evaluateProgressionCondition === "function") {
      if (!app.evaluateProgressionCondition(node.when.progression, { snapshot })) return false;
    }
    if (Array.isArray(node.when?.anyProgression) && typeof app.evaluateProgressionCondition === "function") {
      if (!node.when.anyProgression.some(condition => app.evaluateProgressionCondition(condition, { snapshot }))) return false;
    }
    if (node.unless?.progression && typeof app.evaluateProgressionCondition === "function") {
      if (app.evaluateProgressionCondition(node.unless.progression, { snapshot })) return false;
    }

    if (node.when?.relationship) {
      const requirement = node.when.relationship;
      const value = Number(relationships?.[requirement.key]?.[requirement.stat] || 0);
      if (requirement.min != null && value < Number(requirement.min)) return false;
      if (requirement.max != null && value > Number(requirement.max)) return false;
    }

    return true;
  }

  function availableChoiceOptions(node, snapshot = runtime?.progressionSnapshot || null) {
    const options = array(node?.options);
    const visible = options.filter(option => conditionMatches(option, snapshot));
    if (visible.length) return visible;

    // A story pack should always include at least one unconditional response. This
    // fallback prevents a malformed future pack from trapping the reader.
    return options.filter(option => !option.when && !option.unless);
  }

  function renderReaderNode() {
    if (!runtime) return;

    if (runtime.finished) {
      renderFinishedState(runtime.replay);
      return;
    }

    if (runtime.step >= runtime.sequence.length) {
      finishScene();
      return;
    }

    const node = runtime.sequence[runtime.step];
    renderReaderChrome();

    els.choices.classList.add("hidden");
    els.choices.innerHTML = "";
    els.advance.classList.remove("hidden");
    els.advance.innerHTML = `Continue <span>›</span>`;

    // Text and choices are the critical layer. Render them before optional art.
    if (node.type === "choice") {
      renderChoiceNode(node);
    } else {
      renderBeatNode(node);
    }

    try {
      applyVisual(resolveVisualStateAtStep(runtime.step), node);
    } catch (error) {
      console.error("Story visual failed; continuing in text-only mode", error);
      try {
        clearSprites();
        if (els.visualBackdrop) els.visualBackdrop.style.backgroundImage = "none";
        if (els.visualStage) {
          els.visualStage.classList.add("hidden");
          els.visualStage.setAttribute("aria-hidden", "true");
        }
      } catch (_) {
        // Text remains readable even if the optional visual layer is unavailable.
      }
    }

    if(runtime.kind==="novel")els.readerPage?.scrollTo?.({top:0,behavior:"instant"});
    animateNodeContent();
    scheduleRuntimeVisualPrefetch();
  }

  function renderReaderChrome() {
    if (!runtime) return;
    const state = app.getState();
    const total = Math.max(1, runtime.sequence.length);
    const current = runtime.finished ? total : Math.min(total, runtime.step + 1);
    const percent = runtime.finished ? 100 : Math.max(2, Math.min(100, (current / total) * 100));

    const isTalk = runtime.kind === "talk";
    const isHangout = runtime.kind === "hangout";
    const isEvent = runtime.kind === "event";
    const isNovel = runtime.kind === "novel";
    const isFreeSocial = isTalk || isHangout || isEvent || isNovel;
    els.shell.dataset.mood = runtime.scene.mood || "default";
    els.shell.dataset.replay = runtime.replay ? "true" : "false";
    els.shell.dataset.kind = isNovel ? "novel" : isTalk ? "talk" : isHangout ? "hangout" : isEvent ? "event" : "main";
    const mainChapterLabel = runtime.scene.chapterLabel || `Chapter ${String(runtime.scene.order || 1).padStart(2, "0")}`;
    const readLabel = chapterReadingLabel(runtime.scene);
    els.chapterLabel.textContent = isTalk ? (runtime.scene.chapterLabel || "TALK") : isHangout ? (runtime.scene.chapterLabel || "HANG OUT") : isEvent ? (runtime.scene.chapterLabel || "WORLD MOMENT") : `${mainChapterLabel}${readLabel ? ` · ${readLabel}` : ""}`;
    els.sceneTitle.textContent = runtime.scene.title || (isTalk ? "Talk" : isHangout ? "Hang Out" : isEvent ? "A little moment" : "Story");
    els.location.textContent = runtime.scene.location || (isTalk ? "Somewhere nearby" : isHangout ? "Out together" : isEvent ? "Everyday life" : "Story");
    els.beatLabel.textContent = runtime.finished ? "Complete" : `${isTalk ? "Talk" : isHangout ? "Hangout" : isEvent ? "Moment" : "Scene"} ${current}`;
    els.energy.textContent = isFreeSocial ? "Free" : (app.formatEnergy?.(state.storyEnergy) ?? state.storyEnergy);
    els.energySide.textContent = isFreeSocial ? "Free" : (app.formatEnergy?.(state.storyEnergy) ?? state.storyEnergy);
    els.progressReaderLabel.textContent = `${current} / ${total}`;
    els.progressReaderBar.style.width = `${percent}%`;
    if (els.miniProgressBar) els.miniProgressBar.style.width = `${percent}%`;
    els.saveStatus.textContent = isNovel ? (runtime.draft ? "Local draft preview" : runtime.replay ? "Novel replay · canon unchanged" : "Novel preview · reading position saved separately") : runtime.replay
      ? "Replay mode · choices do not alter canon"
      : isTalk ? "Free social interaction · autosaved" : isHangout ? "Free hangout · autosaved" : isEvent ? "World moment · autosaved" : "Autosaved to local + cloud";

    if (els.previous) {
      els.previous.disabled = !runtime.finished && runtime.step <= 0;
      els.previous.classList.toggle("hidden", false);
    }
  }

  function renderBeatNode(node) {
    els.beatContent.innerHTML = "";

    for (const block of node.content || []) {
      const element = document.createElement(block.kind === "dialogue" ? "div" : "p");

      if (block.kind === "dialogue") {
        element.className = "story-prose-dialogue";
        const speaker = document.createElement("strong");
        speaker.textContent = block.speaker || "Dialogue";
        const text = document.createElement("span");
        text.textContent = runtime?.kind==="novel" ? novelBlockText(block) : (window.LifeRPGRelationshipMemory?.resolveText?.(block.text || "") || block.text || "");
        element.append(speaker, text);
      } else if (block.kind === "thought") {
        element.className = "story-prose-thought";
        element.textContent = runtime?.kind==="novel" ? novelBlockText(block) : (window.LifeRPGRelationshipMemory?.resolveText?.(block.text || "") || block.text || "");
      } else {
        element.className = "story-prose-paragraph";
        element.textContent = runtime?.kind==="novel" ? novelBlockText(block) : (window.LifeRPGRelationshipMemory?.resolveText?.(block.text || "") || block.text || "");
      }

      els.beatContent.appendChild(element);
    }
  }

  function renderChoiceNode(node) {
    const state = app.getState();
    const key = choiceKey(runtime.sceneId, node.id);
    const selectionStore = readerSelectionStore();
    const canonSelectedId = selectionStore[key];
    const replaySelectedId = runtime.replaySelections[key];

    els.beatContent.innerHTML = "";
    const prompt = document.createElement("p");
    prompt.className = "story-choice-prompt";
    prompt.textContent = node.prompt || "What do I do?";
    els.beatContent.appendChild(prompt);

    els.advance.classList.add("hidden");
    els.choices.classList.remove("hidden");

    const visibleOptions = availableChoiceOptions(node);

    if (!runtime.replay && canonSelectedId) {
      const selected = (node.options || []).find(option => option.id === canonSelectedId);
      els.choices.innerHTML = `
        <button class="story-choice remembered" type="button" data-choice-continue="true">
          <span>Your choice</span>
          <strong>${escapeHtml(selected?.text || "Continue")}</strong>
        </button>
      `;
      els.choices.querySelector("button")?.addEventListener("click", () => {
        runtime.step += 1;
        persistReaderStep();
        renderReaderNode();
      });
      return;
    }

    if (!visibleOptions.length) {
      els.choices.classList.add("hidden");
      els.advance.classList.remove("hidden");
      els.advance.innerHTML = `Continue <span>›</span>`;
      return;
    }

    els.choices.innerHTML = visibleOptions.map(option => {
      const isCanon = runtime.replay && canonSelectedId === option.id;
      const isReplaySelected = runtime.replay && replaySelectedId === option.id;
      return `
        <button class="story-choice ${isReplaySelected ? "replay-selected" : ""}" type="button" data-choice-id="${escapeHtml(option.id)}">
          <span class="story-choice-copy">${escapeHtml(option.text)}</span>
          ${isCanon ? '<small class="choice-canon-mark">Original choice</small>' : ""}
        </button>
      `;
    }).join("");

    els.choices.querySelectorAll("[data-choice-id]").forEach(button => {
      button.addEventListener("click", () => chooseOption(node, button.dataset.choiceId));
    });
  }

  function chooseOption(node, optionId) {
    if (!runtime) return;

    const option = availableChoiceOptions(node).find(item => item.id === optionId);
    if (!option) return;

    const key = choiceKey(runtime.sceneId, node.id);
    const choiceIndex = runtime.sequence.findIndex(item => item === node || item.id === node.id);

    if (runtime.replay) {
      runtime.replaySelections[key] = option.id;
      runtime.sequence = buildSequence(runtime);
      scheduleRuntimeVisualPrefetch();
      const newIndex = runtime.sequence.findIndex(item => item.id === node.id);
      runtime.step = Math.max(0, newIndex + 1);
      runtime.finished = false;
      renderReaderNode();
      return;
    }

    const state = app.getState();
    if(runtime.kind==="novel"){
      if(!novel.select(state.story,runtime.scene,node,option.id,novelPack.chapters))return;
      runtime.sequence=buildSequence(runtime);
      runtime.step=Math.max(0,runtime.sequence.findIndex(item=>item.id===node.id)+1);
      persistReaderStep();renderReaderNode();return;
    }
    const selectionStore = ["talk", "hangout", "event"].includes(runtime.kind) ? state.story.social.choiceSelections : state.story.choiceSelections;
    if (selectionStore[key]) return;

    selectionStore[key] = option.id;
    applyEffects(option.effects || [], { suppressRelationshipProgress: runtime.kind === "main" && isLegacyCoveredScene(runtime.scene) });
    runtime.sequence = buildSequence(runtime);
    scheduleRuntimeVisualPrefetch();
    const newIndex = runtime.sequence.findIndex(item => item.id === node.id);
    runtime.step = Math.max(0, newIndex + 1);
    if (runtime.kind === "talk") {
      state.story.social.talkStep = runtime.step;
      state.story.social.activeTalkId = runtime.sceneId;
    } else if (runtime.kind === "hangout") {
      state.story.social.hangoutStep = runtime.step;
      state.story.social.activeHangoutId = runtime.sceneId;
    } else if (runtime.kind === "event") {
      state.story.social.randomEventStep = runtime.step;
      state.story.social.activeRandomEventId = runtime.sceneId;
    } else {
      state.story.readerStep = runtime.step;
    }
    app.saveState({ source: runtime.kind === "talk" ? "social-talk-choice" : runtime.kind === "hangout" ? "social-hangout-choice" : runtime.kind === "event" ? "social-world-moment-choice" : "story-choice" });
    app.renderAll();
    renderReaderNode();
  }

  function advanceReader() {
    if (!runtime) return;

    if (runtime.finished) {
      closeReader();
      return;
    }

    runtime.step += 1;
    if (!runtime.replay) persistReaderStep();
    renderReaderNode();
  }

  function previousReader() {
    if (!runtime) return;

    if (runtime.finished) {
      runtime.finished = false;
      runtime.step = Math.max(0, runtime.sequence.length - 1);
      if (!runtime.replay) persistReaderStep();
      renderReaderNode();
      return;
    }

    if (runtime.step <= 0) return;
    runtime.step -= 1;
    if (!runtime.replay) persistReaderStep();
    renderReaderNode();
  }

  function persistReaderStep() {
    if (!runtime || runtime.replay) return;
    const state = app.getState();
    if(runtime.kind==="novel"){novel.setCursor(state.story,runtime.scene,runtime.sequence[runtime.step]);app.saveState({source:"story-novel-preview-reading"});return}
    if (runtime.kind === "talk") {
      state.story.social.talkStep = runtime.step;
      state.story.social.activeTalkId = runtime.sceneId;
      app.saveState({ source: "social-talk-reading" });
      els.saveStatus.textContent = "Free social interaction · autosaved";
      return;
    }
    if (runtime.kind === "hangout") {
      state.story.social.hangoutStep = runtime.step;
      state.story.social.activeHangoutId = runtime.sceneId;
      app.saveState({ source: "social-hangout-reading" });
      els.saveStatus.textContent = "Free hangout · autosaved";
      return;
    }
    if (runtime.kind === "event") {
      state.story.social.randomEventStep = runtime.step;
      state.story.social.activeRandomEventId = runtime.sceneId;
      state.story.social.queuedRandomEventId = runtime.sceneId;
      app.saveState({ source: "social-world-moment-reading" });
      els.saveStatus.textContent = "World moment · autosaved";
      return;
    }
    state.story.readerStep = runtime.step;
    state.story.activeSceneId = runtime.sceneId;
    app.saveState({ source: "story-reading" });
    els.saveStatus.textContent = "Autosaved to local + cloud";
  }

  function finishScene() {
    if (!runtime) return;

    if (runtime.replay) {
      runtime.finished = true;
      renderFinishedState(true);
      return;
    }

    const state = app.getState();
    const scene = runtime.scene;
    if(runtime.kind==="novel"){novel.finish(state.story,scene);app.saveState({source:"story-novel-preview-complete"});runtime.finished=true;renderFinishedState(false);return}

    if (runtime.kind === "talk") {
      const social = state.story.social;
      const alreadySeen = social.seenTalkIds.includes(scene.id);
      if (!alreadySeen || !scene.once) applyEffects(scene.onComplete || []);
      if (!alreadySeen) social.seenTalkIds.push(scene.id);
      social.talkCounts[scene.id] = Number(social.talkCounts[scene.id] || 0) + 1;
      social.lastTalkId = scene.id;
      runtime.dailyTalkBondAwarded = awardDailyTalkBond(scene.personId);
      recordSocialInteraction(scene.personId, "talk", scene.id);
      social.activeTalkId = null;
      social.talkStep = 0;
      social.activeTalkProgressionSnapshot = null;
      app.saveState({ source: "social-talk-complete" });
      app.renderAll();
      runtime.finished = true;
      renderFinishedState(false);
      return;
    }

    if (runtime.kind === "hangout") {
      const social = state.story.social;
      const alreadyComplete = social.completedHangoutIds.includes(scene.id);
      if (!alreadyComplete || !scene.once) applyEffects(scene.onComplete || []);
      if (!alreadyComplete) social.completedHangoutIds.push(scene.id);
      social.hangoutCounts[scene.id] = Number(social.hangoutCounts[scene.id] || 0) + 1;
      recordSocialInteraction(scene.personId, "hangout", scene.id);
      social.activeHangoutId = null;
      social.hangoutStep = 0;
      social.activeHangoutProgressionSnapshot = null;
      app.saveState({ source: "social-hangout-complete" });
      app.renderAll();
      runtime.finished = true;
      renderFinishedState(false);
      return;
    }

    if (runtime.kind === "event") {
      const social = state.story.social;
      const alreadyComplete = array(social.completedRandomEventIds).includes(scene.id);
      if (!alreadyComplete || !scene.once) applyEffects(scene.onComplete || []);
      if (scene.once && !alreadyComplete) social.completedRandomEventIds.push(scene.id);
      social.randomEventHistory = [...array(social.randomEventHistory), { id: scene.id, at: new Date().toISOString() }].slice(-120);
      if (scene.personId) recordSocialInteraction(scene.personId, "event", scene.id);
      social.activeRandomEventId = null;
      social.randomEventStep = 0;
      social.activeRandomEventProgressionSnapshot = null;
      social.queuedRandomEventId = null;
      social.queuedRandomEventAt = null;
      app.saveState({ source: "social-world-moment-complete" });
      app.renderAll();
      runtime.finished = true;
      renderFinishedState(false);
      return;
    }

    const alreadyComplete = state.story.completedSceneIds.includes(scene.id);
    if (!alreadyComplete) {
      applyEffects(scene.onComplete || [], { suppressRelationshipProgress: isLegacyCoveredScene(scene) });
      state.story.completedSceneIds.push(scene.id);
      state.story.sceneCompletedAt = object(state.story.sceneCompletedAt);
      state.story.sceneCompletedAt[scene.id] = new Date().toISOString();
      if (scene.memory?.id && !state.memories.includes(scene.memory.id)) state.memories.push(scene.memory.id);
    }

    state.story.activeSceneId = null;
    state.story.readerStep = 0;
    syncMessageScheduler({ allowDelivery: false });
    app.saveState({ source: "story-complete" });
    app.renderAll();

    runtime.finished = true;
    renderFinishedState(false);
  }

  function renderFinishedState(replay = false) {
    const memory = runtime?.scene?.memory;
    const isTalk = runtime?.kind === "talk";
    const isHangout = runtime?.kind === "hangout";
    const isEvent = runtime?.kind === "event";
    renderReaderChrome();
    els.beatContent.innerHTML = "";

    const kicker = document.createElement("p");
    kicker.className = "story-completion-kicker";
    kicker.textContent = replay ? "Memory replay complete" : isTalk ? "Talk complete" : isHangout ? "Hangout complete" : isEvent ? "Moment complete" : "Chapter complete";

    const title = document.createElement("h2");
    title.className = "story-completion-title";
    title.textContent = replay ? runtime.scene.title : isTalk ? (runtime.scene.completeTitle || "A little more familiar") : isHangout ? (runtime.scene.completeTitle || "Time well spent") : isEvent ? (runtime.scene.completeTitle || "A small moment") : (memory?.title || runtime.scene.title);

    const copy = document.createElement("p");
    copy.className = "story-prose-paragraph";
    copy.textContent = runtime?.kind==="novel" ? (runtime.draft?"Draft preview complete. Original story and save unchanged.":replay?"Preview replay complete. No canon changes.":"Novel reading progress saved separately. Original Story Energy, choices and world progression are unchanged.") : replay
      ? "This was a sandboxed replay. Any different answers you tried here were not written into your canon save."
      : isTalk
        ? (runtime?.dailyTalkBondAwarded
          ? "That was your first completed Talk with this person today, so the connection quietly grew. Keep talking as much as you like; extra Talks today are for the conversation, not extra relationship progress."
          : "That conversation is now part of your social history. You already earned today’s Talk relationship progress with this person, so extra chats are simply here because you feel like talking.")
        : isHangout
          ? "That time together is now part of your social history. Hangouts never cost Story Energy."
          : isEvent
            ? "That little moment is now part of your social history. Spontaneous moments never cost Story Energy and can quietly reflect the life you are actually living."
            : "My choices and hidden relationship state have been saved. This chapter is now available in Memories.";

    els.beatContent.append(kicker, title, copy);
    els.choices.classList.add("hidden");
    els.choices.innerHTML = "";
    els.advance.classList.remove("hidden");
    els.advance.innerHTML = `${runtime.kind==="novel" ? "Return to Story Hub" : replay ? (isTalk ? "Return to People" : "Return to Memories") : "Return to Story Hub"} <span>›</span>`;
    els.beatLabel.textContent = "Complete";
    els.progressReaderBar.style.width = "100%";
    els.saveStatus.textContent = runtime?.kind==="novel" ? "Novel preview · canon unchanged" : replay ? "Replay only · canon unchanged" : isTalk ? "Social history saved" : isHangout ? "Hangout saved" : isEvent ? "World moment saved" : "Saved";
  }

  function applyEffects(effects, { suppressRelationshipProgress = false } = {}) {
    const state = app.getState();
    state.story.relationships = object(state.story.relationships);

    for (const effect of effects || []) {
      switch (effect.type) {
        case "bond":
          if (!suppressRelationshipProgress) state.story.bonds[effect.key] = Number(state.story.bonds[effect.key] || 0) + Number(effect.delta || 0);
          break;
        case "relationship": {
          if (suppressRelationshipProgress) break;
          const who = effect.key;
          const stat = effect.stat || "affinity";
          state.story.relationships[who] = object(state.story.relationships[who]);
          state.story.relationships[who][stat] = Number(state.story.relationships[who][stat] || 0) + Number(effect.delta || 0);
          break;
        }
        case "trait":
          state.story.traits[effect.key] = effect.value ?? true;
          break;
        case "flag":
          state.flags[effect.key] = effect.value ?? true;
          break;
        case "contact":
          state.contacts[effect.key] = effect.value ?? true;
          break;
        case "location":
          state.locations[effect.key] = effect.value ?? true;
          break;
        case "memory":
          window.LifeRPGRelationshipMemory?.remember?.(effect.personId || effect.person, effect.key, effect.label || effect.key, effect.category || "shared", effect.detail || "", effect.source || "authored");
          break;
        default:
          break;
      }
    }
  }

  function resolveVisualStateAtStep(step) {
    const base = {
      mode: "dialogue",
      background: contextualBackgroundForRuntime(runtime),
      cg: null,
      cgSlot: null,
      characters: [],
      focus: null,
      portrait: null,
      portraitExpression: null,
      daypart: null
    };

    if (!runtime?.sequence?.length) return base;

    const max = Math.min(Math.max(0, Number(step || 0)), runtime.sequence.length - 1);
    let state = base;

    for (let index = 0; index <= max; index += 1) {
      const patch = runtime.sequence[index]?.visual;
      if (!patch || typeof patch !== "object") continue;
      state = mergeVisualState(state, patch);
    }

    return state;
  }

  function mergeVisualState(previous, patch) {
    const next = {
      ...previous,
      characters: Array.isArray(previous.characters) ? [...previous.characters] : []
    };

    if (Object.prototype.hasOwnProperty.call(patch, "mode")) next.mode = patch.mode || "dialogue";
    if (Object.prototype.hasOwnProperty.call(patch, "background")) {
      next.background = patch.background || null;
      if (patch.background) {
        next.cg = null;
        next.cgSlot = null;
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cg")) {
      next.cg = patch.cg || null;
      if (patch.cg) {
        next.background = null;
        next.cgSlot = null;
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cgSlot")) {
      next.cgSlot = patch.cgSlot || null;
      if (patch.cgSlot) next.cg = null;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "characters")) {
      next.characters = Array.isArray(patch.characters) ? [...patch.characters] : [];
    }
    if (Object.prototype.hasOwnProperty.call(patch, "focus")) next.focus = patch.focus || null;
    if (Object.prototype.hasOwnProperty.call(patch, "portrait")) next.portrait = patch.portrait || null;
    if (Object.prototype.hasOwnProperty.call(patch, "daypart")) next.daypart = patch.daypart || null;
    if (Object.prototype.hasOwnProperty.call(patch, "portraitExpression")) {
      next.portraitExpression = patch.portraitExpression || null;
      if (next.portrait && next.portraitExpression) {
        next.portrait = { ...next.portrait, expression: next.portraitExpression };
      }
    }

    return next;
  }

  function contextualBackgroundForRuntime(activeRuntime = runtime) {
    const backgrounds = pack?.assets?.backgrounds || {};
    const explicit = activeRuntime?.scene?.visualDefault?.background || activeRuntime?.scene?.defaultBackground || null;
    if (explicit && backgrounds[explicit]?.src) return explicit;

    const firstDeclared = firstBackgroundInSequence(activeRuntime?.sequence, backgrounds);
    if (firstDeclared) return firstDeclared;

    return inferBackgroundFromLocation(activeRuntime?.scene?.location, backgrounds);
  }

  function firstBackgroundInSequence(sequence, backgrounds) {
    for (const node of array(sequence)) {
      const key = node?.visual?.background;
      if (key && backgrounds?.[key]?.src) return key;
    }
    return null;
  }

  function inferBackgroundFromLocation(location, backgrounds) {
    const value = String(location || "").toLowerCase();
    const candidates = [];

    if (/school|classroom|hallway|senior high|academy/.test(value)) candidates.push("schoolHallway");
    if (/dyna\s*riot|agency|staff lounge|reception|office/.test(value)) candidates.push("agency");
    if (/pro hero.*gym|hero.*gym|gym|training/.test(value)) candidates.push("gym");
    if (/konbini|convenience store/.test(value)) candidates.push("konbini");
    if (/supermarket|grocery|neighborhood market/.test(value)) candidates.push("grocery");
    if (/riverside|park/.test(value)) candidates.push("park");
    if (/café|cafe|coffee/.test(value)) candidates.push("cityCafe");
    if (/bookstore|bookshop|collector/.test(value)) candidates.push("cityDusk");
    if (/station|commute|train|platform/.test(value)) candidates.push("stationEvening");
    if (/shared apartment|new apartment|possible new apartment/.test(value)) candidates.push("sharedApartment");
    if (/apartment|home|room/.test(value)) candidates.push("homeMorning");
    if (/collector|district|city|street|outside|evening/.test(value)) candidates.push("cityDusk");

    return candidates.find(key => backgrounds?.[key]?.src) || null;
  }

  function cgAssetForVisual(visual) {
    if (visual?.cg) return { src: visual.cg, enabled: true };
    const slotId = visual?.cgSlot;
    if (!slotId) return null;
    const slot = pack?.assets?.cgs?.[slotId];
    if (!slot?.enabled || !slot?.src) return null;
    return slot;
  }

  const STORY_BACKGROUND_TIME_ASSETS = {
    homeMorning: {
      dawn: { src: "assets/story/backgrounds/home_morning.png", alt: "Luca's home at dawn" },
      day: { src: "assets/story/backgrounds/home_morning.png", alt: "Luca's home in daylight" },
      sunset: { src: "assets/story/backgrounds/home_morning.png", alt: "Luca's home at sunset" },
      night: { src: "assets/story/backgrounds/home_morning.png", alt: "Luca's home at night" }
    },
    stationEvening: {
      dawn: { src: "assets/story/backgrounds/time/station_dawn.webp", alt: "Train station at dawn" },
      day: { src: "assets/story/backgrounds/station_evening.png", alt: "Train station in daylight" },
      sunset: { src: "assets/story/backgrounds/time/station_sunset.webp", alt: "Train station at sunset" },
      night: { src: "assets/story/backgrounds/time/station_night.webp", alt: "Train station at night" }
    },
    cityDusk: {
      dawn: { src: "assets/story/backgrounds/time/city_dawn.webp", alt: "Collector District at dawn" },
      day: { src: "assets/story/backgrounds/time/city_dawn.webp", alt: "Collector District in daylight" },
      sunset: { src: "assets/story/backgrounds/time/city_sunset.webp", alt: "Collector District at sunset" },
      night: { src: "assets/story/backgrounds/time/city_night.webp", alt: "Collector District at night" }
    },
    cityCafe: {
      dawn: { src: "assets/story/backgrounds/time/koharu_cafe_dawn.webp", alt: "Koharu Café at dawn" },
      day: { src: "assets/story/backgrounds/koharu_cafe.webp", alt: "Koharu Café in daylight" },
      sunset: { src: "assets/story/backgrounds/time/koharu_cafe_sunset.webp", alt: "Koharu Café at sunset" },
      night: { src: "assets/story/backgrounds/time/koharu_cafe_night.webp", alt: "Koharu Café at night" }
    },
    sharedApartment: {
      dawn: { src: "assets/story/backgrounds/time/shared_apartment_dawn.webp", alt: "Shared apartment living room at dawn" },
      day: { src: "assets/story/backgrounds/time/shared_apartment_day.webp", alt: "Shared apartment living room in daylight" },
      sunset: { src: "assets/story/backgrounds/time/shared_apartment_sunset.webp", alt: "Shared apartment living room at sunset" },
      night: { src: "assets/story/backgrounds/time/shared_apartment_night.webp", alt: "Shared apartment living room at night" }
    },
    sharedApartmentKitchen: {
      dawn: { src: "assets/story/backgrounds/time/shared_apartment_kitchen_dawn.webp", alt: "Shared apartment kitchen at dawn" },
      day: { src: "assets/story/backgrounds/time/shared_apartment_kitchen_day.webp", alt: "Shared apartment kitchen in daylight" },
      sunset: { src: "assets/story/backgrounds/time/shared_apartment_kitchen_sunset.webp", alt: "Shared apartment kitchen at sunset" },
      night: { src: "assets/story/backgrounds/time/shared_apartment_kitchen_night.webp", alt: "Shared apartment kitchen at night" }
    },
    agency: {
      dawn: { src: "assets/story/backgrounds/time/dynariot_agency_dawn.webp", alt: "DynaRiot Agency at dawn" },
      sunset: { src: "assets/story/backgrounds/time/dynariot_agency_sunset.webp", alt: "DynaRiot Agency at sunset" },
      night: { src: "assets/story/backgrounds/time/dynariot_agency_night.webp", alt: "DynaRiot Agency at night" }
    },
    gym: {
      dawn: { src: "assets/story/backgrounds/time/gym_dawn.webp", alt: "Training gym at dawn" },
      sunset: { src: "assets/story/backgrounds/time/gym_sunset.webp", alt: "Training gym at sunset" },
      night: { src: "assets/story/backgrounds/time/gym_night.webp", alt: "Training gym at night" }
    },
    park: {
      dawn: { src: "assets/story/backgrounds/time/riverside_park_dawn.webp", alt: "Riverside Park at dawn" },
      sunset: { src: "assets/story/backgrounds/time/riverside_park_sunset.webp", alt: "Riverside Park at sunset" },
      night: { src: "assets/story/backgrounds/time/riverside_park_night.webp", alt: "Riverside Park at night" }
    },
    schoolHallway: {
      dawn: { src: "assets/story/backgrounds/time/school_dawn.webp", alt: "School at dawn" },
      sunset: { src: "assets/story/backgrounds/time/school_sunset.webp", alt: "School at sunset" },
      night: { src: "assets/story/backgrounds/time/school_night.webp", alt: "School at night" }
    },
    konbini: {
      dawn: { src: "assets/story/backgrounds/time/konbini_dawn.webp", alt: "Neighborhood konbini at dawn" },
      sunset: { src: "assets/story/backgrounds/time/konbini_sunset.webp", alt: "Neighborhood konbini at sunset" },
      night: { src: "assets/story/backgrounds/time/konbini_night.webp", alt: "Neighborhood konbini at night" }
    }
  };

  const STORY_BACKGROUND_TIME_FAMILIES = {
    homeMorning: {
      dawn: ["homeDawn", "homeMorning"],
      day: ["homeDay", "homeMorning"],
      sunset: ["homeSunset", "homeEvening", "homeMorning"],
      night: ["homeNight", "homeEvening", "homeMorning"]
    },
    stationEvening: {
      dawn: ["stationDawn", "stationDay", "stationEvening"],
      day: ["stationDay", "stationEvening"],
      sunset: ["stationSunset", "stationEvening"],
      night: ["stationNight", "stationEvening"]
    },
    cityDusk: {
      dawn: ["cityDawn", "cityDay", "cityDusk"],
      day: ["cityDay", "cityDusk"],
      sunset: ["citySunset", "cityDusk"],
      night: ["cityNight", "cityDusk"]
    },
    cityCafe: {
      dawn: ["cityCafeDawn", "cityCafe"],
      day: ["cityCafeDay", "cityCafe"],
      sunset: ["cityCafeSunset", "cityCafe"],
      night: ["cityCafeNight", "cityCafe"]
    },
    sharedApartment: {
      dawn: ["sharedApartmentDawn", "sharedApartment"],
      day: ["sharedApartmentDay", "sharedApartment"],
      sunset: ["sharedApartmentSunset", "sharedApartment"],
      night: ["sharedApartmentNight", "sharedApartment"]
    },
    sharedApartmentKitchen: {
      dawn: ["sharedApartmentKitchenDawn", "sharedApartmentKitchen", "sharedApartment"],
      day: ["sharedApartmentKitchenDay", "sharedApartmentKitchen", "sharedApartment"],
      sunset: ["sharedApartmentKitchenSunset", "sharedApartmentKitchen", "sharedApartment"],
      night: ["sharedApartmentKitchenNight", "sharedApartmentKitchen", "sharedApartment"]
    },
    agency: {
      dawn: ["agency"],
      day: ["agency"],
      sunset: ["agency"],
      night: ["agency"]
    },
    gym: {
      dawn: ["gymDawn", "gymDay", "gym"],
      day: ["gymDay", "gym"],
      sunset: ["gymSunset", "gymEvening", "gym"],
      night: ["gymNight", "gymEvening", "gym"]
    },
    park: {
      dawn: ["park"],
      day: ["park"],
      sunset: ["park"],
      night: ["park"]
    },
    schoolHallway: {
      dawn: ["schoolHallway"],
      day: ["schoolHallway"],
      sunset: ["schoolHallway"],
      night: ["schoolHallway"]
    },
    konbini: {
      dawn: ["konbini"],
      day: ["konbini"],
      sunset: ["konbini"],
      night: ["konbini"]
    }
  };

  function locationKeyFromBackground(backgroundKey) {
    const key = String(backgroundKey || "");
    if (/school/i.test(key)) return "school";
    if (/agency/i.test(key)) return "agency";
    if (/konbini/i.test(key)) return "konbini";
    if (/grocery/i.test(key)) return "grocery";
    if (/park/i.test(key)) return "park";
    if (/cafe/i.test(key)) return "cafe";
    if (/station/i.test(key)) return "station";
    if (/sharedApartment/i.test(key)) return "sharedApartment";
    if (/home/i.test(key)) return "currentHome";
    if (/gym/i.test(key)) return "gym";
    if (/city|district/i.test(key)) return "district";
    return null;
  }

  function authoredStoryDaypart(visual = null, activeRuntime = runtime) {
    const explicit = String(visual?.daypart || "").toLowerCase();
    if (["dawn", "day", "sunset", "night"].includes(explicit)) return explicit;

    const location = String(activeRuntime?.scene?.location || "").toLowerCase();
    if (/late night|midnight|night|after midnight/.test(location)) return "night";
    if (/dawn|sunrise|early morning/.test(location)) return "dawn";
    if (/evening|dusk|sunset|after school|after work/.test(location)) return "sunset";
    if (/morning|midday|lunch|afternoon|daytime|day off/.test(location)) return "day";

    // Semantic defaults are deliberately scene-based, not wall-clock based.
    const requested = visual?.background || contextualBackgroundForRuntime(activeRuntime);
    if (requested === "homeMorning" || requested === "schoolHallway" || requested === "cityCafe") return "day";
    if (requested === "stationEvening" || requested === "cityDusk") return "sunset";
    return null;
  }

  function storyLightingContext(visual = null, activeRuntime = runtime) {
    const requested = visual?.background || contextualBackgroundForRuntime(activeRuntime);
    const locationKey = inferWorldLocation(activeRuntime?.scene) || locationKeyFromBackground(requested);
    const authoredPart = authoredStoryDaypart(visual, activeRuntime);
    if (authoredPart) {
      return { part: authoredPart, locationKey: locationKey || "other", fixed: true, source: "story-authored" };
    }

    // Ambient/social content that genuinely has no authored time may still use
    // the real-world light. Main Story beats should normally never reach here.
    const solar = app.getSolarDaypart?.(new Date()) || null;
    if (solar?.part) {
      return { ...solar, locationKey: locationKey || "other", fixed: false };
    }

    const hour = new Date().getHours() + new Date().getMinutes() / 60;
    let part = "night";
    if (hour >= 5 && hour < 8) part = "dawn";
    else if (hour >= 8 && hour < 17) part = "day";
    else if (hour >= 17 && hour < 20) part = "sunset";
    return { part, locationKey: locationKey || "other", fixed: false, source: "legacy-clock" };
  }

  function timeAwareBackgroundKey(backgroundKey, backgroundAssets, visual = null) {
    if (!backgroundKey) return null;
    const lighting = storyLightingContext(visual, runtime);
    const family = STORY_BACKGROUND_TIME_FAMILIES[backgroundKey];
    if (!family) return backgroundKey;
    const candidates = family[lighting.part] || [backgroundKey];
    return candidates.find(key => backgroundAssets?.[key]?.src) || backgroundKey;
  }

  function realTimeBackgroundAsset(backgroundKey, visual = null) {
    if (!backgroundKey) return null;
    const lighting = storyLightingContext(visual, runtime);
    return STORY_BACKGROUND_TIME_ASSETS[backgroundKey]?.[lighting.part] || null;
  }

  function approvedRoomBackgroundKey(backgroundKey, activeRuntime = runtime, backgroundAssets = null) {
    const key = String(backgroundKey || "");
    if (key !== "sharedApartment") return key;

    const location = String(activeRuntime?.scene?.location || "").toLowerCase();
    const kitchenLike = /kitchen|dining|dinner|breakfast|pantry|leftover|takeout|tea/.test(location);
    if (kitchenLike && backgroundAssets?.sharedApartmentKitchen?.src) return "sharedApartmentKitchen";
    return key;
  }

  function backgroundAssetForVisual(visual, backgroundAssets) {
    const cg = cgAssetForVisual(visual);
    if (cg?.src) return cg;

    const requestedRaw = visual?.background;
    const requested = approvedRoomBackgroundKey(requestedRaw, runtime, backgroundAssets);
    if (requested) {
      const trueVariant = realTimeBackgroundAsset(requested, visual);
      if (trueVariant?.src) return trueVariant;

      // Compatibility for any future pack-provided variants.
      const timed = timeAwareBackgroundKey(requested, backgroundAssets, visual);
      if (timed && backgroundAssets?.[timed]?.src) return backgroundAssets[timed];
      if (backgroundAssets?.[requested]?.src) return backgroundAssets[requested];
    }

    const fallbackRaw = contextualBackgroundForRuntime(runtime);
    const fallback = approvedRoomBackgroundKey(fallbackRaw, runtime, backgroundAssets);
    const trueFallback = realTimeBackgroundAsset(fallback, visual);
    if (trueFallback?.src) return trueFallback;

    const timedFallback = timeAwareBackgroundKey(fallback, backgroundAssets, visual);
    if (timedFallback && backgroundAssets?.[timedFallback]?.src) return backgroundAssets[timedFallback];
    return fallback && backgroundAssets?.[fallback]?.src ? backgroundAssets[fallback] : null;
  }

  function applyVisual(visual, node = null) {
    const characterAssets = pack?.assets?.characters || {};
    const backgroundAssets = pack?.assets?.backgrounds || {};
    const cgAsset = cgAssetForVisual(visual);
    const requestedMode = visual?.mode || "dialogue";
    const mode = cgAsset?.src ? "cg" : (requestedMode === "cg" ? "dialogue" : requestedMode);
    const bg = backgroundAssetForVisual(visual, backgroundAssets);
    const lighting = cgAsset?.src ? { part: "neutral", locationKey: "cg", fixed: true } : storyLightingContext(visual, runtime);
    const characters = Array.isArray(visual?.characters) ? visual.characters : [];
    const portraitSpec = resolvePortraitSpec(visual, characters, characterAssets);

    if (els.visualStage) {
      els.visualStage.dataset.storyLighting = lighting.part;
      els.visualStage.dataset.storyLocation = lighting.locationKey || "other";
    }
    if (els.visualBackdrop) {
      els.visualBackdrop.dataset.storyLighting = lighting.part;
      els.visualBackdrop.dataset.storyLocation = lighting.locationKey || "other";
    }

    renderTextboxPortrait(portraitSpec, characterAssets);

    const stageCharacters = normalizeStageCharacters(characters.filter(item => {
      if (!item?.id) return false;
      if (item.stage === false) return false;
      if (portraitSpec && item.id === portraitSpec.id && mode !== "cg") return Boolean(item.allowSceneDuplicate);
      return true;
    }));
    const activeCharacterIds = resolveActiveCharacterIds(visual, node, stageCharacters, characterAssets);

    const bgSrc = bg?.src ? String(bg.src) : "";
    const previousBg = els.visualBackdrop?.dataset?.assetSrc || "";
    if (els.visualBackdrop) {
      if (bgSrc) {
        if (previousBg !== bgSrc) {
          els.visualBackdrop.style.backgroundImage = `url("${bgSrc.replace(/"/g, "%22")}")`;
          els.visualBackdrop.dataset.assetSrc = bgSrc;
          restartAnimationClass(els.visualBackdrop, "is-backdrop-changing");
        }
      } else if (previousBg) {
        els.visualBackdrop.style.backgroundImage = "none";
        delete els.visualBackdrop.dataset.assetSrc;
      }
    }

    if (mode === "cg") els.visualStage.dataset.mode = "cg";
    else delete els.visualStage.dataset.mode;

    const desired = { left: null, center: null, right: null };
    for (const item of stageCharacters) {
      const asset = resolveCharacterAsset(characterAssets?.[item.id], item);
      if (!asset?.src) continue;
      const side = item.side === "left" ? "left" : item.side === "center" ? "center" : "right";
      desired[side] = {
        item,
        asset,
        label: characterAssets?.[item.id]?.name || item.id || "Character"
      };
    }

    updateSpriteSlot(els.spriteLeft, desired.left, activeCharacterIds);
    updateSpriteSlot(els.spriteCenter, desired.center, activeCharacterIds);
    updateSpriteSlot(els.spriteRight, desired.right, activeCharacterIds);

    const visibleCount = Object.values(desired).filter(Boolean).length;
    els.visualStage.dataset.characterCount = String(visibleCount);
    if (activeCharacterIds.length) els.visualStage.dataset.focusCharacter = activeCharacterIds.join(",");
    else delete els.visualStage.dataset.focusCharacter;

    const shouldShow = Boolean(bgSrc || visibleCount);
    els.visualStage.classList.toggle("hidden", !shouldShow);
    els.visualStage.setAttribute("aria-hidden", shouldShow ? "false" : "true");
  }

  function normalizeStageCharacters(characters) {
    const list = array(characters).filter(Boolean).slice(0, 3).map(item => ({ ...item }));
    if (list.length === 1) {
      const item = list[0];
      const metadata = pack?.assets?.characters?.[item.id] || {};
      const naturalFacing = item.naturalFacing || metadata.naturalFacing || "front";
      // Solo sprites are positioned so their authored pose points into the composition.
      // This avoids mirroring asymmetric scars/piercings simply to make one character
      // face inward. An authored sideLocked flag remains available for exceptional beats.
      if (!item.sideLocked) {
        if (naturalFacing === "right") item.side = "left";
        else if (naturalFacing === "left") item.side = "right";
        else item.side = "center";
      }
      return list;
    }
    if (!list.length) return list;

    // Ensemble staging remains deterministic. Existing right-side mirroring is used
    // only for multi-character framing, while solo asymmetric art keeps its true side.
    const slots = list.length === 2 ? ["left", "right"] : ["left", "center", "right"];
    list.forEach((item, index) => { item.side = item.sideLocked ? (item.side || slots[index]) : slots[index]; });
    return list;
  }

  function updateSpriteSlot(target, desired, activeCharacterIds = []) {
    if (!target) return;
    if (!desired) {
      target.classList.add("hidden");
      target.classList.remove("is-active", "is-muted", "is-entering", "is-expression-changing");
      target.innerHTML = "";
      delete target.dataset.characterId;
      delete target.dataset.expression;
      delete target.dataset.assetSrc;
      return;
    }

    const { item, asset, label } = desired;
    const src = String(asset.src);
    const previousSrc = target.dataset.assetSrc || "";
    const previousCharacter = target.dataset.characterId || "";
    const characterChanged = Boolean(previousCharacter && previousCharacter !== item.id);
    const expressionChanged = Boolean(previousSrc && previousSrc !== src && !characterChanged);
    let img = target.querySelector("img");

    if (!img) {
      img = document.createElement("img");
      img.decoding = "async";
      img.loading = "eager";
      target.replaceChildren(img);
    }

    try { img.fetchPriority = "high"; } catch (_) {}
    if (previousSrc !== src) img.src = src;
    img.alt = label;
    target.dataset.characterId = item.id || "";
    target.dataset.expression = item.expression || "neutral";
    target.dataset.assetSrc = src;
    target.classList.remove("hidden", "is-entering", "is-expression-changing");

    // V0.31.3: a beat can have more than one active participant. When the node
    // contains multiple dialogue speakers they all stay fully lit, while a third
    // present-but-quiet character can still recede. Pure narration/thought has no
    // inferred active set, so the whole present ensemble is treated consistently.
    const activeSet = new Set(array(activeCharacterIds));
    const hasExplicitActivity = activeSet.size > 0;
    const isActive = !hasExplicitActivity || activeSet.has(item.id);
    target.classList.toggle("is-active", isActive);
    target.classList.toggle("is-muted", hasExplicitActivity && !isActive);

    if (!previousSrc || characterChanged) restartAnimationClass(target, "is-entering");
    else if (expressionChanged) restartAnimationClass(target, "is-expression-changing");
  }

  function resolveActiveCharacterIds(visual, node, characters, characterAssets) {
    const currentFocusDeclared = Boolean(node?.visual && Object.prototype.hasOwnProperty.call(node.visual, "focus"));
    const currentFocus = currentFocusDeclared
      ? (Array.isArray(node.visual.focus) ? node.visual.focus : node.visual.focus ? [node.visual.focus] : [])
      : [];
    const active = currentFocus.filter(id => characters.some(item => item?.id === id));

    // Current-beat participation always wins over a carried visual focus from an
    // earlier beat. This is what prevents a second speaker from staying grey just
    // because the previous line happened to focus somebody else.
    for (const block of array(node?.content)) {
      if (block?.kind === "dialogue" && block?.speaker) {
        const id = characterIdForStorySpeaker(block.speaker, characters, characterAssets);
        if (id && !active.includes(id)) active.push(id);
      }
      for (const activeId of array(block?.activeCharacters)) {
        if (characters.some(item => item?.id === activeId) && !active.includes(activeId)) active.push(activeId);
      }

      // Named present characters in narration count as participating in the beat.
      // This is intentionally conservative: only characters already on stage can
      // be activated, so references to absent people do not change staging.
      if (block?.kind !== "dialogue" && block?.text) {
        for (const item of characters || []) {
          const id = String(item?.id || "");
          const fullName = String(characterAssets?.[id]?.name || id);
          const names = [id, fullName, ...fullName.split(/\s+/)].filter(name => String(name).length >= 3);
          const haystack = String(block.text).toLowerCase();
          if (names.some(name => haystack.includes(String(name).toLowerCase())) && !active.includes(id)) active.push(id);
        }
      }
    }
    for (const activeId of array(node?.activeCharacters)) {
      if (characters.some(item => item?.id === activeId) && !active.includes(activeId)) active.push(activeId);
    }

    // If this beat has no explicit or inferable participant, treat the whole
    // present ensemble consistently rather than arbitrarily carrying a dim state.
    return active;
  }

  function characterIdForStorySpeaker(speakerValue, characters, characterAssets) {
    const speaker = normalizeStoryName(speakerValue);
    if (!speaker) return null;
    for (const item of characters || []) {
      const id = String(item?.id || "");
      const fullName = String(characterAssets?.[id]?.name || "");
      const candidates = [id, fullName, ...fullName.split(/\s+/)].map(normalizeStoryName).filter(Boolean);
      if (candidates.some(candidate => speaker === candidate || speaker.includes(candidate) || candidate.includes(speaker))) return id;
    }
    return null;
  }

  function normalizeStoryName(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function resolvePortraitSpec(visual, characters, characterAssets) {
    if (visual?.portrait && visual.portrait.id) {
      return {
        id: visual.portrait.id,
        outfit: visual.portrait.outfit || characterAssets?.[visual.portrait.id]?.defaultOutfit,
        expression: visual.portrait.expression || "neutral"
      };
    }

    const selfCharacter = characters.find(item => item.id === "luca");
    if (selfCharacter) {
      return {
        id: "luca",
        outfit: selfCharacter.outfit || characterAssets?.luca?.defaultOutfit,
        expression: selfCharacter.expression || "neutral"
      };
    }

    return {
      id: "luca",
      outfit: characterAssets?.luca?.defaultOutfit,
      expression: visual?.portraitExpression || "neutral"
    };
  }

  function renderTextboxPortrait(spec, characterAssets) {
    if (!els.textboxPortrait || !els.textboxPortraitImg) return;
    if (!spec?.id) {
      els.textboxPortrait.classList.add("hidden");
      els.textboxPortraitImg.removeAttribute("src");
      els.textboxPortraitImg.alt = "";
      delete els.textboxPortrait.dataset.assetSrc;
      return;
    }

    const asset = resolveCharacterAsset(characterAssets?.[spec.id], spec);
    if (!asset?.src) {
      els.textboxPortrait.classList.add("hidden");
      els.textboxPortraitImg.removeAttribute("src");
      els.textboxPortraitImg.alt = "";
      delete els.textboxPortrait.dataset.assetSrc;
      return;
    }

    const label = characterAssets?.[spec.id]?.name || spec.id;
    const src = String(asset.src);
    const previousSrc = els.textboxPortrait.dataset.assetSrc || "";
    els.textboxPortrait.classList.remove("hidden");
    els.textboxPortrait.dataset.characterId = spec.id;
    els.textboxPortrait.dataset.expression = spec.expression || "neutral";
    els.textboxPortrait.dataset.assetSrc = src;
    if (previousSrc !== src) {
      els.textboxPortraitImg.decoding = "async";
      els.textboxPortraitImg.loading = "eager";
      try { els.textboxPortraitImg.fetchPriority = "high"; } catch (_) {}
      els.textboxPortraitImg.src = src;
      restartAnimationClass(els.textboxPortrait, previousSrc ? "is-expression-changing" : "is-entering");
    }
    els.textboxPortraitImg.alt = label;
  }

  function resolveCharacterAsset(character, item) {
    if (!character) return null;

    // Keep the sealed Story pack's scene, outfit and expression IDs untouched.
    // Visual-only resolvers translate them to approved transparent cutouts.
    const consolidated = window.LifeRPGBakugoVisuals?.forItem?.(character, item);
    if (consolidated?.src) return consolidated;
    const kirishima = window.LifeRPGKirishimaVisuals?.forItem?.(character, item);
    if (kirishima?.src) return kirishima;

    // V0.8 supports explicit outfit + expression while remaining compatible
    // with the older flat expression map.
    const outfitName = item?.outfit || character.defaultOutfit;
    const outfit = outfitName ? character.outfits?.[outfitName] : null;
    if (outfit) {
      return outfit?.[item?.expression] || outfit?.neutral || outfit?.default || null;
    }

    return character?.[item?.expression] || character?.default || null;
  }

  function clearSprites() {
    [els.spriteLeft, els.spriteCenter, els.spriteRight].forEach(el => {
      if (!el) return;
      el.classList.add("hidden");
      el.classList.remove("is-active", "is-muted", "is-entering", "is-expression-changing");
      delete el.dataset.characterId;
      delete el.dataset.expression;
      delete el.dataset.assetSrc;
      el.innerHTML = "";
    });
    if (els.textboxPortrait) {
      els.textboxPortrait.classList.add("hidden");
      els.textboxPortrait.classList.remove("is-entering", "is-expression-changing");
      delete els.textboxPortrait.dataset.characterId;
      delete els.textboxPortrait.dataset.expression;
      delete els.textboxPortrait.dataset.assetSrc;
    }
    if (els.textboxPortraitImg) {
      els.textboxPortraitImg.removeAttribute("src");
      els.textboxPortraitImg.alt = "";
    }
  }

  function resetVisualRenderState() {
    clearSprites();
    if (els.visualBackdrop) {
      els.visualBackdrop.style.backgroundImage = "none";
      els.visualBackdrop.classList.remove("is-backdrop-changing");
      delete els.visualBackdrop.dataset.assetSrc;
    }
    if (els.visualStage) {
      els.visualStage.classList.add("hidden");
      els.visualStage.setAttribute("aria-hidden", "true");
      delete els.visualStage.dataset.mode;
      delete els.visualStage.dataset.characterCount;
      delete els.visualStage.dataset.focusCharacter;
    }
  }

  function restartAnimationClass(element, className) {
    if (!element) return;
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
    element.addEventListener("animationend", () => element.classList.remove(className), { once: true });
  }

  function animateNodeContent() {
    restartAnimationClass(els.beatContent, "is-node-entering");
    if (!els.choices?.classList.contains("hidden")) restartAnimationClass(els.choices, "is-node-entering");
  }

  function cancelRuntimeVisualPrefetch() {
    if (storyPrefetchTimer !== null) {
      window.clearTimeout(storyPrefetchTimer);
      storyPrefetchTimer = null;
    }
  }

  function scheduleRuntimeVisualPrefetch() {
    if (!runtime?.sequence?.length || !pack?.assets) return;
    cancelRuntimeVisualPrefetch();
    // Give the current beat a short head start. This prevents the next sprites
    // from competing with the image the player is actually waiting to see.
    storyPrefetchTimer = window.setTimeout(() => {
      storyPrefetchTimer = null;
      prefetchRuntimeVisuals();
    }, 180);
  }

  function prefetchRuntimeVisuals() {
    if (!runtime?.sequence?.length || !pack?.assets) return;
    const urls = new Set();
    const characterAssets = pack.assets.characters || {};
    const backgroundAssets = pack.assets.backgrounds || {};
    const start = Math.max(0, Number(runtime.step || 0) + 1);
    const end = Math.min(runtime.sequence.length, start + STORY_PREFETCH_LOOKAHEAD);
    const currentlyDisplayed = new Set([
      els.visualBackdrop?.dataset?.assetSrc,
      els.spriteLeft?.dataset?.assetSrc,
      els.spriteCenter?.dataset?.assetSrc,
      els.spriteRight?.dataset?.assetSrc,
      els.textboxPortrait?.dataset?.assetSrc
    ].filter(Boolean).map(String));

    for (let index = start; index < end; index += 1) {
      const visual = resolveVisualStateAtStep(index);
      if (!visual || typeof visual !== "object") continue;
      const cgAsset = cgAssetForVisual(visual);
      if (cgAsset?.src) urls.add(String(cgAsset.src));
      const background = backgroundAssetForVisual(visual, backgroundAssets);
      if (background?.src) urls.add(String(background.src));
      const characters = array(visual.characters);
      for (const item of characters) {
        const asset = resolveCharacterAsset(characterAssets?.[item?.id], item);
        if (asset?.src) urls.add(String(asset.src));
      }
      const portrait = resolvePortraitSpec(visual, characters, characterAssets);
      const portraitAsset = resolveCharacterAsset(characterAssets?.[portrait?.id], portrait);
      if (portraitAsset?.src) urls.add(String(portraitAsset.src));
    }

    for (const src of urls) {
      if (!src || currentlyDisplayed.has(src) || prefetchedStoryAssets.has(src)) continue;
      // Keep the tracking set bounded. It is only a short-term "already warmed"
      // hint, not a second asset cache.
      while (prefetchedStoryAssets.size >= 24) {
        const oldest = prefetchedStoryAssets.values().next().value;
        if (!oldest) break;
        prefetchedStoryAssets.delete(oldest);
      }
      prefetchedStoryAssets.add(src);
      const image = new Image();
      image.decoding = "async";
      try { image.fetchPriority = "low"; } catch (_) {}
      image.src = src;
    }
  }

  function openBacklog() {
    if (!runtime || !els.backlog || !els.backlogList) return;
    renderBacklog();
    els.backlog.classList.remove("hidden");
    document.body.classList.add("story-backlog-open");
    requestAnimationFrame(() => els.backlogClose?.focus({ preventScroll: true }));
  }

  function closeBacklog() {
    if (!els.backlog) return;
    const wasOpen = !els.backlog.classList.contains("hidden");
    els.backlog.classList.add("hidden");
    document.body.classList.remove("story-backlog-open");
    if (wasOpen && runtime) {
      requestAnimationFrame(() => {
        if (runtime && !els.readerPage?.classList.contains("hidden")) els.backlogOpen?.focus({ preventScroll: true });
      });
    }
  }

  function renderBacklog() {
    if (!runtime || !els.backlogList) return;
    els.backlogList.innerHTML = "";
    const maxIndex = runtime.finished
      ? Math.max(0, runtime.sequence.length - 1)
      : Math.min(runtime.step, Math.max(0, runtime.sequence.length - 1));
    const fragment = document.createDocumentFragment();
    let rendered = 0;

    for (let index = 0; index <= maxIndex; index += 1) {
      const node = runtime.sequence[index];
      if (!node) continue;
      const entry = document.createElement("article");
      entry.className = `story-backlog-entry ${node.type === "choice" ? "is-choice" : ""}`;

      if (node.type === "choice") {
        const prompt = document.createElement("p");
        prompt.className = "story-backlog-choice-prompt";
        prompt.textContent = node.prompt || "What do I do?";
        entry.appendChild(prompt);

        const selectedId = selectedChoiceIdForBacklog(node);
        const selected = array(node.options).find(option => option.id === selectedId);
        if (selected) {
          const answer = document.createElement("p");
          answer.className = "story-backlog-choice-answer";
          answer.textContent = selected.text || "";
          entry.appendChild(answer);
        }
      } else {
        for (const block of array(node.content)) {
          if (!block?.text) continue;
          if (block.kind === "dialogue") {
            const line = document.createElement("div");
            line.className = "story-backlog-dialogue";
            const speaker = document.createElement("strong");
            speaker.textContent = block.speaker || "Dialogue";
            const text = document.createElement("span");
            text.textContent = runtime?.kind==="novel" ? novelBlockText(block) : block.text;
            line.append(speaker, text);
            entry.appendChild(line);
          } else {
            const text = document.createElement("p");
            text.className = block.kind === "thought" ? "story-backlog-thought" : "story-backlog-prose";
            text.textContent = runtime?.kind==="novel" ? novelBlockText(block) : block.text;
            entry.appendChild(text);
          }
        }
      }

      if (!entry.childNodes.length) continue;
      fragment.appendChild(entry);
      rendered += 1;
    }

    if (!rendered) {
      const empty = document.createElement("div");
      empty.className = "story-backlog-empty";
      empty.textContent = "Nothing to look back on yet.";
      fragment.appendChild(empty);
    }

    els.backlogList.appendChild(fragment);
    requestAnimationFrame(() => { els.backlogList.scrollTop = els.backlogList.scrollHeight; });
  }

  function selectedChoiceIdForBacklog(node) {
    if (!runtime || !node) return null;
    const state = app.getState();
    const key = choiceKey(runtime.sceneId, node.id);
    const store = readerSelectionStore();
    if (runtime.replay) return runtime.replaySelections[key] || store[key] || null;
    return store[key] || null;
  }

  function choiceKey(sceneId, choiceId) {
    return `${sceneId}:${choiceId}`;
  }

  function array(value) {
    return Array.isArray(value) ? value : [];
  }

  function object(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function escapeHtml(value) {
    return app.escapeHtml ? app.escapeHtml(value) : String(value ?? "");
  }

  function escapeClass(value) {
    return String(value || "").replace(/[^a-z0-9_-]/gi, "");
  }

  // Read-only notice candidate: only genuinely unseen, context-reactive and reachable Talks.
  // Notifications do not create or complete a Talk; normal Story gates still apply.
  function contextualTalkNotice() {
    if (!pack) return null;
    for (const person of knownPeople()) {
      const talk=nextTalkForPerson(person.id);
      if (talk && reactivityScore(talk)>0 && !array(app.getState().story?.social?.seenTalkIds).includes(talk.id)) {
        return {id:talk.id,personId:person.id};
      }
    }
    return null;
  }
  function openContextualTalk(talkId) {
    const talk=talkById(talkId);
    if (!talk || reactivityScore(talk)<=0 || array(app.getState().story?.social?.seenTalkIds).includes(talk.id)) return false;
    const status=personScheduleStatus(talk.personId);
    if (!status.talkReachable || status.working || status.locationKey!==inferWorldLocation(talk)) return false;
    if (status.locationKey==="sharedApartment" && status.roomId && status.roomId!==inferHomeRoom(talk)) return false;
    return openTalk(talk.id);
  }
  window.LifeRPGStoryUI = {
    beginOrContinue: handleStoryAction,
    contextualTalkNotice,
    openContextualTalk,
    openTalk: openNextTalk,
    openPhone,
    getWorldLocationStatus,
    getWorldLocationDetails,
    getPersonScheduleStatus: personScheduleStatus,
    getSharedApartmentHubDetails,
    recordWorldVisit,
    openWorldInteraction,
    visitWorldLocation
  };
})();
