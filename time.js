(() => {
  "use strict";

  const app = window.LifeRPGApp;
  if (!app) return;

  const SCHEMA = 1;
  const MAX_ENTRIES = 4000;
  const MAX_ACTIVE_HOURS = 18;

  const CATEGORIES = {
    school: { label: "School", icon: "🏫", group: "work", realm: "Work", capability: "confidence", rewardMultiplier: 1, subcategories: ["Teaching", "Substitution", "Conference / meeting", "School admin", "Other school"] },
    work_home: { label: "Work at home", icon: "💻", group: "work", realm: "Work", capability: "confidence", rewardMultiplier: 1, subcategories: ["Lesson planning", "Grading / corrections", "Preparation", "Admin", "Other work"] },
    focus: { label: "Focus work", icon: "🎯", group: "work", realm: "Work", capability: "confidence", rewardMultiplier: 1, subcategories: ["Deep work", "Planning", "Writing", "Study", "Other focus"] },
    life_admin: { label: "Life / admin", icon: "🧺", group: "life", realm: "Home", capability: "wellbeing", rewardMultiplier: 0.55, subcategories: ["Household", "Appointments", "Paperwork", "Errands", "Other admin"] },
    hobby: { label: "Hobby", icon: "🎨", group: "personal", realm: "Hobbies", capability: "creativity", rewardMultiplier: 0, subcategories: ["Creative", "Craft", "Music", "Other hobby"] },
    gaming: { label: "Gaming", icon: "🎮", group: "personal", realm: "Hobbies", capability: "wellbeing", rewardMultiplier: 0, subcategories: ["Solo", "Social", "Other gaming"] },
    reading: { label: "Reading", icon: "📚", group: "personal", realm: "Hobbies", capability: "knowledge", rewardMultiplier: 0, subcategories: ["For fun", "Knowledge", "Work", "Other reading"] },
    recovery: { label: "Recovery / rest", icon: "🌿", group: "recovery", realm: "Recovery", capability: "wellbeing", rewardMultiplier: 0, subcategories: ["Break", "Rest", "Walk", "Quiet time", "Other recovery"] },
    other: { label: "Other", icon: "◇", group: "other", realm: null, capability: null, rewardMultiplier: 0, subcategories: ["Other"] }
  };

  const PRESETS = {
    "25/5": { focus: 25, break: 5 },
    "50/10": { focus: 50, break: 10 },
    "90/15": { focus: 90, break: 15 }
  };

  let initialized = false;
  let ticker = null;
  let alarmLocalFiredFor = null;
  let editingId = null;
  let lastBreakOffer = 0;

  const els = {};

  init();

  function init() {
    ensureState();
    cacheEls();
    if (!els.page) return;
    bind();
    populateCategorySelects();
    setDefaultManualTimes();
    initialized = true;
    render();
    ticker = window.setInterval(tick, 1000);
    window.addEventListener("life-rpg:render", render);
  }

  function cacheEls() {
    Object.assign(els, {
      page: byId("view-rhythm"),
      activeCard: byId("rhythmActiveCard"),
      focusPresets: byId("focusPresetButtons"),
      focusMinutes: byId("focusMinutes"),
      breakMinutes: byId("focusBreakMinutes"),
      focusCategory: byId("focusCategory"),
      focusSubcategory: byId("focusSubcategory"),
      focusLabel: byId("focusLabel"),
      focusQuest: byId("focusQuest"),
      startFocus: byId("startFocusButton"),
      clockCategory: byId("clockCategory"),
      clockSubcategory: byId("clockSubcategory"),
      clockLabel: byId("clockLabel"),
      startClock: byId("startClockButton"),
      manualForm: byId("manualTimeForm"),
      manualStart: byId("manualTimeStart"),
      manualEnd: byId("manualTimeEnd"),
      manualCategory: byId("manualTimeCategory"),
      manualSubcategory: byId("manualTimeSubcategory"),
      manualLabel: byId("manualTimeLabel"),
      manualSave: byId("manualTimeSave"),
      manualCancel: byId("manualTimeCancel"),
      weekSummary: byId("rhythmWeekSummary"),
      weekBars: byId("rhythmWeekBars"),
      monthSummary: byId("rhythmMonthSummary"),
      insights: byId("rhythmInsights"),
      recent: byId("rhythmRecentEntries"),
      tone: byId("rhythmToneToggle"),
      notifications: byId("rhythmNotificationToggle")
    });
  }

  function bind() {
    els.focusPresets?.addEventListener("click", event => {
      const button = event.target.closest("[data-focus-preset]");
      if (!button) return;
      const key = button.dataset.focusPreset;
      const preset = PRESETS[key];
      if (!preset) return;
      state().settings.focusPreset = key;
      els.focusMinutes.value = preset.focus;
      els.breakMinutes.value = preset.break;
      app.saveState({ source: "focus-preset" });
      renderPresetButtons();
    });

    els.focusCategory?.addEventListener("change", () => populateSubcategory(els.focusCategory, els.focusSubcategory));
    els.clockCategory?.addEventListener("change", () => populateSubcategory(els.clockCategory, els.clockSubcategory));
    els.manualCategory?.addEventListener("change", () => populateSubcategory(els.manualCategory, els.manualSubcategory));

    els.startFocus?.addEventListener("click", () => {
      const priorTimer=state().active?.id||null;
      const minutes = clamp(Math.round(Number(els.focusMinutes?.value || 50)), 5, 240);
      const breakMinutes = clamp(Math.round(Number(els.breakMinutes?.value || 10)), 0, 60);
      startActive({
        mode: "focus",
        categoryId: els.focusCategory?.value || "focus",
        subcategory: els.focusSubcategory?.value || "Deep work",
        label: clean(els.focusLabel?.value) || "Focus session",
        linkedQuestId: els.focusQuest?.value || null,
        targetMinutes: minutes,
        breakMinutes
      });
      const active=state().active;
      if(active?.id!==priorTimer && ["focus","school","work_home","life_admin"].includes(active?.categoryId)){
        app.showView?.("tasks");
        window.LifeRPGTaskSessionReview?.openPick?.();
      }
    });

    els.startClock?.addEventListener("click", () => {
      startActive({
        mode: "clock",
        categoryId: els.clockCategory?.value || "school",
        subcategory: els.clockSubcategory?.value || "Teaching",
        label: clean(els.clockLabel?.value) || CATEGORIES[els.clockCategory?.value || "school"].label,
        targetMinutes: null,
        breakMinutes: 0,
        linkedQuestId: null
      });
    });

    els.activeCard?.addEventListener("click", event => {
      const stop = event.target.closest("[data-time-stop]");
      if (stop) return window.LifeRPGTaskSessionReview?.requestFinish?.() || finishActive();
      const cancel = event.target.closest("[data-time-cancel]");
      if (cancel) return cancelActive();
      const pause = event.target.closest("[data-time-pause]");
      if (pause) return pauseActive();
      const resume = event.target.closest("[data-time-resume]");
      if (resume) return resumeActive();
      const breakButton = event.target.closest("[data-time-break]");
      if (breakButton) return startBreak(Number(breakButton.dataset.timeBreak || lastBreakOffer || 10));
    });

    els.manualForm?.addEventListener("submit", event => {
      event.preventDefault();
      saveManualEntry();
    });
    els.manualCancel?.addEventListener("click", () => {
      editingId = null;
      els.manualForm?.reset();
      populateCategorySelects();
      setDefaultManualTimes();
      renderManualMode();
    });

    els.recent?.addEventListener("click", event => {
      const edit = event.target.closest("[data-time-edit]");
      if (edit) return editEntry(edit.dataset.timeEdit);
      const remove = event.target.closest("[data-time-delete]");
      if (remove) return deleteEntry(remove.dataset.timeDelete);
    });

    els.tone?.addEventListener("change", () => {
      state().settings.tone = Boolean(els.tone.checked);
      app.saveState({ source: "time-tone-setting" });
      if (els.tone.checked) playTone(false);
    });

    els.notifications?.addEventListener("change", async () => {
      if (els.notifications.checked && "Notification" in window && Notification.permission !== "granted") {
        try {
          const permission = await Notification.requestPermission();
          if (permission !== "granted") els.notifications.checked = false;
        } catch {
          els.notifications.checked = false;
        }
      }
      state().settings.notifications = Boolean(els.notifications.checked && (!('Notification' in window) || Notification.permission === "granted"));
      app.saveState({ source: "time-notification-setting" });
    });
  }

  function ensureState() {
    const root = app.getState();
    if (!root.timeTracking || typeof root.timeTracking !== "object" || Array.isArray(root.timeTracking)) {
      root.timeTracking = defaultState();
    }
    const tracker = root.timeTracking;
    tracker.schemaVersion = SCHEMA;
    if (!Array.isArray(tracker.entries)) tracker.entries = [];
    if (!tracker.settings || typeof tracker.settings !== "object") tracker.settings = defaultState().settings;
    tracker.settings = { ...defaultState().settings, ...tracker.settings };
    if (tracker.active && typeof tracker.active !== "object") tracker.active = null;
    if (tracker.entries.length > MAX_ENTRIES) { app.archiveSkillRows?.("time",tracker.entries.slice(0,-MAX_ENTRIES)); tracker.entries = tracker.entries.slice(-MAX_ENTRIES); }
    return tracker;
  }

  function defaultState() {
    return { schemaVersion: SCHEMA, entries: [], active: null, settings: { tone: true, notifications: false, focusPreset: "50/10" } };
  }

  function state() {
    return ensureState();
  }

  function startActive(spec) {
    const tracker = state();
    if (tracker.active) {
      app.showToast?.("A timer is already running. Stop or cancel it first.");
      return;
    }
    const category = CATEGORIES[spec.categoryId] || CATEGORIES.other;
    const now = Date.now();
    tracker.active = {
      id: `time-active-${now}`,
      mode: spec.mode || "clock",
      categoryId: spec.categoryId || "other",
      subcategory: clean(spec.subcategory) || category.subcategories[0],
      label: clean(spec.label) || category.label,
      linkedQuestId: spec.linkedQuestId || null,
      linkedAdventureId: spec.linkedAdventureId || null,
      linkedRoadmapStepId: spec.linkedRoadmapStepId || null,
      startedAt: new Date(now).toISOString(),
      segmentStartedAt: new Date(now).toISOString(),
      workIntervals: [],
      pausedAt: null,
      targetMinutes: spec.targetMinutes == null ? null : Math.max(1, Number(spec.targetMinutes)),
      breakMinutes: Math.max(0, Number(spec.breakMinutes || 0)),
      alarmFired: false
    };
    alarmLocalFiredFor = null;
    lastBreakOffer = 0;
    app.saveState({ source: `time-${spec.mode || "clock"}-start` });
    render();
    dispatchChange();
  }

  function startBreak(minutes) {
    if (state().active) return;
    const duration = clamp(Math.round(Number(minutes || 10)), 1, 60);
    startActive({ mode: "break", categoryId: "recovery", subcategory: "Break", label: "Pomodoro break", targetMinutes: duration, breakMinutes: 0 });
    lastBreakOffer = 0;
  }

  // Old running timers are migrated lazily: an absent segmentStartedAt means
  // they have been running since their original startedAt. Never reset a clock.
  function liveIntervals(active, now = Date.now()) {
    if (!active) return [];
    const closed = Array.isArray(active.workIntervals) ? active.workIntervals.map(row => ({ startAt: row.startAt, endAt: row.endAt })) : [];
    if (!active.pausedAt) {
      const start = Date.parse(active.segmentStartedAt || active.startedAt || "");
      if (Number.isFinite(start) && now > start) closed.push({ startAt: new Date(start).toISOString(), endAt: new Date(now).toISOString() });
    }
    return closed.filter(row => Number.isFinite(Date.parse(row.startAt)) && Number.isFinite(Date.parse(row.endAt)) && Date.parse(row.endAt) > Date.parse(row.startAt));
  }

  function intervalSeconds(intervals) {
    return intervals.reduce((total, row) => total + Math.max(0, Date.parse(row.endAt) - Date.parse(row.startAt)), 0) / 1000;
  }

  function elapsedSeconds(active, now = Date.now()) {
    if (!active) return 0;
    return Math.max(0, Math.floor(intervalSeconds(liveIntervals(active, now))));
  }

  function pauseActive() {
    const active = state().active;
    if (!active || active.pausedAt) return false;
    const now = Date.now();
    active.workIntervals = liveIntervals(active, now);
    active.pausedAt = new Date(now).toISOString();
    active.segmentStartedAt = null;
    app.saveState({source:"time-pause",suppressUiRefresh:true});
    renderActive();
    dispatchChange();
    return true;
  }

  function resumeActive() {
    const active = state().active;
    if (!active || !active.pausedAt) return false;
    active.pausedAt = null;
    active.segmentStartedAt = new Date().toISOString();
    app.saveState({source:"time-resume",suppressUiRefresh:true});
    renderActive();
    dispatchChange();
    return true;
  }

  function trimIntervals(intervals, cutoff) {
    return intervals.map(row => {
      const a=Date.parse(row.startAt), b=Math.min(Date.parse(row.endAt), cutoff);
      return b>a ? {startAt:new Date(a).toISOString(),endAt:new Date(b).toISOString()} : null;
    }).filter(Boolean);
  }

  function sessionPreview(options={}) {
    const active=state().active;
    if (!active) return null;
    const now = active.pausedAt ? Date.parse(active.pausedAt) : Date.now();
    const endBackSeconds=Math.max(0,Math.floor(Number(options.endBackMinutes||0)*60));
    const deductionSeconds=Math.max(0,Math.floor(Number(options.deductionMinutes||0)*60));
    const intervals=trimIntervals(liveIntervals(active, now), now-endBackSeconds*1000);
    const rawSeconds=Math.floor(intervalSeconds(intervals));
    return { active:{...active}, intervals, rawSeconds, deductionSeconds,
      durationSeconds:Math.max(0,rawSeconds-deductionSeconds),
      endAt:intervals.at(-1)?.endAt||null,
      firstAt:intervals[0]?.startAt||null };
  }

  function finishActive(options = {}) {
    const tracker = state();
    const active = tracker.active;
    if (!active) return {ok:false,reason:"No timer running."};
    if (options.endBackMinutes!=null && (!Number.isFinite(Number(options.endBackMinutes)) || Number(options.endBackMinutes)<0)) return {ok:false,reason:"Invalid stop adjustment."};
    if (options.deductionMinutes!=null && (!Number.isFinite(Number(options.deductionMinutes)) || Number(options.deductionMinutes)<0)) return {ok:false,reason:"Invalid break deduction."};
    const preview = sessionPreview(options);
    const elapsedSeconds=preview.durationSeconds;
    const elapsed=elapsedSeconds/60;
    if (!preview.firstAt || !preview.endAt || elapsedSeconds < 1) {
      app.showToast?.("There is no working time left to record. Continue or cancel this session.");
      return {ok:false,reason:"No working time left."};
    }
    if (elapsed > MAX_ACTIVE_HOURS*60) {
      app.showToast?.("That session exceeds 18 hours of work. Please review the recorded time.");
      return {ok:false,reason:"Session exceeds 18 hours."};
    }
    // Check actual working pieces, not the paused span in between them.
    for (const piece of preview.intervals) {
      const collision=findOverlap(new Date(piece.startAt),new Date(piece.endAt));
      if (collision) {
        app.showToast?.(`This timer overlaps an existing log (${collision.label}). Please review that entry; the timer is still saved.`);
        return {ok:false,reason:"Overlapping log",overlap:collision};
      }
    }
    const targetMinutes = Math.max(0, Number(active.targetMinutes || 0));
    const minimumReached = targetMinutes <= 0 || elapsedSeconds >= targetMinutes*60;
    const entry=makeEntry({
      startAt:preview.firstAt,endAt:preview.endAt,minutes:elapsed,
      precise:true,workIntervals:preview.intervals,
      durationSeconds:elapsedSeconds,manualDeductionSeconds:preview.deductionSeconds,
      correctionNote:preview.deductionSeconds ? "Unlocated forgotten break deducted by user" : "",
      categoryId:active.categoryId,subcategory:active.subcategory,label:active.label,
      mode:active.mode,linkedQuestId:active.linkedQuestId,linkedAdventureId:active.linkedAdventureId,
      linkedRoadmapStepId:active.linkedRoadmapStepId,targetMinutes:active.targetMinutes
    });
    tracker.active=null;
    addEntry(entry,{reward:true});
    if (active.mode === "focus" && Number(active.breakMinutes || 0)>0 && elapsed>=Math.max(1,Number(active.targetMinutes || 0)-1))lastBreakOffer=Number(active.breakMinutes||0);
    if (active.mode === "focus" && active.linkedQuestId) maybeLogLinkedQuest(active.linkedQuestId, elapsed);
    if (active.mode === "action" && active.linkedQuestId && minimumReached) maybeLogLinkedQuest(active.linkedQuestId,elapsed);
    if (active.mode === "action" && active.linkedAdventureId && minimumReached) maybeLogLinkedAdventure(active.linkedAdventureId,active.linkedRoadmapStepId,elapsed);
    app.saveState({source:`time-${active.mode}-finish`});
    app.renderAll?.();render();dispatchChange();
    if (active.mode === "action") app.showToast?.(minimumReached?`${formatClock(elapsedSeconds)} logged. Linked action completed.`:`${formatClock(elapsedSeconds)} logged. The linked action stays open.`);
    return {ok:true,entry:{...entry}};
  }

  function cancelActive() {
    if (!state().active) return;
    if (!window.confirm("Cancel this running timer without logging the time?")) return;
    state().active = null;
    alarmLocalFiredFor = null;
    app.saveState({ source: "time-active-cancel" });
    render();
    dispatchChange();
  }

  function makeEntry(data) {
    return {
      id: data.id || `time-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      startAt: data.startAt,
      endAt: data.endAt,
      minutes: data.precise ? Math.max(1/60, Number(data.minutes||0)) : Math.max(1, Math.round(Number(data.minutes || 0))),
      categoryId: CATEGORIES[data.categoryId] ? data.categoryId : "other",
      subcategory: clean(data.subcategory),
      label: clean(data.label) || CATEGORIES[data.categoryId]?.label || "Time log",
      mode: data.mode || "manual",
      linkedQuestId: data.linkedQuestId || null,
      linkedAdventureId: data.linkedAdventureId || null,
      linkedRoadmapStepId: data.linkedRoadmapStepId || null,
      durationSeconds: Math.max(1, Math.round(Number(data.durationSeconds || (Number(data.minutes || 0) * 60) || 60))),
      ...(data.precise ? { precise: true, workIntervals: data.workIntervals.map(row=>({...row})), manualDeductionSeconds:Math.max(0,Number(data.manualDeductionSeconds||0)), correctionNote:clean(data.correctionNote) } : {}),
      targetMinutes: data.targetMinutes == null ? null : Number(data.targetMinutes),
      ...(Array.isArray(data.taskLinks)?{taskLinks:data.taskLinks.map(x=>({...x}))}:{}),
      rewardEventId: data.rewardEventId || null,
      reward: data.reward && typeof data.reward === "object" ? { ...data.reward } : null,
      rewardProcessed: Boolean(data.rewardProcessed || data.rewardEventId),
      createdAt: data.createdAt || new Date().toISOString()
    };
  }

  function addEntry(entry, { reward = true } = {}) {
    const tracker = state();
    if (reward) awardEntry(entry);
    tracker.entries.push(entry);
    tracker.entries.sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0));
    if (tracker.entries.length > MAX_ENTRIES) { app.archiveSkillRows?.("time",tracker.entries.slice(0,-MAX_ENTRIES)); tracker.entries = tracker.entries.slice(-MAX_ENTRIES); }
    return entry;
  }

  function awardEntry(entry) {
    const category = CATEGORIES[entry.categoryId] || CATEGORIES.other;
    const multiplier = Number(category.rewardMultiplier || 0);
    entry.rewardProcessed = true;
    const fallback=multiplier<=0 && ["hobby","recovery"].includes(entry.categoryId) &&
      !entry.linkedQuestId&&!entry.linkedAdventureId&&["manual","clock"].includes(entry.mode) &&
      !/recovery studio|coloring|drawing studio|comfort episode|watch.*episode/i.test(entry.label||"");
    if ((!fallback && multiplier<=0) || entry.mode==="break") return null;
    const date = dateKey(new Date(entry.endAt || entry.startAt || Date.now()));
    const before = rewardableEffectiveMinutes(date, entry.id, category.realm);
    const effective = Math.max(0, Number(entry.minutes || 0) * multiplier);
    const rewardSpec = marginalWorkReward(before, effective);
    const focusBonus = entry.mode === "focus" && Number(entry.targetMinutes || 0) > 0 && Number(entry.minutes || 0) >= Math.max(1, Number(entry.targetMinutes || 0) - 1) ? 10 : 0;
    const coins = Math.max(0, Number(rewardSpec.coins || 0) + focusBonus);
    if (!fallback && rewardSpec.xp <= 0 && rewardSpec.storyEnergyBase <= 0 && coins <= 0) return null;
    const reward = app.awardActivity({
      source: "time",
      economyLegacy:entry.economyLegacy===true,
      dedupeFamily: app.dedupeFamilyForQuest?.(app.getQuestById?.(entry.linkedQuestId)) === "watching" || /watch.*episode|comfort episode/i.test(entry.label || "") ? "watching" : null,
      sourceId: entry.id,
      at: entry.endAt || entry.startAt,
      label: `${category.label}${entry.subcategory ? ` · ${entry.subcategory}` : ""}`,
      realm: category.realm,
      capability: category.capability,
      xp: rewardSpec.xp,
      realmXP: rewardSpec.xp,
      statXP: Math.max(0, Math.round(rewardSpec.xp * 0.65)),
      coins,
      storyEnergyBase: rewardSpec.storyEnergyBase,
      metadata: { minutes: entry.minutes, categoryId: entry.categoryId, mode: entry.mode, focusCompletionBonus: focusBonus, economyFallback:fallback }
    });
    entry.rewardEventId = reward.eventId || null;
    entry.reward = { watchingDeduped: Boolean(reward.deduped && (/watch.*episode|comfort episode/i.test(entry.label || "") || app.dedupeFamilyForQuest?.(app.getQuestById?.(entry.linkedQuestId)) === "watching")), xp: reward.xp, storyEnergy: reward.storyEnergy, rawStoryEnergy: reward.rawStoryEnergy, statXP: reward.statXP, coins: reward.coins };
    return reward;
  }

  function marginalWorkReward(beforeEffective, addedEffective) {
    const before = Math.max(0,Number(beforeEffective||0));
    const after = before + Math.max(0,Number(addedEffective||0));
    const story = Math.max(0,(Math.round(cumulativeStory(after)*100)-Math.round(cumulativeStory(before)*100))/100);
    const xp = Math.max(0, Math.round(cumulativeXp(after))-Math.round(cumulativeXp(before)));
    const coins = Math.max(0, Math.round(cumulativeCoins(after))-Math.round(cumulativeCoins(before)));
    return { xp, coins, storyEnergyBase: Math.round(story * 100) / 100 };
  }

  function cumulativeCoins(minutes) {
    const m = Math.max(0,Number(minutes)||0);
    const first = Math.min(m, 360) * (10 / 60);
    const middle = Math.max(0, Math.min(m, 600) - 360) * (7 / 60);
    const late = Math.max(0, m - 600) * (4 / 60);
    return first + middle + late;
  }

  function cumulativeStory(minutes) {
    const m = Math.max(0,Number(minutes)||0);
    const first = Math.min(m, 360) * (0.2 / 60);
    const middle = Math.max(0, Math.min(m, 600) - 360) * (0.12 / 60);
    const late = Math.max(0, m - 600) * (0.06 / 60);
    return first + middle + late;
  }

  function cumulativeXp(minutes) {
    const m = Math.max(0,Number(minutes)||0);
    const first = Math.min(m, 600) * (6 / 60);
    const late = Math.max(0, m - 600) * (3 / 60);
    return first + late;
  }

  function rewardableEffectiveMinutes(date, excludeId = null, realm = null) {
    return state().entries.reduce((sum, entry) => {
      if (!entry || entry.id === excludeId || !entry.rewardProcessed) return sum;
      if (dateKey(new Date(entry.endAt || entry.startAt || 0)) !== date) return sum;
      const category = CATEGORIES[entry.categoryId] || CATEGORIES.other;
      return sum + (realm && category.realm!==realm ? 0 : Math.max(0, Number(entry.minutes || 0) * Number(category.rewardMultiplier || 0)));
    }, 0);
  }

  function maybeLogLinkedQuest(questId, minutes) {
    const quest = app.getQuestById?.(questId);
    if (!quest) return;
    const unit = `${quest.unitLabel || ""}`.toLowerCase();
    if (!/(min|minute|minutes)/.test(unit)) return;
    app.logQuestProgress?.(questId, Math.max(1, Math.round(minutes)));
  }

  function maybeLogLinkedAdventure(adventureId, roadmapStepId, minutes) {
    const api = window.LifeRPGAdventures;
    if (!api?.completeTimedSession) return false;
    return Boolean(api.completeTimedSession(adventureId, roadmapStepId || null, Math.max(1, Math.round(minutes))));
  }

  function timerContextForQuest(quest) {
    const realm = String(quest?.realm || "");
    const name = String(quest?.name || "").toLowerCase();
    if (realm === "Home") return { categoryId: "life_admin", subcategory: "Household" };
    if (realm === "Recovery") return { categoryId: "recovery", subcategory: /stretch|yoga|mobility/.test(name) ? "Other recovery" : "Quiet time" };
    if (realm === "Health" && /walk/.test(name)) return { categoryId: "recovery", subcategory: "Walk" };
    if (realm === "Health") return { categoryId: "recovery", subcategory: "Other recovery" };
    if (realm === "Work") return { categoryId: "work_home", subcategory: "Preparation" };
    if (realm === "Japanese" || realm === "Knowledge") return { categoryId: "focus", subcategory: "Study" };
    if (realm === "Hobbies") {
      const lane = String(quest?.hobbyLane || "");
      if (lane === "Craft") return { categoryId: "hobby", subcategory: "Craft" };
      if (lane === "Music") return { categoryId: "hobby", subcategory: "Music" };
      return { categoryId: "hobby", subcategory: "Other hobby" };
    }
    return { categoryId: "other", subcategory: "Other" };
  }

  function timerContextForAdventure(item) {
    const realm = String(item?.realm || "");
    const kind = String(item?.kind || "");
    if (realm === "Home") return { categoryId: "life_admin", subcategory: "Household" };
    if (realm === "Work") return { categoryId: "work_home", subcategory: "Preparation" };
    if (realm === "Recovery" || realm === "Health") return { categoryId: "recovery", subcategory: "Other recovery" };
    if (realm === "Knowledge" || realm === "Japanese") return { categoryId: "focus", subcategory: "Study" };
    if (realm === "Hobbies") return { categoryId: "hobby", subcategory: /music/i.test(kind) ? "Music" : /craft|skill|creative/i.test(kind) ? "Craft" : "Other hobby" };
    return { categoryId: "other", subcategory: "Other" };
  }

  function startQuestTimer(options = {}) {
    const quest = app.getQuestById?.(options.questId);
    if (!quest) return false;
    const minutes = Math.max(1, Number(options.minutes || quest.units || quest.planningMinutes || 15));
    const context = timerContextForQuest(quest);
    if (quest.systemRole === "focus-work") {
      startActive({ mode: "focus", categoryId: context.categoryId === "work_home" ? "work_home" : "focus", subcategory: context.subcategory, label: quest.name, targetMinutes: minutes, breakMinutes: minutes >= 45 ? 10 : 5, linkedQuestId: quest.id });
    } else {
      startActive({ mode: "action", categoryId: context.categoryId, subcategory: context.subcategory, label: quest.name, targetMinutes: minutes, breakMinutes: 0, linkedQuestId: quest.id });
    }
    return true;
  }

  function startAdventureTimer(options = {}) {
    const item = window.LifeRPGAdventures?.getItem?.(options.adventureId);
    if (!item) return false;
    const step = window.LifeRPGAdventures?.getCurrentStep?.(item.id);
    const actionId = step?.id || item.nextActionId || null;
    if (item.status !== "active" || !item.nextAction || (options.roadmapStepId && actionId !== options.roadmapStepId)) return false;
    const minutes = Math.max(1, Number(options.minutes || step?.minutes || item.sessionMinutes || 30));
    const context = timerContextForAdventure(item);
    startActive({ mode: "action", categoryId: context.categoryId, subcategory: context.subcategory, label: options.label || step?.label || item.nextAction || item.name, targetMinutes: minutes, breakMinutes: 0, linkedAdventureId: item.id, linkedRoadmapStepId: actionId });
    return true;
  }

  function saveManualEntry() {
    const start = new Date(els.manualStart?.value || "");
    const end = new Date(els.manualEnd?.value || "");
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      app.showToast?.("Choose a valid start and end time.");
      return;
    }
    const minutes = Math.round((end - start) / 60000);
    if (minutes < 1 || minutes > MAX_ACTIVE_HOURS * 60) {
      app.showToast?.("A single log must be between 1 minute and 18 hours.");
      return;
    }
    const existingId = editingId;
    const overlap = findOverlap(start, end, existingId);
    if (overlap) {
      app.showToast?.(`That overlaps ${overlap.label || "another time log"}. Adjust the times first.`);
      return;
    }

    let oldDate = null, priorWeekRef = null, priorTaskLinks = null, legacyRate=false;
    if (existingId) {
      const old = state().entries.find(item => item.id === existingId);
      const prior=app.getState().rewardLedger?.events?.find(e=>e.id===old?.rewardEventId);
      if(old?.rewardEventId&&!prior){app.showToast?.("This older reward receipt is archived. Edit is paused to avoid paying it twice.");return;}
      legacyRate=Boolean(prior&&!prior.metadata?.economyVersion);
      oldDate = old ? dateKey(new Date(old.endAt || old.startAt || 0)) : null;
      priorWeekRef = old?.weekPlannerRef || null;
      priorTaskLinks = Array.isArray(old?.taskLinks)?old.taskLinks.map(x=>({...x})):null;
      removeEntry(existingId, { silent: true, recalculate: false });
    }
    const entry = makeEntry({
      id: existingId || undefined,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      minutes,
      durationSeconds: Math.max(60, Math.round((end - start) / 1000)),
      categoryId: els.manualCategory?.value || "other",
      subcategory: els.manualSubcategory?.value || "",
      label: els.manualLabel?.value || "",
      mode: "manual"
    });
    // Preserve the planned occurrence association after a user corrects its time.
    // The correction becomes an explicit/manual entry and is not retracted as an automatic log.
    if(legacyRate) entry.economyLegacy=true;
    if (priorWeekRef) { entry.weekPlannerRef = priorWeekRef; entry.weekPlannerAuto = false; }
    if (priorTaskLinks) entry.taskLinks = priorTaskLinks;
    state().entries.push(entry);
    state().entries.sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0));
    const newDate = dateKey(end);
    if (oldDate && oldDate !== newDate) recalculateRewardsForDate(oldDate);
    recalculateRewardsForDate(newDate);
    editingId = null;
    els.manualForm?.reset();
    populateCategorySelects();
    setDefaultManualTimes();
    app.saveState({ source: "time-manual-log" });
    app.renderAll?.();
    render();
    dispatchChange();
    app.showToast?.(`${formatDuration(minutes)} logged${entry.reward ? ` · +${entry.reward.storyEnergy || 0} 🔥 · +${entry.reward.xp || 0} XP · +${entry.reward.coins || 0} 🪙` : ""}.`);
  }

  // Calendar/weekly planner uses the same canonical time ledger and reward
  // recalculation as a manual Time entry. Never reward a future appointment.
  function logInterval(options = {}) {
    const start = new Date(options.startAt || "");
    const end = new Date(options.endAt || "");
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start)
      return { ok: false, reason: "Please choose a valid start and end." };
    if (end.getTime() > Date.now() + 60000)
      return { ok: false, reason: "Future plans cannot be marked as completed work." };
    const minutes = Math.round((end - start) / 60000);
    if (minutes < 1 || minutes > MAX_ACTIVE_HOURS * 60)
      return { ok: false, reason: "A block must last between 1 minute and 18 hours." };
    const sourceRef = clean(options.sourceRef);
    if (sourceRef) {
      const prior = state().entries.find(entry => entry.weekPlannerRef === sourceRef);
      if (prior) return { ok: true, alreadyLogged: true, entry: { ...prior } };
    }
    const overlap = findOverlap(start, end);
    if (overlap) return { ok: false, reason: `This overlaps an existing log: ${overlap.label}.`, overlap: { ...overlap } };
    const entry = makeEntry({
      startAt: start.toISOString(), endAt: end.toISOString(), minutes,
      categoryId: options.categoryId || "school", subcategory: options.subcategory || "Teaching",
      label: options.label || "Work block", mode: "manual"
    });
    if (sourceRef) entry.weekPlannerRef = sourceRef;
    state().entries.push(entry);
    state().entries.sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0));
    if (state().entries.length > MAX_ENTRIES) { app.archiveSkillRows?.("time",state().entries.slice(0,-MAX_ENTRIES)); state().entries = state().entries.slice(-MAX_ENTRIES); }
    // Award the new confirmed interval against the already-paid day total.
    // Do not revoke/reissue existing events or repeat their talent/gift hooks.
    awardEntry(entry);
    app.saveState({ source: "week-work-log" });
    app.renderAll?.();
    render();
    dispatchChange();
    return { ok: true, entry: { ...entry } };
  }

  // DZ34: Sparse real interaction intervals from the same-origin Coloring Studio.
  // This is a *time log*, not a second coloring reward. Activity is measured in
  // the editor, short idle periods are excluded, and all spans are preserved.
  function logActiveIntervals(options = {}) {
    const ref = clean(options.sourceRef).slice(0, 135);
    if (!/^coloring:[a-zA-Z0-9_-]{8,100}$/.test(ref)) return {ok:false,reason:"Invalid coloring session reference."};
    const prior=state().entries.find(item=>item.weekPlannerRef===ref);
    if (prior) return {ok:true,alreadyLogged:true,entry:{...prior}};
    const raw=options.intervals;
    if (!Array.isArray(raw) || !raw.length || raw.length>120) return {ok:false,reason:"Invalid coloring activity intervals."};
    const now=Date.now(), spans=[];
    for(const row of raw){
      const a=Number(row?.[0]),b=Number(row?.[1]);
      if(!Number.isFinite(a)||!Number.isFinite(b)||a<946684800000||b>now+1500||b<=a||b-a>7200000)
        return {ok:false,reason:"Invalid coloring activity time."};
      if(spans.length&&a<spans[spans.length-1].end) return {ok:false,reason:"Overlapping coloring segments."};
      spans.push({start:a,end:b});
    }
    const seconds=spans.reduce((n,row)=>n+(row.end-row.start)/1000,0);
    if(seconds<10 || seconds>MAX_ACTIVE_HOURS*3600)return {ok:false,reason:"Not enough active painting time."};
    const active=state().active;
    if(active){
      const activeAt=Date.parse(active.startedAt||"");
      if(Number.isFinite(activeAt)&&spans.some(s=>s.end>activeAt)) return {ok:false,reason:"An active timer is already running. Finish it before coloring."};
    }
    for(const part of spans){
      const overlap=findOverlap(new Date(part.start),new Date(part.end));
      if(overlap) return {ok:false,reason:`Coloring time overlaps another log: ${overlap.label}.`};
    }
    const workIntervals=spans.map(s=>({startAt:new Date(s.start).toISOString(),endAt:new Date(s.end).toISOString()}));
    const entry=makeEntry({
      startAt:workIntervals[0].startAt,endAt:workIntervals.at(-1).endAt,
      minutes:seconds/60,durationSeconds:Math.round(seconds),precise:true,workIntervals,
      manualDeductionSeconds:0,categoryId:"recovery",subcategory:"Other recovery",
      label:"Intentional unwind · coloring",mode:"manual"
    });
    entry.weekPlannerRef=ref;
    addEntry(entry,{reward:true}); // Recovery's multiplier is zero; canonical Skill XP derives once from this entry.
    app.saveState({source:"coloring-recovery-time"});
    app.renderAll?.();render();dispatchChange();
    return {ok:true,entry:{...entry}};
  }

  // Week V2 batch API: canonical time ledger + one reward recalculation/save per day.
  // Never grants rewards for plans or for a duplicate / overlapping time block.
  function logWeekBatch(specs = []) {
    const tracker = state(), results = [], added = [];
    if (!Array.isArray(specs)) return { added: 0, results };
    for (const spec of specs) {
      const start = new Date(spec.startAt || ""), end = new Date(spec.endAt || "");
      const ref = clean(spec.sourceRef);
      if (!ref.startsWith("slot:") || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || +end > Date.now() + 60000) { results.push({ ref, status: "invalid" }); continue; }
      const minutes = Math.round((end - start) / 60000);
      if (minutes < 1 || minutes > MAX_ACTIVE_HOURS * 60) { results.push({ ref, status: "invalid" }); continue; }
      if (tracker.entries.some(e => e.weekPlannerRef === ref)) { results.push({ ref, status: "exists" }); continue; }
      if (findOverlap(start, end)) { results.push({ ref, status: "overlap" }); continue; }
      const entry = makeEntry({ startAt: start.toISOString(), endAt: end.toISOString(), minutes,
        categoryId: spec.categoryId || "school", subcategory: spec.subcategory || "Teaching", label: spec.label || "School block", mode: "manual" });
      entry.weekPlannerRef = ref;
      entry.weekPlannerAuto = true;
      tracker.entries.push(entry);
      added.push(entry);
      results.push({ ref, status: "added", id: entry.id });
    }
    if (added.length) {
      tracker.entries.sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0));
      if (tracker.entries.length > MAX_ENTRIES) { app.archiveSkillRows?.("time",tracker.entries.slice(0,-MAX_ENTRIES)); tracker.entries = tracker.entries.slice(-MAX_ENTRIES); }
      // Each automatic row is awarded only once; repricing older rows could
      // replay non-refundable talent/gift post-hooks and alter saved event IDs.
      added.sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0)).forEach(awardEntry);
      app.saveState({ source: "week-auto-log" });
      app.renderAll?.();
      render();
      dispatchChange();
    }
    return { added: results.filter(r => r.status === "added").length, results };
  }

  // Used for a sick day, day-off, or an explicitly canceled planned block.
  // Only week-owned logs are touched, never independent manual time entries.
  function removeWeekEntries({ refs = null, date = null, autoOnly = true } = {}) {
    const selected = Array.isArray(refs) ? new Set(refs.map(clean)) : null;
    const tracker = state(), removed = [];
    tracker.entries = tracker.entries.filter(entry => {
      if (!entry.weekPlannerRef || !/^(slot|appointment):/.test(entry.weekPlannerRef)) return true;
      if (autoOnly && entry.weekPlannerAuto !== true) return true;
      if (selected && !selected.has(entry.weekPlannerRef)) return true;
      if (date && dateKey(new Date(entry.startAt)) !== date) return true;
      if (entry.rewardEventId) app.revokeActivityReward?.(entry.rewardEventId);
      removed.push(entry.id);
      return false;
    });
    if (removed.length) {
      // Only revoke removed rewards. Surviving auto/manual events are immutable.
      app.saveState({ source: "week-auto-log-retraction" });
      app.renderAll?.(); render(); dispatchChange();
    }
    return removed.length;
  }

  function editEntry(id) {
    const entry = state().entries.find(item => item.id === id);
    if (!entry) return;
    if(entry.precise && !window.confirm("Dieser Eintrag enthält sekundengenaue Arbeitsabschnitte und Pausen. Eine manuelle Änderung ersetzt die Abschnittshistorie durch einen durchgehenden Zeitraum. Fortfahren?"))return;
    editingId = id;
    els.manualStart.value = toLocalInput(new Date(entry.startAt));
    els.manualEnd.value = toLocalInput(new Date(entry.endAt));
    els.manualCategory.value = entry.categoryId;
    populateSubcategory(els.manualCategory, els.manualSubcategory, entry.subcategory);
    els.manualLabel.value = entry.label || "";
    renderManualMode();
    els.manualForm?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function deleteEntry(id) {
    const entry = state().entries.find(item => item.id === id);
    if (!entry) return;
    if (!window.confirm(`Delete ${formatDuration(entry.minutes)} · ${entry.label || CATEGORIES[entry.categoryId]?.label}?`)) return;
    removeEntry(id, { silent: false });
  }

  function removeEntry(id, { silent = false, recalculate = true } = {}) {
    const tracker = state();
    const index = tracker.entries.findIndex(entry => entry.id === id);
    if (index < 0) return false;
    const entry = tracker.entries[index];
    const date = dateKey(new Date(entry.endAt || entry.startAt || 0));
    if (entry.rewardEventId) app.revokeActivityReward?.(entry.rewardEventId);
    tracker.entries.splice(index, 1);
    if (recalculate) recalculateRewardsForDate(date);
    app.saveState({ source: "time-log-delete" });
    app.renderAll?.();
    render();
    dispatchChange();
    if (!silent) app.showToast?.("Time log removed. Its direct reward was returned; other earned rewards stay unchanged.");
    return true;
  }

  function recalculateRewardsForDate(date) {
    const entries = state().entries
      .filter(entry => dateKey(new Date(entry.endAt || entry.startAt || 0)) === date)
      .sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0));
    entries.filter(entry=>!entry.rewardProcessed).forEach(entry=>awardEntry(entry));
  }

  function findOverlap(start, end, excludeId = null) {
    return state().entries.find(entry => {
      if (!entry || entry.id === excludeId) return false;
      const a = new Date(entry.startAt).getTime();
      const b = new Date(entry.endAt).getTime();
      if (Array.isArray(entry.workIntervals) && entry.workIntervals.length) return entry.workIntervals.some(piece=>{
        const x=Date.parse(piece.startAt),y=Date.parse(piece.endAt);
        return Number.isFinite(x)&&Number.isFinite(y)&&Math.min(end.getTime(),y)-Math.max(start.getTime(),x)>0;
      });
      return Number.isFinite(a) && Number.isFinite(b) && Math.min(end.getTime(), b) - Math.max(start.getTime(), a) > 0;
    }) || null;
  }

  function tick() {
    if (!initialized) return;
    const active = state().active;
    if (!active) return;
    const started = new Date(active.startedAt).getTime();
    if (!Number.isFinite(started)) return;
    const target = Number(active.targetMinutes || 0);
    if (target > 0 && active.mode !== "action") {
      const dueReached = elapsedSeconds(active) >= target * 60;
      if (dueReached && !active.alarmFired && alarmLocalFiredFor !== active.id) {
        active.alarmFired = true;
        alarmLocalFiredFor = active.id;
        app.saveState({ source: "time-alarm-fired" });
        playTone(true);
        notify(active.mode === "break" ? "Break finished" : "Focus timer finished", active.mode === "break" ? "Ready when you are." : `${target} minutes complete. Your time is ready to log.`);
      }
    }
    updateActiveTimerDisplay();
  }

  function playTone(double = true) {
    if (!state().settings.tone) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const ping = (offset, frequency) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.35);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.4);
      };
      ping(0, 660);
      if (double) ping(0.42, 880);
      window.setTimeout(() => ctx.close?.(), 1400);
    } catch {
      // Sound is optional; timer state remains reliable.
    }
  }

  function notify(title, body) {
    if (!state().settings.notifications || !("Notification" in window) || Notification.permission !== "granted") return;
    try { new Notification(title, { body }); } catch { /* optional */ }
  }

  function render() {
    if (!initialized) return;
    renderPresetButtons();
    renderActive();
    renderQuestOptions();
    renderSettings();
    renderManualMode();
    renderStats();
    renderRecent();
  }

  function renderPresetButtons() {
    if (!els.focusPresets) return;
    const selected = state().settings.focusPreset || "50/10";
    [...els.focusPresets.querySelectorAll("[data-focus-preset]")].forEach(button => button.classList.toggle("active", button.dataset.focusPreset === selected));
  }

  function elapsedSecondsForDisplay(active){return elapsedSeconds(active);}

  function renderActive() {
    if (!els.activeCard) return;
    const active = state().active;
    if (!active) {
      if (lastBreakOffer > 0) {
        els.activeCard.innerHTML = `<div class="rhythm-idle-v304"><span>✓</span><div><strong>Focus logged.</strong><p>Your next decision can be a break instead of immediately finding more work.</p></div><button class="primary-button" data-time-break="${lastBreakOffer}" type="button">Start ${lastBreakOffer}m break</button></div>`;
      } else {
        els.activeCard.innerHTML = `<div class="rhythm-idle-v304"><span>◷</span><div><strong>No timer running.</strong><p>Start a Focus session or clock in. Reloading the app will not lose an active session.</p></div></div>`;
      }
      return;
    }
    const category = CATEGORIES[active.categoryId] || CATEGORIES.other;
    const started = new Date(active.startedAt).getTime();
    const elapsedSeconds = elapsedSecondsForDisplay(active);
    const targetSeconds = Number(active.targetMinutes || 0) * 60;
    const remaining = targetSeconds > 0 ? Math.max(0, targetSeconds - elapsedSeconds) : null;
    const reached = targetSeconds > 0 && elapsedSeconds >= targetSeconds;
    const mainClock = targetSeconds > 0 ? (reached ? `+${formatClock(elapsedSeconds - targetSeconds)}` : formatClock(remaining)) : formatClock(elapsedSeconds);
    const meta = `${category.icon} ${category.label}${active.subcategory ? ` · ${active.subcategory}` : ""}`;
    els.activeCard.innerHTML = `
      <article class="rhythm-running-v304 ${reached ? "is-finished" : ""}" data-time-active-id="${escAttr(active.id || "active")}">
        <div class="rhythm-running-copy-v304"><small>${active.pausedAt ? "PAUSED · NOT COUNTING" : active.mode === "break" ? "BREAK TIMER" : active.mode === "focus" ? "FOCUS SESSION" : active.mode === "action" ? "DAILY ACTION" : "CLOCKED IN"}</small><h2>${esc(active.label)}</h2><p>${esc(meta)}</p></div>
        <div class="rhythm-clock-v304"><strong data-time-live-clock>${mainClock}</strong><span data-time-live-status>${targetSeconds > 0 ? (reached ? (active.mode === "action" ? `${active.targetMinutes}m minimum reached · overtime counts` : `${active.targetMinutes}m target complete`) : `${formatDuration(Math.floor(elapsedSeconds / 60))} elapsed`) : `${formatDuration(Math.floor(elapsedSeconds / 60))} logged so far`}</span></div>
        <div class="rhythm-running-actions-v304"><button class="secondary-button" ${active.pausedAt?"data-time-resume":"data-time-pause"} type="button">${active.pausedAt ? "▶ Resume" : "Ⅱ Pause"}</button><button class="primary-button" data-time-stop data-time-live-stop type="button">${active.mode === "break" ? "Finish break & log" : active.mode === "action" ? (reached ? "Finish & complete" : "Stop & log time") : reached ? "Finish & log" : "Stop & log"}</button><button class="secondary-button" data-time-cancel type="button">Cancel</button></div>
      </article>`;
  }

  function updateActiveTimerDisplay() {
    if (document.visibilityState === "hidden" || !els.page?.classList.contains("active") || !els.activeCard) return;
    const active = state().active;
    if (!active) return;

    const article = els.activeCard.querySelector(".rhythm-running-v304");
    if (!article || article.dataset.timeActiveId !== String(active.id || "active")) {
      renderActive();
      return;
    }

    const started = new Date(active.startedAt).getTime();
    if (!Number.isFinite(started)) return;
    const elapsedSeconds = elapsedSecondsForDisplay(active);
    const targetSeconds = Number(active.targetMinutes || 0) * 60;
    const remaining = targetSeconds > 0 ? Math.max(0, targetSeconds - elapsedSeconds) : null;
    const reached = targetSeconds > 0 && elapsedSeconds >= targetSeconds;
    const mainClock = targetSeconds > 0 ? (reached ? `+${formatClock(elapsedSeconds - targetSeconds)}` : formatClock(remaining)) : formatClock(elapsedSeconds);
    const statusText = targetSeconds > 0
      ? (reached
          ? (active.mode === "action" ? `${active.targetMinutes}m minimum reached · overtime counts` : `${active.targetMinutes}m target complete`)
          : `${formatDuration(Math.floor(elapsedSeconds / 60))} elapsed`)
      : `${formatDuration(Math.floor(elapsedSeconds / 60))} logged so far`;
    const stopText = active.mode === "break"
      ? "Finish break & log"
      : active.mode === "action"
        ? (reached ? "Finish & complete" : "Stop & log time")
        : reached ? "Finish & log" : "Stop & log";

    article.classList.toggle("is-finished", reached);
    setTextIfChanged(article.querySelector("[data-time-live-clock]"), mainClock);
    setTextIfChanged(article.querySelector("[data-time-live-status]"), statusText);
    setTextIfChanged(article.querySelector("[data-time-live-stop]"), stopText);
  }

  function setTextIfChanged(node, value) {
    if (node && node.textContent !== String(value)) node.textContent = String(value);
  }

  function renderQuestOptions() {
    if (!els.focusQuest) return;
    const current = els.focusQuest.value;
    const quests = (app.getQuestCatalog?.() || []).filter(quest => {
      if (quest.manualStatus === "Archived") return false;
      const unit = String(quest.unitLabel || "").toLowerCase();
      return /(min|minute|minutes)/.test(unit) && app.getQuestAvailability?.(quest)?.available !== false;
    });
    els.focusQuest.innerHTML = `<option value="">No quest link</option>${quests.map(quest => `<option value="${escAttr(quest.id)}">${esc(quest.name)}</option>`).join("")}`;
    if (quests.some(quest => quest.id === current)) els.focusQuest.value = current;
  }

  function renderSettings() {
    if (els.tone) els.tone.checked = state().settings.tone !== false;
    if (els.notifications) {
      els.notifications.checked = Boolean(state().settings.notifications && (!("Notification" in window) || Notification.permission === "granted"));
      els.notifications.disabled = !("Notification" in window);
    }
  }

  function renderManualMode() {
    if (els.manualSave) els.manualSave.textContent = editingId ? "Save corrected log" : "Add time log";
    if (els.manualCancel) els.manualCancel.classList.toggle("hidden", !editingId);
  }

  function renderStats() {
    const now = new Date();
    const weekStart = startOfWeek(now);
    const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const week = summarizeRange(weekStart, weekEnd);
    const month = summarizeRange(monthStart, monthEnd);

    if (els.weekSummary) {
      els.weekSummary.innerHTML = summaryCards(week, "This week");
    }
    if (els.monthSummary) {
      els.monthSummary.innerHTML = summaryCards(month, "This month");
    }
    if (els.weekBars) {
      const total = Math.max(1, week.totalMinutes);
      const rows = Object.entries(week.byCategory).filter(([, minutes]) => minutes > 0).sort((a, b) => b[1] - a[1]);
      els.weekBars.innerHTML = rows.length ? rows.map(([id, minutes]) => {
        const category = CATEGORIES[id] || CATEGORIES.other;
        const width = Math.max(4, Math.round(minutes / total * 100));
        return `<div class="rhythm-bar-row-v304"><div><span>${category.icon}</span><strong>${esc(category.label)}</strong></div><div class="rhythm-bar-track-v304"><span style="width:${width}%"></span></div><b>${formatDuration(minutes)}</b></div>`;
      }).join("") : `<p class="empty-state-copy">No time logged this week yet. Clock in when a real block starts, or add it later.</p>`;
    }
    if (els.insights) els.insights.innerHTML = insightMarkup(week);
  }

  function summaryCards(summary, label) {
    return `
      <div class="rhythm-summary-card-v304"><small>${esc(label.toUpperCase())}</small><strong>${formatDuration(summary.totalMinutes)}</strong><span>Total tracked</span></div>
      <div class="rhythm-summary-card-v304 work"><small>WORK</small><strong>${formatClock(Math.round(summary.workMinutes*60))}</strong><span>School + work + focus · HH:MM:SS</span></div>
      <div class="rhythm-summary-card-v304"><small>FOCUS</small><strong>${formatDuration(summary.focusMinutes)}</strong><span>Intentional focus</span></div>
      <div class="rhythm-summary-card-v304"><small>OFF-DUTY</small><strong>${formatDuration(summary.personalMinutes + summary.recoveryMinutes)}</strong><span>Hobbies + recovery</span></div>`;
  }

  function insightMarkup(summary) {
    const lines = [];
    if (summary.workMinutes >= 2700) lines.push(`You have logged ${formatDuration(summary.workMinutes)} of work this week. That is a genuinely heavy load; lower-capacity evenings are expected data, not failed planning.`);
    else if (summary.workMinutes >= 2100) lines.push(`${formatDuration(summary.workMinutes)} of work is already visible this week. The Daily Plan will treat that as part of the load instead of pretending only optional quests count.`);
    if (summary.personalMinutes === 0 && summary.recoveryMinutes === 0 && summary.workMinutes >= 1200) lines.push("No hobby or recovery time is logged yet alongside a substantial work load. This is an observation, not a streak or a warning score.");
    if (summary.personalMinutes + summary.recoveryMinutes >= 300) lines.push(`You protected ${formatDuration(summary.personalMinutes + summary.recoveryMinutes)} for hobbies or recovery. That time belongs in the picture of the week too.`);
    if (!lines.length) lines.push("As the week fills in, this page will compare work, focus, hobbies and recovery without turning any one category into a moral score.");
    return lines.map(line => `<div class="rhythm-insight-v304"><span>✦</span><p>${esc(line)}</p></div>`).join("");
  }

  function renderRecent() {
    if (!els.recent) return;
    const rows = state().entries.slice().sort((a, b) => new Date(b.startAt || 0) - new Date(a.startAt || 0)).slice(0, 20);
    els.recent.innerHTML = rows.length ? rows.map(entry => {
      const category = CATEGORIES[entry.categoryId] || CATEGORIES.other;
      const reward = entry.reward ? ` · +${entry.reward.storyEnergy || 0} 🔥 · +${entry.reward.xp || 0} XP · +${entry.reward.coins || 0} 🪙` : "";
      return `<article class="rhythm-log-row-v304"><div class="rhythm-log-icon-v304">${category.icon}</div><div><strong>${esc(entry.label || category.label)}</strong><p>${formatEntryDate(entry)} · ${esc(category.label)}${entry.subcategory ? ` · ${esc(entry.subcategory)}` : ""}${entry.precise?` · ${entry.workIntervals.length} Arbeitsabschnitt(e)${entry.manualDeductionSeconds?` · ${Math.round(entry.manualDeductionSeconds/60)} min Pausenabzug`:""}`:""}${reward}</p></div><b>${entry.precise?formatClock(entry.durationSeconds):formatDuration(entry.minutes)}</b><div class="rhythm-log-actions-v304"><button class="mini-nav-button" data-time-edit="${escAttr(entry.id)}" type="button">Edit</button><button class="mini-nav-button danger" data-time-delete="${escAttr(entry.id)}" type="button">Delete</button></div></article>`;
    }).join("") : `<p class="empty-state-copy">Nothing logged yet. Your first school block, focus session or off-duty activity will appear here.</p>`;
  }

  function secondsInsideEntry(entry,start,end){
    if(Array.isArray(entry.workIntervals) && entry.workIntervals.length){
      const within=entry.workIntervals.reduce((sum,piece)=>{
        const a=Date.parse(piece.startAt),b=Date.parse(piece.endAt);
        return sum+(Number.isFinite(a)&&Number.isFinite(b)?Math.max(0,Math.min(b,end.getTime())-Math.max(a,start.getTime())):0);
      },0)/1000;
      const deduction=Number(entry.manualDeductionSeconds||0);
      // A deduction without known interval position is applied on the original session's end date.
      const t=Date.parse(entry.endAt);
      return Math.max(0,within-(t>=start.getTime()&&t<end.getTime()?deduction:0));
    }
    const t=Date.parse(entry.startAt);
    return t>=start.getTime()&&t<end.getTime()?Math.max(0,Number(entry.minutes||0))*60:0;
  }
  function summarizeRange(start, end) {
    const summary = { totalMinutes: 0, workMinutes: 0, focusMinutes: 0, personalMinutes: 0, recoveryMinutes: 0, byCategory: {} };
    state().entries.forEach(entry => {
      const at = new Date(entry.startAt || 0);
      if (!Number.isFinite(at.getTime())) return;
      const minutes = secondsInsideEntry(entry,start,end)/60;
      if(minutes<=0)return;
      const category = CATEGORIES[entry.categoryId] || CATEGORIES.other;
      summary.totalMinutes += minutes;
      summary.byCategory[entry.categoryId] = Number(summary.byCategory[entry.categoryId] || 0) + minutes;
      if (category.group === "work") summary.workMinutes += minutes;
      if (category.group === "personal") summary.personalMinutes += minutes;
      if (category.group === "recovery") summary.recoveryMinutes += minutes;
      if (entry.mode === "focus") summary.focusMinutes += minutes;
    });
    return summary;
  }

  function todaySummary() {
    const start = startOfDay(new Date());
    const end = new Date(start.getTime() + 86400000);
    return summarizeRange(start, end);
  }

  function weekSummary() {
    const start = startOfWeek(new Date());
    return summarizeRange(start, new Date(start.getTime() + 7 * 86400000));
  }

  function populateCategorySelects() {
    [els.focusCategory, els.clockCategory, els.manualCategory].forEach(select => {
      if (!select) return;
      const previous = select.value;
      select.innerHTML = Object.entries(CATEGORIES).map(([id, category]) => `<option value="${id}">${category.icon} ${esc(category.label)}</option>`).join("");
      if (CATEGORIES[previous]) select.value = previous;
    });
    if (els.focusCategory && !els.focusCategory.dataset.initialized) { els.focusCategory.value = "focus"; els.focusCategory.dataset.initialized = "1"; }
    if (els.clockCategory && !els.clockCategory.dataset.initialized) { els.clockCategory.value = "school"; els.clockCategory.dataset.initialized = "1"; }
    if (els.manualCategory && !els.manualCategory.dataset.initialized) { els.manualCategory.value = "school"; els.manualCategory.dataset.initialized = "1"; }
    populateSubcategory(els.focusCategory, els.focusSubcategory);
    populateSubcategory(els.clockCategory, els.clockSubcategory);
    populateSubcategory(els.manualCategory, els.manualSubcategory);
  }

  function populateSubcategory(categorySelect, subcategorySelect, preferred = null) {
    if (!categorySelect || !subcategorySelect) return;
    const category = CATEGORIES[categorySelect.value] || CATEGORIES.other;
    const previous = preferred || subcategorySelect.value;
    subcategorySelect.innerHTML = category.subcategories.map(value => `<option value="${escAttr(value)}">${esc(value)}</option>`).join("");
    if (category.subcategories.includes(previous)) subcategorySelect.value = previous;
  }

  function setDefaultManualTimes() {
    if (!els.manualStart || !els.manualEnd) return;
    const end = new Date();
    end.setSeconds(0, 0);
    const start = new Date(end.getTime() - 60 * 60000);
    els.manualStart.value = toLocalInput(start);
    els.manualEnd.value = toLocalInput(end);
  }

  function formatEntryDate(entry) {
    const start = new Date(entry.startAt);
    const end = new Date(entry.endAt);
    const date = start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const a = start.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    const b = end.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    return `${date} · ${a}–${b}`;
  }

  function formatDuration(minutes) {
    const total = Math.max(0, Math.round(Number(minutes || 0)));
    if (total < 60) return `${total}m`;
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function toLocalInput(date) {
    const d = new Date(date);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function startOfWeek(date) {
    const start = startOfDay(date);
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day);
    return start;
  }

  function dateKey(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function dispatchChange() {
    window.dispatchEvent(new CustomEvent("life-rpg:time-change", { detail: { today: todaySummary(), week: weekSummary() } }));
  }

  function clean(value) { return String(value || "").trim(); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function byId(id) { return document.getElementById(id); }
  function esc(value) { return app.escapeHtml ? app.escapeHtml(value) : String(value || ""); }
  function escAttr(value) { return esc(value).replaceAll("`", "&#096;"); }

  window.LifeRPGTime = {
    render,
    getTodaySummary: () => ({ ...todaySummary() }),
    getWeekSummary: () => ({ ...weekSummary() }),
    getEntries: () => state().entries.map(entry => ({ ...entry })),
    logInterval,
    logActiveIntervals,
    logWeekBatch,
    removeWeekEntries,
    getActive: () => state().active ? { ...state().active } : null,
    getElapsedSeconds: () => elapsedSeconds(state().active),
    getSessionPreview: sessionPreview,
    pauseActive,
    resumeActive,
    finishActive,
    cancelActive,
    startClock: options => startActive({ mode: "clock", categoryId: options?.categoryId || "school", subcategory: options?.subcategory || "Other school", label: options?.label || "Work session", targetMinutes: null, breakMinutes: 0, linkedQuestId: null }),
    startFocus: options => startActive({ mode: "focus", categoryId: options?.categoryId || "focus", subcategory: options?.subcategory || "Deep work", label: options?.label || "Focus session", targetMinutes: options?.minutes || 50, breakMinutes: options?.breakMinutes || 10, linkedQuestId: options?.linkedQuestId || null }),
    startAction: options => startActive({ mode: "action", categoryId: options?.categoryId || "life_admin", subcategory: options?.subcategory || "Other admin", label: options?.label || "Action", targetMinutes: options?.minutes || 15, breakMinutes: 0, linkedQuestId: options?.linkedQuestId || null, linkedAdventureId: options?.linkedAdventureId || null, linkedRoadmapStepId: options?.linkedRoadmapStepId || null }),
    startQuest: startQuestTimer,
    startAdventure: startAdventureTimer,
    contextForQuest: timerContextForQuest,
    contextForAdventure: timerContextForAdventure
  };
})();
