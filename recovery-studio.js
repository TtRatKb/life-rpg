(() => {
  "use strict";

  const app = window.LifeRPGApp;
  if (!app?.getState || !app?.awardActivity) return;

  const VERSION = "0.31.4dz36";
  const SCHEMA = 1;
  const HISTORY_LIMIT = 240;
  const REPEAT_SCALES = [1, 0.7, 0.45, 0.3];

  const SESSIONS = {
    breathing5: {
      id: "breathing5",
      icon: "◯",
      title: "5-Minute Breathing",
      short: "Slow breathing",
      minutes: 5,
      subcategory: "Quiet time",
      kind: "breathing",
      intensity: "passive",
      blurb: "A quiet five-minute reset using a gentle 4-second inhale / 6-second exhale rhythm. Follow it only as comfortably as you can; normal breathing is always fine.",
      phases: [
        { key: "inhale", label: "Inhale", seconds: 4, cue: "Breathe in gently." },
        { key: "exhale", label: "Exhale", seconds: 6, cue: "Let the exhale be easy and unforced." }
      ],
      reward: { xp: 10, realmXP: 10, statXP: 7, story: 0.35, coins: 7 }
    },
    breathing10: {
      id: "breathing10",
      icon: "◯",
      title: "10-Minute Breathing Reset",
      short: "10 min · slow breathing",
      minutes: 10,
      subcategory: "Quiet time",
      kind: "breathing",
      intensity: "passive",
      blurb: "Ten quiet minutes with the same gentle 4-second inhale / 6-second exhale rhythm. Follow the visual pace only while it feels comfortable; normal breathing is always fine.",
      phases: [
        { key: "inhale", label: "Inhale", seconds: 4, cue: "Breathe in gently." },
        { key: "exhale", label: "Exhale", seconds: 6, cue: "Let the exhale be easy and unforced." }
      ],
      reward: { xp: 16, realmXP: 16, statXP: 11, story: 0.58, coins: 10 }
    },
    box5: {
      id: "box5",
      icon: "□",
      title: "Box Breathing",
      short: "4 · 4 · 4 · 4",
      minutes: 5,
      subcategory: "Quiet time",
      kind: "breathing",
      intensity: "passive",
      blurb: "A simple visual box-breathing rhythm. If any hold feels uncomfortable, breathe normally instead — this is support, not a test.",
      phases: [
        { key: "inhale", label: "Inhale", seconds: 4, cue: "Breathe in gently." },
        { key: "hold-in", label: "Hold", seconds: 4, cue: "Pause only if that feels comfortable." },
        { key: "exhale", label: "Exhale", seconds: 4, cue: "Breathe out slowly." },
        { key: "hold-out", label: "Hold", seconds: 4, cue: "Rest before the next breath." }
      ],
      reward: { xp: 11, realmXP: 11, statXP: 8, story: 0.4, coins: 8 }
    },
    bodyScan10: {
      id: "bodyScan10",
      icon: "◇",
      title: "10-Minute Body Scan",
      short: "Notice, don't fix",
      minutes: 10,
      subcategory: "Quiet time",
      kind: "stages",
      intensity: "passive",
      blurb: "Move your attention through the body without needing to change anything. Comfortable position first; noticing is enough.",
      stages: [
        ["Arrive", 10, "Get comfortable. Let the surface under you support your weight."],
        ["Face & jaw", 40, "Notice forehead, eyes, cheeks and jaw. Nothing needs to change."],
        ["Neck & shoulders", 40, "Notice weight, contact, tension, warmth or simply neutral sensation."],
        ["Right arm & hand", 40, "Move attention from upper arm to elbow, forearm, hand and fingers."],
        ["Left arm & hand", 40, "Move attention from upper arm to elbow, forearm, hand and fingers."],
        ["Chest", 40, "Notice the chest and ribs. Let breathing stay natural."],
        ["Belly", 40, "Notice movement, softness, pressure or nothing in particular."],
        ["Back", 40, "Notice where your back meets the chair, bed or floor."],
        ["Hips & pelvis", 40, "Let attention rest around the hips and pelvis without judgement."],
        ["Right thigh & knee", 40, "Notice the right thigh and knee, including any contact with the surface below."],
        ["Left thigh & knee", 40, "Notice the left thigh and knee, including any contact with the surface below."],
        ["Right lower leg & foot", 40, "Move through calf, shin, ankle, heel, sole and toes."],
        ["Left lower leg & foot", 40, "Move through calf, shin, ankle, heel, sole and toes."],
        ["Whole body", 60, "Hold the whole body in awareness at once for a little while."],
        ["Finish quietly", 50, "Stay still if you want. Then notice the room again and return at your own pace." ]
      ],
      reward: { xp: 16, realmXP: 16, statXP: 11, story: 0.6, coins: 11 }
    },
    lieDown15: {
      id: "lieDown15",
      icon: "☾",
      title: "15-Minute Lie Down",
      short: "Quiet rest",
      minutes: 15,
      subcategory: "Rest",
      kind: "stages",
      intensity: "passive",
      blurb: "Fifteen protected minutes with nothing productive hidden inside them. Rest counts as the activity.",
      stages: [
        ["Settle in", 60, "Get as comfortable as you reasonably can. Put the phone somewhere you can still see the timer without holding it."],
        ["Let the day go quiet", 180, "No task. No catching up. Let your eyes close if that feels good."],
        ["Rest", 480, "You do not need to meditate correctly. Lying here is enough."],
        ["Stay soft", 120, "If thoughts are busy, let them be busy in the background. Keep resting."],
        ["Come back slowly", 60, "Notice the room again. Move only when you're ready." ]
      ],
      reward: { xp: 20, realmXP: 20, statXP: 14, story: 0.75, coins: 14 }
    },
    grounding54321: {
      id: "grounding54321",
      icon: "✋",
      title: "5–4–3–2–1 Grounding",
      short: "7 min · sensory grounding",
      minutes: 7,
      subcategory: "Grounding",
      kind: "stages",
      intensity: "passive",
      talentUnlock: { realm: "Recovery", id: "grounding-54321" },
      blurb: "A gentle sensory grounding sequence: notice five things you can see, four you can feel, three you can hear, two you can smell (or imagine), and one thing you can taste or appreciate. No need to force any sensation.",
      stages: [
        ["Arrive", 30, "Get comfortable and let your eyes settle on the room around you."],
        ["5 · See", 90, "Notice five things you can see. Shapes, colours, light, tiny details — anything counts."],
        ["4 · Feel", 90, "Notice four things you can physically feel: clothing, the chair, temperature, your feet on the floor."],
        ["3 · Hear", 90, "Notice three sounds. Near or far, pleasant or neutral."],
        ["2 · Smell", 75, "Notice two scents if any are available. If not, imagine two familiar calming smells."],
        ["1 · Taste / appreciate", 75, "Notice one taste, or simply name one small thing in this moment that feels okay enough."],
        ["Finish", 30, "Look around once more. You do not have to feel transformed; being a little more here is enough."]
      ],
      reward: { xp: 13, realmXP: 13, statXP: 9, story: 0.45, coins: 9 }
    },
    stretch10: {
      id: "stretch10",
      icon: "🤸",
      title: "10-Minute Guided Stretch",
      short: "10 min · full-body gentle stretch",
      minutes: 10,
      subcategory: "Other recovery",
      kind: "stages",
      intensity: "gentle-movement",
      blurb: "A simple head-to-toe stretch you can follow without choosing exercises first. Keep every position comfortable, breathe normally, and stop any movement that hurts.",
      stages: [
        ["Arrive", 30, "Stand or sit comfortably. Let your shoulders drop and keep the whole routine easy."],
        ["Shoulder rolls", 60, "Roll the shoulders slowly in both directions. Small circles are completely fine."],
        ["Side reach", 90, "Reach one arm gently overhead and lean a little to the opposite side. Switch halfway."],
        ["Upper-back stretch", 75, "Reach both hands forward and let the upper back widen. Release before anything feels sharp."],
        ["Chest opener", 75, "Let the hands move behind you or simply draw the shoulders slightly back. Keep the chest soft, not forced."],
        ["Hamstrings", 120, "Extend one leg at a time and hinge forward only as far as comfortable. Switch halfway."],
        ["Calves", 75, "Step one foot back and let the heel settle toward the floor. Switch halfway."],
        ["Hip flexors", 45, "Take a small split stance and gently shift the hips forward. Keep the range tiny if needed."],
        ["Finish", 30, "Come back to neutral, shake out the arms and legs, and notice how you feel." ]
      ],
      media: { kind: "youtube", videoId: "7GpAI4xGv-c", credit: "Marcel Clementi · 10 Minuten Yoga für jeden Tag", source: "https://www.youtube.com/watch?v=7GpAI4xGv-c", startSeconds: 0 },
      reward: { xp: 16, realmXP: 16, statXP: 11, story: 0.55, coins: 10 }
    },
    // External media are streamed from the original providers; no recordings are
    // copied into the Life RPG repository, local save, or service-worker cache.
    audioBodyScan3: {
      id: "audioBodyScan3", icon: "🎧", title: "Geführter Body-Scan (Deutsch · kurz)",
      short: "ca. 3 min · deutsches Audio", minutes: 3,
      subcategory: "Quiet time", kind: "stages", intensity: "passive",
      blurb: "Augen schließen und zuhören, ohne die nächste Textkarte lesen zu müssen. Kostenloses Originalaudio von UCLA Mindful.",
      stages: [["Just listen", 180, "Play the guided audio. You do not need to watch the screen."]],
      media: { kind: "audio", url: "https://d1cy5zxxhbcbkk.cloudfront.net/guided-meditations/German-ShortBodyscan.mp3", credit: "UCLA Mindful · German translation: Cindy Hurley Leister · CC BY-NC-ND 4.0", source: "https://www.uclahealth.org/uclamindful/guided-meditations", license: "https://creativecommons.org/licenses/by-nc-nd/4.0/" },
      reward: { xp: 7, realmXP: 7, statXP: 5, story: 0.2, coins: 5 }
    },
    audioBodyScan13: {
      id: "audioBodyScan13", icon: "🎧", title: "Geführter Body-Scan zum Entspannen (Deutsch)",
      short: "ca. 13 min · deutsches Audio", minutes: 13,
      subcategory: "Quiet time", kind: "stages", intensity: "passive",
      blurb: "Eine längere deutschsprachige Audio-Anleitung: Handy hinlegen, Augen schließen und nur zuhören.",
      stages: [["Listen and rest", 780, "Play the guided body scan. The timer follows actual audio playback and pauses with it."]],
      media: { kind: "audio", url: "https://d1cy5zxxhbcbkk.cloudfront.net/guided-meditations/German-BodyScanSleep.mp3", credit: "UCLA Mindful · German translation: Cindy Hurley Leister · CC BY-NC-ND 4.0", source: "https://www.uclahealth.org/uclamindful/guided-meditations", license: "https://creativecommons.org/licenses/by-nc-nd/4.0/" },
      reward: { xp: 18, realmXP: 18, statXP: 13, story: 0.66, coins: 12 }
    },
    videoYoga10: {
      id: "videoYoga10", icon: "▶", title: "Sanftes Yoga für Anfänger (Video)",
      short: "ca. 10 min · Bewegungen sehen", minutes: 10,
      subcategory: "Other recovery", kind: "stages", intensity: "gentle-movement",
      blurb: "Zehn Minuten einfache Yogabewegungen zum Mitmachen. Kostenfrei bei Yoga Vidya auf YouTube.",
      stages: [["Follow the teacher", 600, "Watch and copy only the movements that feel comfortable. Pause the timer for breaks."]],
      media: { kind: "youtube", videoId: "i0hBJuCSX6s", credit: "Yoga Vidya · Yoga Anfängerstunde", source: "https://www.youtube.com/watch?v=i0hBJuCSX6s", startSeconds: 0 },
      reward: { xp: 16, realmXP: 16, statXP: 11, story: 0.55, coins: 10 }
    },
    neckShoulders7: {
      id: "neckShoulders7",
      icon: "🌿",
      title: "Gentle Neck & Shoulder Release",
      short: "7 min · easy movement",
      minutes: 7,
      subcategory: "Other recovery",
      kind: "stages",
      intensity: "gentle-movement",
      blurb: "A few easy, non-strenuous movements for a stiff desk-day. Keep the range comfortable and stop any movement that hurts.",
      stages: [
        ["Arrive", 10, "Sit or stand comfortably. Let your arms rest and keep every movement easy."],
        ["Shoulder rolls", 50, "Make a few slow shoulder circles in each direction. Smaller is completely fine."],
        ["Shoulder lift & drop", 45, "Gently lift the shoulders toward the ears, then let them drop. Repeat without force."],
        ["Shoulder-blade glide", 45, "Let the shoulders move slightly forward, then return to neutral. Keep the range small and comfortable."],
        ["Easy head turns", 50, "Turn your head a little left and right within a comfortable range. Do not push at the end."],
        ["Side tilts", 50, "Let one ear drift slightly toward one shoulder, return to centre, then switch sides."],
        ["Small chin nods", 45, "Make a few small yes-like nods. Keep them slow and easy."],
        ["Upper-back reach", 55, "Reach the hands forward gently and let the upper back widen. Release whenever you want."],
        ["Rest & breathe", 45, "Let the arms rest again and breathe normally for a few moments."],
        ["Finish", 25, "Return to neutral. Notice how you feel without needing it to be different." ]
      ],
      reward: { xp: 13, realmXP: 13, statXP: 9, story: 0.45, coins: 9 }
    }
  };

  const els = {
    dialog: byId("recoveryStudioDialog"),
    close: byId("recoveryStudioClose"),
    daily: byId("recoveryDailyCard"),
    library: byId("recoverySessionGrid"),
    active: byId("recoveryActiveSession"),
    activeIcon: byId("recoveryActiveIcon"),
    activeKicker: byId("recoveryActiveKicker"),
    activeTitle: byId("recoveryActiveTitle"),
    activeCue: byId("recoveryActiveCue"),
    clock: byId("recoveryClock"),
    progress: byId("recoveryProgressBar"),
    phase: byId("recoveryPhaseLabel"),
    visual: byId("recoveryBreathVisual"),
    finish: byId("recoveryFinishButton"),
    abandon: byId("recoveryAbandonButton"),
    status: byId("recoveryStudioStatus"),
    media: byId("recoveryMediaPanel"),
    stats: byId("recoveryStudioStats"),
    growthStats: byId("recoveryGrowthStats"),
    trainingStats: byId("trainingGroundsRecoveryStatus"),
    quickStatus: byId("recoveryQuickStatus")
  };

  let ticker = null;
  let mountedMediaRun = null;
  let mediaTeardown = false;

  init();

  function init() {
    ensureState();
    bind();
    reconcileExternalTimer();
    render();
    window.addEventListener("life-rpg:render", render);
    window.addEventListener("life-rpg:talent-v2-change", render);
    window.addEventListener("life-rpg:time-change", () => {
      reconcileExternalTimer();
      render();
    });
    if (state().active) startTicker();
  }

  function defaults() {
    return {
      schemaVersion: SCHEMA,
      active: null,
      history: [],
      stats: { completed: 0, completedMinutes: 0, earlyStops: 0 }
    };
  }

  function ensureState() {
    const root = app.getState();
    if (!root.recoveryStudio || typeof root.recoveryStudio !== "object" || Array.isArray(root.recoveryStudio)) root.recoveryStudio = defaults();
    const s = root.recoveryStudio;
    s.schemaVersion = SCHEMA;
    s.history = Array.isArray(s.history) ? s.history.slice(-HISTORY_LIMIT) : [];
    if (!s.stats || typeof s.stats !== "object") s.stats = defaults().stats;
    s.stats.completed = Math.max(0, Number(s.stats.completed || 0));
    s.stats.completedMinutes = Math.max(0, Number(s.stats.completedMinutes || 0));
    s.stats.earlyStops = Math.max(0, Number(s.stats.earlyStops || 0));
    s.active = normalizeActive(s.active);
    return s;
  }

  function normalizeActive(active) {
    if (!active || typeof active !== "object" || !SESSIONS[active.sessionId]) return null;
    return {
      ...active,
      runId: String(active.runId || `recovery-${Date.now()}`),
      sessionId: String(active.sessionId),
      timeActiveId: active.timeActiveId || null,
      startedAt: active.startedAt || new Date().toISOString(),
      targetSeconds: Math.max(60, Number(active.targetSeconds || SESSIONS[active.sessionId].minutes * 60)),
      completedAt: active.completedAt || null,
      rewardEventId: active.rewardEventId || null
    };
  }

  function state() { return ensureState(); }

  function bind() {
    els.close?.addEventListener("click", () => els.dialog?.open && els.dialog.close());
    els.finish?.addEventListener("click", finishActiveSession);
    els.abandon?.addEventListener("click", abandonActiveSession);
    els.media?.addEventListener("click", event => {
      if (event.target.closest("[data-recovery-video-load]")) { loadVideoForActive(); return; }
      if (event.target.closest("[data-recovery-media-toggle]")) { toggleMediaClock(); }
    });

    document.addEventListener("click", event => {
      const open = event.target.closest?.("[data-recovery-open]");
      if (open) {
        event.preventDefault();
        openDialog();
        return;
      }
      const start = event.target.closest?.("[data-recovery-session-start]");
      if (start) {
        event.preventDefault();
        startSession(String(start.dataset.recoverySessionStart || ""));
      }
    });
  }

  function openDialog() {
    reconcileExternalTimer();
    render();
    if (els.dialog && !els.dialog.open) els.dialog.showModal();
  }

  function sessionUnlocked(def) {
    if (!def?.talentUnlock) return true;
    return Boolean(window.LifeRPGTalentV2?.isContentUnlocked?.(def.talentUnlock.realm, def.talentUnlock.id));
  }

  function startSession(sessionId) {
    const def = SESSIONS[sessionId];
    if (!def) return false;
    if (!sessionUnlocked(def)) {
      app.showToast?.("🔒 Unlock 5–4–3–2–1 Grounding in the Recovery Talent Tree first.");
      return false;
    }
    const currentTime = window.LifeRPGTime?.getActive?.();
    if (state().active && currentTime?.id === state().active.timeActiveId) {
      enterFocus(state().active);
      return true;
    }
    if (currentTime) {
      app.showToast?.("Another timer is already running. Finish or cancel it before starting Recovery Studio.");
      return false;
    }
    if (!window.LifeRPGTime?.startAction) {
      app.showToast?.("The Life Rhythm timer is not ready yet. Reload Life RPG and try again.");
      return false;
    }

    window.LifeRPGTime.startAction({
      categoryId: "recovery",
      subcategory: def.subcategory,
      label: `Recovery Studio · ${def.title}`,
      minutes: def.minutes
    });
    const timeActive = window.LifeRPGTime.getActive?.();
    if (!timeActive) return false;

    state().active = {
      runId: `recovery-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sessionId,
      timeActiveId: timeActive.id,
      startedAt: timeActive.startedAt,
      targetSeconds: def.minutes * 60,
      completedAt: null,
      rewardEventId: null
    };
    // An audio session only clocks actual listening, not setup/loading.
    // Pause the existing Life Rhythm timer until the native player fires play.
    if (def.media) window.LifeRPGTime?.pauseActive?.();
    persist("recovery-studio-start");
    startTicker();
    renderActive();
    enterFocus(state().active);
    return true;
  }

  function finishActiveSession() {
    const active = state().active;
    if (!active) return;
    const def = SESSIONS[active.sessionId];
    const elapsedSeconds = elapsedForActive(active);
    const minimumReached = elapsedSeconds >= active.targetSeconds;
    const globalActive = window.LifeRPGTime?.getActive?.();

    if (globalActive?.id === active.timeActiveId) {
      // Suppress audio pause handlers while finishing to avoid spurious timer writes.
      stopMedia();
      window.LifeRPGTime.finishActive?.();
    }
    // LifeRPGTime emits a time-change event synchronously after logging. That
    // listener may already have reconciled and finalized this run. Do not append
    // history or rewards a second time.
    if (!state().active || state().active.runId !== active.runId) return;

    if (!minimumReached) {
      state().history.push({
        runId: active.runId,
        sessionId: active.sessionId,
        startedAt: active.startedAt,
        endedAt: new Date().toISOString(),
        durationSeconds: elapsedSeconds,
        completed: false,
        rewardEventId: null
      });
      state().history = state().history.slice(-HISTORY_LIMIT);
      state().stats.earlyStops += 1;
      state().active = null;
      stopTicker();
      persist("recovery-studio-early-stop");
      app.showToast?.(`${formatDurationSeconds(elapsedSeconds)} logged as Recovery. The ${def.minutes}-minute minimum was not reached, so no completion reward was paid.`);
      leaveFocusToLibrary();
      return;
    }

    completeRun(active, elapsedSeconds);
  }

  function completeRun(active, elapsedSeconds) {
    const def = SESSIONS[active.sessionId];
    const existing = findRewardForRun(active.runId);
    const reward = existing ? rewardFromEvent(existing) : awardRun(active, elapsedSeconds);
    const endAt = new Date().toISOString();

    state().history.push({
      runId: active.runId,
      sessionId: active.sessionId,
      startedAt: active.startedAt,
      endedAt: endAt,
      durationSeconds: elapsedSeconds,
      completed: true,
      rewardEventId: reward.eventId || existing?.id || null,
      reward: { xp: reward.xp, realmXP: reward.realmXP, statXP: reward.statXP, coins: reward.coins, storyEnergy: reward.storyEnergy }
    });
    state().history = state().history.slice(-HISTORY_LIMIT);
    state().stats.completed += 1;
    state().stats.completedMinutes += Math.max(def.minutes, Math.floor(elapsedSeconds / 60));
    state().active = null;
    stopTicker();
    stopMedia();
    persist("recovery-studio-complete");
    app.showToast?.(`🌿 ${def.title} complete · +${reward.xp} XP · +${app.formatEnergy?.(reward.storyEnergy) ?? reward.storyEnergy} 🔥 · +${reward.coins} 🪙`);
    leaveFocusToLibrary();
  }

  function awardRun(active, elapsedSeconds) {
    const def = SESSIONS[active.sessionId];
    const spec = rewardSpec(def);
    return app.awardActivity({
      source: "recovery-studio",
      sourceId: active.runId,
      label: `Recovery Studio · ${def.title}`,
      realm: "Recovery",
      capability: "wellbeing",
      xp: spec.xp,
      realmXP: spec.realmXP,
      statXP: spec.statXP,
      storyEnergyBase: spec.storyEnergyBase,
      coins: spec.coins,
      progressionRelevant: true,
      metadata: {
        recoveryStudio: true,
        skillViaTime:true,
        sessionId: def.id,
        sessionMinutes: def.minutes,
        durationSeconds: Math.max(1, Math.round(elapsedSeconds)),
        repeatScale: spec.repeatScale,
        minimumReached: true,
        medicalTreatment: false
      }
    });
  }

  function rewardSpec(def) {
    const count = todayCompletedCount();
    const repeatScale = REPEAT_SCALES[Math.min(count, REPEAT_SCALES.length - 1)];
    const scaledCoins = Math.max(0, Math.round(def.reward.coins * repeatScale));
    const coins = scaledCoins;
    return {
      xp: Math.max(1, Math.round(def.reward.xp * repeatScale)),
      realmXP: Math.max(1, Math.round(def.reward.realmXP * repeatScale)),
      statXP: Math.max(1, Math.round(def.reward.statXP * repeatScale)),
      storyEnergyBase: floor2(def.reward.story * repeatScale),
      coins,
      repeatScale
    };
  }

  function abandonActiveSession() {
    const active = state().active;
    if (!active) return;
    const elapsedSeconds = elapsedForActive(active);
    if (!window.confirm("Stop this Recovery Studio session? The time so far will be logged, but a full completion reward needs the listed minimum.")) return;
    const globalActive = window.LifeRPGTime?.getActive?.();
    if (globalActive?.id === active.timeActiveId) { stopMedia(); window.LifeRPGTime.finishActive?.(); }
    if (!state().active || state().active.runId !== active.runId) return;
    state().history.push({ runId: active.runId, sessionId: active.sessionId, startedAt: active.startedAt, endedAt: new Date().toISOString(), durationSeconds: elapsedSeconds, completed: false, rewardEventId: null });
    state().history = state().history.slice(-HISTORY_LIMIT);
    state().stats.earlyStops += 1;
    state().active = null;
    stopTicker();
    persist("recovery-studio-stop");
    leaveFocusToLibrary();
  }

  function reconcileExternalTimer() {
    const active = state().active;
    if (!active) return;
    const globalActive = window.LifeRPGTime?.getActive?.();
    if (globalActive?.id === active.timeActiveId) return;

    const matchingLog = (window.LifeRPGTime?.getEntries?.() || []).slice().reverse().find(entry => {
      if (!entry) return false;
      return entry.startAt === active.startedAt && entry.label === `Recovery Studio · ${SESSIONS[active.sessionId]?.title}`;
    });
    if (!matchingLog) return;

    const elapsedSeconds = Math.max(1, Number(matchingLog.durationSeconds || matchingLog.minutes * 60 || 0));
    if (elapsedSeconds >= active.targetSeconds) completeRun(active, elapsedSeconds);
    else {
      state().history.push({ runId: active.runId, sessionId: active.sessionId, startedAt: active.startedAt, endedAt: matchingLog.endAt || new Date().toISOString(), durationSeconds: elapsedSeconds, completed: false, rewardEventId: null });
      state().history = state().history.slice(-HISTORY_LIMIT);
      state().stats.earlyStops += 1;
      state().active = null;
      stopTicker();
      persist("recovery-studio-external-stop");
      leaveFocusToLibrary();
    }
  }

  function enterFocus(active = state().active) {
    if (!active || !els.active || !window.LifeRPGTrainingFocus?.enter) return false;
    const def = SESSIONS[active.sessionId];
    if (!def) return false;
    if (els.dialog?.open) els.dialog.close();
    return window.LifeRPGTrainingFocus.enter({
      id: "recovery", node: els.active, title: def.title, subtitle: `${def.minutes} min · Recovery Studio`, tone: "dark",
      onExit: () => { render(); if (els.dialog && !els.dialog.open) els.dialog.showModal(); }
    });
  }

  function leaveFocusToLibrary() {
    if (!window.LifeRPGTrainingFocus?.isActive?.("recovery")) return;
    window.setTimeout(() => {
      window.LifeRPGTrainingFocus?.exit?.({ reopen: false });
      render();
      if (els.dialog && !els.dialog.open) els.dialog.showModal();
    }, 40);
  }

  function render() {
    renderDaily();
    renderLibrary();
    renderStats();
    renderActive();
  }

  function renderDaily() {
    if (!els.daily) return;
    const rec = recommendation();
    const def = SESSIONS[rec.sessionId];
    const done = todayCompletedCount() > 0;
    const active = state().active?.sessionId === def.id;
    els.daily.className = `recovery-daily-card-v314m ${rec.tone}`;
    els.daily.innerHTML = `
      <div class="recovery-daily-icon-v314m" aria-hidden="true">${def.icon}</div>
      <div class="recovery-daily-copy-v314m">
        <small>DAILY RECOVERY · OPTIONAL</small>
        <strong>${done ? "You already made space for recovery today ✓" : escapeHtml(rec.heading)}</strong>
        <span>${escapeHtml(rec.reason)}</span>
      </div>
      <button class="${done ? "secondary-button" : "primary-button"}" data-recovery-session-start="${def.id}" type="button">${active ? "Continue" : done ? "Do another" : "Start"} · ${def.minutes} min</button>`;
  }

  function renderLibrary() {
    if (!els.library) return;
    const currentId = state().active?.sessionId || null;
    els.library.innerHTML = Object.values(SESSIONS).map(def => {
      const preview = previewReward(def);
      const active = currentId === def.id;
      const unlocked = sessionUnlocked(def);
      const movementNote = def.intensity === "gentle-movement" ? `<small class="recovery-safety-tag-v314m">gentle movement</small>` : `<small class="recovery-safety-tag-v314m">passive recovery</small>`;
      return `<article class="recovery-session-card-v314m ${active ? "is-active" : ""} ${unlocked ? "" : "is-talent-locked-v314an"}">
        <div class="recovery-session-head-v314m"><span>${unlocked ? def.icon : "🔒"}</span><div><small>${def.minutes} MIN · ${unlocked ? "RECOVERY" : "TALENT CONTENT"}</small><strong>${escapeHtml(def.title)}</strong></div></div>
        <p>${escapeHtml(def.blurb)}</p>
        <div class="recovery-session-meta-v314m">${movementNote}<span>${unlocked ? `+${preview.xp} XP · +${preview.coins} 🪙 · +${app.formatEnergy?.(preview.storyEnergy) ?? preview.storyEnergy} 🔥` : "Unlock in Recovery Talent Tree"}</span></div>
        <button class="${active ? "primary-button" : "secondary-button"}" ${unlocked ? `data-recovery-session-start="${def.id}"` : "disabled"} type="button">${unlocked ? (active ? "Continue session" : "Start session") : "🔒 Locked"}</button>
      </article>`;
    }).join("");
  }

  function renderStats() {
    const s = state();
    const today = todayCompletedCount();
    const copy = `<span><b>${today}</b> today</span><span><b>${s.stats.completed}</b> completed</span><span><b>${Math.round(s.stats.completedMinutes)}</b> recovery min</span>`;
    if (els.stats) els.stats.innerHTML = copy;
    if (els.growthStats) els.growthStats.innerHTML = copy;
    if (els.trainingStats) els.trainingStats.textContent = state().active ? `Session running · ${SESSIONS[state().active.sessionId]?.short || "Recovery"}` : today ? `${today} session${today === 1 ? "" : "s"} today` : `${recommendation().shortLabel}`;
    if (els.quickStatus) els.quickStatus.textContent = state().active ? `Continue ${SESSIONS[state().active.sessionId]?.title || "Recovery session"}` : `${recommendation().shortLabel} · optional today`;
  }

  function renderActive() {
    const active = state().active;
    if (!els.active) return;
    if (!active) {
      stopMedia();
      els.active.classList.add("hidden");
      return;
    }
    const def = SESSIONS[active.sessionId];
    if (!def) return;
    els.active.classList.remove("hidden");
    const elapsed = elapsedForActive(active);
    const reached = elapsed >= active.targetSeconds;
    const phase = currentPhase(def, elapsed);
    const pct = reached ? 100 : Math.max(0, Math.min(100, elapsed / active.targetSeconds * 100));

    if (els.activeIcon) els.activeIcon.textContent = def.icon;
    if (els.activeKicker) els.activeKicker.textContent = reached ? "MINIMUM REACHED" : "RECOVERY STUDIO · IN PROGRESS";
    if (els.activeTitle) els.activeTitle.textContent = def.title;
    if (els.clock) els.clock.textContent = reached ? `+${formatClock(elapsed - active.targetSeconds)}` : formatClock(active.targetSeconds - elapsed);
    if (els.progress) els.progress.style.width = `${pct}%`;
    if (els.phase) els.phase.textContent = reached ? "Rest as long as you want, then finish when you're ready." : phase.label;
    if (els.activeCue) els.activeCue.textContent = reached ? "The full session counts. Overtime is simply extra rest." : phase.cue;
    if (els.finish) els.finish.textContent = reached ? "Finish & claim recovery" : "Stop & log time";
    if (els.abandon) els.abandon.classList.toggle("hidden", reached);
    els.active.classList.toggle("is-media-guided-dz36", Boolean(def.media));
    renderMedia(active, def);

    renderBreathVisual(def, phase, reached);
    if (els.status) {
      els.status.textContent = reached
        ? `Full ${def.minutes}-minute minimum reached. Finishing now will log the exact time and award the Recovery completion once.`
        : `${formatDurationSeconds(elapsed)} elapsed · ${def.minutes} minutes completes this session. Stopping early still logs the time, but not the completion reward.`;
    }
  }

  function currentGlobalTimer(active) {
    const running = window.LifeRPGTime?.getActive?.();
    return running?.id === active?.timeActiveId ? running : null;
  }

  function stopMedia() {
    if (mountedMediaRun === null) return;
    mediaTeardown = true;
    // iframe removal also stops YouTube, without sending or persisting any media bytes.
    if (els.media) els.media.replaceChildren();
    mediaTeardown = false;
    mountedMediaRun = null;
  }

  function renderMedia(active, def) {
    if (!els.media) return;
    const media = def.media;
    if (!media) {
      stopMedia();
      els.media.hidden = true;
      return;
    }
    els.media.hidden = false;
    // Do not rebuild a playing audio/video DOM node every 250ms!
    if (mountedMediaRun === active.runId) {
      const toggle = els.media.querySelector("[data-recovery-media-toggle]");
      const clock = currentGlobalTimer(active);
      if (toggle && clock) toggle.textContent = clock.pausedAt ? "▶ Timer fortsetzen" : "⏸ Timer pausieren";
      return;
    }
    stopMedia();
    mountedMediaRun = active.runId;
    els.media.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "recovery-media-head-dz36";
    const title = document.createElement("strong");
    title.textContent = media.kind === "audio" ? "🎧 Geführtes Audio · Bildschirm darf aus dem Blick" : "▶ Videoanleitung · Positionen direkt ansehen";
    heading.append(title);
    els.media.append(heading);
    if (media.kind === "audio") {
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.preload = "none";
      audio.src = media.url;
      audio.setAttribute("aria-label", "Geführte Meditation abspielen");
      audio.addEventListener("playing", () => {
        if (mediaTeardown || state().active?.runId !== active.runId) return;
        const t = currentGlobalTimer(active);
        if (t?.pausedAt) window.LifeRPGTime?.resumeActive?.();
      });
      const pauseForAudio = () => {
        if (mediaTeardown || state().active?.runId !== active.runId) return;
        const t = currentGlobalTimer(active);
        if (t && !t.pausedAt) window.LifeRPGTime?.pauseActive?.();
      };
      audio.addEventListener("pause", pauseForAudio);
      audio.addEventListener("waiting", pauseForAudio);
      audio.addEventListener("ended", pauseForAudio);
      audio.addEventListener("error", () => { if (state().active?.runId === active.runId) app.showToast?.("Audio kann hier nicht geladen werden. Öffne alternativ das Original bei UCLA Mindful."); });
      els.media.append(audio);
      const note = document.createElement("p");
      note.textContent = "▶ Das tatsächliche Abspielen startet den Timer · ⏸ Pausieren oder Puffern stoppt die Zeit. Danach „Session abschließen“ wählen.";
      els.media.append(note);
    } else {
      const stage = document.createElement("div");
      stage.className = "recovery-video-stage-dz36";
      stage.innerHTML = `<div class="recovery-video-placeholder-dz36"><span>▷</span><p>Video erst nach deinem Klick von YouTube laden.</p><button type="button" class="primary-button" data-recovery-video-load>▶ Video laden</button></div>`;
      els.media.append(stage);
      const note = document.createElement("p");
      note.textContent = "Der Timer beginnt mit „Video laden“. Falls Werbung läuft, das Video puffert oder du pausierst, bitte den Timer ebenfalls pausieren. Ein Videoabschluss wird nicht automatisch behauptet.";
      els.media.append(note);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "secondary-button recovery-timer-toggle-dz36";
      toggle.dataset.recoveryMediaToggle = "";
      toggle.textContent = "⏸ Timer pausieren";
      els.media.append(toggle);
    }
    const credits = document.createElement("p");
    credits.className = "recovery-media-credit-dz36";
    const link = document.createElement("a");
    link.href = media.source;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `Quelle öffnen ↗ · ${media.credit}`;
    credits.append(link);
    if (media.license) {
      const sep = document.createTextNode(" · ");
      const license = document.createElement("a");
      license.href = media.license; license.target = "_blank"; license.rel = "noopener noreferrer";
      license.textContent = "Lizenz";
      credits.append(sep, license);
    }
    els.media.append(credits);
  }

  function loadVideoForActive() {
    const active = state().active;
    const media = SESSIONS[active?.sessionId]?.media;
    if (media?.kind !== "youtube" || !/^[a-zA-Z0-9_-]{11}$/.test(media.videoId)) return;
    const stage = els.media?.querySelector(".recovery-video-stage-dz36");
    if (!stage || stage.querySelector("iframe")) return;
    const iframe = document.createElement("iframe");
    iframe.title = `${SESSIONS[active.sessionId].title} · YouTube`;
    iframe.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.loading = "eager";
    iframe.src = `https://www.youtube-nocookie.com/embed/${media.videoId}?rel=0&playsinline=1&start=${Math.max(0,Math.floor(media.startSeconds||0))}`;
    stage.replaceChildren(iframe);
    // User explicitly loaded the clip; until then no setup/browsing time counts.
    const running = currentGlobalTimer(active);
    if (running?.pausedAt) window.LifeRPGTime?.resumeActive?.();
  }

  function toggleMediaClock() {
    const active = state().active;
    const timer = currentGlobalTimer(active);
    if (!timer) return;
    if (timer.pausedAt) window.LifeRPGTime?.resumeActive?.();
    else window.LifeRPGTime?.pauseActive?.();
    renderActive();
  }

  function renderBreathVisual(def, phase, reached) {
    if (!els.visual) return;
    const breathing = def.kind === "breathing" && !reached;
    els.visual.classList.toggle("is-breathing", breathing);
    els.visual.classList.toggle("is-resting", !breathing);
    els.visual.dataset.phase = phase.key || "rest";
    if (!breathing) {
      els.visual.style.setProperty("--recovery-breath-scale", reached ? "1" : "0.92");
      setRecoveryVisualLabel(reached ? "✓" : def.icon);
      return;
    }
    const progress = Math.max(0, Math.min(1, Number(phase.progress || 0)));
    let scale = 0.78;
    if (phase.key === "inhale") scale = 0.78 + progress * 0.24;
    else if (phase.key === "exhale") scale = 1.02 - progress * 0.24;
    else if (phase.key === "hold-in") scale = 1.02;
    else if (phase.key === "hold-out") scale = 0.78;
    els.visual.style.setProperty("--recovery-breath-scale", scale.toFixed(3));
    setRecoveryVisualLabel(phase.label);
  }

  function setRecoveryVisualLabel(value) {
    if (!els.visual) return;
    let label = els.visual.querySelector(":scope > span");
    if (!label) {
      label = document.createElement("span");
      els.visual.replaceChildren(label);
    }
    if (label.textContent !== String(value ?? "")) label.textContent = String(value ?? "");
  }

  function currentPhase(def, elapsedSeconds) {
    if (def.kind === "breathing") {
      const total = def.phases.reduce((sum, phase) => sum + phase.seconds, 0);
      let within = ((elapsedSeconds % total) + total) % total;
      for (const phase of def.phases) {
        if (within < phase.seconds) return { ...phase, progress: within / phase.seconds };
        within -= phase.seconds;
      }
      return { ...def.phases[0], progress: 0 };
    }

    const elapsed = Math.min(elapsedSeconds, def.minutes * 60 - 0.001);
    let cursor = 0;
    for (const stage of def.stages || []) {
      const [label, seconds, cue] = stage;
      if (elapsed < cursor + seconds) return { key: "stage", label, cue, progress: (elapsed - cursor) / seconds };
      cursor += seconds;
    }
    return { key: "rest", label: "Rest", cue: "Stay here until the timer reaches the minimum.", progress: 1 };
  }

  function recommendation() {
    const checkIn = todayCheckIn();
    if (!checkIn) return { sessionId: "breathing5", tone: "neutral", heading: "A tiny reset is available whenever you want it.", reason: "No check-in yet, so Recovery Studio keeps the suggestion deliberately light.", shortLabel: "5-min breathing" };

    const health = normalizeHealth(checkIn);
    const impact = { none: 0, mild: 1, moderate: 2, strong: 3 }[health.impact] || 0;
    const ill = health.illness === "yes";
    const veryLow = checkIn.energy === "fumes" || checkIn.sleep === "bad";
    const stressed = ["high", "overload"].includes(checkIn.stress);

    if (ill || impact >= 3) return { sessionId: "lieDown15", tone: "high-need", heading: "Your body gets the bigger share of the day today.", reason: "You logged illness or strong physical impact, so the recommendation adds real rest instead of shrinking recovery into a token task.", shortLabel: "15-min quiet rest" };
    if (impact >= 2 || veryLow) return { sessionId: "audioBodyScan13", tone: "need", heading: "A proper pause fits better than another push.", reason: "A guided German audio lets you rest with closed eyes — no need to keep reading instructions.", shortLabel: "13-min guided audio body scan" };
    if (stressed) return { sessionId: "box5", tone: "need", heading: "A short nervous-system downshift is available.", reason: "Today's check-in shows a heavier stress load, so the suggestion stays short, guided and low-demand.", shortLabel: "5-min box breathing" };
    if (impact === 1) return { sessionId: "breathing5", tone: "neutral", heading: "Keep recovery easy and uncomplicated.", reason: "You logged mild physical discomfort, so this suggestion asks for almost nothing beyond five quiet minutes.", shortLabel: "5-min breathing" };
    return { sessionId: "neckShoulders7", tone: "neutral", heading: "A small physical reset could be enough today.", reason: "Your check-in does not call for heavy recovery, so a gentle optional desk-day release is available instead of forced rest.", shortLabel: "7-min gentle release" };
  }

  function todayCheckIn() {
    const planner = app.getState().dailyPlanner;
    const key = localDateKey(new Date());
    return planner?.days?.[key]?.checkIn || null;
  }

  function normalizeHealth(checkIn) {
    const raw = checkIn?.health && typeof checkIn.health === "object" ? checkIn.health : {};
    return {
      impact: ["none", "mild", "moderate", "strong"].includes(raw.impact) ? raw.impact : "none",
      illness: ["yes", "no"].includes(raw.illness) ? raw.illness : "no"
    };
  }

  function previewReward(def) {
    const spec = rewardSpec(def);
    return app.previewActivityReward?.({
      source: "recovery-studio-preview",
      realm: "Recovery",
      capability: "wellbeing",
      xp: spec.xp,
      realmXP: spec.realmXP,
      statXP: spec.statXP,
      coins: spec.coins,
      storyEnergyBase: spec.storyEnergyBase
    }) || { xp: spec.xp, coins: spec.coins, storyEnergy: spec.storyEnergyBase };
  }

  function findRewardForRun(runId) {
    return (app.getState().rewardLedger?.events || []).find(event => event?.source === "recovery-studio" && event?.sourceId === runId) || null;
  }

  function rewardFromEvent(event) {
    return { eventId: event.id, xp: Number(event.xp || 0), realmXP: Number(event.realmXP || 0), statXP: Number(event.statXP || 0), coins: Number(event.coins || 0), storyEnergy: Number(event.storyEnergy || 0) };
  }

  function todayCompletedCount() {
    const key = localDateKey(new Date());
    return (app.getState().rewardLedger?.events || []).filter(event => event?.source === "recovery-studio" && !event.duplicate && localDateKey(new Date(event.at || 0)) === key).length;
  }

  function todayRecoveryCoins() {
    const key = localDateKey(new Date());
    return (app.getState().rewardLedger?.events || []).filter(event => event?.source === "recovery-studio" && !event.duplicate && localDateKey(new Date(event.at || 0)) === key).reduce((sum, event) => sum + Math.max(0, Number(event.coins || 0)), 0);
  }

  function elapsedForActive(active) {
    const global = window.LifeRPGTime?.getActive?.();
    if (global?.id === active.timeActiveId) return Math.max(0, Number(window.LifeRPGTime?.getElapsedSeconds?.() || 0));
    const startMs = new Date(active.startedAt || 0).getTime();
    return Number.isFinite(startMs) ? Math.max(0, Math.floor((Date.now() - startMs) / 1000)) : 0;
  }

  function persist(source) {
    app.saveState({ source });
    render();
    app.renderAll?.();
  }

  function startTicker() {
    if (ticker) return;
    ticker = window.setInterval(() => {
      if (!state().active) { stopTicker(); return; }
      reconcileExternalTimer();
      renderActive();
    }, 250);
  }

  function stopTicker() {
    if (!ticker) return;
    clearInterval(ticker);
    ticker = null;
  }

  function localDateKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (!Number.isFinite(d.getTime())) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function formatDurationSeconds(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return minutes ? `${minutes}m ${secs}s` : `${secs}s`;
  }

  function floor2(value) { return Math.floor(Number(value || 0) * 100) / 100; }
  function byId(id) { return document.getElementById(id); }
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char])); }

  function questRoutine(role) {
    const def=SESSIONS.stretch10;
    if (!def || !sessionUnlocked(def)) return null;
    const mobility=role==="mobility-break";
    // Reuse the studio's gentle movement instructions; the shortened option uses
    // five actual minutes from the same existing routine, not a second reward path.
    const stages=mobility ? def.stages.slice(0,4).map(([name,seconds,tip])=>[name,Math.min(seconds,300),tip]) : def.stages;
    if(mobility) stages.push(["Finish",45,def.stages.at(-1)[2]]);
    return {kind:"routine",id:mobility?"stretch10-mobility5":def.id,label:mobility?"5-minute gentle mobility":"10-Minute Guided Stretch",minutes:mobility?5:def.minutes,units:mobility?5:def.minutes,
      goal:"Follow the steps at a comfortable pace; stop if anything hurts.",steps:stages.map(([name,seconds,tip])=>({name,seconds,tip}))};
  }

  window.LifeRPGRecoveryStudio = { questRoutine,
    version: VERSION,
    open: openDialog,
    start: startSession,
    getRecommendation: () => ({ ...recommendation() }),
    getState: () => ({ ...state(), active: state().active ? { ...state().active } : null })
  };
})();
