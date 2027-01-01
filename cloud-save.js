import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBFW-vUovZVkqTrxz-6UgZbSkH3eHjK-Ns",
  authDomain: "life-rpg-3afb7.firebaseapp.com",
  projectId: "life-rpg-3afb7",
  storageBucket: "life-rpg-3afb7.firebasestorage.app",
  messagingSenderId: "88670369654",
  appId: "1:88670369654:web:864bc94bbb5f25d073ec57"
};

const CLOUD_META_KEY = "lifeRpgCloudMetaV01";
const LOCAL_ROLLBACK_KEY = "lifeRpgLocalRollbackV01";
const SAVE_SCHEMA_VERSION = 7;
const SAVE_DEBOUNCE_MS = 12000; // Batch cloud uploads; local saving remains immediate.
const SAVE_MAX_WAIT_MS = 45000;
const CLOUD_STATE_FORMAT_GZIP = "gzip-base64-chunks-v1";
const CLOUD_STATE_FORMAT_PLAIN = "json-base64-chunks-v1";
const CLOUD_CHUNK_BYTE_LIMIT = 450000;

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

const app = window.LifeRPGApp;

let currentUser = null;
let cloudAuthSettled = false;
let cloudReady = false;
let knownRemoteRevision = null;
let saveTimer = null;
let saveQueuedAt = null;
let cloudDirty = false;
let lastStatusSignature = null;
// A cloud transaction can take seconds on Safari/mobile. Never race two writes of
// the same save revision. Queue one trailing sync for all edits made in flight.
let cloudSaveInFlight = null;
let cloudChangedDuringUpload = false;
let applyingRemote = false;
let pendingConflict = null;
let conflictOpen = false;
let lastCloudSavedAtClient = null;

// A user may explicitly open a mobile device in LOCAL-only mode if Firebase
// cannot complete authentication/reconciliation. No cloud writes or restores
// are permitted for the remainder of that page session.
function isLocalOnly() { return window.LifeRPGCloudLocalOnly === true; }
window.LifeRPGCloudActions = {
  signIn: () => signIn(),
  enterLocalMode: () => {
    window.LifeRPGCloudLocalOnly = true;
    cloudReady = false;
    clearTimeout(saveTimer);
    setStatus("local", "Local only · this session", "Cloud restore/uploads paused. Reload to reconnect safely.");
  }
};

// DZ24 read-only status for the optional Schoolcockpit bridge. The bridge is
// strictly paused until the existing cloud-save reconciles or the user resolves
// a save conflict. It must never write the main save document itself.
window.LifeRPGCloudStatus = { snapshot: () => ({ uid:currentUser?.uid || null, ready:!!currentUser && cloudReady && !conflictOpen && !app.hasPendingLocalSave?.(), settled: cloudAuthSettled }) };

// Check the actual server revision before a destructive wallet-only operation.
window.LifeRPGCoinResetSync = {
  async prepare() {
    if (!cloudAuthSettled || isLocalOnly() || conflictOpen) throw new Error("Reconnect or resolve save sync first.");
    if (!currentUser) return { uid: null };
    if (!cloudReady || !navigator.onLine || app.hasPendingLocalSave?.()) throw new Error("Connect and wait for save sync first.");
    const uid = currentUser.uid;
    if (cloudSaveInFlight) await cloudSaveInFlight;
    if (currentUser?.uid !== uid || !cloudReady || conflictOpen) throw new Error("Account or sync changed. Try again.");
    const revision = knownRemoteRevision;
    const snap = await getDocFromServer(currentSaveRef());
    if (currentUser?.uid !== uid || !cloudReady || conflictOpen || knownRemoteRevision !== revision ||
        (snap.exists() ? Number(snap.data().revision || 0) : 0) !== revision) {
      throw new Error("Cloud save changed. Use Sync to reconcile before resetting.");
    }
    return { uid };
  }
};

// T2: read-only preflight for the single bound Todoist import device.
window.LifeRPGTodoistSyncGuard = {
  async prepare() {
    // Reuse the local stale-tab check and the existing server revision preflight.
    app.coinResetContext();
    const checked = await window.LifeRPGCoinResetSync.prepare();
    const local = app.coinResetContext();
    if (!checked.uid || local.uid !== checked.uid || !window.LifeRPGCloudStatus.snapshot().ready)
      throw new Error("Todoist rewards require a reconciled signed-in cloud save.");
    return { uid: checked.uid, deviceId: getDeviceId(), ready: true };
  },
  async commit(context) {
    const assertOwner = () => {
      const local = app.coinResetContext();
      if (!context?.uid || local.uid !== context.uid || getDeviceId() !== context.deviceId ||
          !window.LifeRPGCloudStatus.snapshot().ready || !navigator.onLine)
        throw new Error("Todoist cloud sync changed; reconcile before continuing.");
    };
    assertOwner();
    if (cloudSaveInFlight) await cloudSaveInFlight;
    assertOwner();
    const expected = fingerprint(cleanState(app.getState()));
    await saveToCloud({ reason: "todoist-reward-sync" });
    assertOwner();
    const snap = await getDocFromServer(currentSaveRef());
    assertOwner();
    if (!snap.exists() || snap.data().revision !== knownRemoteRevision ||
        snap.data().stateFingerprint !== expected)
      throw new Error("Todoist save not yet confirmed in the cloud. Resolve sync before importing more.");
    return true;
  }
};

const els = {
  statusButton: byId("cloudStatusButton"),
  statusShort: byId("cloudStatusShort"),
  statusBadge: byId("cloudStatusBadge"),
  accountAvatar: byId("cloudAccountAvatar"),
  accountName: byId("cloudAccountName"),
  accountDetail: byId("cloudAccountDetail"),
  cloudSaveStatus: byId("cloudSaveStatus"),
  cloudSaveDetail: byId("cloudSaveDetail"),
  cloudLastSync: byId("cloudLastSync"),
  helpText: byId("cloudHelpText"),
  signInButton: byId("cloudSignInButton"),
  signOutButton: byId("cloudSignOutButton"),
  syncButton: byId("cloudSyncButton"),
  exportButton: byId("exportSaveButton"),
  importButton: byId("importSaveButton"),
  importFile: byId("importSaveFile"),
  conflictDialog: byId("cloudConflictDialog"),
  conflictLocalSummary: byId("conflictLocalSummary"),
  conflictCloudSummary: byId("conflictCloudSummary"),
  conflictUseLocal: byId("conflictUseLocalButton"),
  conflictUseCloud: byId("conflictUseCloudButton")
};

