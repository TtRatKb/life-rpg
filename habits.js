(() => {
  "use strict";

  const app = window.LifeRPGApp;
  if (!app?.getState || !app?.saveState) {
    console.error("Life RPG habits could not initialize because LifeRPGApp is unavailable.");
    return;
  }

  const HABIT_SCHEMA = 4;
  const ACTIVITY_LABELS = {"three-year":"3-Year Journal","evening":"Evening Journal Entry","reading":"Reading session"};
  const activityLinked = habit => Boolean(habit?.linkedQuestId || Object.hasOwn(ACTIVITY_LABELS,habit?.linkedActivity));
  const nonemptyText = value => typeof value === "string" && Boolean(value.trim());
  const SHADOW_KEY = "life-rpg-habits-shadow-v1";
  const STREAK_GROWTH = 1.03;
  const STREAK_CAP = 2;
  const REALMS = ["Health", "Recovery", "Japanese", "Hobbies", "Work", "Knowledge", "Home"];
  const DAYPARTS = {
    morning: { label: "Morning", icon: "☀️", order: 0 },
    daytime: { label: "Daytime", icon: "🌤️", order: 1 },
    evening: { label: "Evening", icon: "🌙", order: 2 },
    anytime: { label: "Anytime", icon: "✨", order: 3 }
  };
  const EFFORTS = {
    tiny: { label: "Tiny", base: 0.25, xp: 3 },
    low: { label: "Low", base: 0.40, xp: 5 },
    normal: { label: "Normal", base: 0.70, xp: 8 },
    high: { label: "High", base: 1.20, xp: 12 },
    boss: { label: "Boss", base: 2.00, xp: 18 }
  };

  let showArchived = false;
  let habitViewOffset = 0; // shortcuts remain relative to today
  let selectedHistoryDate = null;
  let dashboardMode = "week", dashboardDate = null, dashboardBrush = "toggle", dashboardYearHabit = null;
  let matrixMode = "week", matrixDate = null, matrixBrush = "toggle";
  let initialized = false;
  let pendingQuestId = null; // Only tiny link metadata is stored, no copied quest/history payload.

  const els = {
    add: byId("addHabitButton"),
    addSecondary: byId("addHabitButtonSecondary"),
    emptyCreate: byId("habitEmptyCreate"),
    board: byId("habitBoard"),
    matrix: byId("habitHistoryMatrix"),
    empty: byId("habitEmpty"),
    dashboard: byId("dashboardHabits"),
    reminderDialog: byId("habitReminderDialog"), reminderForm: byId("habitReminderForm"),
    reminderTitle: byId("habitReminderTitle"), reminderTime: byId("habitReminderTime"),
    reminderId: byId("habitReminderId"), reminderCancel: byId("habitReminderCancel"),
    activeSummary: byId("habitSummaryActive"),
    dueSummary: byId("habitSummaryDue"),
    dueSummaryLabel: byId("habitSummaryDueLabel"),
    streakSummary: byId("habitSummaryBestStreak"),
    boardShell: byId("habitBoardShell"),
    planTitle: byId("habitPlanTitle"),
    planDescription: byId("habitPlanDescription"),
    dateLabel: byId("habitPlanDateLabel"),
    dateToggle: byId("habitDateToggle"),
    logDate: byId("habitLogDate"),
    toggleArchived: byId("toggleArchivedHabits"),
    dialog: byId("habitDialog"),
    form: byId("habitForm"),
    editId: byId("habitEditId"),
    title: byId("habitDialogTitle"),
    close: byId("habitDialogClose"),
    cancel: byId("cancelHabitButton"),
    deleteButton: byId("deleteHabitButton"),
    saveAnother: byId("saveHabitAnotherButton"),
    name: byId("habitName"),
    realm: byId("habitRealm"),
    effort: byId("habitEffort"),
    scheduleType: byId("habitScheduleType"),
    scheduleCountWrap: byId("habitScheduleCountWrap"),
    scheduleCountLabel: byId("habitScheduleCountLabel"),
    scheduleCount: byId("habitScheduleCount"),
    daypart: byId("habitDaypart"),
    note: byId("habitNote"),
    activity: byId("habitLinkedActivity"),
    addJournalHabits: byId("addJournalHabits"),
    rewardPreview: byId("habitRewardPreview"),
    cadenceEditNote: byId("habitEditCadenceNote"),
    toast: byId("habitToast"),
    toastTitle: byId("habitToastTitle"),
    toastReward: byId("habitToastReward")
  };

  init();

  function init() {
    bindEvents();
    // In-app reminders only: no fake push notification or background execution.
    window.setInterval(() => { if (initialized) refreshDueReminders(); }, 60000);
    window.addEventListener("focus", refreshDueReminders);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshDueReminders(); });
    const changed = ensureHabitsState();
    const coinRepaired = repairRecentHabitCoinRewards();
    initialized = true;
    if (changed || coinRepaired) persist(coinRepaired ? "habits-v0309-coin-repair" : "habits-init", { render: false });
    render();
  }


  function repairRecentHabitCoinRewards() {
    const root = app.getState();
    const store = root.habits;
    if (!store || !Array.isArray(store.items) || !Array.isArray(store.completions)) return false;
    const recentDates = new Set([todayKey(), dateKeyWithOffset(-1)]);
    const events = root.rewardLedger?.events || [];
    let changed = false;

    store.completions.forEach(log => {
      if (!log || !recentDates.has(log.date) || Number(log.coins || 0) > 0 || dayOverride(store,log.habitId,log.date)) return;
      const original = events.find(event => event?.id === log.rewardEventId);
      if (Number(original?.coins || 0) > 0) {
        log.coins = Number(original.coins);
        changed = true;
        return;
      }
      const repairSourceId = `${log.habitId}:${log.date}`;
      const priorRepair = events.find(event => event?.source === "habit-coin-repair" && event.sourceId === repairSourceId);
      if (Number(priorRepair?.coins || 0) > 0) {
        log.coins = Number(priorRepair.coins);
        log.coinRepairEventId = priorRepair.id || null;
        changed = true;
        return;
      }
      const habit = store.items.find(item => item?.id === log.habitId);
      if (!habit) return;
      const streak = Math.max(1, Number(log.rewardStreakAfter || log.streakAfter || 1));
      const coins = habitCoinReward(habit, streak);
      const reward = app.awardActivity?.({
        source: "habit-coin-repair",
        sourceId: repairSourceId,
        label: `${habit.name} · coin repair`,
        coins,
        xp: 0, realmXP: 0, statXP: 0, storyEnergyBase: 0,
        progressionRelevant: false,
        at: rewardDateForDateKey(log.date).toISOString(),
        metadata: { habitId: habit.id, completedForDate: log.date, repair: true }
      });
      if (Number(reward?.coins || 0) > 0) {
        log.coins = Number(reward.coins);
        log.coinRepairEventId = reward.eventId || null;
        changed = true;
      }
    });
    return changed;
  }

  function bindEvents() {
    els.add?.addEventListener("click", () => openHabitDialog());
    els.addJournalHabits?.addEventListener("click", addJournalHabits);
    els.activity?.addEventListener("change",()=>{
      if (!els.name.value.trim() && ACTIVITY_LABELS[els.activity.value]) els.name.value=ACTIVITY_LABELS[els.activity.value];
      renderHabitRewardPreview();
    });
    els.addSecondary?.addEventListener("click", () => openHabitDialog());
    els.emptyCreate?.addEventListener("click", () => openHabitDialog());
    els.close?.addEventListener("click", closeHabitDialog);
    els.cancel?.addEventListener("click", closeHabitDialog);
    els.deleteButton?.addEventListener("click", deleteHabitFromDialog);
    els.form?.addEventListener("submit", saveHabitFromDialog);
    els.reminderForm?.addEventListener("submit", saveHabitReminder);
    els.reminderCancel?.addEventListener("click", () => els.reminderDialog?.close());
    els.scheduleType?.addEventListener("change", updateScheduleControls);
    els.scheduleCount?.addEventListener("input", renderHabitRewardPreview);
    els.effort?.addEventListener("change", renderHabitRewardPreview);
    els.daypart?.addEventListener("change", renderHabitRewardPreview);
    els.toggleArchived?.addEventListener("click", () => {
      showArchived = !showArchived;
      render();
    });
    els.dateToggle?.addEventListener("click", () => {
      habitViewOffset = habitViewDateKey() === todayKey() ? -1 : 0;
      selectedHistoryDate = null;
      matrixDate = null;
      render();
    });

    els.logDate?.addEventListener("change", () => {
      if (validLogDate(els.logDate.value)) {selectedHistoryDate = els.logDate.value;matrixDate=selectedHistoryDate;}
      render();
    });
    document.addEventListener("change", event => {
      const dashInput=event.target.closest?.("[data-dashboard-date],[data-dashboard-year-habit]");
      if(dashInput){
        if(dashInput.matches("[data-dashboard-year-habit]"))dashboardYearHabit=dashInput.value;
        else if(validLogDate(dashInput.value))dashboardDate=dashInput.value;
        renderDashboard();return;
      }
      const matrixInput=event.target.closest?.("[data-habit-matrix-date]");
      if(matrixInput){if(validLogDate(matrixInput.value))matrixDate=matrixInput.value;renderMatrix();return;}
      const field=event.target.closest?.("[data-habit-day-status]");
      if(!field)return;
      setDayStatus(field.dataset.habitDayStatus,field.dataset.habitDate,field.value);
      render();
    });
    document.addEventListener("click", event => {
      const dateMode = event.target.closest?.("[data-habit-date-mode]");
      if (dateMode) {
        const offset = dateMode.dataset.habitDateMode === "yesterday" ? -1 : 0;
        habitViewOffset=offset;selectedHistoryDate=null;matrixDate=null;render();
      }

      const dashControl=event.target.closest?.("[data-dashboard-mode],[data-dashboard-nav],[data-dashboard-brush]");
      if(dashControl){
        const d=dashControl.dataset;
        if(d.dashboardMode)dashboardMode=d.dashboardMode;
        if(d.dashboardBrush)dashboardBrush=d.dashboardBrush;
        if(d.dashboardNav){
          const date=parseDateKey(dashboardDate||todayKey()), n=Number(d.dashboardNav);
          dashboardDate=d.dashboardNav==="today"?todayKey():dashboardMode==="year"?formatDateKey(new Date(date.getFullYear()+n,0,1,12)):dashboardMode==="month"?formatDateKey(new Date(date.getFullYear(),date.getMonth()+n,1,12)):formatDateKey(addDays(date,n*7));
          if(dashboardDate>todayKey())dashboardDate=todayKey();
        }
        renderDashboard();return;
      }
      const dashCell=event.target.closest?.("[data-dashboard-cell]");
      if(dashCell){
        const {dashboardCell:id,habitDate:date}=dashCell.dataset;
        const ok=dashboardBrush==="toggle"?toggleDayStatus(id,date):setDayStatus(id,date,dashboardBrush);
        if(!ok){app.showToast?.("Could not save this habit check-in.");renderDashboard();}
        return;
      }
      const matrixControl=event.target.closest?.("[data-habit-matrix-mode],[data-habit-matrix-nav],[data-habit-matrix-brush]");
      if(matrixControl){
        const d=matrixControl.dataset;
        if(d.habitMatrixMode){matrixMode=d.habitMatrixMode;matrixDate ||= habitViewDateKey();}
        if(d.habitMatrixBrush)matrixBrush=d.habitMatrixBrush;
        if(d.habitMatrixNav){
          const date=parseDateKey(matrixDate||habitViewDateKey());
          if(d.habitMatrixNav==="today")matrixDate=todayKey();
          else if(matrixMode==="month")matrixDate=formatDateKey(new Date(date.getFullYear(),date.getMonth()+Number(d.habitMatrixNav),1,12));
          else matrixDate=formatDateKey(addDays(date,Number(d.habitMatrixNav)*7));
          if(matrixDate>todayKey())matrixDate=todayKey();
        }
        renderMatrix();return;
      }
      const matrixCell=event.target.closest?.("[data-habit-matrix-cell]");
      if(matrixCell){
        const {habitMatrixCell:id,habitDate:date}=matrixCell.dataset;
        const ok=matrixBrush==="toggle"?toggleDayStatus(id,date):setDayStatus(id,date,matrixBrush);
        if(!ok){app.showToast?.("Could not save this habit check-in.");renderMatrix();}
        return;
      }
      const toggle=event.target.closest?.("[data-habit-toggle]");
      if(toggle){
        const {habitToggle:id,habitDate:date}=toggle.dataset;
        if(!toggleDayStatus(id,date)){app.showToast?.("Could not save this habit check-in.");render();}
        return;
      }

      const promote = event.target.closest?.("[data-habit-promote-quest]");
      if (promote) {
        event.preventDefault();
        promoteQuestToHabit(promote.dataset.habitPromoteQuest);
        return;
      }
      const linkedAction = event.target.closest?.("[data-habit-run-quest]");
      if (linkedAction) {
        event.preventDefault();
        runLinkedQuest(linkedAction.dataset.habitRunQuest);
        return;
      }
      const complete = event.target.closest?.("[data-habit-complete]");
      if (complete) {
        completeHabit(complete.dataset.habitComplete, complete.dataset.habitDate || todayKey());
        return;
      }

      const remind = event.target.closest?.("[data-habit-remind]");
      if (remind) {
        openHabitReminder(remind.dataset.habitRemind);
        return;
      }
      const edit = event.target.closest?.("[data-habit-edit]");
      if (edit) {
        openHabitDialog(edit.dataset.habitEdit);
        return;
      }

      const archive = event.target.closest?.("[data-habit-archive]");
      if (archive) {
        toggleHabitArchive(archive.dataset.habitArchive);
      }
    });

    window.addEventListener("life-rpg:view-changed", event=>{
      if(!initialized)return;
      if(event.detail?.view==="basecamp"){render();}
      if(event.detail?.view==="habits")renderMatrix();
    });
    window.addEventListener("life-rpg:time-change", () => { if (initialized) render(); });
    window.addEventListener("life-rpg:render", () => {
      if (!initialized) return;
      ensureHabitsState();
      render();
    });
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function ensureHabitsState() {
    const state = app.getState();
    let changed = false;

    if (!state.habits || typeof state.habits !== "object" || Array.isArray(state.habits)) {
      const shadow = readShadow();
      state.habits = shadow || defaultHabitState();
      changed = true;
    }

    const previousHabitSchema = Number(state.habits.schemaVersion || 0);
    if (previousHabitSchema < 3) {
      if (repairArchiveRestoreRegression(state.habits)) changed = true;
      state.habits.schemaVersion = HABIT_SCHEMA;
      changed = true;
    } else if (previousHabitSchema < HABIT_SCHEMA) {
      state.habits.schemaVersion = HABIT_SCHEMA;
      changed = true;
    }

    if (!Array.isArray(state.habits.items)) {
      state.habits.items = [];
      changed = true;
    }

    if (!Array.isArray(state.habits.completions)) {
      state.habits.completions = [];
      changed = true;
    }
    if (!state.habits.reminders || typeof state.habits.reminders !== "object" || Array.isArray(state.habits.reminders)) {
      state.habits.reminders = {};
      changed = true;
    }

    state.habits.items.forEach(habit => {
      if (habit.active === undefined) { habit.active = true; changed = true; }
      if (!habit.scheduleStartDate) { habit.scheduleStartDate = habit.createdDate || todayKey(); changed = true; }
      if (!habit.trackingFrom) { habit.trackingFrom = Date.now(); changed = true; }
      if (!habit.schedule || typeof habit.schedule !== "object") { habit.schedule = { type: "daily" }; changed = true; }
      if (!EFFORTS[habit.effort]) { habit.effort = "low"; changed = true; }
      if (!REALMS.includes(habit.realm)) { habit.realm = "Health"; changed = true; }
      if (!DAYPARTS[habit.daypart]) { habit.daypart = "anytime"; changed = true; }
    });

    writeShadow(state.habits);
    return changed;
  }

  function defaultHabitState() {
    return {
      schemaVersion: HABIT_SCHEMA,
      items: [],
      completions: [],
      reminders: {}
    };
  }

  function repairArchiveRestoreRegression(store) {
    if (!store || !Array.isArray(store.items) || !Array.isArray(store.completions)) return false;

    let repaired = false;
    const now = Date.now();
    const threeDays = 3 * 24 * 60 * 60 * 1000;

    store.items.forEach(habit => {
      if (!habit || habit.active === false || !habit.archivedAt || !habit.scheduleStartDate) return;

      const trackingFrom = Number(habit.trackingFrom || 0);
      const archivedAt = Number(habit.archivedAt || 0);
      if (!trackingFrom || !archivedAt || trackingFrom < archivedAt || trackingFrom - archivedAt > threeDays) return;

      const trackingDate = formatDateKey(new Date(trackingFrom));
      if (trackingDate !== habit.scheduleStartDate) return;

      const earlier = store.completions
        .filter(log => log?.habitId === habit.id && typeof log.date === "string" && log.date < habit.scheduleStartDate)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      if (!earlier.length) return;

      // V0.24.8–V0.27.2 reset scheduleStartDate/trackingFrom when an archived habit
      // was restored. Recover the original tracking window from saved history.
      const earliestCompletion = earlier[0].date;
      const createdDate = typeof habit.createdDate === "string" ? habit.createdDate : null;
      habit.scheduleStartDate = createdDate && createdDate <= earliestCompletion ? createdDate : earliestCompletion;

      const createdAt = Number(habit.createdAt || 0);
      if (createdAt > 0 && createdAt < trackingFrom) {
        habit.trackingFrom = createdAt;
      } else {
        const recovered = parseDateKey(habit.scheduleStartDate);
        habit.trackingFrom = recovered.getTime();
      }

      habit.archiveRestoreRecoveredAt = now;
      repaired = true;
    });

    return repaired;
  }

  function habitState() {
    ensureHabitsState();
    return app.getState().habits;
  }

  function readShadow() {
    try {
      const raw = localStorage.getItem(SHADOW_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items) || !Array.isArray(parsed.completions)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeShadow(_value) {
    // V0.31.4ag: the canonical Life RPG save is now quota-safe. Older releases
    // duplicated this entire subsystem into localStorage, which could exhaust
    // Safari's small per-origin quota. Keep readShadow() for one-way recovery
    // from an old install, but retire the duplicate after the canonical save exists.
    try { localStorage.removeItem(SHADOW_KEY); } catch { /* best-effort cleanup */ }
  }

  function persist(source, { render: shouldRender = true } = {}) {
    const state = app.getState();
    writeShadow(state.habits);
    const saved = app.saveState({ source });
    if (shouldRender) render();
    return saved;
  }

  function render() {
    if (!els.board && !els.dashboard) return;
    const habits = habitState().items;
    const active = habits.filter(h => h.active !== false);
    const archived = habits.filter(h => h.active === false);
    const today = todayKey();
    const viewDate = habitViewDateKey();

    const todaySnapshots = active.map(habit => snapshotForHabit(habit, today));
    const snapshotsAt=date=>date===today?todaySnapshots.filter(s=>s.trackable):active.filter(h=>isTrackableOnDate(h,date)).map(h=>snapshotForHabit(h,date));
    const boardSnapshots = snapshotsAt(viewDate);

    if (els.activeSummary) els.activeSummary.textContent = String(active.length);
    if (els.dueSummary) els.dueSummary.textContent = String(boardSnapshots.filter(s => s.canComplete && !s.periodComplete).length);
    if (els.dueSummaryLabel) els.dueSummaryLabel.textContent = viewDate !== today ? "READY ON SELECTED DATE" : "READY TODAY";
    if (els.streakSummary) {
      const best = todaySnapshots.reduce((max, s) => Math.max(max, s.streak), 0);
      els.streakSummary.textContent = best ? `${best} ${best === 1 ? "period" : "periods"}` : "0";
    }

    if (els.toggleArchived) {
      els.toggleArchived.classList.toggle("hidden", archived.length === 0);
      els.toggleArchived.textContent = showArchived ? "Hide archived" : `Show archived (${archived.length})`;
    }

    renderDateControls(viewDate);
    renderBoard(boardSnapshots, archived, viewDate, active.length);
    renderDashboard();
    if(els.matrix?.closest(".view")?.classList.contains("active"))renderMatrix();
  }

  function renderDateControls(dateKey) {
    const historical = dateKey !== todayKey();
    if (els.boardShell) els.boardShell.classList.toggle("is-yesterday-v249", historical);
    if (els.planTitle) els.planTitle.textContent = historical ? "Past Habit Plan" : "Habit Day Plan";
    if (els.planDescription) {
      els.planDescription.textContent = historical
        ? "Log what you actually completed on this date. Existing rewards are not recalculated; each habit can be logged once per day."
        : "Habits are grouped by when they fit your day: morning, daytime, evening, then anytime. You can log them whenever real life requires it.";
    }
    if (els.dateLabel) els.dateLabel.textContent = `${dateWordFor(dateKey)} · ${friendlyDateLabel(dateKey)}`;
    if (els.dateToggle) els.dateToggle.textContent = historical ? "Back to Today →" : "← Log Yesterday";
    if (els.logDate) { els.logDate.max = todayKey(); els.logDate.value = dateKey; }
  }

  function renderBoard(activeSnapshots, archived, dateKey = todayKey(), totalActive = activeSnapshots.length) {
    if (!els.board || !els.empty) return;

    if (activeSnapshots.length === 0 && (!showArchived || archived.length === 0)) {
      if (totalActive > 0 && dateKey !== todayKey()) {
        els.empty.classList.add("hidden");
        els.board.innerHTML = `
          <div class="habit-history-empty-v249">
            <span>🕰️</span>
            <div><strong>No habits were being tracked on this date.</strong><small>Only habits that already existed on that date can be backfilled.</small></div>
          </div>`;
      } else {
        els.board.innerHTML = "";
        els.empty.classList.remove("hidden");
      }
      return;
    }

    els.empty.classList.add("hidden");

    const groups = Object.keys(DAYPARTS)
      .map(key => {
        const entries = activeSnapshots
          .filter(snapshot => normalizedDaypart(snapshot.habit) === key)
          .sort(compareHabitSnapshots);
        if (!entries.length) return "";
        const meta = DAYPARTS[key];
        const ready = entries.filter(snapshot => snapshot.canComplete && !snapshot.periodComplete).length;
        const clear = daypartClearInfo(key, entries, dateKey);
        return `
          <section class="habit-daypart-section-v131 ${clear.awarded ? "bonus-cleared-v23" : ""}" data-daypart="${key}">
            <header class="habit-daypart-heading-v131">
              <span class="habit-daypart-icon-v131">${meta.icon}</span>
              <div><small>${escapeHtml(daypartEyebrow(key))}</small><h3>${escapeHtml(meta.label)}</h3></div>
              <span class="habit-daypart-count-v131">${daypartStatusLabel(clear, ready)}</span>
            </header>
            <div class="habit-daypart-grid-v131">${entries.map(snapshot => renderHabitCard(snapshot, { dateKey })).join("")}</div>
          </section>`;
      })
      .join("");

    const archivedHtml = showArchived && archived.length
      ? `<div class="habit-archive-divider-v1"><span>Archived habits</span></div><div class="habit-daypart-grid-v131">${archived.map(h => renderHabitCard(snapshotForHabit(h, dateKey), { archived: true, dateKey })).join("")}</div>`
      : "";

    els.board.innerHTML = groups + archivedHtml;
  }

  // These are view controls only; every cell reads the same trackerDays data as
  // the Journal. Correction preserves the receipt and uses dayStatusV1.
  function repaintKeepingFocus(host,html,selector){
    const active=document.activeElement;
    const keys=["dashboardCell","dashboardMode","dashboardNav","dashboardBrush","dashboardDate","dashboardYearHabit","habitRunQuest","habitRemind","habitToggle","habitMatrixCell","habitMatrixMode","habitMatrixNav","habitMatrixBrush","habitMatrixDate"];
    const identity=active&&host.contains(active)&&active.matches(selector)?{key:keys.find(k=>active.dataset[k]!==undefined),date:active.dataset.habitDate}:null;
    if(identity?.key)identity.value=active.dataset[identity.key];
    const scroller=host.querySelector(".habit-matrix-scroll-ux4,.dashboard-habit-compact-grid-v314au");
    const scroll=scroller?{left:scroller.scrollLeft,top:scroller.scrollTop}:null;
    host.innerHTML=html;
    const updated=host.querySelector(".habit-matrix-scroll-ux4,.dashboard-habit-compact-grid-v314au");
    if(scroll&&updated){updated.scrollLeft=scroll.left;updated.scrollTop=scroll.top;}
    if(identity?.key){
      const control=[...host.querySelectorAll(selector)].find(b=>b.dataset[identity.key]===identity.value&&b.dataset.habitDate===identity.date);
      control?.focus({preventScroll:true});
    }
  }
  function renderMatrix(){
    if(!els.matrix)return;
    const date=matrixDate||habitViewDateKey();
    const data=matrixMode==="month"?getJournalTrackerMonth(date):getJournalTrackerWeek(date);
    const labels={done:"Done",open:"No entry",incomplete:"Not done",future:"Future date",before:"Before tracking",off:"Not scheduled"};
    const glyph={done:"✓",open:"○",incomplete:"×",future:"·",before:"—",off:"—"};
    const dateLabel=matrixMode==="month"?parseDateKey(date).toLocaleDateString(undefined,{month:"long",year:"numeric"}):friendlyDateLabel(data.start)+" – "+friendlyDateLabel(data.end);
    const today=todayKey();
    const canNext=data.end<today;
    const html=`<header class="habit-matrix-heading-ux4"><div><h2>Habit tracker</h2><p>Check in directly, or click a completed day to undo its entry. Earned rewards stay yours.</p></div>
      <div class="habit-matrix-modes-ux4" role="group" aria-label="Tracker period">${["week","month"].map(mode=>`<button type="button" class="secondary-button" data-habit-matrix-mode="${mode}" aria-pressed="${mode===matrixMode}">${mode==="week"?"Week":"Month"}</button>`).join("")}</div></header>
      <div class="habit-matrix-toolbar-ux4"><div class="habit-matrix-nav-ux4"><button type="button" class="secondary-button" data-habit-matrix-nav="-1" aria-label="Previous ${matrixMode}">‹</button><strong>${escapeHtml(dateLabel)}</strong><button type="button" class="secondary-button" data-habit-matrix-nav="1" aria-label="Next ${matrixMode}" ${canNext?"":"disabled"}>›</button><button type="button" class="text-button" data-habit-matrix-nav="today">Today</button><label class="habit-matrix-jump-ux4">Jump to date <input type="date" data-habit-matrix-date value="${escapeHtml(date)}" max="${today}" aria-label="Jump to tracker date"></label></div>
      <div class="habit-matrix-modes-ux4" role="group" aria-label="Check-in action">${[["toggle","Toggle"],["incomplete","Not done"],["missing","No entry"]].map(([key,label])=>`<button type="button" class="secondary-button" data-habit-matrix-brush="${key}" aria-pressed="${matrixBrush===key}">${label}</button>`).join("")}</div></div>
      ${data.habits.length?`<div class="habit-matrix-scroll-ux4" tabindex="0" role="region" aria-label="Habit check-in grid"><table class="habit-matrix-table-ux4" data-period="${matrixMode}"><thead><tr><th scope="col">Habit</th>${data.days.map(key=>`<th scope="col" ${key===today?'class="is-today"':""}><span>${parseDateKey(key).toLocaleDateString(undefined,{weekday:"short"})}</span><b>${parseDateKey(key).getDate()}</b></th>`).join("")}</tr></thead><tbody>${data.habits.map(row=>`<tr><th scope="row"><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.schedule)} · ${row.checkIns} check-ins${row.linked?" · Activity linked":""}</small></th>${data.days.map((key,i)=>{const status=row.cells[i],editable=row.editable[i];return `<td ${key===today?'class="is-today"':""}><button class="habit-matrix-cell-ux4 state-${status}" type="button" data-habit-matrix-cell="${escapeHtml(row.id)}" data-habit-date="${escapeHtml(key)}" data-habit-status="${status}" aria-label="${escapeHtml(row.name+" · "+friendlyDateLabel(key)+": "+labels[status]+(row.linked?" · Activity linked":""))}" title="${escapeHtml(labels[status]+(row.linked?" · Activity linked":""))}" ${editable?"":"disabled"}>${glyph[status]}</button></td>`;}).join("")}</tr>`).join("")}</tbody></table></div>`:"<p>No habits tracked in this period.</p>"}
      <p class="habit-matrix-legend-ux4"><span>✓ Done</span><span>○ No entry</span><span>× Not done</span><span>— Not available</span><span>Quest-linked entries follow their source.</span></p>`;
    repaintKeepingFocus(els.matrix,html,"[data-habit-matrix-cell],[data-habit-matrix-mode],[data-habit-matrix-nav],[data-habit-matrix-brush],[data-habit-matrix-date]");
  }

  function reminderKey(id, date = todayKey()) { return `${date}|${id}`; }

  function refreshDueReminders() {
    if (!els.dashboard || document.hidden) return;
    const reminders = habitState().reminders || {};
    const now = Date.now();
    const key = todayKey();
    const due = habitState().items.find(habit => habit.active !== false &&
      Number(reminders[reminderKey(habit.id, key)]?.until || 0) > 0 &&
      Number(reminders[reminderKey(habit.id, key)]?.until || 0) <= now &&
      !reminders[reminderKey(habit.id, key)]?.notified && snapshotForHabit(habit, key).canComplete);
    if (due) {
      reminders[reminderKey(due.id, key)].notified = true;
      persist("habits-reminder-due", { render: false });
      app.showToast?.(`❀ Reminder: ${due.name} is still open.`);
    }
    renderDashboard();
  }

  function openHabitReminder(id) {
    const habit = habitState().items.find(h => h.id === id && h.active !== false);
    if (!habit || !els.reminderDialog) return;
    els.reminderId.value = habit.id;
    els.reminderTitle.textContent = `Remind me: ${habit.name}`;
    const date = new Date(Date.now() + 60*60*1000);
    // A day-scoped reminder must never prefill tomorrow as if it were later today.
    if (date.toDateString() !== new Date().toDateString()) date.setHours(23, 59, 0, 0);
    els.reminderTime.value = `${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
    els.reminderDialog.showModal();
  }

  function saveHabitReminder(event) {
    event.preventDefault();
    const id = els.reminderId.value;
    if (!habitState().items.some(h=>h.id===id && h.active!==false)) return;
    els.reminderTime.setCustomValidity("");
    const match = /^(\d{2}):(\d{2})$/.exec(els.reminderTime.value);
    if (!match || +match[1]>23 || +match[2]>59) return;
    const now = new Date();
    const until = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +match[1], +match[2]).getTime();
    if (until <= Date.now()) { els.reminderTime.setCustomValidity("Please pick a time later today."); els.reminderTime.reportValidity(); return; }
    els.reminderTime.setCustomValidity("");
    habitState().reminders[reminderKey(id)] = { until, notified: false };
    els.reminderDialog.close();
    persist("habits-reminder-set");
    app.showToast?.(`❀ Reminder set for ${els.reminderTime.value} while the app is open.`);
  }

  // Today is a full dated tracker, not a second completion store.
  function renderDashboard() {
    if (!els.dashboard) return;
    const date=dashboardDate||todayKey(), today=todayKey(), mode=dashboardMode;
    const year=parseDateKey(date).getFullYear();
    const data=mode==="year"?trackerDays(Array.from({length:Math.round((Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000)},(_,i)=>formatDateKey(new Date(year,0,i+1,12)))):mode==="month"?getJournalTrackerMonth(date):getJournalTrackerWeek(date);
    const labels={done:"Done",open:"No entry",incomplete:"Not done",future:"Future date",before:"Before tracking",off:"Not scheduled"};
    const glyph={done:"✓",open:"",incomplete:"×",future:"",before:"—",off:"—"};
    const title=mode==="year"?String(year):mode==="month"?parseDateKey(date).toLocaleDateString(undefined,{month:"long",year:"numeric"}):friendlyDateLabel(data.start)+" – "+friendlyDateLabel(data.end);
    const rows=data.habits;
    const items=new Map(habitState().items.map(h=>[h.id,h]));
    const cell=(row,key,i)=>{
      const status=row.cells[i];
      const label=escapeHtml(row.name+" · "+friendlyDateLabel(key)+": "+labels[status]);
      return `<td class="${key===today?"is-today":""}"><button type="button" class="habit-matrix-cell-ux4 state-${status}" data-dashboard-cell="${escapeHtml(row.id)}" data-habit-date="${key}" data-habit-status="${status}" aria-pressed="${status==="done"}" aria-label="${label}" title="${label}" ${row.editable[i]?"":"disabled"}>${glyph[status]}</button></td>`;
    };
    const rowName=row=>{
      const habit=items.get(row.id), snapshot=habit?.active!==false?snapshotForHabit(habit,today):null;
      const reminder=habitState().reminders?.[reminderKey(row.id,today)];
      const later=snapshot?.canComplete&&data.start<=today&&data.end>=today? `<button type="button" class="today-habit-reminder ${reminder?.until&&reminder.until<=Date.now()?"is-due":""}" data-habit-remind="${escapeHtml(row.id)}" aria-label="Reminder for ${escapeHtml(row.name)}" title="${reminder?.until?"Change reminder":"Remind me later"}">${reminder?.until?"◷":"⏱"}</button>`:"";
      const launch=habit?.linkedQuestId&&snapshot?.canComplete&&data.start<=today&&data.end>=today? `<button type="button" class="today-habit-reminder" data-habit-run-quest="${escapeHtml(row.id)}" aria-label="Open linked quest for ${escapeHtml(row.name)}" title="Open linked quest">↗</button>`:"";
      return `<strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.schedule)} · ${row.checkIns} check-ins ${later}${launch}</small>`;
    };
    let grid="";
    if(rows.length && mode==="year"){
      if(!rows.some(r=>r.id===dashboardYearHabit))dashboardYearHabit=rows[0].id;
      const row=rows.find(r=>r.id===dashboardYearHabit), indices=new Map(data.days.map((key,i)=>[key,i]));
      grid=`<label class="today-habit-select">Habit <select data-dashboard-year-habit>${rows.map(r=>`<option value="${escapeHtml(r.id)}" ${r.id===row.id?"selected":""}>${escapeHtml(r.name)}</option>`).join("")}</select></label>
        <div class="habit-matrix-scroll-ux4"><table class="habit-matrix-table-ux4 today-habit-year" data-period="year"><thead><tr><th scope="col">Day</th>${Array.from({length:12},(_,m)=>`<th scope="col">${new Date(year,m,1).toLocaleDateString(undefined,{month:"short"})}</th>`).join("")}</tr></thead><tbody>${Array.from({length:31},(_,d)=>`<tr><th scope="row">${d+1}</th>${Array.from({length:12},(_,m)=>{const v=new Date(year,m,d+1,12);if(v.getMonth()!==m)return '<td class="today-habit-invalid"></td>';const key=formatDateKey(v);return cell(row,key,indices.get(key));}).join("")}</tr>`).join("")}</tbody></table></div>`;
    }else if(rows.length){
      grid=`<div class="habit-matrix-scroll-ux4" tabindex="0" role="region" aria-label="Habit check-in grid"><table class="habit-matrix-table-ux4" data-period="${mode}"><thead><tr><th scope="col">Habit</th>${data.days.map(key=>`<th scope="col" class="${key===today?"is-today":""}">${mode==="week"?`<span>${parseDateKey(key).toLocaleDateString(undefined,{weekday:"short"})}</span>`:""}<b>${parseDateKey(key).getDate()}</b></th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${rowName(row)}</th>${data.days.map((key,i)=>cell(row,key,i)).join("")}</tr>`).join("")}</tbody></table></div>`;
    }
    const html=`<div class="habit-matrix-toolbar-ux4"><div class="habit-matrix-modes-ux4" role="group" aria-label="Tracker view">${[["week","Weekly Check-in"],["month","Monthly Grid"],["year","Year in Pixels"]].map(([key,label])=>`<button type="button" class="secondary-button" data-dashboard-mode="${key}" aria-pressed="${mode===key}">${label}</button>`).join("")}</div></div>
      <div class="habit-matrix-toolbar-ux4"><div class="habit-matrix-nav-ux4"><button type="button" class="secondary-button" data-dashboard-nav="-1" aria-label="Previous ${mode}">‹</button><strong>${escapeHtml(title)}</strong><button type="button" class="secondary-button" data-dashboard-nav="1" aria-label="Next ${mode}" ${data.end>=today?"disabled":""}>›</button><button type="button" class="text-button" data-dashboard-nav="today">Today</button><label class="habit-matrix-jump-ux4">Jump <input type="date" data-dashboard-date value="${date}" max="${today}" aria-label="Jump to tracker date"></label></div>
      <div class="habit-matrix-modes-ux4" role="group" aria-label="Check-in action">${[["toggle","Toggle"],["incomplete","Not done"],["missing","No entry"]].map(([key,label])=>`<button type="button" class="secondary-button" data-dashboard-brush="${key}" aria-pressed="${dashboardBrush===key}">${label}</button>`).join("")}</div></div>
      ${grid||"<p>No habits tracked in this period.</p>"}
      <p class="habit-matrix-legend-ux4"><span>✓ Done</span><span>□ No entry</span><span>× Not done</span><span>— Not available</span><span>↗ Start linked quest / timer</span></p>`;
    repaintKeepingFocus(els.dashboard,html,"[data-dashboard-cell],[data-dashboard-mode],[data-dashboard-nav],[data-dashboard-brush],[data-dashboard-date],[data-dashboard-year-habit],[data-habit-run-quest],[data-habit-remind]");
  }

  function compareHabitSnapshots(a, b) {
    const daypartDiff = DAYPARTS[normalizedDaypart(a.habit)].order - DAYPARTS[normalizedDaypart(b.habit)].order;
    if (daypartDiff) return daypartDiff;
    return Number(b.canComplete) - Number(a.canComplete) || a.nextSort - b.nextSort || a.habit.name.localeCompare(b.habit.name);
  }

  function normalizedDaypart(habit) {
    return DAYPARTS[habit?.daypart] ? habit.daypart : "anytime";
  }

  function daypartEyebrow(key) {
    if (key === "morning") return "START THE DAY";
    if (key === "daytime") return "THROUGH THE DAY";
    if (key === "evening") return "WIND DOWN";
    return "WHENEVER IT FITS";
  }

  function currentDaypart() {
    const hour = new Date().getHours();
    if (hour < 12) return "morning";
    if (hour < 18) return "daytime";
    return "evening";
  }

  // The original completion/ledger record is an immutable reward receipt.
  // Corrections change only the effective dated Habit status, never pay again.
  function dayStatusKey(id,date){return id+":"+date;}
  function dayOverride(store,id,date){
    const value=store.dayStatusV1?.[dayStatusKey(id,date)];
    return ["incomplete","missing","done"].includes(value)?value:null;
  }
  function changeOverride(store,id,date,value){
    const marks={...(store.dayStatusV1||{})},key=dayStatusKey(id,date);
    if(value)marks[key]=value;else delete marks[key];
    store.dayStatusV1=marks;
  }
  function canEditDay(habit,date,store=habitState()){
    if(!habit||habit.active===false||!validLogDate(date)||!isTrackableOnDate(habit,date)||!isScheduledOnDate(habit,date))return false;
    const raw=store.completions.find(c=>c.habitId===habit.id&&c.date===date);
    return !raw||Number(raw.timestamp||0)>=Number(habit.trackingFrom||0);
  }
  function saveDayOverride(store,id,date,value){
    const old=store.dayStatusV1;
    changeOverride(store,id,date,value);
    let saved=false;
    try{saved=app.saveState({source:"habit-day-status",recoverOnFailure:false,suppressUiRefresh:false})!==false;}catch{}
    if(!saved){
      if(old===undefined)delete store.dayStatusV1;else store.dayStatusV1=old;
      render();return false;
    }
    app.renderAll?.();render();return true;
  }
  function setDayStatus(id,date,status){
    const store=habitState(),habit=store.items.find(h=>h.id===id);
    if(!["done","incomplete","missing"].includes(status)||!canEditDay(habit,date,store))return false;
    const raw=store.completions.find(c=>c.habitId===id&&c.date===date),mark=dayOverride(store,id,date);
    // Source-linked habits use a dated manual override, never a second reward.
    // The source activity and reward receipt are never edited by a Habit correction.
    if(activityLinked(habit)){
      const automatic=sourceCompletionsForHabit(habit).some(c=>c.date===date);
      const next=status==="done"?(automatic||raw?null:"done"):status==="missing"&&!(automatic||raw||mark==="done")?null:status;
      if(next===mark)return true;
      return saveDayOverride(store,id,date,next);
    }
    if(status==="done"){
      if(raw)return mark?saveDayOverride(store,id,date,null):true;
      return completeHabit(id,date)===true;
    }
    // A blank without any prior record needs no saved override.
    const next=status==="missing"&&!raw?null:status;
    if(next===mark)return true;
    return saveDayOverride(store,id,date,next);
  }
  function toggleDayStatus(id,date){
    const store=habitState(),habit=store.items.find(h=>h.id===id);
    if(!canEditDay(habit,date,store))return false;
    return setDayStatus(id,date,completionsForHabit(habit).some(c=>c.date===date)?"missing":"done");
  }
  function historicalLog(habit,dateKey) {
    return habitState().completions.find(c => c.habitId === habit.id && c.date === dateKey);
  }

  function renderHabitCard(snapshot, { archived = false, dateKey = todayKey() } = {}) {
    const { habit, streak, canComplete, completedOnDate, progressText, timingText, reward, baseReward, multiplier } = snapshot;
    const log = historicalLog(habit, dateKey);
    const note = habit.note ? `<p class="habit-card-note-v1">${escapeHtml(habit.note)}</p>` : "";
    const statusClass = archived ? "archived" : canComplete ? "ready" : completedOnDate ? "done-today" : "waiting";
    const historical = dateKey !== todayKey();
    const dateWord = dateWordFor(dateKey);
    const mark=dayOverride(habitState(),habit.id,dateKey);
    const status=completedOnDate?"done":mark==="incomplete"?"incomplete":"missing";
    const statusControl=canEditDay(habit,dateKey)?`<label class="habit-day-status-j2">Day status <select data-habit-day-status="${escapeHtml(habit.id)}" data-habit-date="${escapeHtml(dateKey)}" aria-label="Day status for ${escapeHtml(habit.name)}">${[["missing","No entry"],["done","Done"],["incomplete","Not done"]].map(([value,label])=>`<option value="${value}" ${status===value?"selected":""}>${label}</option>`).join("")}</select></label>`:"";

    let actionHtml;
    if (archived) {
      actionHtml = `<button class="secondary-button" type="button" data-habit-archive="${escapeHtml(habit.id)}">Restore</button>`;
    } else if (habit.linkedQuestId && !historical) {
      const quest = app.getQuestById?.(habit.linkedQuestId);
      const canLaunch = !historical && Boolean(quest);
      actionHtml = `<button class="primary-button habit-linked-launch-v32" type="button" data-habit-run-quest="${escapeHtml(habit.id)}" ${canLaunch ? "" : "disabled"}>${completedOnDate ? "✓ Heute erfasst" : isMinuteQuest(quest) ? "▶ Quest-Timer starten" : "↗ Quest öffnen"}</button>`;
    } else if (canComplete) {
      actionHtml = `<button class="primary-button habit-complete-button-v1" type="button" data-habit-complete="${escapeHtml(habit.id)}" data-habit-date="${escapeHtml(dateKey)}">✓ ${snapshot.restoring ? "Restore check-in (no new reward)" : (historical ? "Log for this date" : "Log done")+(activityLinked(habit)?"":" · +"+formatEnergy(reward)+" 🔥")}</button>`;
    } else {
      actionHtml = `<button class="secondary-button" type="button" disabled>${completedOnDate ? `Logged ${dateWord} ✓` : escapeHtml(timingText)}</button>`;
    }

    return `
      <article class="habit-card-v1 ${statusClass}">
        <div class="habit-card-top-v1">
          <div class="habit-card-title-v1">
            <span class="habit-realm-dot-v1 realm-${cssToken(habit.realm)}"></span>
            <div>
              <div class="habit-card-labels-v1">
                <span>${escapeHtml(habit.realm)}</span>
                <span>${DAYPARTS[normalizedDaypart(habit)].icon} ${escapeHtml(DAYPARTS[normalizedDaypart(habit)].label)}</span>
                <span>${escapeHtml(scheduleLabel(habit))}</span>
                <span>${escapeHtml(EFFORTS[habit.effort]?.label || "Low")} effort</span>
              </div>
              <h3>${escapeHtml(habit.name)}</h3>
            </div>
          </div>
          <button class="habit-edit-button-v1" type="button" data-habit-edit="${escapeHtml(habit.id)}" aria-label="Edit ${escapeHtml(habit.name)}">⋯</button>
        </div>

        ${note}

        <div class="habit-progress-panel-v1">
          <div>
            <small>${historical ? "THAT PERIOD" : "THIS PERIOD"}</small>
            <strong>${escapeHtml(progressText)}</strong>
            <span>${escapeHtml(timingText)}</span>
          </div>
          <div class="habit-streak-flame-v1 ${streak ? "active" : ""}">
            <span>🔥</span>
            <strong>${streak}</strong>
            <small>${escapeHtml(streakUnitLabel(habit, streak))}</small>
          </div>
        </div>

        ${activityLinked(habit) ? `<p class="habit-linked-info-v32">↔ ${escapeHtml(habit.linkedQuestId?"Quest / time log":ACTIVITY_LABELS[habit.linkedActivity])} · no second Habit reward</p>` : `<div class="habit-reward-line-v1">
          <div><small>BASE</small><strong>${formatEnergy(baseReward)} 🔥</strong></div>
          <span>×</span>
          <div><small>STREAK</small><strong>${formatMultiplier(multiplier)}</strong></div>
          <span>=</span>
          <div class="habit-reward-current-v1"><small>${historical ? "BACKFILL CLEAR" : "NEXT CLEAR"}</small><strong>${formatEnergy(reward)} 🔥 · ${Number(snapshot.coinReward || 0)} 🪙</strong></div>
        </div>`}

        ${statusControl}
        ${log?.backfilled && log.loggedAt ? `<small>Backfilled on ${escapeHtml(new Date(log.loggedAt).toLocaleString())}</small>` : ""}
        <footer class="habit-card-footer-v1">
          <span class="habit-no-penalty-v1">${activityLinked(habit) ? "Linked activity counts automatically on its own date." : historical ? "Backfills keep the original completion date and the actual logging timestamp." : streak ? "Keep going for a larger bonus." : "Fresh start. Nothing was lost."}</span>
          <div class="habit-card-actions-v1">
            <button class="text-button" type="button" data-habit-archive="${escapeHtml(habit.id)}">${habit.linkedQuestId ? (archived ? "Restore as Habit" : "Return to Quest") : archived ? "Restore" : "Archive"}</button>
            ${actionHtml}
          </div>
        </footer>
      </article>`;
  }

  function snapshotForHabit(habit, dateKey = todayKey()) {
    const completions = completionsForHabit(habit).filter(c => c.date <= dateKey);
    const period = currentPeriod(habit, dateKey);
    const target = targetForHabit(habit);
    const inPeriod = period ? completions.filter(c => c.periodKey === period.key) : [];
    const completedOnDate = completions.some(c => c.date === dateKey);
    const periodComplete = inPeriod.length >= target;
    const scheduleAllowsDate = isScheduledOnDate(habit, dateKey);
    const trackable = isTrackableOnDate(habit, dateKey);
    const canComplete = habit.active !== false && trackable && scheduleAllowsDate && !completedOnDate && (!historicalLog(habit,dateKey) || (Boolean(dayOverride(habitState(),habit.id,dateKey)) && canEditDay(habit,dateKey))); // Weekly/monthly extras allowed after goal.
    const streak = calculateStreak(habit, completions, dateKey);
    const candidate = canComplete && !activityLinked(habit) ? candidateCompletion(habit, period, dateKey) : null;
    const candidateCompletions = candidate ? [...completions, candidate] : completions;
    const candidateStreak = candidate ? calculateStreak(habit, candidateCompletions, dateKey) : streak;
    const rewardStreak = Math.max(streak, candidateStreak, 1);
    const multiplier = streakMultiplier(rewardStreak);
    const coinMultiplier = coinStreakMultiplier(rewardStreak);
    const coinReward = habitCoinReward(habit, rewardStreak);
    const baseReward = effortBase(habit);
    const rawReward = floor2(baseReward * multiplier);
    const previewAt = rewardDateForDateKey(dateKey).toISOString();
    const preview = app.previewActivityReward?.({
      source: "habit",
      sourceId: `${habit.id}:${dateKey}`,
      label: habit.name,
      realm: habit.realm,
      capability: app.inferCapability?.({ realm: habit.realm, label: habit.name, kind: "habit" }),
      coins: coinReward,
      storyEnergyBase: rawReward,
      at: previewAt
    });
    const restoring=Boolean(historicalLog(habit,dateKey)&&dayOverride(habitState(),habit.id,dateKey));
    const reward = activityLinked(habit) || restoring ? 0 : (preview ? Number(preview.storyEnergy || 0) : rawReward);

    return {
      habit,
      restoring,
      dateKey,
      streak,
      candidateStreak,
      canComplete,
      completedToday: dateKey === todayKey() && completedOnDate,
      completedOnDate,
      periodComplete,
      trackable,
      progressText: progressLabel(habit, inPeriod.length, target, dateKey),
      timingText: timingLabel(habit, { completedOnDate, periodComplete, dateKey, trackable }),
      reward,
      rawReward,
      baseReward,
      multiplier,
      coinReward: activityLinked(habit)||restoring?0:Number(preview?.coins ?? coinReward),
      coinMultiplier,
      nextSort: nextSortValue(habit, dateKey)
    };
  }

  function candidateCompletion(habit, period, dateKey = todayKey()) {
    return {
      id: "preview",
      habitId: habit.id,
      date: dateKey,
      timestamp: Date.now(),
      periodKey: period?.key || dateKey,
      reward: 0
    };
  }

  function completeHabit(habitId, requestedDateKey = todayKey()) {
    const state = app.getState();
    ensureHabitsState();
    const habit = state.habits.items.find(item => item.id === habitId);
    if (!habit || habit.active === false) return false;
    if (activityLinked(habit)) return setDayStatus(habitId,requestedDateKey,"done");

    const today = todayKey();
    if (!validLogDate(requestedDateKey)) return false;
    const dateKey = requestedDateKey;
    if(historicalLog(habit,dateKey)&&dayOverride(state.habits,habitId,dateKey)){
      return canEditDay(habit,dateKey,state.habits)&&saveDayOverride(state.habits,habitId,dateKey,null);
    }
    const snapshot = snapshotForHabit(habit, dateKey);
    if (!snapshot.canComplete) return;

    const period = currentPeriod(habit, dateKey);
    if (!period) return;

    const now = Date.now();
    const rewardDate = rewardDateForDateKey(dateKey);
    const provisional = {
      id: makeId("HC"),
      habitId: habit.id,
      date: dateKey,
      timestamp: now,
      loggedAt: new Date(now).toISOString(),
      periodKey: period.key,
      reward: 0,
      rawReward: 0,
      baseReward: snapshot.baseReward,
      multiplier: 1,
      streakAfter: 0,
      effort: habit.effort,
      backfilled: dateKey !== today
    };

    const before = completionsForHabit(habit);
    if (state.habits.completions.some(item => item.habitId === habitId && item.date === dateKey)) return false;

    const after = [...before, provisional];
    const rewardStreakAfter = calculateStreak(habit, after, dateKey);
    const currentStreakAfter = calculateStreak(habit, after, today);
    const streakForReward = Math.max(snapshot.streak, rewardStreakAfter, 1);
    const multiplier = streakMultiplier(streakForReward);
    const coinMultiplier = coinStreakMultiplier(streakForReward);
    const coins = habitCoinReward(habit, streakForReward);
    const rawReward = floor2(effortBase(habit) * multiplier);
    const effort = EFFORTS[habit.effort] || EFFORTS.low;
    const xp = Math.max(1, Number(effort.xp || 5));
    const capability = app.inferCapability?.({ realm: habit.realm, label: habit.name, kind: "habit" }) || "wellbeing";
    // A recovered save can contain a reward event without its completion.
    // Reuse it instead of invoking reward hooks twice.
    const priorReward = state.rewardLedger?.events?.find(e => e.source === "habit" && e.sourceId === `${habit.id}:${dateKey}`);
    const reward = priorReward ? { ...priorReward, eventId: priorReward.id, deduped: true } : app.awardActivity?.({
      source: "habit",
      sourceId: `${habit.id}:${dateKey}`,
      label: habit.name,
      realm: habit.realm,
      capability,
      xp,
      realmXP: xp,
      statXP: Math.max(1, Math.round(xp * 0.65)),
      coins,
      storyEnergyBase: rawReward,
      at: rewardDate.toISOString(),
      metadata: {
        effort: habit.effort,
        streakAfter: currentStreakAfter,
        rewardStreakAfter,
        coinMultiplier,
        periodKey: period.key,
        completedForDate: dateKey,
        loggedAt: provisional.loggedAt,
        backfilled: provisional.backfilled
      }
    }) || { xp: 0, statXP: 0, storyEnergy: rawReward, rawStoryEnergy: rawReward, coins: 0 };

    provisional.streakAfter = currentStreakAfter;
    provisional.rewardStreakAfter = rewardStreakAfter;
    provisional.multiplier = multiplier;
    provisional.rawReward = rawReward;
    provisional.reward = Number(reward.storyEnergy || 0);
    provisional.xp = Number(reward.xp || 0);
    provisional.coins = Number(reward.coins || 0);
    provisional.realmXP = Number(reward.realmXP || 0);
    provisional.stat = capability;
    provisional.statXP = Number(reward.statXP || 0);
    provisional.rewardEventId = reward.eventId || null;
    provisional.deduped = Boolean(reward.deduped);

    state.habits.completions.push(provisional);
    if(dayOverride(state.habits,habitId,dateKey))changeOverride(state.habits,habitId,dateKey,null);
    const daypartBonus = maybeAwardDaypartClear(normalizedDaypart(habit), dateKey);

    if (!persist(dateKey === today ? "habit-complete" : "habit-backfill")) return false;
    app.renderAll?.();
    showHabitToast(habit, priorReward ? {storyEnergy:0,xp:0,coins:0} : reward, currentStreakAfter, daypartBonus, dateKey);

    try {
      window.dispatchEvent(new CustomEvent("life-rpg:habit-complete", {
        detail: {
          habitId: habit.id,
          reward: priorReward ? 0 : reward.storyEnergy,
          xp: priorReward ? 0 : reward.xp,
          coins: priorReward ? 0 : reward.coins,
          streakAfter: currentStreakAfter,
          date: provisional.date,
          backfilled: provisional.backfilled
        }
      }));
    } catch {
      // Older browsers may not support CustomEvent construction; completion is already saved.
    }
    return true;
  }


  function showHabitToast(habit, reward, streakAfter, daypartBonus = null, dateKey = todayKey()) {
    if (!els.toast) return;
    const historical = dateKey !== todayKey();
    if (els.toastTitle) els.toastTitle.textContent = historical ? `${habit.name} · ${friendlyDateLabel(dateKey)}` : habit.name;
    if (els.toastReward) {
      const streakText = streakAfter > 1 ? ` · ${streakAfter}-${streakUnitLabel(habit, 1)} streak` : "";
      const clearText = daypartBonus?.awarded ? ` · ${DAYPARTS[daypartBonus.daypart].label} cleared +${formatEnergy(daypartBonus.storyEnergy)} 🔥` : "";
      const coinText = Number(reward.coins || 0) ? ` · +${Number(reward.coins || 0)} 🪙` : "";
      els.toastReward.textContent = `+${formatEnergy(reward.storyEnergy)} Story Energy · +${Number(reward.xp || 0)} XP${coinText}${streakText}${clearText}${historical ? " · backfilled" : ""}`;
    }
    els.toast.classList.remove("hidden");
    els.toast.classList.add("show");
    window.clearTimeout(showHabitToast.timer);
    showHabitToast.timer = window.setTimeout(() => {
      els.toast?.classList.remove("show");
      window.setTimeout(() => els.toast?.classList.add("hidden"), 180);
    }, 2400);
  }


  function daypartRewardEvent(daypart, dateKey = todayKey()) {
    const sourceId = `${dateKey}:${daypart}`;
    return (app.getState().rewardLedger?.events || []).find(event => event.source === "habit-daypart-clear" && event.sourceId === sourceId) || null;
  }

  function daypartClearInfo(daypart, snapshots = null, dateKey = todayKey()) {
    const source = Array.isArray(snapshots)
      ? snapshots
      : habitState().items
          .filter(habit => habit.active !== false && normalizedDaypart(habit) === daypart && isTrackableOnDate(habit, dateKey))
          .map(habit => snapshotForHabit(habit, dateKey));
    const due = source.filter(snapshot => snapshot.completedOnDate || (snapshot.canComplete && !snapshot.periodComplete));
    const event = daypartRewardEvent(daypart, dateKey);
    const done = due.filter(snapshot => snapshot.completedOnDate).length;
    return {
      daypart,
      total: due.length,
      done,
      eligible: due.length >= 2,
      complete: due.length >= 2 && due.every(snapshot => snapshot.completedOnDate),
      awarded: Boolean(event),
      rewardStoryEnergy: Number(event?.storyEnergy || 0)
    };
  }

  function daypartStatusLabel(info, ready) {
    if (info.awarded) return `Cleared · +${formatEnergy(info.rewardStoryEnergy)} 🔥`;
    if (info.eligible) return `${info.done}/${info.total} · clear bonus`;
    return ready ? `${ready} ready` : "clear";
  }

  function maybeAwardDaypartClear(daypart, dateKey = todayKey()) {
    const info = daypartClearInfo(daypart, null, dateKey);
    if (!info.eligible || !info.complete || info.awarded) return null;
    const sourceId = `${dateKey}:${daypart}`;
    const reward = app.awardActivity?.({
      source: "habit-daypart-clear",
      sourceId,
      label: `${DAYPARTS[daypart]?.label || "Habit"} habits cleared`,
      xp: 6,
      realmXP: 0,
      statXP: 0,
      coins: 0,
      storyEnergyBase: 0.6,
      progressionRelevant: false,
      at: rewardDateForDateKey(dateKey).toISOString(),
      metadata: { daypart, habitCount: info.total, completedForDate: dateKey, backfilled: dateKey !== todayKey() }
    });
    if (!reward) return null;
    return { awarded: true, daypart, storyEnergy: Number(reward.storyEnergy || 0), xp: Number(reward.xp || 0) };
  }

  function promoteQuestToHabit(questId) {
    const quest = app.getQuestById?.(questId);
    if (!quest) return;
    const found = habitState().items.find(h => h.linkedQuestId === questId);
    if (found) {
      if (found.active===false) { toggleHabitArchive(found.id); app.showToast?.("Habit restored with its original history."); }
      app.showToast?.(`“${quest.name}” ist bereits als Habit angelegt. Du kannst sein Wochenziel unter Habits ändern.`);
      app.showView?.("habits");
      openHabitDialog(found.id);
      return;
    }
    openHabitDialog(null, questId);
  }

  function isMinuteQuest(quest) {
    return /min|minute/i.test(String(quest?.unitLabel || ""));
  }

  function runLinkedQuest(habitId) {
    const habit = habitState().items.find(h => h.id === habitId);
    if (!habit?.linkedQuestId) return;
    const quest = app.getQuestById?.(habit.linkedQuestId);
    if (!quest) { app.showToast?.("Diese Quest ist nicht mehr vorhanden. Bearbeite die Habit-Verknüpfung."); return; }
    const availability = app.getQuestAvailability?.(quest);
    if (isMinuteQuest(quest)) {
      const time = window.LifeRPGTime;
      if (!time?.startQuest || time.getActive?.()) {
        app.showToast?.(time?.getActive?.() ? "Ein Timer läuft bereits. Bitte erst stoppen oder abbrechen." : "Timer ist noch nicht verfügbar.");
        return;
      }
      if (availability && availability.available === false) {
        // A time session can still be recorded even if today's Quest reward is on cooldown.
        // The free timer has its own real time ledger; no forced extra Quest payout.
        time.startClock?.({ categoryId: quest.realm === "Home" ? "life_admin" : "other", subcategory: quest.realm === "Home" ? "Household" : "Other", label: quest.name });
        app.showToast?.("Die Quest ist heute bereits erledigt; zusätzliche Zeit wird normal erfasst.");
      } else {
        time.startQuest({ questId: quest.id, minutes: Math.max(1, Number(quest.units || quest.planningMinutes || 10)) });
      }
      return;
    }
    if (availability && availability.available === false) {
      app.showToast?.(availability.reason || "Diese Quest ist gerade nicht erneut verfügbar.");
      return;
    }
    app.showView?.("quests");
    window.requestAnimationFrame?.(() => {
      // Use the real Quest logger/native route instead of inventing a Habit checkbox.
      const buttons = [...document.querySelectorAll(".complete-quest-button[data-quest-id], [data-native-quest-launch]")];
      const target = buttons.find(button => (button.dataset.questId || button.dataset.nativeQuestLaunch) === quest.id);
      if (target) target.click();
      else app.showToast?.("Öffne die verknüpfte Quest im Quest-Bereich, um sie zu loggen.");
    });
  }

  function linkedCompletionsForHabit(habit) {
    if (!habit?.linkedQuestId) return [];
    const root = app.getState();
    const quest = app.getQuestById?.(habit.linkedQuestId);
    if (!quest) return [];
    const target = Math.max(0.1, Number(quest.units || 1));
    const earliest = habit.createdDate || habit.scheduleStartDate || todayKey();
    const today = todayKey();
    const questByDay = new Map();
    for (const log of (root.completionLog || [])) {
      if (log?.questId !== habit.linkedQuestId || !log.at) continue;
      const stamp = new Date(log.at);
      if (!Number.isFinite(stamp.getTime())) continue;
      const date = validLogDate(log.date) ? log.date : formatDateKey(stamp);
      if (date < earliest || date > today) continue;
      questByDay.set(date, (questByDay.get(date) || 0) + Math.max(0, Number(log.units || 0)));
    }
    const timeByDay = new Map();
    for (const entry of (root.timeTracking?.entries || [])) {
      if (!entry || !entry.endAt) continue;
      // Only an explicit Quest timer or an unambiguous cleanup time log matches.
      const direct = entry.linkedQuestId === habit.linkedQuestId;
      const cleanup = /10.minute clean/i.test(String(quest.name || "")) &&
        entry.categoryId === "life_admin" && entry.subcategory === "Household" &&
        /clean|aufr[aä]um|putz|tidy|declutter|room reset|ordnen/i.test(String(entry.label || ""));
      if (!direct && !cleanup) continue;
      const stamp = new Date(entry.endAt);
      if (!Number.isFinite(stamp.getTime())) continue;
      const date = formatDateKey(stamp);
      if (date < earliest || date > today) continue;
      timeByDay.set(date, (timeByDay.get(date) || 0) + Math.max(0, Number(entry.minutes || 0)));
    }
    // The same timed session may appear in both ledgers; do not sum it twice.
    const dates = new Set([...questByDay.keys(), ...timeByDay.keys()]);
    return [...dates].filter(date => Math.max(questByDay.get(date) || 0, timeByDay.get(date) || 0) + 1e-7 >= target)
      .map(date => ({ id: `questlink:${habit.id}:${date}`, habitId: habit.id, date,
        periodKey: currentPeriod(habit, date)?.key || `D:${date}`, timestamp: rewardDateForDateKey(date).getTime(), linkedSource: true }));
  }

  function sourceCompletionsForHabit(habit) {
    if(habit.linkedQuestId)return linkedCompletionsForHabit(habit);
    const root=app.getState(), dates=new Set();
    if(habit.linkedActivity==="reading"){
      for(const log of root.bookLibrary?.logs||[]){
        if(!(Number(log.pages)>0||Number(log.minutes)>0||Number(log.chapters)>0||Number(log.volumes)>0||log.chapter))continue;
        dates.add(log.date||formatDateKey(new Date(log.at)));
      }
    }else if(habit.linkedActivity==="three-year"||habit.linkedActivity==="evening"){
      for(const [date,entry] of Object.entries(root.journal?.entries||{})){
        const personal=entry?.personalJournalV1;
        if(habit.linkedActivity==="three-year"?nonemptyText(entry?.yearQuestion):
          personal?.eveningCompletedV1===true || Object.values(personal?.evening||{}).some(v=>Number.isInteger(v)&&v>=1&&v<=5))dates.add(date);
      }
    }
    return [...dates].filter(date=>validLogDate(date)&&isTrackableOnDate(habit,date)&&isScheduledOnDate(habit,date))
      .map(date=>({id:`activitylink:${habit.id}:${date}`,habitId:habit.id,date,periodKey:currentPeriod(habit,date)?.key,timestamp:rewardDateForDateKey(date).getTime(),linkedSource:true}));
  }

  function addJournalHabits(){
    const store=habitState(),before=store.items,now=Date.now(),date=todayKey();
    const next=before.slice();let changed=false;
    for(const [source,daypart] of [["three-year","anytime"],["evening","evening"]]){
      if(next.some(h=>h.linkedActivity===source))continue;
      const match=next.findIndex(h=>h.active!==false&&!activityLinked(h)&&String(h.name||"").trim().toLowerCase()===ACTIVITY_LABELS[source].toLowerCase());
      if(match>=0){next[match]={...next[match],linkedActivity:source,updatedAt:now};changed=true;continue;}
      next.push({id:makeId("H"),name:ACTIVITY_LABELS[source],realm:"Health",effort:"low",daypart,linkedActivity:source,
        schedule:{type:"daily"},active:true,createdDate:date,createdAt:now,updatedAt:now,scheduleStartDate:date,trackingFrom:now});
      changed=true;
    }
    if(!changed){app.showToast?.("Journal habits already exist.");return;}
    store.items=next;
    let saved=false;
    try{saved=app.saveState({source:"journal-habits-create",recoverOnFailure:false,suppressUiRefresh:false})!==false;}catch{}
    if(!saved){store.items=before;app.showToast?.("Could not save journal habits.");return;}
    app.renderAll?.();render();app.showToast?.("Journal habits added.");
  }

  function openHabitDialog(habitId = null, questId = null) {
    if (!els.dialog || !els.form) return;
    ensureHabitsState();

    const habit = habitId ? habitState().items.find(item => item.id === habitId) : null;
    pendingQuestId = habit?.linkedQuestId || questId || null;
    const linkedQuest = pendingQuestId ? app.getQuestById?.(pendingQuestId) : null;
    els.form.reset();
    if(els.activity){els.activity.disabled=Boolean(pendingQuestId);els.activity.value=habit?.linkedActivity||"";}
    els.editId.value = habit?.id || "";
    els.title.textContent = habit ? "Edit habit" : "Create a habit";
    els.deleteButton?.classList.toggle("hidden", !habit);
    els.saveAnother?.classList.toggle("hidden", Boolean(habit));
    els.cadenceEditNote?.classList.toggle("hidden", !habit);

    if (habit) {
      els.name.value = habit.name || "";
      els.realm.value = REALMS.includes(habit.realm) ? habit.realm : "Health";
      els.effort.value = EFFORTS[habit.effort] ? habit.effort : "low";
      els.scheduleType.value = habit.schedule?.type || "daily";
      els.scheduleCount.value = scheduleCountValue(habit);
      els.daypart.value = normalizedDaypart(habit);
      els.note.value = habit.note || "";
    } else {
      els.realm.value = "Health";
      els.effort.value = "low";
      els.scheduleType.value = "daily";
      els.scheduleCount.value = "2";
      els.daypart.value = "anytime";
      els.note.value = linkedQuest ? `Auto-Tracking über Quest: ${linkedQuest.name}. Abschluss über Quest/Timer; keine doppelten Habit-Rewards.` : "";
      if (linkedQuest) {
        els.name.value = linkedQuest.name;
        els.realm.value = REALMS.includes(linkedQuest.realm) ? linkedQuest.realm : "Home";
        els.effort.value = "low";
        els.scheduleType.value = "weekly";
        els.scheduleCount.value = /10.minute clean/i.test(linkedQuest.name) ? "3" : "1";
      }
    }

    updateScheduleControls();
    renderHabitRewardPreview();
    els.dialog.showModal();
    setTimeout(() => els.name?.focus(), 0);
  }

  function closeHabitDialog() {
    pendingQuestId = null;
    els.dialog?.close();
  }

  function saveHabitFromDialog(event) {
    event.preventDefault();
    if (!els.name?.value.trim()) return;

    const store = habitState();
    const editId = els.editId.value;
    const existing = editId ? store.items.find(item => item.id === editId) : null;
    const schedule = scheduleFromForm();
    const now = Date.now();
    const today = todayKey();

    if (existing) {
      const scheduleChanged = JSON.stringify(normalizeSchedule(existing.schedule)) !== JSON.stringify(normalizeSchedule(schedule));
      existing.name = els.name.value.trim();
      existing.realm = REALMS.includes(els.realm.value) ? els.realm.value : "Health";
      existing.effort = EFFORTS[els.effort.value] ? els.effort.value : "low";
      existing.daypart = DAYPARTS[els.daypart?.value] ? els.daypart.value : "anytime";
      existing.note = els.note.value.trim();
      existing.schedule = schedule;
      if(!existing.linkedQuestId && els.activity)existing.linkedActivity=Object.hasOwn(ACTIVITY_LABELS,els.activity.value)?els.activity.value:null;
      existing.updatedAt = now;
      if (scheduleChanged) {
        existing.scheduleStartDate = today;
        existing.trackingFrom = now;
      }
    } else {
      store.items.push({
        id: makeId("H"),
        name: els.name.value.trim(),
        realm: REALMS.includes(els.realm.value) ? els.realm.value : "Health",
        effort: EFFORTS[els.effort.value] ? els.effort.value : "low",
        daypart: DAYPARTS[els.daypart?.value] ? els.daypart.value : "anytime",
        note: els.note.value.trim(),
        linkedQuestId: pendingQuestId || null,
        linkedActivity: !pendingQuestId&&Object.hasOwn(ACTIVITY_LABELS,els.activity?.value)?els.activity.value:null,
        schedule,
        active: true,
        createdDate: today,
        createdAt: now,
        updatedAt: now,
        scheduleStartDate: today,
        trackingFrom: now
      });
    }

    const createdHabit = existing ? null : store.items[store.items.length - 1];
    const stewardshipReward = createdHabit && !activityLinked(createdHabit) ? window.LifeRPGStewardship?.rewardCreation?.({
      type: "habit",
      id: createdHabit.id,
      label: createdHabit.name,
      fields: [createdHabit.name, createdHabit.realm]
    }) : null;

    const addAnother = !existing && event.submitter?.dataset.saveAnother === "true";
    persist(existing ? "habit-edit" : "habit-create");
    if(pendingQuestId) window.LifeRPGDaily?.render?.();
    if (Number(stewardshipReward?.xp || 0) > 0 || Number(stewardshipReward?.storyEnergy || 0) > 0) app.renderAll?.();
    if (addAnother) {
      const defaults = {
        realm: REALMS.includes(els.realm.value) ? els.realm.value : "Health",
        effort: EFFORTS[els.effort.value] ? els.effort.value : "low",
        scheduleType: els.scheduleType.value || "daily",
        scheduleCount: els.scheduleCount.value || "2",
        daypart: DAYPARTS[els.daypart?.value] ? els.daypart.value : "anytime"
      };
      resetHabitDialogForAnother(defaults);
    } else {
      closeHabitDialog();
    }
    if (stewardshipReward) {
      const upkeepText = window.LifeRPGStewardship?.statusText?.(stewardshipReward) || "";
      if (upkeepText) app.showToast?.(`Habit added · ${upkeepText}`);
    }
  }

  function resetHabitDialogForAnother(defaults = {}) {
    pendingQuestId = null;
    els.form?.reset();
    if(els.activity){els.activity.disabled=false;els.activity.value="";}
    els.editId.value = "";
    els.title.textContent = "Create a habit";
    els.deleteButton?.classList.add("hidden");
    els.saveAnother?.classList.remove("hidden");
    els.cadenceEditNote?.classList.add("hidden");
    els.realm.value = defaults.realm || "Health";
    els.effort.value = defaults.effort || "low";
    els.scheduleType.value = defaults.scheduleType || "daily";
    els.scheduleCount.value = defaults.scheduleCount || "2";
    els.daypart.value = defaults.daypart || "anytime";
    els.note.value = "";
    updateScheduleControls();
    renderHabitRewardPreview();
    window.setTimeout(() => els.name?.focus(), 20);
  }

  function deleteHabitFromDialog() {
    const id = els.editId?.value;
    if (!id) return;
    const store = habitState();
    const habit = store.items.find(item => item.id === id);
    if (!habit) return;

    if (habit.linkedQuestId) { if (habit.active!==false && window.confirm("Return this Habit to the Quest Board? Its history and link will be kept.")) toggleHabitArchive(id); closeHabitDialog(); return; }
    const okay = window.confirm(`Delete “${habit.name}”? Story Energy already earned from it will stay earned.`);
    if (!okay) return;

    store.items = store.items.filter(item => item.id !== id);
    store.completions = store.completions.filter(item => item.habitId !== id);
    closeHabitDialog();
    persist("habit-delete");
  }

  function toggleHabitArchive(habitId) {
    const store = habitState();
    const habit = store.items.find(item => item.id === habitId);
    if (!habit) return;

    const now = Date.now();
    if (habit.active === false) {
      // Restoring an archived habit must never rewrite its historical tracking window.
      // Existing completions remain the source of truth, so an accidental archive/restore
      // cannot erase a streak or make yesterday impossible to backfill.
      habit.active = true;
      habit.restoredAt = now;
      habit.updatedAt = now;
    } else {
      habit.active = false;
      habit.archivedAt = now;
      habit.updatedAt = now;
    }

    persist(habit.active ? "habit-restore" : "habit-archive");
    window.LifeRPGDaily?.render?.();
  }

  function updateScheduleControls() {
    const type = els.scheduleType?.value || "daily";
    const needsCount = type !== "daily";
    els.scheduleCountWrap?.classList.toggle("hidden", !needsCount);
    if (!needsCount) {
      renderHabitRewardPreview();
      return;
    }

    if (type === "interval") {
      els.scheduleCountLabel.textContent = "Every how many days?";
      els.scheduleCount.min = "2";
      els.scheduleCount.max = "31";
      if (Number(els.scheduleCount.value) < 2) els.scheduleCount.value = "2";
    } else if (type === "weekly") {
      els.scheduleCountLabel.textContent = "How many times per week?";
      els.scheduleCount.min = "1";
      els.scheduleCount.max = "7";
      if (Number(els.scheduleCount.value) > 7) els.scheduleCount.value = "2";
    } else {
      els.scheduleCountLabel.textContent = "How many times per month?";
      els.scheduleCount.min = "1";
      els.scheduleCount.max = "31";
      if (Number(els.scheduleCount.value) < 1) els.scheduleCount.value = "1";
    }

    renderHabitRewardPreview();
  }

  function renderHabitRewardPreview() {
    if (!els.rewardPreview) return;
    const effort = EFFORTS[els.effort?.value] || EFFORTS.low;
    const afterTwoWeeks = floor2(effort.base * streakMultiplier(14));
    const max = floor2(effort.base * STREAK_CAP);
    const schedule = scheduleFromForm();
    const cadence = scheduleLabel({ schedule });
    const daypart = DAYPARTS[els.daypart?.value] || DAYPARTS.anytime;

    if(pendingQuestId || ACTIVITY_LABELS[els.activity?.value]){
      els.rewardPreview.textContent="Tracks the linked activity on its own date. Manual corrections do not pay an additional reward.";
      return;
    }
    els.rewardPreview.innerHTML = `
      <div><span>Day plan</span><strong>${daypart.icon} ${escapeHtml(daypart.label)}</strong></div>
      <div><span>Cadence</span><strong>${escapeHtml(cadence)}</strong></div>
      <div><span>Base clear</span><strong>${formatEnergy(effort.base)} 🔥</strong></div>
      <div><span>14-period streak</span><strong>${formatEnergy(afterTwoWeeks)} 🔥</strong></div>
      <div><span>Maximum streak reward</span><strong>${formatEnergy(max)} 🔥</strong></div>`;
  }

  function scheduleFromForm() {
    const type = els.scheduleType?.value || "daily";
    let count = Math.max(1, Math.floor(Number(els.scheduleCount?.value || 1)));
    if (type === "interval") count = clamp(count, 2, 31);
    if (type === "weekly") count = clamp(count, 1, 7);
    if (type === "monthly") count = clamp(count, 1, 31);

    if (type === "daily") return { type: "daily" };
    if (type === "interval") return { type: "interval", every: count };
    if (type === "weekly") return { type: "weekly", target: count };
    return { type: "monthly", target: count };
  }

  function normalizeSchedule(schedule) {
    const type = schedule?.type || "daily";
    if (type === "interval") return { type, every: clamp(Math.floor(Number(schedule.every || 2)), 2, 31) };
    if (type === "weekly") return { type, target: clamp(Math.floor(Number(schedule.target || 1)), 1, 7) };
    if (type === "monthly") return { type, target: clamp(Math.floor(Number(schedule.target || 1)), 1, 31) };
    return { type: "daily" };
  }

  function scheduleCountValue(habit) {
    const schedule = normalizeSchedule(habit.schedule);
    if (schedule.type === "interval") return schedule.every;
    if (schedule.type === "weekly" || schedule.type === "monthly") return schedule.target;
    return 2;
  }

  function scheduleLabel(habit) {
    const schedule = normalizeSchedule(habit.schedule);
    if (schedule.type === "daily") return "Daily";
    if (schedule.type === "interval") return schedule.every === 2 ? "Every 2nd day" : `Every ${schedule.every} days`;
    if (schedule.type === "weekly") return `${schedule.target}× per week`;
    return `${schedule.target}× per month`;
  }

  function targetForHabit(habit) {
    const schedule = normalizeSchedule(habit.schedule);
    if (schedule.type === "weekly" || schedule.type === "monthly") return schedule.target;
    return 1;
  }

  function completionsForHabit(habit) {
    const trackingFrom = Number(habit.trackingFrom || 0);
    const store=habitState();
    const visible=c=>!["missing","incomplete"].includes(dayOverride(store,habit.id,c.date));
    const manual = store.completions.filter(c => c.habitId === habit.id && Number(c.timestamp || 0) >= trackingFrom && visible(c));
    if (!activityLinked(habit)) return manual;
    const merged = new Map();
    [...manual, ...sourceCompletionsForHabit(habit)].filter(visible).forEach(c => { if (!merged.has(c.date)) merged.set(c.date, c); });
    const prefix=habit.id+":";
    for(const [key,value] of Object.entries(store.dayStatusV1||{})){
      if(value!=="done"||!key.startsWith(prefix))continue;
      const date=key.slice(prefix.length);
      if(!merged.has(date)&&validLogDate(date)&&isTrackableOnDate(habit,date)&&isScheduledOnDate(habit,date))
        merged.set(date,{id:"manual-link:"+key,habitId:habit.id,date,periodKey:currentPeriod(habit,date)?.key,timestamp:rewardDateForDateKey(date).getTime(),linkedSource:true});
    }
    return [...merged.values()];
  }

  function currentPeriod(habit, dateKey = todayKey()) {
    const schedule = normalizeSchedule(habit.schedule);
    const date = parseDateKey(dateKey);
    const start = parseDateKey(habit.scheduleStartDate || habit.createdDate || dateKey);

    if (schedule.type === "daily") {
      return { key: `D:${dateKey}`, start: dateKey, current: true, initialPartial: false };
    }

    if (schedule.type === "interval") {
      const diff = daysBetween(start, date);
      if (diff < 0 || diff % schedule.every !== 0) return null;
      return { key: `I:${dateKey}`, start: dateKey, current: true, initialPartial: false };
    }

    if (schedule.type === "weekly") {
      const ws = startOfWeek(date);
      const wsKey = formatDateKey(ws);
      return {
        key: `W:${wsKey}`,
        start: wsKey,
        current: true,
        initialPartial: isSameWeek(start, ws) && formatDateKey(start) !== wsKey
      };
    }

    const monthKey = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
    return {
      key: `M:${monthKey}`,
      start: `${monthKey}-01`,
      current: true,
      initialPartial: start.getFullYear() === date.getFullYear() && start.getMonth() === date.getMonth() && start.getDate() !== 1
    };
  }

  function isScheduledOnDate(habit, dateKey = todayKey()) {
    const schedule = normalizeSchedule(habit.schedule);
    if (schedule.type === "daily" || schedule.type === "weekly" || schedule.type === "monthly") return true;
    return Boolean(currentPeriod(habit, dateKey));
  }

  function calculateStreak(habit, completions = completionsForHabit(habit), throughDateKey = todayKey()) {
    const periods = periodsThroughDate(habit, throughDateKey);
    if (!periods.length) return 0;
    const target = targetForHabit(habit);
    const counts = new Map();
    completions.filter(c => c.date <= throughDateKey).forEach(c => counts.set(c.periodKey, (counts.get(c.periodKey) || 0) + 1));
    const isComplete = period => (counts.get(period.key) || 0) >= target;

    let index = periods.length - 1;
    const current = periods[index];

    // The current period is still alive. Until it ends, an unfinished goal does not break a streak.
    if (current?.current && !isComplete(current)) index -= 1;

    let streak = 0;
    for (let i = index; i >= 0; i -= 1) {
      const period = periods[i];
      if (isComplete(period)) {
        streak += 1;
        continue;
      }
      // A habit created in the middle of a week/month gets a grace period for that first partial period.
      if (i === 0 && period.initialPartial) continue;
      break;
    }

    return streak;
  }

  function periodsThroughDate(habit, throughDateKey = todayKey()) {
    const schedule = normalizeSchedule(habit.schedule);
    const start = parseDateKey(habit.scheduleStartDate || habit.createdDate || throughDateKey);
    const today = parseDateKey(throughDateKey);
    if (start > today) return [];
    const periods = [];

    if (schedule.type === "daily") {
      for (let d = cloneDate(start); d <= today; d = addDays(d, 1)) {
        const key = formatDateKey(d);
        periods.push({ key: `D:${key}`, start: key, current: sameDate(d, today), initialPartial: false });
      }
      return periods;
    }

    if (schedule.type === "interval") {
      for (let d = cloneDate(start); d <= today; d = addDays(d, schedule.every)) {
        const key = formatDateKey(d);
        periods.push({ key: `I:${key}`, start: key, current: sameDate(d, today), initialPartial: false });
      }
      return periods;
    }

    if (schedule.type === "weekly") {
      const firstWeek = startOfWeek(start);
      const currentWeek = startOfWeek(today);
      for (let d = cloneDate(firstWeek); d <= currentWeek; d = addDays(d, 7)) {
        const key = formatDateKey(d);
        periods.push({
          key: `W:${key}`,
          start: key,
          current: sameDate(d, currentWeek),
          initialPartial: sameDate(d, firstWeek) && !sameDate(start, firstWeek)
        });
      }
      return periods;
    }

    let y = start.getFullYear();
    let m = start.getMonth();
    const endY = today.getFullYear();
    const endM = today.getMonth();
    while (y < endY || (y === endY && m <= endM)) {
      const key = `${y}-${pad(m + 1)}`;
      periods.push({
        key: `M:${key}`,
        start: `${key}-01`,
        current: y === endY && m === endM,
        initialPartial: y === start.getFullYear() && m === start.getMonth() && start.getDate() !== 1
      });
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    return periods;
  }

  function progressLabel(habit, count, target, dateKey = todayKey()) {
    const schedule = normalizeSchedule(habit.schedule);
    const historical = dateKey !== todayKey();
    if (schedule.type === "daily" || schedule.type === "interval") return count >= 1 ? "Done for this due date" : "0 / 1 done";
    if (schedule.type === "weekly") return `${count} / ${target} ${historical ? "that week" : "this week"}${count > target ? ` · +${count-target} extra` : ""}`;
    return `${count} / ${target} ${historical ? "that month" : "this month"}${count > target ? ` · +${count-target} extra` : ""}`;
  }

  function timingLabel(habit, { completedOnDate = false, periodComplete = false, dateKey = todayKey(), trackable = true } = {}) {
    if (habit.active === false) return "Archived";
    if (!trackable) return dateKey === todayKey() ? "Not active yet" : "Not tracked yet";
    const schedule = normalizeSchedule(habit.schedule);
    const historical = dateKey !== todayKey();

    if (schedule.type === "daily") {
      if (completedOnDate || periodComplete) return historical ? "Logged on this date" : "Back tomorrow";
      return historical ? "Ready to backfill" : "Ready today";
    }

    if (schedule.type === "interval") {
      if (currentPeriod(habit, dateKey)) {
        if (completedOnDate || periodComplete) return historical ? "Logged on this date" : `Back in ${schedule.every} days`;
        return historical ? "Due on this date" : "Due today";
      }
      if (historical) return "Not due on this date";
      const next = nextIntervalDue(habit);
      const days = next ? daysBetween(parseDateKey(todayKey()), next) : schedule.every;
      return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
    }

    if (schedule.type === "weekly") {
      if (periodComplete && !completedOnDate) return "Weekly goal met · extras welcome";
      if (periodComplete) return "Weekly goal met";
      if (completedOnDate) return historical ? "Logged on this date" : "Logged today";
      if (historical) return "Available on this date";
      const days = daysUntilEndOfWeek();
      return days === 0 ? "Last day this week" : `${days + 1} days left this week`;
    }

    if (periodComplete && !completedOnDate) return "Monthly goal met · extras welcome";
    if (periodComplete) return "Monthly goal met";
    if (completedOnDate) return historical ? "Logged on this date" : "Logged today";
    if (historical) return "Available on this date";
    const days = daysUntilEndOfMonth();
    return days === 0 ? "Last day this month" : `${days + 1} days left this month`;
  }

  function nextIntervalDue(habit) {
    const schedule = normalizeSchedule(habit.schedule);
    const start = parseDateKey(habit.scheduleStartDate || todayKey());
    const today = parseDateKey(todayKey());
    const diff = Math.max(0, daysBetween(start, today));
    const nextIndex = Math.ceil(diff / schedule.every);
    let due = addDays(start, nextIndex * schedule.every);
    const todayCompletion = completionsForHabit(habit).some(c => c.date === todayKey());
    if (sameDate(due, today) && todayCompletion) due = addDays(due, schedule.every);
    return due;
  }

  function nextSortValue(habit, dateKey = todayKey()) {
    const schedule = normalizeSchedule(habit.schedule);
    if (schedule.type !== "interval") return 0;
    if (dateKey !== todayKey()) return currentPeriod(habit, dateKey) ? parseDateKey(dateKey).getTime() : Number.MAX_SAFE_INTEGER;
    const next = nextIntervalDue(habit);
    return next ? next.getTime() : Number.MAX_SAFE_INTEGER;
  }

  function streakUnitLabel(habit, streak) {
    const type = normalizeSchedule(habit.schedule).type;
    const unit = type === "daily" ? "day" : type === "interval" ? "interval" : type === "weekly" ? "week" : "month";
    return `${unit}${streak === 1 ? "" : "s"}`;
  }

  function effortBase(habit) {
    return EFFORTS[habit.effort]?.base ?? EFFORTS.low.base;
  }

  function streakMultiplier(streak) {
    const safeStreak = Math.max(1, Number(streak || 1));
    return Math.min(STREAK_CAP, Math.pow(STREAK_GROWTH, safeStreak - 1));
  }

  function habitCoinBase(habit) {
    return { tiny: 5, low: 8, normal: 10, high: 15, boss: 20 }[habit?.effort] || 10;
  }

  function coinStreakMultiplier(streak) {
    const safe = Math.max(1, Math.round(Number(streak || 1)));
    if (safe >= 90) return 1.20;
    if (safe >= 30) return 1.15;
    if (safe >= 7) return 1.10;
    return 1;
  }

  function habitCoinReward(habit, streak) {
    return Math.max(1, Math.round(habitCoinBase(habit) * coinStreakMultiplier(streak)));
  }

  function formatMultiplier(value) {
    const floored = floor2(value);
    return `×${floored.toFixed(2)}`;
  }

  function formatEnergy(value) {
    const number = floor2(Number(value || 0));
    return number.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  }

  function floor2(value) {
    return Math.floor((Number(value || 0) + Number.EPSILON) * 100) / 100;
  }

  function makeId(prefix) {
    if (window.crypto?.randomUUID) return `${prefix}_${window.crypto.randomUUID()}`;
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function habitViewDateKey() {
    return selectedHistoryDate || dateKeyWithOffset(habitViewOffset);
  }

  function validLogDate(key) {
    return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && formatDateKey(parseDateKey(key)) === key && key <= todayKey();
  }

  function dateWordFor(key) {
    return key === todayKey() ? "Today" : key === dateKeyWithOffset(-1) ? "Yesterday" : key;
  }

  function dateKeyWithOffset(offsetDays = 0) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + Number(offsetDays || 0));
    return formatDateKey(date);
  }

  function isTrackableOnDate(habit, dateKey = todayKey()) {
    const startKey = habit.scheduleStartDate || habit.createdDate || todayKey();
    return parseDateKey(dateKey) >= parseDateKey(startKey);
  }

  function rewardDateForDateKey(dateKey) {
    const date = parseDateKey(dateKey);
    date.setHours(12, 0, 0, 0);
    return date;
  }

  function friendlyDateLabel(dateKey) {
    const date = parseDateKey(dateKey);
    try {
      return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(date);
    } catch {
      return dateKey;
    }
  }

  function todayKey() {
    return formatDateKey(new Date());
  }

  function parseDateKey(key) {
    const [year, month, day] = String(key).split("-").map(Number);
    return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
  }

  function formatDateKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function pad(number) {
    return String(number).padStart(2, "0");
  }

  function cloneDate(date) {
    return new Date(date.getTime());
  }

  function addDays(date, days) {
    const next = cloneDate(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  function daysBetween(a, b) {
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
  }

  function startOfWeek(date) {
    const d = cloneDate(date);
    const day = d.getDay();
    const delta = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + delta);
    d.setHours(12, 0, 0, 0);
    return d;
  }

  function isSameWeek(date, weekStart) {
    return sameDate(startOfWeek(date), weekStart);
  }

  function daysUntilEndOfWeek() {
    const today = parseDateKey(todayKey());
    const day = today.getDay();
    return day === 0 ? 0 : 7 - day;
  }

  function daysUntilEndOfMonth() {
    const today = parseDateKey(todayKey());
    const last = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12);
    return daysBetween(today, last);
  }

  function sameDate(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function cssToken(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  }

  function escapeHtml(value) {
    if (app.escapeHtml) return app.escapeHtml(value);
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // Read-only, derived weekly tracker for the Bullet Journal. Uses the SAME
  // completion resolver as the Habits page, including linked Quest/time logs.
  // Viewing a tracker never logs completions or grants rewards.
  function getJournalTrackerWeek(dateKey = todayKey()) {
    const date = parseDateKey(dateKey);
    if(!Number.isFinite(date.getTime()))return {start:"",days:[],habits:[],count:0};
    const weekStart = startOfWeek(date);
    const days = Array.from({length:7},(_,offset)=>{
      const d=cloneDate(weekStart);
      d.setDate(d.getDate()+offset);
      return formatDateKey(d);
    });
    return trackerDays(days);
  }
  function getJournalTrackerMonth(dateKey=todayKey()){
    const date=parseDateKey(dateKey);
    if(!Number.isFinite(date.getTime()))return {days:[],habits:[],count:0};
    const year=date.getFullYear(),month=date.getMonth();
    return trackerDays(Array.from({length:new Date(year,month+1,0,12).getDate()},(_,i)=>formatDateKey(new Date(year,month,i+1,12))));
  }
  function getJournalTrackerYear(year){
    if(!Number.isInteger(year)||year<1900||year>9999)return {days:[],habits:[],count:0};
    const count=Math.round((Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000);
    return trackerDays(Array.from({length:count},(_,i)=>formatDateKey(new Date(year,0,i+1,12))));
  }
  function trackerDays(days){
    const start=days[0],end=days[days.length-1],current=todayKey(),store=habitState();
    const habits=store.items.filter(habit=>habit&&habit.id).map(habit=>{
      const completions=completionsForHabit(habit);
      const doneDates=new Set(completions.map(item=>item.date));
      const within=completions.some(item=>item.date>=start&&item.date<=end);
      const recorded=days.some(key=>dayOverride(store,habit.id,key));
      if(habit.active===false&&!within&&!recorded)return null;
      const cells=days.map(key=>{
        if(doneDates.has(key))return "done";
        if(key>current)return "future";
        if(!isTrackableOnDate(habit,key))return "before";
        if(!isScheduledOnDate(habit,key))return "off";
        if(dayOverride(store,habit.id,key)==="incomplete")return "incomplete";
        return "open";
      });
      return {id:habit.id,name:String(habit.name||"Unnamed habit"),realm:habit.realm||"Health",
        schedule:scheduleLabel(habit),linked:activityLinked(habit),cells,
        editable:days.map(key=>canEditDay(habit,key,store)),
        checkIns:cells.filter(cell=>cell==="done").length};
    }).filter(Boolean);
    return {start,end,days,habits,count:habits.reduce((total,habit)=>total+habit.checkIns,0)};
  }

  // Journal shortcuts delegate to the SAME canonical Habit/Quest workflow.
  // Historical manual logs use their actual local date; linked quests keep their own log.
  function openFromJournal(habitId, dateKey = todayKey()) {
    const habit = habitState().items.find(item => item.id === habitId);
    if (!habit || !validLogDate(dateKey)) return false;
    selectedHistoryDate = dateKey;
    matrixDate = dateKey;
    app.showView?.("habits");
    render();
    window.requestAnimationFrame?.(() => {
      const edit = [...document.querySelectorAll("[data-habit-edit]")]
        .find(button => button.dataset.habitEdit === habitId);
      edit?.closest(".habit-card-v1")?.scrollIntoView?.({ block:"center", behavior:"smooth" });
    });
    return true;
  }
  function completeFromJournal(habitId, dateKey = todayKey()) {
    const habit = habitState().items.find(item => item.id === habitId);
    if (!habit || habit.active === false) return false;
    if (!validLogDate(dateKey)) return false;
    if (!snapshotForHabit(habit,dateKey).canComplete) return false;
    return completeHabit(habitId,dateKey) === true;
  }

  window.LifeRPGHabits = {
    render,
    openCreate: () => openHabitDialog(),
    openFromJournal,
    completeFromJournal,
    getHabits: () => habitState().items.map(item => ({ ...item })),
    getCompletions: () => habitState().completions.map(item => ({ ...item })),
    getJournalTrackerWeek,getJournalTrackerMonth,getJournalTrackerYear,setDayStatus,toggleDayStatus,
    isCompletionCorrected:(id,date)=>Boolean(dayOverride(habitState(),id,date)),
    // Read-only companion candidates reuse the exact Habit schedule/period checks.
    getDueForCompanion: (dateKey = todayKey()) => habitState().items
      .filter(habit => habit.active !== false && isTrackableOnDate(habit, dateKey))
      .map(habit => snapshotForHabit(habit, dateKey))
      .filter(snapshot => snapshot.canComplete && !snapshot.periodComplete)
      .map(snapshot => ({ id: snapshot.habit.id, name: snapshot.habit.name,
        daypart: normalizedDaypart(snapshot.habit), effort: snapshot.habit.effort || 'normal', linkedQuestId: snapshot.habit.linkedQuestId || null })),
    complete: completeHabit
  };
})();

