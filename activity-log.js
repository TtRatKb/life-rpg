(() => {
  "use strict";

  const app = window.LifeRPGApp;
  if (!app?.getState) return;

  const TIME_CATEGORY_META = {
    school: { label: "School", icon: "🏫", multiplier: 1 },
    work_home: { label: "Work at home", icon: "💻", multiplier: 1 },
    focus: { label: "Focus work", icon: "🎯", multiplier: 1 },
    life_admin: { label: "Life / admin", icon: "🧺", multiplier: 0.55 },
    hobby: { label: "Hobby", icon: "🎨", multiplier: 0 },
    gaming: { label: "Gaming", icon: "🎮", multiplier: 0 },
    reading: { label: "Reading", icon: "📚", multiplier: 0 },
    recovery: { label: "Recovery / rest", icon: "🌿", multiplier: 0 },
    other: { label: "Other", icon: "◇", multiplier: 0 }
  };

  // Existing School receipts are derived from the reward ledger; they must NOT
  // produce another reward or a second entry in this Activity history.
  const SCHOOL_SKILLS = Object.freeze({
    "lesson-prepared": "lesson-design-preparation",
    "lesson-reflected": "assessment-feedback",
    "preparation-completed": "professional-organization",
    "assessment-analyzed": "assessment-feedback",
    "sequence-planned": "lesson-design-preparation",
    "assessment-filed": "lesson-design-preparation",
    "assessment-corrected": "assessment-feedback",
    "assessment-makeup-scheduled": "professional-organization",
    "assessment-makeup-written": "professional-organization",
    "assessment-competency-raster": "assessment-feedback",
    "assessment-returned": "assessment-feedback"
  });

  const FILTERS = [
    ["all", "All"],
    ["time", "Time"],
    ["habit", "Habits"],
    ["quest", "Quests"],
    ["home", "Home · Quick Actions"],
    ["journal", "Journal"],
    ["library", "Books & Games"],
    ["knowledge", "Knowledge Workshop"],
    ["adventure", "Adventures"],
    ["japanese", "Japanese"],
    ["language", "Lexicon Lab"],
    ["recovery", "Recovery"],
    ["achievement", "Achievements"],
    ["other", "Other"]
  ];

  let selectedDate = todayKey();
  let activeFilter = "all";
  let searchText = "";
  let initialized = false;
  const els = {};

  init();

  function init() {
    cacheEls();
    if (!els.page) return;
    bind();
    initialized = true;
    render();
    window.addEventListener("life-rpg:render", () => {
      if (els.page.classList.contains("active")) render();
    });
    window.addEventListener("life-rpg:state-saved", () => {
      if (els.page.classList.contains("active")) render();
    });
  }

  function cacheEls() {
    Object.assign(els, {
      page: byId("view-activity"),
      dateLabel: byId("activityDateLabel"),
      dateInput: byId("activityDateInput"),
      prev: byId("activityPrevDay"),
      next: byId("activityNextDay"),
      today: byId("activityTodayButton"),
      filterBar: byId("activityFilterBar"),
      search: byId("activitySearch"),
      list: byId("activityLedgerList"),
      empty: byId("activityLedgerEmpty"),
      count: byId("activitySummaryCount"),
      time: byId("activitySummaryTime"),
      xp: byId("activitySummaryXp"),
      energy: byId("activitySummaryEnergy"),
      coins: byId("activitySummaryCoins"),
      historyHint: byId("activityHistoryHint")
    });
  }

  function bind() {
    document.querySelectorAll('[data-view="activity"], [data-view-target="activity"]').forEach(button => {
      button.addEventListener("click", () => window.setTimeout(render, 0));
    });
    els.prev?.addEventListener("click", () => shiftDay(-1));
    els.next?.addEventListener("click", () => shiftDay(1));
    els.today?.addEventListener("click", () => { selectedDate = todayKey(); syncDateControls(); render(); });
    els.dateInput?.addEventListener("change", () => {
      if (!isDateKey(els.dateInput.value)) return;
      selectedDate = els.dateInput.value;
      syncDateControls();
      render();
    });
    els.filterBar?.addEventListener("click", event => {
      const button = event.target.closest("[data-activity-filter]");
      if (!button) return;
      activeFilter = button.dataset.activityFilter || "all";
      render();
    });
    els.search?.addEventListener("input", () => {
      searchText = String(els.search.value || "").trim().toLowerCase();
      renderListOnly();
    });
  }

  function shiftDay(delta) {
    const date = dateFromKey(selectedDate);
    date.setDate(date.getDate() + delta);
    const next = dateKey(date);
    if (next > todayKey()) return;
    selectedDate = next;
    syncDateControls();
    render();
  }

  function render() {
    if (!initialized) return;
    syncDateControls();
    const rows = collectRows(selectedDate);
    const rewardEvents = rewardEventsForDate(selectedDate);
    const totals = rewardEvents.reduce((acc, event) => {
      acc.xp += number(event.xp);
      acc.storyEnergy += number(event.storyEnergy);
      acc.coins += number(event.coins);
      return acc;
    }, { xp: 0, storyEnergy: 0, coins: 0 });
    const totalMinutes = timeEntriesForDate(selectedDate).reduce((sum, entry) => sum + number(entry.minutes), 0);

    if (els.count) els.count.textContent = String(rows.length);
    if (els.time) els.time.textContent = formatDuration(totalMinutes);
    if (els.xp) els.xp.textContent = `+${Math.round(totals.xp)}`;
    if (els.energy) els.energy.textContent = `+${app.formatEnergy?.(totals.storyEnergy) ?? trim(totals.storyEnergy)}`;
    if (els.coins) els.coins.textContent = `+${Math.round(totals.coins)}`;

    renderFilters(rows);
    renderList(rows);
    renderHistoryHint(rows, rewardEvents);
  }

  function renderListOnly() {
    const rows = collectRows(selectedDate);
    renderFilters(rows);
    renderList(rows);
  }

  function syncDateControls() {
    const date = dateFromKey(selectedDate);
    const today = selectedDate === todayKey();
    if (els.dateInput) {
      els.dateInput.value = selectedDate;
      els.dateInput.max = todayKey();
    }
    if (els.dateLabel) {
      els.dateLabel.textContent = today
        ? "Today"
        : date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
    }
    if (els.next) els.next.disabled = today;
    if (els.today) els.today.classList.toggle("hidden", today);
  }

  function renderFilters(rows) {
    if (!els.filterBar) return;
    const counts = rows.reduce((map, row) => {
      map[row.category] = (map[row.category] || 0) + 1;
      return map;
    }, {});
    els.filterBar.innerHTML = FILTERS.map(([key, label]) => {
      const count = key === "all" ? rows.length : number(counts[key]);
      return `<button type="button" class="activity-filter-chip-v314 ${activeFilter === key ? "active" : ""}" data-activity-filter="${key}"><span>${esc(label)}</span><b>${count}</b></button>`;
    }).join("");
  }

  function renderList(rows) {
    if (!els.list) return;
    const visible = rows.filter(row => {
      if (activeFilter !== "all" && row.category !== activeFilter) return false;
      if (!searchText) return true;
      return `${row.title} ${row.detail || ""} ${row.sourceLabel || ""}`.toLowerCase().includes(searchText);
    });
    els.empty?.classList.toggle("hidden", visible.length > 0);
    els.list.innerHTML = visible.map(rowMarkup).join("");
  }

  function renderHistoryHint(rows, rewardEvents) {
    if (!els.historyHint) return;
    const hasUnknown = rows.some(row => row.rewardKnown === false);
    const migrated = rewardEvents.some(event => event?.migrated);
    if (hasUnknown) {
      els.historyHint.innerHTML = `<span>ℹ</span><p><strong>Some older activity predates exact reward tracking.</strong> The action is shown because the log still exists, but Life RPG will not invent an XP / Story Energy / Coin amount it cannot prove.</p>`;
      els.historyHint.classList.remove("hidden");
      return;
    }
    if (migrated) {
      els.historyHint.innerHTML = `<span>✓</span><p><strong>Older rewards reconstructed from saved logs.</strong> Migrated entries use the reward amounts that were stored with those original actions.</p>`;
      els.historyHint.classList.remove("hidden");
      return;
    }
    els.historyHint.classList.add("hidden");
  }

  function rowMarkup(row) {
    const reward = row.reward || emptyReward();
    const hasMainReward = reward.xp || reward.storyEnergy || reward.coins;
    const rawReduced = reward.rawStoryEnergy > reward.storyEnergy + 0.001;
    const growth = [];
    const school = row.source === "schulcockpit-completion" && !row.duplicate;
    if (reward.realmXP) growth.push(`+${trim(reward.realmXP)} ${row.realm || "Realm"}${school ? " Realm" : row.source === "kotoba-dungeon" ? " Realm" : ""} XP`);
    // Canonical Skill event ledger: same transaction, no invented second reward.
    // Also works for generated rows (quests, habits, time, book/game logs).
    const skill = skillPracticeForRow(row);
    if (skill?.skillId && number(skill.xp) > 0)
      growth.push(`+${trim(skill.xp)} ${skill.label} Skill XP`);
    if (reward.statXP) growth.push(`+${trim(reward.statXP)} ${capabilityLabel(row.capability)}${row.source === "kotoba-dungeon" ? " Skill" : ""} XP`);
    const rewardMarkup = row.rewardKnown === false
      ? `<span class="activity-reward-pill-v314 muted">Reward unavailable</span>`
      : row.giftReward
        ? `<span class="activity-reward-pill-v314 gift">${esc(row.giftReward.icon || "🎁")} ${esc(row.giftReward.name || "Gift Find")}</span>`
        : hasMainReward
          ? `${reward.xp ? `<span class="activity-reward-pill-v314 xp">+${trim(reward.xp)} ${row.source === "kotoba-dungeon" || school ? "Character XP" : "XP"}</span>` : ""}${reward.storyEnergy ? `<span class="activity-reward-pill-v314 energy">+${app.formatEnergy?.(reward.storyEnergy) ?? trim(reward.storyEnergy)} 🔥</span>` : ""}${reward.coins ? `<span class="activity-reward-pill-v314 coins">+${trim(reward.coins)} 🪙</span>` : ""}`
          : `<span class="activity-reward-pill-v314 muted">No direct reward</span>`;
    const flags = [];
    if (row.duplicate) flags.push("Already counted elsewhere");
    if (row.migrated) flags.push("Migrated history");
    if (window.LifeRPGSkills && !row.duplicate && !skill &&
        (row.source === "external" || ["time", "habit", "quest"].includes(row.category)))
      flags.push("Skill not identifiable · choose a concrete Skill for future free-text actions");
    if (rawReduced && row.source !== "kotoba-dungeon") flags.push(`${app.formatEnergy?.(reward.rawStoryEnergy) ?? trim(reward.rawStoryEnergy)} 🔥 base before diminishing returns`);
    if (row.source === "kotoba-dungeon" && !reward.rawStoryEnergy) flags.push("Story Energy: Rest gesammelt");
    if (row.source === "kotoba-dungeon" && rawReduced) flags.push(`Story Energy: ${reward.rawStoryEnergy.toFixed(2)} Basis → ${reward.storyEnergy.toFixed(2)} erhalten`);

    return `<article class="activity-ledger-row-v314 ${row.duplicate ? "is-deduped" : ""}">
      <div class="activity-ledger-time-v314"><strong>${esc(formatTime(row.at))}</strong><small>${esc(row.sourceLabel || categoryLabel(row.category))}</small></div>
      <div class="activity-ledger-icon-v314" aria-hidden="true">${row.icon || "✦"}</div>
      <div class="activity-ledger-main-v314">
        <div class="activity-ledger-title-v314"><div><strong>${esc(row.title)}</strong>${row.detail ? `<p>${esc(row.detail)}</p>` : ""}</div><div class="activity-reward-pills-v314">${rewardMarkup}</div></div>
        ${growth.length ? `<div class="activity-growth-line-v314">Growth · ${growth.map(esc).join(" · ")}</div>` : ""}
        ${flags.length ? `<div class="activity-ledger-flags-v314">${flags.map(flag => `<span>${esc(flag)}</span>`).join("")}</div>` : ""}
        ${row.why ? `<details class="activity-why-v314"><summary>${row.source === "kotoba-dungeon" ? "Warum diese Belohnung?" : "Why this amount?"}</summary><div>${row.why}</div></details>` : ""}
      </div>
    </article>`;
  }

  function collectRows(key) {
    const root = app.getState();
    const events = rewardEventsForDate(key);
    const eventById = new Map(events.map(event => [event.id, event]));
    const consumed = new Set();
    const rows = [];

    const takeEvent = (id, fallbackSource = null, fallbackSourceId = null) => {
      let event = id ? eventById.get(id) : null;
      if (!event && fallbackSourceId) event = events.find(item => !consumed.has(item.id) && item.sourceId === fallbackSourceId && (!fallbackSource || item.source === fallbackSource));
      if (event?.id) consumed.add(event.id);
      return event || null;
    };

    // Time is logged even when a category intentionally pays no direct time reward.
    timeEntriesForDate(key).forEach(entry => {
      const event = takeEvent(entry.rewardEventId, "time", entry.id);
      rows.push(timeRow(entry, event, key));
    });

    // Task progress without a time log is still meaningful history, but never new XP.
    // Task progress linked to time is already displayed inside its canonical time row.
    const taskLogs = root.taskProjectsV1?.taskActivityV1 || [];
    const liveTimeIds = new Set((root.timeTracking?.entries||[]).map(e=>e.id));
    taskLogs.filter(item => (!item.timeEntryId || !liveTimeIds.has(item.timeEntryId)) &&
      dateKey(new Date(item.at || 0)) === key).forEach(item => {
      const text = item.status === "done" ? "✓ Wirklich abgeschlossen" : item.status === "reopen" ? "↺ Wieder geöffnet" : "↳ Zwischenstand";
      rows.push({
        id: 'task-progress-' + item.id, at: item.at, category: "quest", icon: "✎",
        sourceLabel: "Meine Aufgaben · Fortschritt", title: item.title || "Aufgabe",
        detail: text + (item.note ? ' · ' + item.note : '') + (item.projectTitle ? ' · ' + item.projectTitle : ''),
        reward: emptyReward(), rewardKnown: true, duplicate: false,
        why: '<p>Dieser Fortschritt wurde ohne Zeitlog festgehalten. Es wurde keine Arbeitszeit und keine zusätzliche Belohnung erzeugt.</p>'
      });
    });

    // Legacy native task completions predate taskActivityV1. Keep them findable
    // without inventing history, time, or a second reward.
    const allLegacy=[...(root.taskProjectsV1?.inbox||[]),...(root.taskProjectsV1?.projects||[]).flatMap(p=>(p.tasks||[]).map(t=>({...t,projectTitle:p.title})))];
    allLegacy.filter(t=>t.doneAt&&dateKey(new Date(t.doneAt))===key&&!taskLogs.some(log=>log.taskId===t.id&&log.status==='done')).forEach(t=>{
      rows.push({id:'legacy-task-'+t.id,at:t.doneAt,category:'quest',icon:'✓',sourceLabel:'Meine Aufgaben · früher erledigt',
        title:t.title||'Aufgabe',detail:'✓ Früher als erledigt markiert'+(t.projectTitle?' · '+t.projectTitle:''),
        reward:emptyReward(),rewardKnown:true,duplicate:false,
        why:'<p>Diese Aufgabe wurde bereits vor der Fortschrittshistorie abgehakt. Die ursprüngliche Erledigung bleibt unverändert; weder Minuten noch XP wurden nachträglich erfunden.</p>'});
    });

    // Habit completions.
    const habits = root.habits?.items || [];
    (root.habits?.completions || []).filter(log => String(log.date || dateKey(new Date(log.timestamp || 0))) === key).forEach(log => {
      const habit = habits.find(item => item.id === log.habitId);
      const event = takeEvent(log.rewardEventId, "habit", `${log.habitId}:${log.date}`);
      rows.push({
        id: `habit-${log.id || log.habitId}-${log.date}`, skillEventId: `habit:${log.id || `${log.habitId}:${log.date || log.timestamp}`}`, rewardEventId: event?.id || null,
        at: log.loggedAt || (log.timestamp ? new Date(log.timestamp).toISOString() : `${key}T12:00:00`),
        category: "habit", icon: "❀", sourceLabel: "Habit",
        title: habit?.name || event?.label || "Habit completed",
        detail: `${humanEffort(log.effort || habit?.effort)}${number(log.rewardStreakAfter || log.streakAfter) ? ` · ${number(log.rewardStreakAfter || log.streakAfter)} day reward streak` : ""}`,
        reward: event ? rewardFromEvent(event) : rewardFromLog(log), rewardKnown: Boolean(event || hasRewardFields(log)),
        realm: event?.realm || habit?.realm || null, capability: event?.capability || log.stat || null,
        duplicate: Boolean(event?.duplicate || log.deduped), migrated: Boolean(event?.migrated),
        why: event?.duplicate ? dedupeWhy(event) : null
      });
    });

    // Quest completions.
    (root.completionLog || []).filter(log => dateKey(new Date(log.at || 0)) === key).forEach(log => {
      const quest = app.getQuestById?.(log.questId) || null;
      const event = takeEvent(log.rewardEventId, "quest", log.questId || null);
      const units = number(log.units);
      const unitLabel = quest?.unitLabel || "units";
      rows.push({
        id: `quest-${log.id || log.rewardEventId || Math.random()}`, skillEventId: `quest:${log.id || `${log.questId}:${log.at}`}`, rewardEventId: event?.id || null,
        at: log.at || event?.at || `${key}T12:00:00`, category: "quest", icon: "☷", sourceLabel: "Quest",
        title: log.questName || quest?.name || event?.label || "Quest progress",
        detail: log.nativeActionKey
          ? `${units ? `${trim(units)} ${units === 1 ? singularUnit(unitLabel) : unitLabel} · ` : ""}completed via guided/in-app activity · rewards credited on the native activity`
          : (units ? `${trim(units)} ${units === 1 ? singularUnit(unitLabel) : unitLabel} logged${event?.duplicate ? " · linked activity already rewarded" : ""}` : "Quest completion logged"),
        reward: event ? rewardFromEvent(event) : rewardFromLog(log), rewardKnown: Boolean(event || hasRewardFields(log)),
        realm: event?.realm || log.realm || quest?.realm || null, capability: event?.capability || log.stat || quest?.stat || null,
        duplicate: Boolean(event?.duplicate || log.deduped), migrated: Boolean(event?.migrated), why: event?.duplicate ? dedupeWhy(event) : null
      });
    });

    // External / quick-chain completions.
    (root.externalCompletionLog || []).filter(log => dateKey(new Date(log.at || 0)) === key).forEach(log => {
      const event = takeEvent(log.rewardEventId, "external", log.id || null);
      rows.push({
        id: `external-${log.id || log.rewardEventId || Math.random()}`, rewardEventId: event?.id || null, at: log.at || event?.at || `${key}T12:00:00`,
        category: "quest", icon: "✓", sourceLabel: "Quick log", title: log.name || event?.label || "Quick action",
        detail: log.realm ? `${log.realm} · quick completion${log.skillId ? " · Skill explicitly selected" : ""}` : "Quick completion",
        reward: event ? rewardFromEvent(event) : rewardFromLog(log), rewardKnown: Boolean(event || hasRewardFields(log)),
        realm: event?.realm || log.realm || null, capability: event?.capability || log.stat || null,
        duplicate: Boolean(event?.duplicate || log.deduped), migrated: Boolean(event?.migrated), why: event?.duplicate ? dedupeWhy(event) : null
      });
    });

    // Journal reflection: combine base + depth milestones into one readable row per day.
    const journalEntry = root.journal?.entries?.[key] || null;
    const journalEvents = events.filter(event => ["journal-reflection-base", "journal-reflection-effort", "journal-reflection-field-effort"].includes(event.source));
    journalEvents.forEach(event => consumed.add(event.id));
    if (hasReflection(journalEntry) || journalEvents.length) {
      const rewards = sumRewards(journalEvents);
      const chars = journalCharacterCount(journalEntry) || Math.max(0, ...journalEvents.map(event => number(event.metadata?.journalCharacters)));
      rows.push({
        id: `journal-${key}`, at: latestAt(journalEvents) || journalEntry?.updatedAt || `${key}T20:00:00`, category: "journal", icon: "🌸", sourceLabel: "Journal",
        title: "Daily reflection", detail: `${chars} characters${journalEvents.length > 1 ? ` · ${journalEvents.length - 1} depth reward${journalEvents.length === 2 ? "" : "s"} reached` : ""}`,
        reward: rewards, rewardKnown: journalEvents.length > 0, realm: journalRealmLabel(journalEvents), capability: "wellbeing",
        duplicate: false, migrated: journalEvents.some(event => event.migrated),
        why: journalEvents.length ? journalWhy(journalEvents, chars) : `<p>This reflection exists in the save, but it predates the exact Journal reward events Life RPG can verify.</p>`
      });
    }

    // Reading logs.
    const books = window.LifeRPGLibraryDuplicates?.historicalBooks(root) || root.bookLibrary?.items || [];
    (root.bookLibrary?.logs || []).filter(log => String(log.date || dateKey(new Date(log.at || 0))) === key).forEach(log => {
      const book = books.find(item => item.id === log.bookId);
      const event = takeEvent(log.rewardEventId, "library", log.originalBookId || log.bookId || null);
      const detailBits = [];
      if (number(log.pages)) detailBits.push(`${trim(log.pages)} pages`);
      if (number(log.minutes)) detailBits.push(formatDuration(log.minutes));
      if (log.chapter) detailBits.push("chapter logged");
      rows.push({
        id: `book-${log.id || Math.random()}`, skillEventId: `book:${log.id || `${log.originalBookId||book?.id}:${log.at || log.createdAt}`}`, rewardEventId: event?.id || null, at: toIso(log.at) || event?.at || `${key}T12:00:00`, category: "library", icon: "📚", sourceLabel: "Reading",
        title: log.originalBookTitle || book?.title || event?.label || "Reading session", detail: detailBits.join(" · ") || "Reading progress logged",
        reward: event ? rewardFromEvent(event) : rewardFromLog(log), rewardKnown: Boolean(event || hasRewardFields(log)), realm: event?.realm || null, capability: event?.capability || "knowledge",
        duplicate: Boolean(event?.duplicate || log.deduped), migrated: Boolean(event?.migrated), why: event?.duplicate ? dedupeWhy(event) : null
      });
    });

    // Game sessions.
    const games = root.gameLibrary?.items || [];
    (root.gameLibrary?.logs || []).filter(log => String(log.date || dateKey(new Date(log.at || 0))) === key).forEach(log => {
      const game = games.find(item => item.id === log.gameId);
      const steamImported = Boolean(log.steamImported || log.source === "steam-playtime");
      const event = takeEvent(log.rewardEventId, steamImported ? "steam-playtime" : "game", steamImported ? null : (log.gameId || null));
      const amount = number(log.amount || (log.trackingMode === "minutes" ? log.minutes : 0));
      const unit = log.unitLabel || trackingUnitFallback(log.trackingMode);
      const skillXp = number(log.skillXpOverride);
      const covered = number(log.steamManualCoveredMinutes);
      const detail = steamImported
        ? `${formatDuration(number(log.minutes))} newly detected since the previous Steam baseline${covered ? ` · ${formatDuration(covered)} of the Steam delta was already covered by local logs` : ""}${skillXp ? ` · +${trim(skillXp)} Skill XP` : ""} · sync interval, not an exact session timestamp`
        : `${amount ? `${trim(amount)} ${amount === 1 ? singularUnit(unit) : unit}` : "Session"}${number(log.minutes) && log.trackingMode !== "minutes" ? ` · ${formatDuration(log.minutes)} real time` : ""}`;
      rows.push({
        id: `game-${log.id || Math.random()}`, skillEventId: `${steamImported ? "steam-playtime" : "game"}:${log.id || `${game?.id}:${log.at || log.createdAt}`}`, rewardEventId: event?.id || null, at: toIso(log.at) || event?.at || `${key}T12:00:00`, category: "library", icon: "🎮", sourceLabel: steamImported ? "Steam playtime" : "Game session",
        title: game?.title || event?.label || "Game session", detail,
        reward: event ? rewardFromEvent(event) : rewardFromLog(log), rewardKnown: Boolean(event || hasRewardFields(log)), realm: event?.realm || (steamImported ? ((game?.role === "japanese") ? "Japanese" : "Hobbies") : null), capability: event?.capability || null,
        duplicate: Boolean(event?.duplicate || log.deduped), migrated: Boolean(event?.migrated), why: event?.duplicate ? dedupeWhy(event) : steamImported ? steamPlaytimeWhy(event, log, game) : gameSessionWhy(event, log)
      });
    });

    // Side Adventure progress.
    const adventures = root.sideAdventures?.items || [];
    (root.sideAdventures?.logs || []).filter(log => String(log.date || dateKey(new Date(log.at || 0))) === key).forEach(log => {
      const adventure = adventures.find(item => item.id === log.adventureId);
      const event = takeEvent(log.rewardEventId, "adventure", log.adventureId || null);
      const detail = log.roadmapStepLabel
        ? `Step · ${log.roadmapStepLabel}${number(log.elapsedMinutes) ? ` · ${formatDuration(log.elapsedMinutes)}` : ""}`
        : `${trim(number(log.progressBefore))}% → ${trim(number(log.progressAfter))}%`;
      rows.push({
        id: `adventure-${log.id || Math.random()}`, rewardEventId: event?.id || null, at: toIso(log.at) || event?.at || `${key}T12:00:00`, category: "adventure", icon: "✧", sourceLabel: "Side Adventure",
        title: adventure?.name || event?.label || "Adventure progress", detail,
        reward: event ? rewardFromEvent(event) : rewardFromLog(log), rewardKnown: Boolean(event || hasRewardFields(log)), realm: event?.realm || adventure?.realm || null, capability: event?.capability || null,
        duplicate: Boolean(event?.duplicate || log.deduped), migrated: Boolean(event?.migrated), why: event?.duplicate ? dedupeWhy(event) : null
      });
    });

    // Stewardship fingerprints exist even when the daily upkeep cap meant the
    // item received zero reward. Surface those too, so adding a Book/Game/Habit
    // never vanishes from the audit trail just because today's cap was full.
    Object.entries(root.stewardship?.fingerprints || {}).forEach(([fingerprint, record]) => {
      if (!record?.firstSeenAt || dateKey(new Date(Number(record.firstSeenAt))) !== key) return;
      const rewardEvent = events.find(event => event?.source === "stewardship" && event?.sourceId === fingerprint);
      if (rewardEvent) return;
      const type = String(record.type || "item");
      const category = type === "habit" ? "habit" : type === "adventure" ? "adventure" : ["book", "game", "gameDetails", "gameSteam"].includes(type) ? "library" : "other";
      const typeLabel = ({ book: "Book added", game: "Game added", gameDetails: "Game details", gameSteam: "Steam curation", habit: "Habit added", adventure: "Adventure added" }[type] || "System upkeep");
      const icon = ({ book: "📚", game: "🎮", gameDetails: "🎮", gameSteam: "🏆", habit: "❀", adventure: "✧" }[type] || "🗂️");
      rows.push({
        id: `stewardship-zero-${fingerprint}`, at: new Date(Number(record.firstSeenAt)).toISOString(), category, icon, sourceLabel: "Stewardship",
        title: `${typeLabel} · ${record.label || "New entry"}`, detail: "Saved successfully · stewardship reward cap already full",
        reward: emptyReward(), rewardKnown: true, realm: null, capability: null, duplicate: false, migrated: false,
        why: `<p>The item <strong>was logged</strong>. It paid 0 here because Life RPG's small daily stewardship cap had already been used. The cap limits database-maintenance farming; it does not erase the activity from this ledger.</p>`
      });
    });

    // On-demand Home actions are always auditable, even when a linked native/Quest
    // activity already paid the reward, or when a prior direct ledger event was pruned.
    (root.homeQuickActionsV1?.entries || []).filter(log => !log?.undone && dateKey(new Date(log.at || 0)) === key).forEach(log => {
      const event = takeEvent(log.rewardEventId, "home-quick-action", log.id);
      const linked = Boolean(log.linkedRewardEventId);
      rows.push({
        id: `home-quick-${log.id}`, rewardEventId: event?.id || null, at: log.at, category: "home", icon: "🏠", source: "home-quick-action", sourceLabel: "Haushalt · Schnell loggen",
        title: log.label || "Haushaltsaufgabe", detail: linked ? "Erledigt · bereits über Quest/Timer belohnt" : "Erledigt · nach Bedarf · keine geschätzten Minuten",
        reward: event ? rewardFromEvent(event) : (linked ? emptyReward() : rewardFromLog(log.reward || {})),
        rewardKnown: true, realm: "Home", capability: "wellbeing", duplicate: linked || Boolean(event?.duplicate), migrated: false,
        why: linked ? `<p>Diese Tätigkeit wurde erfasst, aber der direkte Reward war bereits durch den zugehörigen Quest-/Timer-Eintrag gutgeschrieben. Kein zweiter Payout.</p>` : `<p>Haushaltsaktion nach Bedarf. Die ersten vier Home-Quick-Actions des Tages erhalten 2 Character/Home XP; weitere echte Aktionen je 1 XP. Neue abgeschlossene Home-Quick-Actions trainieren seit DZ50 den passenden Home-Skill mit 4 Skill-XP, ältere Einträge behalten ihre ursprünglichen Werte. Dazu kommen 1 Coin und eine kleine Energy-Basis. Es werden keine Minuten erfunden.</p>`
      });
    });

    // Knowledge Workshop time is real, explicitly recorded active-editor time.
    // This aggregate row is informational: its 5/10/20-minute bonuses are
    // independent canonical reward transactions shown immediately below it.
    (root.knowledgeWorkshopV1?.documents || []).forEach(doc => {
      const info = doc?.timeByDay?.[key], secs = number(info?.seconds);
      if (secs < 1) return;
      rows.push({
        id: `knowledge-session-${doc.id}-${key}`, at: info.lastAt || `${key}T00:00:00`,
        category: "knowledge", source: "knowledge-workshop-session", icon: "✎",
        sourceLabel: "Knowledge Workshop · bearbeitet", title: doc.title || "Unbenannte Wissensnotiz",
        detail: `${Math.floor(secs / 60)} Min. ${Math.floor(secs % 60)} Sek. aktive Workshop-Zeit · ${number(info.readingSeconds) ? "inkl. Lesemodus" : "Schreibmodus"} · Tageszusammenfassung`,
        reward: emptyReward(), rewardKnown: true, realm: "Knowledge", capability: "knowledge", duplicate: false,
        why: `<p>Die Zeit entstand beim Schreiben oder im ausdrücklich gestarteten Lesemodus. Ein verborgenes Fenster und eine längere Schreibpause zählen nicht weiter. Die eigentlichen XP-/Coin-Auszahlungen sind als getrennte, eindeutig identifizierte Knowledge-Workshop-Ereignisse sichtbar. Läuft der normale Focus Dock bereits, vergütet er die Zeit und der Workshop zahlt dafür nicht noch einmal Zeit-XP.</p>`
      });
    });

    // Every remaining reward transaction still gets a row: stewardship, check-in,
    // achievements, game goals, Sudoku, finish bonuses, etc.
    events.filter(event => !consumed.has(event.id)).forEach(event => rows.push(genericRewardRow(event)));

    return rows.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  }

  function timeRow(entry, event, key) {
    const meta = TIME_CATEGORY_META[entry.categoryId] || TIME_CATEGORY_META.other;
    const reward = event ? rewardFromEvent(event) : (entry.reward ? {
      xp: number(entry.reward.xp), realmXP: number(entry.reward.realmXP), statXP: number(entry.reward.statXP), coins: number(entry.reward.coins), storyEnergy: number(entry.reward.storyEnergy), rawStoryEnergy: number(entry.reward.rawStoryEnergy ?? entry.reward.storyEnergy)
    } : emptyReward());
    const beforeEffective = effectiveMinutesBefore(entry, key);
    const effective = number(entry.minutes) * meta.multiplier;
    const focusBonus = number(event?.metadata?.focusCompletionBonus);
    const links = Array.isArray(entry.taskLinks) ? entry.taskLinks.filter(x=>x&&x.taskId) : [];
    const linkedDetail = links.length ? ' · Aufgaben: '+links.map(x=>(x.status==='done'?'✓ ':'↳ ')+String(x.title||x.taskId)+(x.note?' · '+String(x.note):'')).join(' | ') : '';
    const detail = `${formatDuration(entry.minutes)} · ${meta.label}${entry.subcategory ? ` / ${entry.subcategory}` : ""}${entry.mode === "focus" ? " · Focus timer" : entry.mode === "action" ? " · Action timer" : entry.mode === "manual" ? " · Manual log" : ""}${linkedDetail}`;
    let why = `<p><strong>${formatDuration(entry.minutes)}</strong> was logged to Life Rhythm.</p>`;
    if (links.length) why += `<p>Diese ${links.length} Aufgabe(n) wurden diesem bestehenden Zeitlog zugeordnet. Die Minuten wurden nicht pro Aufgabe neu gezählt, und die Aufgabenzuordnung hat keine zusätzlichen XP erzeugt.</p>`;
    if (meta.multiplier <= 0) {
      why += `<p>This time category intentionally has <strong>no direct time-farming reward</strong>. Any linked Quest, Book, Game, Adventure, or Recovery action can still reward its own completion separately.</p>`;
    } else {
      why += `<p>Direct time rewards use <strong>${trim(meta.multiplier)}×</strong> weighting here: ${trim(entry.minutes)} real min → <strong>${trim(effective)} effective reward min</strong>. Before this block, ${trim(beforeEffective)} effective min had already been rewarded on this day.</p>`;
      why += `<p>Time rewards diminish only after long accumulated rewarded days: Coins/Story Energy step down after 6h and 10h effective time; XP steps down after 10h.</p>`;
      if (focusBonus) why += `<p>Completing the planned Focus minimum added a separate <strong>+${trim(focusBonus)} 🪙 focus bonus</strong>.</p>`;
    }
    if (reward.rawStoryEnergy > reward.storyEnergy + 0.001) {
      why += `<p>The time block generated ${app.formatEnergy?.(reward.rawStoryEnergy) ?? trim(reward.rawStoryEnergy)} 🔥 base, but the global daily Story Energy diminishing curve credited <strong>${app.formatEnergy?.(reward.storyEnergy) ?? trim(reward.storyEnergy)} 🔥</strong>.</p>`;
    }
    if (!event && !entry.reward) why += `<p>No exact reward transaction is attached to this older time log, so Life RPG does not invent one.</p>`;
    return {
      id: `time-${entry.id}`, skillEventId: `time:${entry.id}`, rewardEventId: event?.id || null, at: entry.endAt || entry.startAt || `${key}T12:00:00`, category: "time", icon: meta.icon,
      sourceLabel: entry.mode === "focus" ? "Focus time" : "Time log", title: entry.label || meta.label, detail,
      reward, rewardKnown: Boolean(event || entry.reward), realm: event?.realm || null, capability: event?.capability || null,
      duplicate: Boolean(event?.duplicate), migrated: Boolean(event?.migrated), why
    };
  }

  function schoolSkillForEvent(event) {
    if (event?.source !== "schulcockpit-completion" || event.duplicate) return null;
    const id = SCHOOL_SKILLS[event.metadata?.bridgeType];
    if (!id) return null;
    const info = window.LifeRPGSkills?.getSkill?.(id);
    return { skillId: id, label: info?.label || id, xp: Math.max(0, Math.min(16, number(event.metadata?.skillXP))) };
  }

  function skillPracticeForRow(row) {
    if (row?.duplicate) return null;
    const eventId = String(row?.rewardEventId || row?.id || "");
    const exact = `reward:${eventId}`;
    const derived = app.getState()?.skills?.events || [];
    let record = derived.find(item => item?.id === exact);
    if (!record && String(row?.id || "").startsWith("journal-")) {
      const date = String(row.id).slice("journal-".length);
      const fields = derived.filter(item => String(item?.id || "").startsWith(`journal:${date}:`));
      if (fields.length) {
        const skill = window.LifeRPGSkills?.getSkill?.("reflection-self-awareness");
        return {skillId:"reflection-self-awareness", label:skill?.label || "Reflection & Self-Awareness",
          xp:fields.reduce((sum, event) => sum + number(event.xp), 0)};
      }
    }
    if (!record && row?.skillEventId) record = derived.find(item => item?.id === row.skillEventId);
    if (!record) {
      const local = String(row?.id || "");
      const prefixes = { "quest-":"quest:", "habit-":"habit:", "time-":"time:", "book-":"book:", "game-":"game:", "adventure-":"adventure:", "home-quick-":"reward:" };
      for (const [prefix, eventPrefix] of Object.entries(prefixes)) {
        if (!local.startsWith(prefix)) continue;
        const candidate = eventPrefix + local.slice(prefix.length);
        record = derived.find(item => item?.id === candidate) || null;
        if (record) break;
      }
    }
    if (!record && row?.schoolSkill) return row.schoolSkill;
    if (!record) return null;
    const skill = window.LifeRPGSkills?.getSkill?.(record.skillId);
    return { skillId: record.skillId, xp: record.xp, label: skill?.label || record.skillId };
  }

  function genericRewardRow(event) {
    const category = categoryForEvent(event);
    const meta = sourceMeta(event.source, category);
    const details = genericDetail(event);
    return {
      id: event.id, rewardEventId: event.id,
      ...(event.source === "daily-checkin" ? {skillEventId:`checkin:${dateKey(new Date(event.at || 0))}`} : {}),
      at: event.at, category, icon: meta.icon, sourceLabel: meta.label,
      title: event.label || meta.label, detail: details, schoolSkill: schoolSkillForEvent(event),
      reward: rewardFromEvent(event), rewardKnown: true, realm: event.realm || null, capability: event.capability || null, source: event.source,
      giftReward: event.source === "gift-find" ? { name: event.metadata?.giftName || "Gift Find", icon: event.metadata?.giftIcon || "🎁" } : null,
      duplicate: Boolean(event.duplicate), migrated: Boolean(event.migrated), why: genericWhy(event)
    };
  }

  function genericDetail(event) {
    const m = event.metadata || {};
    if (event.source === "schulcockpit-completion") {
      const label = schoolSkillForEvent(event)?.label || "Work";
      return `${label}${m.effortLabel ? ` · ${m.effortLabel}` : ""} · Einmaliger Abschluss, keine zusätzlich erfundenen Arbeitsminuten`;
    }
    if (event.source === "talent-v2-cache") return `Talent Tree permanent Reward Cache · Rank ${number(m.rank) || 1} · no XP`;
    if (event.source === "talent-v2-resonance") return `Talent Tree Resonance proc · Rank ${number(m.rank) || 1} · bonus Coins / Story Energy`;
    if (event.source === "talent-v2-special") return `Talent Tree Realm-special bonus · ${humanize(m.talentId || "special")} · Rank ${number(m.rank) || 1}`;
    if (event.source === "daily-checkin") return `${number(m.streak) ? `${number(m.streak)} day streak · ` : ""}Daily plan updated`;
    if (event.source === "stewardship") return `${humanize(m.type || "library upkeep")} · system stewardship`;
    if (event.source === "game-goal") return "Tracked Game Goal completed";
    if (event.source === "book-journal") return "One-time journal milestone · separate from reading rewards";
    if (event.source === "gift-find") return `${m.giftSourceLabel || "Gift reward"} · added to the Gift Shelf · no Coins spent`;
    if (event.source === "sound-garden-artist") return "New Artist added to the Discovery Pool · one-time Artist reward";
    if (event.source === "sound-garden-reflection") return "New song deliberately classified · Spotify playback itself is not rewarded";
    if (event.source === "steam-playtime") {
      const imported = number(m.importedMinutes);
      const covered = number(m.manualCoveredMinutes);
      return `Steam playtime · ${formatDuration(imported)} imported${covered ? ` · ${formatDuration(covered)} already covered locally` : ""}`;
    }
    if (event.source === "steam-achievement") {
      const hasPercent = m.steamGlobalPercent !== null && m.steamGlobalPercent !== undefined && m.steamGlobalPercent !== "" && Number.isFinite(Number(m.steamGlobalPercent));
      const rarity = String(m.steamRarityLabel || "Unknown rarity");
      return `Steam unlock · ${rarity}${hasPercent ? ` · ${trim(Number(m.steamGlobalPercent))}% global unlock rate` : ""}`;
    }
    if (event.source === "sudoku-complete" || event.source === "sudoku-solved") return m.level ? `Journey Level ${number(m.level)} completed · ${humanize(m.difficulty || "Sudoku")}` : `${humanize(m.difficulty || "Sudoku")} Practice puzzle completed`;
    if (event.source === "memory-garden-complete") return `Journey Level ${number(m.level)} completed · ${humanize(m.mode || "memory")} recall · ${number(m.rounds) || 3} rounds`;
    if (event.source === "logic-unlock-complete") return `${humanize(m.gameId || "logic puzzle")} · ${m.mode === "daily" ? "Daily puzzle" : "Practice puzzle"} completed`;
    if (event.source === "word-lab-complete") return `${m.language === "de" ? "German Precision" : "English Fluency"} · legacy Word Lab level ${number(m.level)} · ${number(m.firstTryAccuracy)}% first-try`;
    if (event.source === "talent-content-v2") {
      const content = humanize(m.contentId || event.label || "Unlocked activity");
      return `${content}${m.characters ? ` · ${number(m.characters)} chars` : m.seconds ? ` · ${Math.round(number(m.seconds) / 60)} min` : m.minutes ? ` · ${number(m.minutes)} min` : ""}`;
    }
    if (event.source === "lexicon-lab-complete") {
      const label = m.mode === "daily-crossword" ? "Daily Crossword" : `Academic Crossword ${number(m.level)}`;
      return `${label} · ${humanize(m.theme || "German academic lexicon")} · ${number(m.perfectWords)}/${number(m.wordCount)} words recalled cleanly`;
    }
    if (event.source === "lexicon-calibration") return `${humanize(m.pool || "lexicon")} pool · ${number(m.chunkSize) || 5} words self-rated`;
    if (event.source === "lexicon-daily-word") return `Daily Word · ${humanize(m.selfRating || "rated")} · personal vocabulary pool`;
    if (event.source === "recovery-studio") {
      const seconds = number(m.durationSeconds);
      const minutes = seconds ? Math.max(1, Math.floor(seconds / 60)) : number(m.sessionMinutes);
      const overtime = seconds && number(m.sessionMinutes) ? Math.max(0, seconds - number(m.sessionMinutes) * 60) : 0;
      return `${minutes ? `${minutes} min` : "Recovery session"}${overtime >= 30 ? ` · +${Math.floor(overtime / 60)}m ${Math.round(overtime % 60)}s overtime` : ""} · Wellbeing`;
    }
    if (event.source === "kotoba-dungeon") return `Floor ${number(m.dungeonFloor) || "?"} · ${number(m.dungeonHits)}/${number(m.dungeonAttempts)} Treffer · ${({starter:"Starter-Pool",known:"Bekannte Wörter",guru:"Guru-Wörter"})[m.dungeonDeck] || "Dungeon"}`;
    if (event.source === "kotoba-quest") {
      const bits = [humanize(m.kotobaType || "Japanese study")];
      if (m.skill) bits.push(humanize(m.skill));
      if (m.result) bits.push(humanize(m.result));
      return bits.join(" · ");
    }
    if (event.source === "achievement" || event.source === "achievements-unlock") return "Achievement reward";
    if (event.source === "adventure-output") return `${number(m.characters) ? `${number(m.characters)} characters · ` : ""}Project memory enriched`;
    if (event.source === "habit-daypart-clear") return "Habit daypart bonus";
    if (String(event.source || "").startsWith("knowledge-workshop-")) return event.metadata?.characters ? `${number(event.metadata.characters)} Zeichen im Dokument · einmaliger Meilenstein` : event.metadata?.activeSeconds ? `${formatDuration(event.metadata.activeSeconds / 60)} aktive Workshop-Zeit` : "Einmalige Verknüpfung im Wissensnetz";
    if (event.source === "daily-batch-clear") return "Daily Plan batch bonus";
    if (event.source?.endsWith("-finish")) return "Completion bonus";
    if (event.source === "habit-coin-repair" || event.source?.includes("repair")) return "Reward repair / migration";
    return humanize(event.source || "activity");
  }

  // Explanations reflect already-credited ledger values; NEVER recalculate rewards here.
  // Previous DI entries lack detailed carry metadata and must stay explicitly marked.
  function dungeonRewardWhy(event) {
    if (event.duplicate) return dedupeWhy(event);
    const m=event.metadata || {}, r=rewardFromEvent(event);
    const boss=number(m.dungeonFloor)===4 || /Boss/i.test(String(event.label || ""));
    const baseXP=boss?16:6, baseCoins=boss?10:4, baseEnergy=boss?0.16:0.055;
    const index=number(m.dungeonDailyIndex);
    const hits=number(m.dungeonHits), attempts=number(m.dungeonAttempts);
    const factor=Number(m.dungeonTaper);
    const factorKnown=Number.isFinite(factor) && factor>0;
    const hasCarry=Number.isFinite(Number(m.dungeonEnergyGenerated)) && m.dungeonEnergyGenerated!==undefined &&
      m.dungeonEnergyCarryBefore!==undefined && m.dungeonEnergyCarryAfter!==undefined;
    const energyFmt=n=>number(n).toFixed(2).replace(".",",");
    const fineFmt=n=>number(n).toFixed(4).replace(".",",");
    const parts=[`<p><strong>${boss?"Boss":"Normaler Gegner"} · Siegevent ${index || "?"} heute.</strong> ${hits && attempts ? `${hits}/${attempts} richtige Treffer` : "Trefferquote nicht gespeichert"}${m.dungeonMode==="timed" ? " · Zeit-Challenge" : ""}.</p>`];
    if (factorKnown) {
      parts.push(`<p>Basis: <strong>${baseXP} Character/Realm XP</strong>, <strong>${baseCoins} Coins</strong> und ca. <strong>${fineFmt(baseEnergy)} Story Energy</strong>. Der kombinierte Faktor aus Trefferquote, Wortschatz${index?", weiteren Siegen am selben Tag":""}${boss&&m.dungeonMode==="timed"?" und Zeit-Challenge":""} war <strong>×${trim(factor)}</strong>. Die XP-/Coin-Werte werden anschließend auf ganze Punkte gerundet (mindestens 1 je Sieg).</p>`);
      if(index && hits && attempts) {
        const dailyFactor=1/Math.sqrt(1+(index-1)/5);
        const accuracyFactor=.4+.6*(hits/attempts);
        parts.push(`<p>Davon entfallen <strong>×${dailyFactor.toFixed(3).replace(".",",")}</strong> auf die bisherigen Dungeon-Siege und <strong>×${accuracyFactor.toFixed(3).replace(".",",")}</strong> auf die Trefferquote${m.dungeonDeck==="starter"?", zusätzlich ×0,25 für den Starter-Wortschatz":""}${boss&&m.dungeonMode==="timed"?", mit ×1,22 Boss-Zeitbonus":""}. Bereits der nächste Sieg kann durch die Rundung einen XP weniger ergeben.</p>`);
      }
      if(m.dungeonDeck==="starter")parts.push(`<p>Der Starter-Pool verwendet <strong>25 % des normalen Wortschatzfaktors</strong>. Gelernte Kotoba-Wörter zählen stärker. Das ist kein gekauftes Talent.</p>`);
    } else parts.push(`<p>Die genaue Berechnungsaufschlüsselung wurde bei diesem älteren Ereignis nicht vollständig gespeichert. Die tatsächlichen Auszahlungen im Ledger bleiben verbindlich.</p>`);
    parts.push(`<p><strong>Tatsächlich gutgeschrieben:</strong> +${trim(r.xp)} Character XP · +${trim(r.realmXP)} Japanese Realm XP · +${trim(r.statXP)} Japanese Skill XP · +${trim(r.coins)} Coins. Realm und Skill sind zwei getrennte Fortschrittswerte; Skill XP wird aus dem Character-XP-Wert abgeleitet (ca. 70 %, mindestens 1).</p>`);
    if (hasCarry) {
      parts.push(`<p><strong>Story Energy:</strong> Dieser Sieg erzeugte rechnerisch ${fineFmt(m.dungeonEnergyGenerated)}. Vorheriger Rest: ${fineFmt(m.dungeonEnergyCarryBefore)}. Davon wurden <strong>${energyFmt(r.rawStoryEnergy)}</strong> als Ausgangsbetrag an Life RPG übergeben; danach verblieben ${fineFmt(m.dungeonEnergyCarryAfter)} für spätere Siege.</p>`);
    } else {
      parts.push(`<p><strong>Story Energy:</strong> Ein normaler Sieg erzeugt vor den Faktoren ca. ${fineFmt(baseEnergy)}. Kleine Teilbeträge werden gesammelt; der exakte Restbetrag vor/nach diesem älteren Sieg wurde damals nicht im Ereignis gespeichert.</p>`);
    }
    if (r.rawStoryEnergy>0) {
      parts.push(`<p>Life RPG erhielt ${energyFmt(r.rawStoryEnergy)} als <strong>Ausgangsbetrag vor der täglichen Story-Energy-Abschwächung</strong> und zahlte tatsächlich <strong>+${energyFmt(r.storyEnergy)}</strong> aus.${r.rawStoryEnergy>r.storyEnergy+0.001?" Deine übrigen heutigen Aktivitäten haben den Auszahlungsfaktor bereits reduziert.":""} Das ist keine zweite Auszahlung.</p>`);
    } else {
      parts.push(`<p>Für diesen Sieg wurden <strong>+0,00 Story Energy</strong> ausbezahlt: Der Betrag war noch zu klein für die nächste auszahlbare Hundertstel-Einheit und blieb als Rest für weitere Dungeon-Siege erhalten.</p>`);
    }
    parts.push(`<p>Dungeon-Siege haben <strong>kein hartes Tagescap</strong>: Spätere Siege lohnen sich weiterhin, mit sanft sinkendem Ertrag. Der normale Kotoba-Review-Cap bleibt ein separates System.</p>`);
    return parts.join("");
  }

  function genericWhy(event) {
    const reward = rewardFromEvent(event);
    const bits = [];
    if (event.source === "schulcockpit-completion") bits.push(`<p>Schulcockpit hat einen abgeschlossenen Arbeitsschritt gemeldet. Bei größeren Planungsabschlüssen wird eine grobe Aufwandsstufe verwendet. Klausurkorrekturen werden pro korrigierter Arbeit belohnt; Nachschreiber und Kompetenzbögen sind separate Abschlüsse, ohne Inhalte zu übertragen. Die angezeigten Character-/Work-/Skill-XP sind <strong>getrennte Fortschrittswerte</strong>, keine zusätzlichen Skills. Coins und Story Energy entsprechen dem tatsächlich gespeicherten Reward-Ereignis. Ältere Schulcockpit-Abschlüsse erhalten rückwirkend keine zusätzlichen Coins oder Story Energy. Keine Arbeitsminuten wurden durch diesen Abschluss erfunden.</p>`);
    if (event.source === "kotoba-dungeon") return dungeonRewardWhy(event);
    if (event.duplicate) bits.push(dedupeWhy(event));
    const streak = number(event.metadata?.dailyStreak);
    const streakMultiplier = number(event.metadata?.dailyStreakMultiplier);
    if (streak && streakMultiplier >= 1) bits.push(`<p>This was the first qualifying Daily completion for <strong>${esc(event.metadata?.dailyStreakLabel || "this activity")}</strong> today. A <strong>${streak}-day consistency streak</strong> applied a positive <strong>×${trim(streakMultiplier)}</strong> multiplier to the listed base reward. Missing a day never removes XP, Coins or Story Energy; the next completion simply starts again from the normal base.</p>`);
    if (reward.rawStoryEnergy > reward.storyEnergy + 0.001) bits.push(`<p>This action generated ${app.formatEnergy?.(reward.rawStoryEnergy) ?? trim(reward.rawStoryEnergy)} 🔥 base, but daily Story Energy diminishing returns credited <strong>${app.formatEnergy?.(reward.storyEnergy) ?? trim(reward.storyEnergy)} 🔥</strong>.</p>`);
    if (String(event.source || "").startsWith("talent-v2-")) bits.push(`<p><strong>Talent Tree bonus.</strong> This event never grants Character XP or Skill XP. It exists separately so the exact Coins / Story Energy paid by a purchased Talent stays visible in the Activity Log.</p>`);
    if (String(event.source || "").startsWith("knowledge-workshop-") && event.metadata?.why) bits.push(`<p>${esc(event.metadata.why)}</p>`);
    if (event.source === "stewardship") bits.push(`<p>Library/system stewardship uses a small daily cap, so adding many Books, Games, Habits or Adventure details in one day cannot become the dominant progression source.</p>`);
    if (event.source === "game-goal") bits.push(`<p>This reward comes from completing a tracked Game Goal. Merely importing a goal and actually completing it are intentionally separate actions.</p>`);
    if (event.source === "sound-garden-artist") bits.push(`<p>This is the one-time Sound Garden reward for adding a genuinely new Artist name to the Discovery Pool. Removing and re-adding that same saved Artist key does not create another reward. Spotify playback, stream count and listening duration are not reward inputs.</p>`);
    if (event.source === "sound-garden-reflection") bits.push(`<p>This reward comes from deliberately classifying a genuinely new Sound Garden song as <strong>Gefällt mir</strong>, <strong>Vielleicht</strong> or <strong>Nicht meins</strong>. <strong>Kenne ich schon</strong> and skipping do not create this reward, and Spotify playback/stream duration never increases it.</p>`);
    if (event.source === "steam-achievement") {
      const m = event.metadata || {};
      const hasPercent = m.steamGlobalPercent !== null && m.steamGlobalPercent !== undefined && m.steamGlobalPercent !== "" && Number.isFinite(Number(m.steamGlobalPercent));
      const rarity = String(m.steamRarityLabel || "Unknown rarity");
      const rarityMultiplier = number(m.steamRarityMultiplier) || 1;
      const batchMultiplier = number(m.steamBatchMultiplier) || 1;
      bits.push(`<p>This was a newly detected Steam unlock. Historical achievements from the personal baseline never create a retroactive reward transaction.</p>`);
      bits.push(`<p>Achievement rarity used the Steam global unlock rate captured for this reward: <strong>${esc(rarity)}${hasPercent ? ` · ${trim(Number(m.steamGlobalPercent))}%` : ""}</strong>, applying a <strong>×${trim(rarityMultiplier)}</strong> rarity multiplier.</p>`);
      if (batchMultiplier < 0.999) bits.push(`<p>Multiple achievements earned on the same Steam unlock day taper gently for economy safety. This unlock used a <strong>×${trim(batchMultiplier)}</strong> batch multiplier. A delayed sync does not make achievements from different unlock days count as one giant batch.</p>`);
    }
    if (event.source === "memory-garden-complete") {
      const multiplier = number(event.metadata?.repeatScale) || 1;
      bits.push(`<p>This is the first-completion reward for a <strong>Memory Garden</strong> Journey level. Spatial, sequence, pattern and working-memory practice counts as Knowledge growth; exposure timing is part of the exercise, but answering faster never increases the reward.</p>`);
      if (multiplier < 0.999) bits.push(`<p>Multiple new Memory Garden levels on the same day taper gently. This level used a <strong>×${trim(multiplier)}</strong> activity multiplier.</p>`);
    }
    if (event.source === "word-lab-complete") {
      const multiplier = number(event.metadata?.repeatScale) || 1;
      bits.push(`<p>This is a historical reward from the retired <strong>Word Lab V1</strong>. The old save/history is preserved, but the playable module has been replaced by Lexicon Lab.</p>`);
      if (multiplier < 0.999) bits.push(`<p>This historical level used a <strong>×${trim(multiplier)}</strong> activity multiplier.</p>`);
    }
    if (event.source === "lexicon-lab-complete") {
      const multiplier = number(event.metadata?.repeatScale) || 1;
      bits.push(`<p>This is the rewarded completion of a <strong>${event.metadata?.mode === "daily-crossword" ? "Lexicon Lab Daily Crossword" : "Lexicon Lab Academic Crossword"}</strong>. The puzzle trains active recall of advanced German vocabulary; repeated clean recalls also grow the personal lexicon from Discovered toward Active/Mastered.</p>`);
      if (multiplier < 0.999) bits.push(`<p>Multiple new Lexicon Lab crosswords on the same day taper gently. This puzzle used a <strong>×${trim(multiplier)}</strong> activity multiplier.</p>`);
    }
    if (event.source === "recovery-studio") {
      const multiplier = number(event.metadata?.repeatScale) || 1;
      bits.push(`<p>This is the completion reward for a <strong>Recovery Studio</strong> session. The exact elapsed time is logged separately in Life Rhythm; Recovery itself earns Recovery Realm and Wellbeing progress because rest counts as legitimate progress.</p>`);
      if (multiplier < 0.999) bits.push(`<p>Multiple completed Recovery Studio sessions in one day taper gently. This session used a <strong>×${trim(multiplier)}</strong> activity multiplier.</p>`);
      if (number(event.metadata?.dailyCoinCap)) bits.push(`<p>Recovery Studio Coins are capped at <strong>${number(event.metadata.dailyCoinCap)} Coins per day</strong> to prevent passive farming.</p>`);
    }
    if (event.source === "kotoba-quest") {
      const multiplier = number(event.metadata?.rewardMultiplier) || 1;
      const dailyIndex = number(event.metadata?.kotobaDailyIndex);
      bits.push(`<p>This transaction came from a completed <strong>Kotoba Quest</strong> learning event. Kotoba keeps its own XP/story system; Life RPG rewards the same real study separately as Japanese growth.</p>`);
      if (multiplier < 0.999) bits.push(`<p>Same-day Kotoba rewards taper gently after larger study batches. This event used a <strong>×${trim(multiplier)}</strong> activity multiplier${dailyIndex ? ` as Kotoba event ${dailyIndex} that day` : ""}.</p>`);
      if (number(event.metadata?.kotobaDailyCoinCap)) bits.push(`<p>Kotoba-origin Coins are capped at <strong>${number(event.metadata.kotobaDailyCoinCap)} Coins per day</strong> so high-volume review sessions cannot become an unlimited Coin farm.</p>`);
    }
    if (event.migrated) bits.push(`<p>This transaction was reconstructed from an older saved activity log and keeps the amount stored with that original action.</p>`);
    return bits.join("") || null;
  }

  function journalWhy(events, chars) {
    const lines = events.slice().sort((a, b) => new Date(a.at) - new Date(b.at)).map(event => {
      const reward = rewardFromEvent(event);
      return `<li><strong>${esc(event.label || humanize(event.source))}</strong> — ${rewardInline(reward)}</li>`;
    }).join("");
    return `<p>${chars} characters were saved across Gratitude, Small Win and Hard Thing. Each reflection field has independent writing-depth rewards. Beyond 1000 characters, additional 500-character milestones keep paying smaller positive increments; the daily base and every earned field tier are summed here.</p><ul>${lines}</ul>`;
  }

  function steamPlaytimeWhy(event, log, game) {
    const imported = number(log?.minutes);
    const remote = number(log?.steamRemoteDeltaMinutes);
    const covered = number(log?.steamManualCoveredMinutes);
    const skillXp = number(log?.skillXpOverride);
    const realm = game?.role === "japanese" ? "Japanese" : "Hobbies";
    const skill = game?.role === "japanese" ? "Language Learning" : "Recreation & Play";
    const bits = [
      `<p>Steam reported <strong>${formatDuration(remote || imported)}</strong> more cumulative playtime than the previous verified baseline. Life RPG imported only the portion not already represented by local Game logs.</p>`,
      `<p>This is a <strong>sync interval</strong>, not a claim that you played at the exact sync timestamp. Historical playtime from the first baseline remains reward-free.</p>`
    ];
    if (covered) bits.push(`<p><strong>${formatDuration(covered)}</strong> was already covered by local logging and was not imported again.</p>`);
    if (skillXp) bits.push(`<p>The uncovered practice contributes <strong>+${trim(skillXp)} ${esc(skill)} Skill XP</strong>. New Steam playtime can also add ${esc(realm)} Realm XP, but normal playtime does not award Coins or Story Energy; Steam achievements remain the milestone reward source.</p>`);
    return bits.join("");
  }

  function gameSessionWhy(event, log) {
    if (!event) return null;
    const reward = rewardFromEvent(event);
    if (!reward.storyEnergy && !reward.coins) return `<p>This Game session primarily rewards <strong>Game/character progress</strong>. Coins and Story Energy are intentionally not guaranteed for every passive session; tracked goals and milestones carry stronger completion rewards.</p>`;
    return null;
  }

  function dedupeWhy(event) {
    return `<p>This action was logged, but its direct reward was suppressed because the same real-world activity had already been rewarded through a linked source within the duplicate-protection window.</p>`;
  }

  function sourceMeta(source, category) {
    const map = {
      "daily-checkin": ["✦", "Daily Check-in"],
      "daily-batch-clear": ["✦", "Daily Plan"],
      stewardship: ["🗂️", "Stewardship"],
      "game-goal": ["🏆", "Game Goal"],
      "steam-achievement": ["🏆", "Steam Achievement"],
      "steam-playtime": ["🎮", "Steam Playtime"],
      "game-finish": ["🎮", "Game milestone"],
      "book-finish": ["📚", "Book milestone"],
      "book-journal": ["✍️", "Book Journal"],
      "adventure-finish": ["✧", "Adventure milestone"],
      "adventure-output": ["📝", "Project Memory"],
      achievement: ["🏆", "Achievement"],
      "achievements-unlock": ["🏆", "Achievement"],
      "habit-daypart-clear": ["❀", "Habit bonus"],
      "sudoku-complete": ["🧩", "Sudoku"],
      "sudoku-solved": ["🧩", "Sudoku"],
      "kotoba-quest": ["🌸", "Kotoba Quest"],
      "schulcockpit-completion": ["🏫", "Schulcockpit · Work"],
      "kotoba-dungeon": ["⚔", "Kotoba Dungeon"],
      "home-quick-action": ["🏠", "Haushalt · Schnell loggen"],
      "knowledge-workshop-writing": ["✦", "Knowledge · Schreiben"],
      "knowledge-workshop-time": ["◷", "Knowledge · aktive Zeit"],
      "knowledge-workshop-connection": ["✧", "Knowledge · Verknüpfung"],
      "memory-garden-complete": ["🧠", "Memory Garden"],
      "word-lab-complete": ["🔤", "Word Lab · Legacy"],
      "lexicon-lab-complete": ["⌗", "Lexicon Lab"],
      "talent-v2-cache": ["🎁", "Talent Reward"],
      "talent-v2-resonance": ["✨", "Talent Resonance"],
      "talent-v2-special": ["✦", "Talent Bonus"],
      "talent-content-v2": ["🔓", "Talent Content"],
      "logic-unlock-complete": ["🧩", "Logic Unlock"],
      "recovery-studio": ["🌿", "Recovery Studio"],
      "journal-reflection-base": ["🌸", "Journal"],
      "journal-reflection-effort": ["🌸", "Journal"],
      "journal-reflection-field-effort": ["🌸", "Journal"],
      "habit-coin-repair": ["↺", "Reward repair"],
      "gift-find": ["🎁", "Gift Find"],
      "sound-garden-artist": ["♫", "Sound Garden · Artist"],
      "sound-garden-reflection": ["♫", "Sound Garden · Discovery"]
    };
    const found = map[source];
    if (found) return { icon: found[0], label: found[1] };
    const fallback = { time: ["◷", "Time"], habit: ["❀", "Habit"], quest: ["☷", "Quest"], journal: ["🌸", "Journal"], library: ["📚", "Library"], adventure: ["✧", "Adventure"], achievement: ["🏆", "Achievement"], other: ["✦", "Other"] }[category] || ["✦", "Activity"];
    return { icon: fallback[0], label: humanize(source || fallback[1]) };
  }

  function categoryForEvent(event) {
    const value = String(event?.source || "");
    if (value === "stewardship") {
      const type = String(event?.metadata?.type || "").toLowerCase();
      if (type === "habit") return "habit";
      if (type === "adventure") return "adventure";
      if (["book", "game", "gamedetails", "gamesteam"].includes(type)) return "library";
    }
    return categoryForSource(value);
  }

  function categoryForSource(source) {
    const value = String(source || "");
    if (value === "schulcockpit-completion") return "quest";
    if (value === "home-quick-action") return "home";
    if (value.startsWith("knowledge-workshop-")) return "knowledge";
    if (value === "time") return "time";
    if (value.startsWith("habit")) return "habit";
    if (["quest", "external", "manual-external", "quick", "daily-batch-clear"].includes(value)) return "quest";
    if (value.startsWith("journal") || value.startsWith("daily-checkin")) return "journal";
    if (value.startsWith("book") || value === "library" || value.startsWith("game") || value === "steam-achievement" || value === "stewardship" || value.startsWith("sudoku") || value.startsWith("nonogram") || value.startsWith("number-sense") || value.startsWith("memory-garden")) return "library";
    if (value.startsWith("adventure")) return "adventure";
    if (value === "kotoba-quest" || value === "kotoba-dungeon") return "japanese";
    if (value === "word-lab-complete" || value === "lexicon-lab-complete") return "language";
    if (value === "recovery-studio") return "recovery";
    if (value.startsWith("achievement")) return "achievement";
    return "other";
  }

  function rewardEventsForDate(key) {
    return (app.getState().rewardLedger?.events || []).filter(event => dateKey(new Date(event.at || 0)) === key);
  }

  function timeEntriesForDate(key) {
    return (app.getState().timeTracking?.entries || []).filter(entry => dateKey(new Date(entry.endAt || entry.startAt || 0)) === key);
  }

  function effectiveMinutesBefore(target, key) {
    const targetAt = new Date(target.endAt || target.startAt || 0).getTime();
    return timeEntriesForDate(key).reduce((sum, entry) => {
      if (entry.id === target.id || !entry.rewardProcessed) return sum;
      const at = new Date(entry.endAt || entry.startAt || 0).getTime();
      if (!Number.isFinite(at) || at > targetAt) return sum;
      const meta = TIME_CATEGORY_META[entry.categoryId] || TIME_CATEGORY_META.other;
      return sum + number(entry.minutes) * meta.multiplier;
    }, 0);
  }

  function rewardFromEvent(event) {
    return {
      xp: number(event?.xp), realmXP: number(event?.realmXP), statXP: number(event?.statXP), coins: number(event?.coins),
      storyEnergy: number(event?.storyEnergy), rawStoryEnergy: number(event?.rawStoryEnergy ?? event?.storyEnergy)
    };
  }

  function rewardFromLog(log) {
    return {
      xp: number(log?.xp), realmXP: number(log?.realmXP), statXP: number(log?.statXP), coins: number(log?.coins),
      storyEnergy: number(log?.storyEnergy ?? log?.reward), rawStoryEnergy: number(log?.rawStoryEnergy ?? log?.rawReward ?? log?.storyEnergy ?? log?.reward)
    };
  }

  function sumRewards(events) {
    return events.reduce((sum, event) => {
      const reward = rewardFromEvent(event);
      Object.keys(sum).forEach(key => { sum[key] += number(reward[key]); });
      return sum;
    }, emptyReward());
  }

  function emptyReward() { return { xp: 0, realmXP: 0, statXP: 0, coins: 0, storyEnergy: 0, rawStoryEnergy: 0 }; }
  function hasRewardFields(log) { return ["xp", "realmXP", "statXP", "coins", "storyEnergy", "reward", "rawStoryEnergy", "rawReward"].some(key => Object.prototype.hasOwnProperty.call(log || {}, key)); }
  function rewardInline(reward) {
    const parts = [];
    if (reward.xp) parts.push(`+${trim(reward.xp)} XP`);
    if (reward.storyEnergy) parts.push(`+${app.formatEnergy?.(reward.storyEnergy) ?? trim(reward.storyEnergy)} 🔥`);
    if (reward.coins) parts.push(`+${trim(reward.coins)} 🪙`);
    return parts.length ? parts.join(" · ") : "no direct reward";
  }

  function latestAt(events) {
    if (!events.length) return null;
    return events.reduce((latest, event) => new Date(event.at || 0) > new Date(latest || 0) ? event.at : latest, events[0].at);
  }

  function journalRealmLabel(events) {
    const realms = [...new Set((events || []).map(event => String(event?.realm || "").trim()).filter(Boolean))];
    if (!realms.length) return "Health";
    if (realms.length === 1) return realms[0];
    return realms.join(" / ");
  }

  function hasReflection(entry) { return Boolean(entry && [entry.gratitude, entry.smallWin, entry.hardThing, entry.thoughtUntangler].some(value => String(value || "").trim())); }
  function journalCharacterCount(entry) { return [entry?.gratitude, entry?.smallWin, entry?.hardThing].reduce((sum, value) => sum + String(value || "").trim().length, 0); }

  function capabilityLabel(key) {
    const map = { confidence: "Confidence", wellbeing: "Wellbeing", knowledge: "Knowledge", creativity: "Creativity", japanese: "Japanese", strength: "Strength", social: "Social" };
    return map[key] || "Capability";
  }

  function categoryLabel(key) { return FILTERS.find(item => item[0] === key)?.[1] || "Activity"; }
  function humanEffort(value) { return ({ tiny: "Tiny", low: "Low Energy", normal: "Normal", high: "High", boss: "Boss" }[String(value || "").toLowerCase()] || humanize(value || "Habit")); }
  function humanize(value) { return String(value || "").replaceAll("_", " ").replaceAll("-", " ").replace(/\b\w/g, char => char.toUpperCase()); }
  function singularUnit(value) { const text = String(value || "unit"); return text.endsWith("s") ? text.slice(0, -1) : text; }
  function trackingUnitFallback(mode) { return ({ days: "in-game days", runs: "runs", matches: "matches", chapters: "chapters", objectives: "objectives", minutes: "minutes" }[mode] || "units"); }

  function todayKey() { return dateKey(new Date()); }
  function dateKey(date) {
    const d = new Date(date);
    if (!Number.isFinite(d.getTime())) return "1970-01-01";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function dateFromKey(key) {
    const [year, month, day] = String(key || todayKey()).split("-").map(Number);
    return new Date(year, Math.max(0, month - 1), day || 1, 12, 0, 0, 0);
  }
  function isDateKey(value) { return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")); }
  function formatTime(value) {
    const date = new Date(value || 0);
    return Number.isFinite(date.getTime()) ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "—";
  }
  function formatDuration(minutes) {
    const total = Math.max(0, Math.round(number(minutes)));
    if (!total) return "0m";
    if (total < 60) return `${total}m`;
    const h = Math.floor(total / 60); const m = total % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  function toIso(value) {
    if (typeof value === "number") return new Date(value).toISOString();
    const date = new Date(value || 0);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }
  function number(value) { const n = Number(value || 0); return Number.isFinite(n) ? n : 0; }
  function trim(value) { const n = number(value); return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""); }
  function byId(id) { return document.getElementById(id); }
  function esc(value) { return app.escapeHtml?.(String(value ?? "")) ?? String(value ?? ""); }

  window.LifeRPGActivityLog = { render, collectRows: key => collectRows(key || selectedDate), setDate: key => { if (isDateKey(key)) { selectedDate = key; render(); } } };
})();