if (!app) {
  console.error("Life RPG cloud save could not initialize because the app API is unavailable.");
} else {
  initCloudSave().catch(error => {
    console.error("Cloud save initialization failed", error);
    setStatus("error", "Cloud unavailable", friendlyError(error));
  });
}

async function initCloudSave() {
  bindUI();
  setStatus("local", "Local only", "Sign in with Google to sync this save across devices.");

  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch (error) {
    console.warn("Firebase auth persistence could not be set", error);
  }

  onAuthStateChanged(auth, async user => {
    cloudAuthSettled = true;
    cancelQueuedSave();
    cloudDirty = false;
    currentUser = user || null;
    cloudReady = false;
    knownRemoteRevision = null;
    pendingConflict = null;

    if (!user) {
      renderSignedOut();
      return;
    }

    renderSignedIn(user);
    if (isLocalOnly()) {
      setStatus("local", "Local only · this session", "Cloud restore/uploads paused. Reload to reconnect safely.");
      return;
    }
    setStatus("saving", "Checking cloud…", "Comparing this device with your cloud save before anything is overwritten.");

    try {
      await reconcileWithCloud();
    } catch (error) {
      console.error("Cloud reconciliation failed", error);
      setStatus("error", app.hasPendingLocalSave?.() ? "Local save failed" : "Local safe · cloud pending", friendlyError(error));
    }
  });

  window.addEventListener("life-rpg:state-persisted", event => {
    if (isLocalOnly() || applyingRemote || !currentUser || !cloudReady || conflictOpen) return;
    // Identical local snapshots still notify UI consumers, but are not cloud work.
    if (event.detail?.contentChanged === false) return;
    cloudDirty = true;
    queueCloudSave();
  });
  // Flush pending real edits when leaving the visible page, or reconnecting.
  // No polling, and no new upload just because the page becomes visible.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && cloudDirty && navigator.onLine && !cloudSaveInFlight && !app.hasPendingLocalSave?.()) queueCloudSave(0);
  });
  window.addEventListener("life-rpg:local-save-error", () => {
    cancelQueuedSave();
    setStatus("error", "Local save failed", "Latest changes are not permanently saved. Export them before closing this tab.");
  });
}

function bindUI() {
  els.signInButton?.addEventListener("click", signIn);
  els.signOutButton?.addEventListener("click", () => signOut(auth));
  els.syncButton?.addEventListener("click", manualSync);
  els.exportButton?.addEventListener("click", exportSave);
  els.importButton?.addEventListener("click", () => els.importFile?.click());
  els.importFile?.addEventListener("change", importSaveFromFile);

  els.statusButton?.addEventListener("click", () => {
    app.showView("settings");
    window.setTimeout(() => byId("savePanel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  });

  els.conflictUseCloud?.addEventListener("click", async () => {
    if (!pendingConflict) return;
    await useCloudConflictChoice();
  });

  els.conflictUseLocal?.addEventListener("click", async () => {
    if (!pendingConflict) return;
    await useLocalConflictChoice();
  });

  window.addEventListener("online", () => {
    if (!isLocalOnly() && currentUser && cloudReady && !conflictOpen && !app.hasPendingLocalSave?.()) {
      if (cloudDirty) queueCloudSave(0);
      else setStatus("synced", "Synced", "Local and cloud save are already up to date.");
    }
  });

  window.addEventListener("offline", () => {
    if (currentUser && !app.hasPendingLocalSave?.()) setStatus("saving", "Local safe · offline", "Changes are still saved locally. Cloud sync will resume when this device is online.");
  });
}

async function signIn() {
  els.signInButton.disabled = true;
  setStatus("saving", "Signing in…", "Opening Google sign-in.");

  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    if (error?.code !== "auth/popup-closed-by-user") {
      app.showToast(`Google sign-in failed: ${friendlyError(error)}`);
      setStatus("error", "Sign-in failed", friendlyError(error));
    }
  } finally {
    els.signInButton.disabled = false;
  }
}

function renderSignedOut() {
  cancelQueuedSave();
  cloudDirty = false;
  cloudReady = false;
  conflictOpen = false;
  lastCloudSavedAtClient = null;

  els.signInButton?.classList.remove("hidden");
  els.signOutButton?.classList.add("hidden");
  els.syncButton?.classList.add("hidden");

  if (els.accountAvatar) {
    els.accountAvatar.innerHTML = "☁️";
  }
  if (els.accountName) els.accountName.textContent = "Not signed in";
  if (els.accountDetail) els.accountDetail.textContent = "Your current save is safe in this browser. Sign in to sync it across devices.";
  if (els.cloudLastSync) els.cloudLastSync.textContent = "—";

  setStatus("local", "Local only", "Google sign-in enables cloud sync. Local autosave remains active either way.");
}

function renderSignedIn(user) {
  els.signInButton?.classList.add("hidden");
  els.signOutButton?.classList.remove("hidden");
  els.syncButton?.classList.remove("hidden");

  if (els.accountName) els.accountName.textContent = user.displayName || "Google account";
  if (els.accountDetail) els.accountDetail.textContent = user.email || "Signed in with Google";

  if (els.accountAvatar) {
    els.accountAvatar.innerHTML = user.photoURL
      ? `<img src="${escapeAttribute(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`
      : "☁️";
  }
}

async function reconcileWithCloud() {
  if (isLocalOnly() || !currentUser) return;
  requireLocalPersistence();

  const expectedUid = currentUser.uid;
  const ref = currentSaveRef();
  const snap = await getDoc(ref);
  if (isLocalOnly() || currentUser?.uid !== expectedUid) return;
  const localState = cleanState(app.getState());
  const localFingerprint = fingerprint(localState);
  const meta = getCloudMeta();

  if (!snap.exists()) {
    knownRemoteRevision = 0;
    cloudReady = true;
    await saveToCloud({ force: true, reason: "first-cloud-save" });
    return;
  }

  const remote = await hydrateRemoteSave(ref, snap.data());
  if (isLocalOnly() || currentUser?.uid !== expectedUid) return;
  const remoteFingerprint = fingerprint(remote.state);
  lastCloudSavedAtClient = remote.savedAtClient || null;

  if (localFingerprint === remoteFingerprint) {
    acceptSyncedRevision(remote, localFingerprint);
    cloudReady = true;
    setStatus("synced", "Synced", "This device and the cloud contain the same save.");
    return;
  }

  if (isMeaningfullyEmpty(localState) && !isMeaningfullyEmpty(remote.state)) {
    applyRemoteSave(remote, "cloud-restored-empty-local");
    return;
  }

  if (!isMeaningfullyEmpty(localState) && isMeaningfullyEmpty(remote.state)) {
    knownRemoteRevision = remote.revision;
    cloudReady = true;
    await saveToCloud({ force: true, backupRemote: true, reason: "replace-empty-cloud" });
    return;
  }

  if (meta.lastSyncedRevision === remote.revision) {
    if (meta.lastSyncedFingerprint === localFingerprint) {
      applyRemoteSave(remote, "cloud-newer-same-base");
    } else {
      knownRemoteRevision = remote.revision;
      cloudReady = true;
      await saveToCloud({ reason: "offline-local-changes" });
    }
    return;
  }

  if (meta.lastSyncedRevision && meta.lastSyncedRevision !== remote.revision) {
    if (meta.lastSyncedFingerprint === localFingerprint) {
      applyRemoteSave(remote, "remote-changed-local-clean");
    } else {
      showConflict(remote);
    }
    return;
  }

  // First cloud comparison in this browser and both saves already contain progress.
  showConflict(remote);
}

function cancelQueuedSave() {
  clearTimeout(saveTimer);
  saveTimer = null;
  saveQueuedAt = null;
}

function queueCloudSave(delay = SAVE_DEBOUNCE_MS) {
  if (isLocalOnly() || !currentUser || !cloudReady || conflictOpen) return;
  if (saveQueuedAt === null) saveQueuedAt = Date.now();
  // Local persistence has already succeeded. One trailing sync for actual edits.
  if (cloudSaveInFlight) {
    cloudChangedDuringUpload = true;
    return;
  }
  if (navigator.onLine && delay > 0) setStatus("pending", "Local saved", "Your changes are saved in this browser and queued for cloud sync.");
  clearTimeout(saveTimer);
  const remaining = Math.max(0, SAVE_MAX_WAIT_MS - (Date.now() - saveQueuedAt));
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    saveToCloud().catch(error => {
      console.error("Cloud autosave failed", error);
      setStatus("error", app.hasPendingLocalSave?.() ? "Local save failed" : "Local safe · cloud pending", friendlyError(error));
    });
  }, Math.min(delay, remaining));
}

async function saveToCloud({ force = false, backupRemote = false, reason = "autosave" } = {}) {
  if (isLocalOnly() || !currentUser || (!cloudReady && !force) || conflictOpen) return;
  requireLocalPersistence();
  if (!navigator.onLine) {
    setStatus("saving", "Local safe · offline", "Changes are saved locally and will sync when this device is online again.");
    return;
  }

  if (cloudSaveInFlight) {
    if (force || backupRemote) {
      // Explicit restore/import/back-up writes must run after the current commit.
      try { await cloudSaveInFlight; } catch { /* the explicit write will re-check the remote revision */ }
      return saveToCloud({ force, backupRemote, reason });
    }
    cloudChangedDuringUpload = true;
    cloudDirty = true;
    return cloudSaveInFlight;
  }
  cancelQueuedSave();

  const operation = performCloudSave({ force, backupRemote, reason });
  cloudSaveInFlight = operation;
  try {
    const confirmed = await operation;
    if (confirmed && !cloudChangedDuringUpload && !app.hasPendingLocalSave?.()) cloudDirty = false;
    return confirmed;
  } finally {
    cloudSaveInFlight = null;
    if (cloudChangedDuringUpload && currentUser && cloudReady && !conflictOpen) {
      cloudChangedDuringUpload = false;
      if (cloudDirty) queueCloudSave(document.hidden ? 0 : SAVE_DEBOUNCE_MS);
    } else {
      cloudChangedDuringUpload = false;
    }
  }
}

async function performCloudSave({ force = false, backupRemote = false, reason = "autosave" } = {}) {
  const candidate = cleanState(app.getState());
  const candidateFingerprint = fingerprint(candidate);
  const meta = getCloudMeta();
  // Frequent UI-state saves may be identical to the latest synced canonical
  // state. Skip compression, chunk writes, revision growth and Firestore costs.
  if (!force && knownRemoteRevision !== null &&
      meta.lastSyncedRevision === knownRemoteRevision &&
      meta.lastSyncedFingerprint === candidateFingerprint) {
    setStatus("synced", "Synced", "Local and cloud save are already up to date.");
    return true;
  }
  setStatus("saving", "Local saved · cloud syncing", "Your progress is already saved in this browser. Updating your private cloud copy in the background.");
  const candidatePacked = await encodeCloudState(candidate);
  const ref = currentSaveRef();
  const deviceId = getDeviceId();
  const savedAtClient = new Date().toISOString();

  try {
    const result = await runTransaction(db, async transaction => {
      const snap = await transaction.get(ref);
      const remoteData = snap.exists() ? snap.data() : null;
      const remote = remoteData ? normalizeRemoteMeta(remoteData) : null;
      const remoteRevision = remote?.revision || 0;

      if (!force && knownRemoteRevision !== null && remoteRevision !== knownRemoteRevision) {
        const error = new Error("REMOTE_REVISION_CHANGED");
        error.code = "life-rpg/remote-revision-changed";
        throw error;
      }

      const remoteProgress = remoteData
        ? remoteProgressScore(remoteData)
        : 0;
      if (remote && !force && isMeaningfullyEmpty(candidate) && remoteProgress > 0) {
        const error = new Error("EMPTY_SAVE_BLOCKED");
        error.code = "life-rpg/empty-overwrite-blocked";
        throw error;
      }

      const coinResetId = candidate.rewardLedger?.coinBalanceAdjustment?.id || null;
      const firstCoinReset = coinResetId === "refocus-p1d-coin-reset-v1" && remoteData?.coinResetId !== coinResetId;
      const shouldBackup = remote && (
        backupRemote || firstCoinReset ||
        (remoteRevision > 0 && (remoteRevision + 1) % 20 === 0)
      );

      let remoteChunkPayloads = null;
      if (shouldBackup && isChunkedRemote(remoteData)) {
        // Read the old backup chunks concurrently. Sequential round-trips on
        // mobile networks could otherwise keep "Saving" visible for seconds.
        const chunkSnaps = await Promise.all(Array.from({ length: remote.chunkCount }, (_, index) =>
          transaction.get(cloudChunkRef(ref, index))
        ));
        remoteChunkPayloads = chunkSnaps.map((chunkSnap, index) => {
          if (!chunkSnap.exists()) {
            const error = new Error(`Cloud save chunk ${index + 1}/${remote.chunkCount} is missing.`);
            error.code = "life-rpg/cloud-chunk-missing";
            throw error;
          }
          return String(chunkSnap.data()?.data || "");
        });
      }

      if (shouldBackup) {
        const backupRef = doc(collection(db, "users", currentUser.uid, "backups"));
        let backupFormat;
        let backupChunks;
        let backupStateBytes;

        if (isChunkedRemote(remoteData)) {
          backupFormat = remote.stateFormat;
          backupChunks = remoteChunkPayloads || [];
          backupStateBytes = Math.max(0, Number(remoteData?.stateBytes || 0));
        } else {
          const legacyPacked = encodePlainCloudState(remoteData?.state && typeof remoteData.state === "object" ? remoteData.state : {});
          backupFormat = legacyPacked.stateFormat;
          backupChunks = legacyPacked.chunks;
          backupStateBytes = legacyPacked.stateBytes;
        }

        transaction.set(backupRef, {
          revision: remoteRevision,
          schemaVersion: Number(remote.schemaVersion || SAVE_SCHEMA_VERSION),
          stateFormat: backupFormat,
          chunkCount: backupChunks.length,
          stateBytes: backupStateBytes,
          stateFingerprint: remoteData?.stateFingerprint || null,
          progressScore: remoteProgress,
          savedAtClient: remote.savedAtClient || null,
          backupReason: firstCoinReset ? "coin-balance-adjustment" : backupRemote ? reason : "periodic",
          createdAtClient: savedAtClient,
          createdAt: serverTimestamp()
        });
        backupChunks.forEach((data, index) => {
          transaction.set(cloudChunkRef(backupRef, index), {
            index,
            data,
            revision: remoteRevision
          });
        });
      }

      const revision = remoteRevision + 1;
      transaction.set(ref, {
        revision,
        schemaVersion: SAVE_SCHEMA_VERSION,
        stateFormat: candidatePacked.stateFormat,
        chunkCount: candidatePacked.chunks.length,
        stateBytes: candidatePacked.stateBytes,
        encodedBytes: candidatePacked.encodedBytes,
        stateFingerprint: candidateFingerprint,
        ...(coinResetId ? { coinResetId } : {}),
        progressScore: progressScore(candidate),
        deviceId,
        savedAtClient,
        updatedAt: serverTimestamp()
      });

      candidatePacked.chunks.forEach((data, index) => {
        transaction.set(cloudChunkRef(ref, index), {
          index,
          data,
          revision
        });
      });

      const previousChunkCount = isChunkedRemote(remoteData) ? remote.chunkCount : 0;
      for (let index = candidatePacked.chunks.length; index < previousChunkCount; index += 1) {
        transaction.delete(cloudChunkRef(ref, index));
      }

      return { revision, savedAtClient };
    });

    knownRemoteRevision = result.revision;
    lastCloudSavedAtClient = result.savedAtClient;
    setCloudMeta({
      lastSyncedRevision: result.revision,
      lastSyncedFingerprint: candidateFingerprint,
      lastCloudSavedAtClient: result.savedAtClient
    });

    cloudReady = true;
    if (app.hasPendingLocalSave?.()) {
      setStatus("error", "Local save failed", "An earlier change reached the cloud, but your latest changes still need local saving. Export them before closing.");
    } else {
      setStatus("synced", "Synced", "Local autosave and cloud save are up to date.");
    }
    return true;
  } catch (error) {
    if (error?.code === "life-rpg/remote-revision-changed" || error?.code === "life-rpg/empty-overwrite-blocked") {
      const remote = await readRemoteSave(ref);
      if (remote) showConflict(remote);
      return;
    }
    throw error;
  }
}

async function manualSync() {
  if (isLocalOnly() || !currentUser) return;
  els.syncButton.disabled = true;
  setStatus("saving", "Checking…", "Comparing local and cloud progress.");

  try {
    // A manual comparison must not read an older remote revision while an
    // autosave transaction is still committing. Wait, then compare afresh.
    if (cloudSaveInFlight) {
      try { await cloudSaveInFlight; } catch { /* reconcile will surface the actual remote state */ }
    }
    await reconcileWithCloud();
    if (!conflictOpen) app.showToast("Save sync checked.");
  } catch (error) {
    console.error(error);
    setStatus("error", app.hasPendingLocalSave?.() ? "Local save failed" : "Local safe · sync failed", friendlyError(error));
  } finally {
    els.syncButton.disabled = false;
  }
}

function showConflict(remote) {
  cancelQueuedSave();
  pendingConflict = remote;
  conflictOpen = true;
  cloudReady = false;

  if (els.conflictLocalSummary) els.conflictLocalSummary.textContent = summarizeState(app.getState());
  if (els.conflictCloudSummary) els.conflictCloudSummary.textContent = summarizeState(remote.state, remote.savedAtClient);

  setStatus("conflict", "Choose save", "Both this device and the cloud contain different progress. Nothing will be overwritten until you choose.");

  if (els.conflictDialog && !els.conflictDialog.open) {
    els.conflictDialog.showModal();
  }
}

async function useCloudConflictChoice() {
  if (!pendingConflict) return;
  const remote = pendingConflict;
  if (!applyRemoteSave(remote, "conflict-use-cloud")) return;
  closeConflict();
  setStatus("synced", "Synced", "Cloud progress is now active on this device.");
  app.showToast("Cloud save restored on this device.");
}

async function useLocalConflictChoice() {
  if (!pendingConflict) return;
  const remote = pendingConflict;
  knownRemoteRevision = remote.revision;
  closeConflict();
  cloudReady = true;

  try {
    requireLocalPersistence();
    if (!navigator.onLine || isLocalOnly()) {
      throw new Error("Cloud save was not uploaded. Reconnect before confirming this choice.");
    }
    await saveToCloud({ force: true, backupRemote: true, reason: "conflict-use-local" });
    app.showToast("This device was kept. The previous cloud save was backed up.");
  } catch (error) {
    console.error(error);
    showConflict(remote);
    setStatus("error", app.hasPendingLocalSave?.() ? "Local save failed" : "Local safe · cloud pending", friendlyError(error));
  }
}

function closeConflict() {
  conflictOpen = false;
  pendingConflict = null;
  if (els.conflictDialog?.open) els.conflictDialog.close();
}

function applyRemoteSave(remote, reason) {
  if (!backupLocal(reason)) {
    cloudReady = false;
    setStatus("error", "Restore blocked", "Your current progress could not be backed up. Export it before retrying.");
    return false;
  }
  applyingRemote = true;

  try {
    if (!app.replaceState(remote.state, { suppressCloud: true, source: "cloud" })) {
      cloudReady = false;
      setStatus("error", "Restore failed", "The cloud save could not be stored locally. Your previous progress is still active.");
      return false;
    }
    acceptSyncedRevision(remote, fingerprint(cleanState(app.getState())));
    cloudReady = true;
    setStatus("synced", "Synced", "Cloud progress is now active on this device.");
    return true;
  } finally {
    queueMicrotask(() => { applyingRemote = false; });
  }
}

function requireLocalPersistence() {
  if (app.hasPendingLocalSave?.() && !app.saveState({ suppressCloud: true, source: "cloud-local-retry" })) {
    throw new Error("Latest progress is not saved locally. Export it or retry local saving before syncing.");
  }
}

function acceptSyncedRevision(remote, syncedFingerprint) {
  cloudDirty = false;
  cancelQueuedSave();
  knownRemoteRevision = remote.revision;
  lastCloudSavedAtClient = remote.savedAtClient || new Date().toISOString();
  setCloudMeta({
    lastSyncedRevision: remote.revision,
    lastSyncedFingerprint: syncedFingerprint,
    lastCloudSavedAtClient: lastCloudSavedAtClient
  });
}

function setStatus(state, title, detail) {
  const ready = Boolean(currentUser && cloudReady && !conflictOpen && !app.hasPendingLocalSave?.());
  const signature = JSON.stringify([state,title,detail,cloudAuthSettled,currentUser?.uid||null,ready,conflictOpen,lastCloudSavedAtClient]);
  if (signature === lastStatusSignature) return;
  lastStatusSignature = signature;
  if (els.statusBadge) {
    els.statusBadge.dataset.state = state;
    els.statusBadge.textContent = title;
  }

  if (els.statusShort) {
    const shortMap = {
      local: "Local",
      synced: "Synced",
      saving: "Cloud…",
      pending: "Pending",
      conflict: "Choose",
      error: "Attention"
    };
    els.statusShort.textContent = shortMap[state] || "Cloud";
  }

  if (els.cloudSaveStatus) els.cloudSaveStatus.textContent = title;
  if (els.cloudSaveDetail) els.cloudSaveDetail.textContent = detail;
  if (els.helpText && detail) els.helpText.textContent = detail;
  if (els.cloudLastSync) els.cloudLastSync.textContent = lastCloudSavedAtClient ? formatDateTime(lastCloudSavedAtClient) : "—";
  document.dispatchEvent(new CustomEvent("life-rpg:cloud-status", { detail: {
    state, title, detail, authSettled: cloudAuthSettled, uid: currentUser?.uid || null,
    ready, conflict: conflictOpen
  } }));
}

function currentSaveRef() {
  return doc(db, "users", currentUser.uid, "saves", "current");
}

function normalizeRemoteMeta(data) {
  return {
    revision: Math.max(0, Number(data?.revision || 0)),
    schemaVersion: Number(data?.schemaVersion || 0),
    savedAtClient: data?.savedAtClient || null,
    deviceId: data?.deviceId || null,
    stateFormat: String(data?.stateFormat || "legacy-inline"),
    chunkCount: Math.max(0, Number(data?.chunkCount || 0))
  };
}

function isChunkedRemote(data) {
  const format = String(data?.stateFormat || "");
  return (format === CLOUD_STATE_FORMAT_GZIP || format === CLOUD_STATE_FORMAT_PLAIN) && Number(data?.chunkCount || 0) > 0;
}

function cloudChunkRef(parentRef, index) {
  const suffix = String(index).padStart(4, "0");
  return doc(parentRef.parent, `${parentRef.id}__chunk__${suffix}`);
}

async function readRemoteSave(ref) {
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return hydrateRemoteSave(ref, snap.data());
}

async function hydrateRemoteSave(ref, data) {
  const meta = normalizeRemoteMeta(data);
  if (!isChunkedRemote(data)) {
    return {
      ...meta,
      state: data?.state && typeof data.state === "object" ? data.state : {}
    };
  }

  const chunkSnaps = await Promise.all(Array.from({ length: meta.chunkCount }, (_, index) =>
    getDoc(cloudChunkRef(ref, index))
  ));
  const chunks = chunkSnaps.map((chunkSnap, index) => {
    if (!chunkSnap.exists()) {
      const error = new Error(`Cloud save chunk ${index + 1}/${meta.chunkCount} is missing.`);
      error.code = "life-rpg/cloud-chunk-missing";
      throw error;
    }
    return String(chunkSnap.data()?.data || "");
  });

  return {
    ...meta,
    state: await decodeCloudState(meta.stateFormat, chunks)
  };
}

function remoteProgressScore(data) {
  if (Number.isFinite(Number(data?.progressScore))) return Math.max(0, Number(data.progressScore));
  if (data?.state && typeof data.state === "object") return progressScore(data.state);
  return Number(data?.chunkCount || 0) > 0 ? 1 : 0;
}

async function encodeCloudState(state) {
  const json = JSON.stringify(state || {});
  const rawBytes = new TextEncoder().encode(json);
  let encodedBytes = rawBytes;
  let stateFormat = CLOUD_STATE_FORMAT_PLAIN;

  if (typeof CompressionStream === "function") {
    try {
      const stream = new Blob([rawBytes]).stream().pipeThrough(new CompressionStream("gzip"));
      encodedBytes = new Uint8Array(await new Response(stream).arrayBuffer());
      stateFormat = CLOUD_STATE_FORMAT_GZIP;
    } catch (error) {
      console.warn("Cloud save compression unavailable; using chunked JSON instead.", error);
    }
  }

  return {
    stateFormat,
    chunks: bytesToCloudChunks(encodedBytes),
    stateBytes: rawBytes.byteLength,
    encodedBytes: encodedBytes.byteLength
  };
}

function encodePlainCloudState(state) {
  const rawBytes = new TextEncoder().encode(JSON.stringify(state || {}));
  return {
    stateFormat: CLOUD_STATE_FORMAT_PLAIN,
    chunks: bytesToCloudChunks(rawBytes),
    stateBytes: rawBytes.byteLength,
    encodedBytes: rawBytes.byteLength
  };
}

function bytesToCloudChunks(bytes) {
  const chunks = [];
  for (let offset = 0; offset < bytes.byteLength; offset += CLOUD_CHUNK_BYTE_LIMIT) {
    chunks.push(bytesToBase64(bytes.subarray(offset, Math.min(bytes.byteLength, offset + CLOUD_CHUNK_BYTE_LIMIT))));
  }
  return chunks.length ? chunks : [""];
}

function bytesToBase64(bytes) {
  let binary = "";
  const block = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += block) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + block)));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function decodeCloudState(stateFormat, chunks) {
  const parts = chunks.map(base64ToBytes);
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const packed = new Uint8Array(total);
  let offset = 0;
  parts.forEach(part => {
    packed.set(part, offset);
    offset += part.byteLength;
  });

  let jsonBytes = packed;
  if (stateFormat === CLOUD_STATE_FORMAT_GZIP) {
    if (typeof DecompressionStream !== "function") {
      const error = new Error("This browser cannot open the compressed cloud save. Please update the browser and try again.");
      error.code = "life-rpg/cloud-decompression-unsupported";
      throw error;
    }
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
    jsonBytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }

  const parsed = JSON.parse(new TextDecoder().decode(jsonBytes));
  return parsed && typeof parsed === "object" ? parsed : {};
}

function cleanState(state) {
  const copy = JSON.parse(JSON.stringify(state || {}));

  // Skill events are fully derived from canonical Life RPG logs. Keeping the
  // reconstructed event cache in Firestore duplicates a large part of the save
  // and can push browser/cloud storage toward quota limits.
  if (copy.skills && typeof copy.skills === "object") copy.skills.events = [];

  // The Steam sync baseline only needs transition state. Rich title/description
  // metadata is fetched again from Steam and unlocked goals retain their own text.
  (copy.gameLibrary?.items || []).forEach(game => {
    const sync = game?.steamAchievementSync;
    if (!sync?.achievements || typeof sync.achievements !== "object") return;
    sync.achievements = Object.fromEntries(Object.entries(sync.achievements).map(([key, record]) => [key, compactSteamRecord(record)]));
  });

  return copy;
}

function compactSteamRecord(record) {
  const value = record && typeof record === "object" ? record : {};
  return {
    achieved: Boolean(value.achieved),
    unlockTime: Math.max(0, Number(value.unlockTime || 0)),
    historical: Boolean(value.historical),
    rewardEventId: value.rewardEventId || "",
    hidden: Boolean(value.hidden),
    globalPercent: Number.isFinite(Number(value.globalPercent)) ? Number(value.globalPercent) : null
  };
}

function isMeaningfullyEmpty(state) {
  return progressScore(state) === 0;
}

function progressScore(state) {
  const story = state?.story || {};
  const completedScenes = Array.isArray(story.completedSceneIds) ? story.completedSceneIds.length : 0;
  const unlockedScenes = Array.isArray(story.unlockedSceneIds) ? story.unlockedSceneIds.length : 0;
  const questLogs = Array.isArray(state?.completionLog) ? state.completionLog.length : 0;
  const externalLogs = Array.isArray(state?.externalCompletionLog) ? state.externalCompletionLog.length : 0;
  const memories = Array.isArray(state?.memories) ? state.memories.length : 0;
  const habits = Array.isArray(state?.habits?.items) ? state.habits.items.length : 0;
  const habitLogs = Array.isArray(state?.habits?.completions) ? state.habits.completions.length : 0;
  const adventures = Array.isArray(state?.sideAdventures?.items) ? state.sideAdventures.items.length : 0;
  const adventureLogs = Array.isArray(state?.sideAdventures?.logs) ? state.sideAdventures.logs.length : 0;
  const books = (Array.isArray(state?.bookLibrary?.items) ? state.bookLibrary.items.length : 0) + (Array.isArray(state?.bookLibrary?.removedBooks) ? state.bookLibrary.removedBooks.length : 0);
  const bookLogs = Array.isArray(state?.bookLibrary?.logs) ? state.bookLibrary.logs.length : 0;
  const bookJournals = (Array.isArray(state?.bookJournalV1?.entries) ? state.bookJournalV1.entries.length : 0) + (Array.isArray(state?.bookLibrary?.removedBooks) ? state.bookLibrary.removedBooks.filter(r=>r.originalJournal&&r.hadTargetJournal).length : 0);
  const games = Array.isArray(state?.gameLibrary?.items) ? state.gameLibrary.items.length : 0;
  const gameLogs = Array.isArray(state?.gameLibrary?.logs) ? state.gameLibrary.logs.length : 0;
  const plannerDays = state?.dailyPlanner?.days && typeof state.dailyPlanner.days === "object"
    ? Object.keys(state.dailyPlanner.days).length
    : 0;
  const journalDays = state?.journal?.entries && typeof state.journal.entries === "object"
    ? Object.values(state.journal.entries).filter(entry => entry && (entry.mood || entry.energy || entry.sleep || entry.stress || entry.gratitude || entry.smallWin || entry.hardThing)).length
    : 0;
  const rewardEvents = Array.isArray(state?.rewardLedger?.events) ? state.rewardLedger.events.length : 0;
  const timeLogs = Array.isArray(state?.timeTracking?.entries) ? state.timeTracking.entries.length : 0;
  const shopItems = Array.isArray(state?.shop?.items) ? state.shop.items.length : 0;
  const shopTransactions = Array.isArray(state?.shop?.transactions) ? state.shop.transactions.length : 0;
  const inspirationItems = Array.isArray(state?.inspirations?.items) ? state.inspirations.items.length : 0;
  const sudokuSolved = Number(state?.sudoku?.stats?.solved || 0);
  const adventureWorkspaceDepth = Array.isArray(state?.sideAdventures?.items) ? state.sideAdventures.items.reduce((sum, item) => sum + Number(item?.workspace?.references?.length || 0) + Number(item?.workspace?.images?.length || 0) + Number(item?.workspace?.materials?.length || 0), 0) : 0;
  const achievementUnlocks = state?.achievements?.unlocked && typeof state.achievements.unlocked === "object" ? Object.keys(state.achievements.unlocked).length : 0;
  const achievementPins = Array.isArray(state?.achievements?.pinned) ? state.achievements.pinned.length : 0;
  const curiosityItems = Array.isArray(state?.smartQuests?.curiosity?.items) ? state.smartQuests.curiosity.items.length : 0;
  const explainNotes = Array.isArray(state?.smartQuests?.curiosity?.explainNotes) ? state.smartQuests.curiosity.explainNotes.length : 0;

  return (
    completedScenes * 1000 +
    unlockedScenes * 200 +
    questLogs * 20 +
    externalLogs * 20 +
    memories * 50 +
    habits * 12 + habitLogs * 8 +
    adventures * 12 + adventureLogs * 8 +
    books * 12 + bookLogs * 8 + bookJournals * 6 +
    games * 12 + gameLogs * 8 +
    plannerDays * 4 +
    journalDays * 6 +
    timeLogs * 8 +
    shopItems * 4 + shopTransactions * 12 +
    inspirationItems * 4 + sudokuSolved * 8 + adventureWorkspaceDepth * 3 +
    achievementUnlocks * 8 + achievementPins * 2 +
    curiosityItems * 5 + explainNotes * 8 +
    rewardEvents * 2 +
    Math.max(0, Number(state?.characterXP || 0)) +
    Math.max(0, Number(state?.storyEnergy || 0)) +
    Math.max(0, Number(state?.coins || 0))
  );
}

function summarizeState(state, savedAt = null) {
  const story = state?.story || {};
  const sceneCount = Array.isArray(story.completedSceneIds) ? story.completedSceneIds.length : 0;
  const questCount = Array.isArray(state?.completionLog) ? state.completionLog.length : 0;
  const externalCount = Array.isArray(state?.externalCompletionLog) ? state.externalCompletionLog.length : 0;
  const habitCount = Array.isArray(state?.habits?.completions) ? state.habits.completions.length : 0;
  const adventureCount = Array.isArray(state?.sideAdventures?.logs) ? state.sideAdventures.logs.length : 0;
  const bookCount = Array.isArray(state?.bookLibrary?.logs) ? state.bookLibrary.logs.length : 0;
  const bookJournalCount = Array.isArray(state?.bookJournalV1?.entries) ? state.bookJournalV1.entries.length : 0;
  const gameCount = Array.isArray(state?.gameLibrary?.logs) ? state.gameLibrary.logs.length : 0;
  const journalCount = state?.journal?.entries && typeof state.journal.entries === "object"
    ? Object.values(state.journal.entries).filter(entry => entry && (entry.mood || entry.energy || entry.sleep || entry.stress || entry.gratitude || entry.smallWin || entry.hardThing)).length
    : 0;
  const timeCount = Array.isArray(state?.timeTracking?.entries) ? state.timeTracking.entries.length : 0;
  const shopTransactionCount = Array.isArray(state?.shop?.transactions) ? state.shop.transactions.length : 0;
  const achievementCount = state?.achievements?.unlocked && typeof state.achievements.unlocked === "object" ? Object.keys(state.achievements.unlocked).length : 0;
  const curiosityCount = Array.isArray(state?.smartQuests?.curiosity?.items) ? state.smartQuests.curiosity.items.length : 0;
  const xp = Math.max(0, Number(state?.characterXP || 0));
  const activityCount = questCount + externalCount + habitCount + adventureCount + bookCount + gameCount + timeCount;
  const collectionCount =
    (Array.isArray(state?.bookLibrary?.items) ? state.bookLibrary.items.length : 0) +
    (Array.isArray(state?.bookLibrary?.removedBooks) ? state.bookLibrary.removedBooks.length : 0) +
    (Array.isArray(state?.gameLibrary?.items) ? state.gameLibrary.items.length : 0) +
    (Array.isArray(state?.sideAdventures?.items) ? state.sideAdventures.items.length : 0) +
    (Array.isArray(state?.habits?.items) ? state.habits.items.length : 0);
  const parts = [
    `${xp} Character XP`,
    `${sceneCount} story scene${sceneCount === 1 ? "" : "s"}`,
    `${activityCount} activity log${activityCount === 1 ? "" : "s"}`,
    `${collectionCount} tracked item${collectionCount === 1 ? "" : "s"}`,
    `${journalCount} journal day${journalCount === 1 ? "" : "s"}`,
    `${bookJournalCount} book journal${bookJournalCount === 1 ? "" : "s"}`,
    `${timeCount} time block${timeCount === 1 ? "" : "s"}`,
    `${achievementCount} achievement${achievementCount === 1 ? "" : "s"}`,
    `${curiosityCount} curiosity item${curiosityCount === 1 ? "" : "s"}`,
    `${shopTransactionCount} shop log${shopTransactionCount === 1 ? "" : "s"}`
  ];
  if (savedAt) parts.push(`saved ${formatDateTime(savedAt)}`);
  return parts.join(" · ");
}

function fingerprint(value) {
  return hashFingerprintText(stableStringify(value));
}

function hashFingerprintText(value) {
  let hash = 2166136261 >>> 0;
  const text = String(value || "");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `fnv1a32:${hash.toString(16).padStart(8, "0")}`;
}

function compactLegacyFingerprint(value) {
  const text = String(value || "");
  if (!text || /^fnv1a32:[0-9a-f]{8}$/i.test(text)) return text;
  if (text.length >= 160 || text.startsWith("{") || text.startsWith("[")) return hashFingerprintText(text);
  return text;
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

function getCloudMeta() {
  try {
    const meta = JSON.parse(localStorage.getItem(CLOUD_META_KEY) || "{}") || {};
    const compact = compactLegacyFingerprint(meta.lastSyncedFingerprint);
    if (compact !== String(meta.lastSyncedFingerprint || "")) {
      meta.lastSyncedFingerprint = compact;
      meta.fingerprintSchema = 2;
      try { localStorage.setItem(CLOUD_META_KEY, JSON.stringify(meta)); } catch { /* app save cleanup will retry later */ }
    }
    return meta;
  } catch {
    return {};
  }
}

function setCloudMeta(patch) {
  const current = getCloudMeta();
  const deviceId = current.deviceId || (crypto.randomUUID ? crypto.randomUUID() : `device-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const meta = { ...current, ...patch, deviceId, fingerprintSchema: 2 };
  if (meta.lastSyncedFingerprint) meta.lastSyncedFingerprint = compactLegacyFingerprint(meta.lastSyncedFingerprint);
  try {
    localStorage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
  } catch (error) {
    // A rollback is user data: metadata caching must never delete it.
    [
      "life-rpg-games-shadow-v1",
      "life-rpg-habits-shadow-v1",
      "life-rpg-side-adventures-shadow-v1",
      "life-rpg-book-library-shadow-v1",
      "life-rpg-daily-planner-shadow-v1"
    ].forEach(key => { try { localStorage.removeItem(key); } catch { /* no-op */ } });
    try {
      localStorage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
    } catch (retryError) {
      console.warn("Cloud metadata could not be cached locally", retryError);
    }
  }
}

function getDeviceId() {
  const meta = getCloudMeta();
  if (meta.deviceId) return meta.deviceId;
  const id = crypto.randomUUID ? crypto.randomUUID() : `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  setCloudMeta({ deviceId: id });
  return id;
}

function backupLocal(reason) {
  try {
    const payload = JSON.stringify({
      reason,
      createdAt: new Date().toISOString(),
      state: cleanState(app.getState())
    });
    // Try persistent storage first, then a verified same-tab fallback.
    for (const storageName of ["localStorage", "sessionStorage"]) {
      try {
        const storage = window[storageName];
        storage.setItem(LOCAL_ROLLBACK_KEY, payload);
        if (storage.getItem(LOCAL_ROLLBACK_KEY) === payload) return true;
      } catch (error) {
        console.warn(`Could not create ${storageName} rollback copy`, error);
      }
    }
  } catch (error) { console.warn("Could not prepare local rollback copy", error); }
  return false;
}

function exportSave() {
  const payload = {
    format: "LifeRPGSave",
    schemaVersion: SAVE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    state: cleanState(app.getState())
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `life-rpg-save-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  app.showToast("Save exported.");
}

async function importSaveFromFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  try {
    const parsed = JSON.parse(await file.text());
    const importedState = parsed?.format === "LifeRPGSave" ? parsed.state : parsed;

    if (!importedState || typeof importedState !== "object" || !Number.isFinite(Number(importedState.characterXP ?? 0))) {
      throw new Error("This file does not look like a Life RPG save.");
    }

    const okay = window.confirm("Import this save? Your current local save will be kept as a rollback copy first.");
    if (!okay) return;

    if (!backupLocal("before-import")) throw new Error("Current progress could not be backed up. Export it before importing.");
    applyingRemote = true;
    try {
      if (!app.replaceState(importedState, { suppressCloud: true, source: "import" })) {
        throw new Error("Imported progress could not be saved locally. Your previous progress is still active.");
      }
    } finally { applyingRemote = false; }

    if (currentUser && cloudReady) {
      await saveToCloud({ force: true, backupRemote: true, reason: "manual-import" });
    } else {
      setStatus(currentUser ? "saving" : "local", currentUser ? "Local safe · cloud pending" : "Local only", "Imported save is active locally.");
    }

    app.showToast("Save imported successfully.");
  } catch (error) {
    console.error(error);
    app.showToast(`Import failed: ${friendlyError(error)}`);
  }
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function friendlyError(error) {
  if (!error) return "Unknown error";
  const map = {
    "auth/unauthorized-domain": "This GitHub Pages domain is not authorized in Firebase Authentication.",
    "auth/popup-blocked": "The browser blocked the Google sign-in popup.",
    "auth/network-request-failed": "Network connection failed.",
    "permission-denied": "Firestore denied access. Check the published security rules.",
    "unavailable": "Firebase is temporarily unavailable or this device is offline.",
    "resource-exhausted": "The cloud save is larger than the current storage limit. Life RPG will keep the local save and avoid overwriting anything."
  };
  const name = String(error?.name || "").toLowerCase();
  const message = String(error?.message || "");
  if (name.includes("quota") || message.toLowerCase().includes("quota")) return "Browser storage was full. This repair compacts duplicate save metadata; reload once and try sync again.";
  return map[error.code] || message || String(error);
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function byId(id) {
  return document.getElementById(id);
}
