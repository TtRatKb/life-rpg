/* Life RPG V0.31.4dz2 · Coloring storage rescue
   Moves large Coloring Studio PNG payloads out of localStorage into IndexedDB.
   Legacy keys are only compacted AFTER the corresponding painting was safely written.
*/
(() => {
  'use strict';
  if (window.LifeRPGColoringStorage) return;

  const VERSION = '0.31.4-refocus-data1';
  const DB_NAME = 'life-rpg-coloring-studio-v2';
  const DB_VERSION = 1;
  const STORE = 'cards';
  const PREFIX = 'lifeRpgColoringStudio:';
  let dbPromise = null;
  let migrationPromise = null;
  const metaCache = new Map();

  function localKey(cardId) { return `${PREFIX}${cardId}`; }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'cardId' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
      request.onblocked = () => console.warn('Coloring storage upgrade is blocked by another Life RPG tab.');
    }).catch(error => { dbPromise = null; throw error; });
    return dbPromise;
  }

  function readLocalRaw(cardId) {
    try { return localStorage.getItem(localKey(cardId)); } catch { return null; }
  }

  function readMetaSync(cardId) {
    const cached = metaCache.get(cardId);
    try {
      const value = JSON.parse(readLocalRaw(cardId) || 'null');
      if (!value || typeof value !== 'object') return cached ? {...cached} : { finished: false, started: false, storage: null, updatedAt: 0 };
      if (cached && (value.painting || cached.updatedAt > Number(value.updatedAt || 0))) return {...cached};
      return {
        finished: Boolean(value.finished),
        started: Boolean(value.started || value.painting),
        storage: value.storage || (value.painting ? 'legacy-localstorage' : null),
        updatedAt: Math.max(0, Number(value.updatedAt || 0))
      };
    } catch {
      return cached ? {...cached} : { finished: false, started: false, storage: null, updatedAt: 0 };
    }
  }

  function writeSmallMeta(cardId, meta = {}, expectedLegacyRaw = null) {
    const compact = { finished: Boolean(meta.finished), started: Boolean(meta.started),
      storage: meta.started ? 'indexeddb-v2' : null,
      updatedAt: Math.max(0, Number(meta.updatedAt || Date.now())) };
    metaCache.set(cardId, compact);
    const raw = readLocalRaw(cardId);
    // Never discard a legacy PNG that might differ from the IndexedDB record.
    // Only the migration which copied this exact raw value may compact it.
    if (raw && raw !== expectedLegacyRaw) {
      try { const current = JSON.parse(raw); if (current?.painting || Number(current?.updatedAt || 0) > compact.updatedAt) return false; } catch { return false; }
    }
    try { localStorage.setItem(localKey(cardId), JSON.stringify(compact)); return true; }
    catch (error) {
      console.warn('Coloring metadata could not be cached; existing value retained', error);
      return false;
    }
  }

  function dataUrlToBlob(dataUrl) {
    if (dataUrl instanceof Blob) return dataUrl;
    const text = String(dataUrl || '');
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(text);
    if (!match) return new Blob([text], { type: 'text/plain' });
    const mime = match[1] || 'application/octet-stream';
    const isBase64 = Boolean(match[2]);
    const body = match[3] || '';
    if (!isBase64) return new Blob([decodeURIComponent(body)], { type: mime });
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function getRecord(cardId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(cardId);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || tx.error);
    });
  }

  async function putRecord(record) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('Coloring storage write failed'));
      tx.onabort = () => reject(tx.error || new Error('Coloring storage transaction aborted'));
    });
  }

  async function mutateRecord(cardId, update) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      let result = null;
      const request = store.get(cardId);
      request.onsuccess = () => {
        result = update(request.result || null);
        if (result) store.put(result);
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Coloring transaction failed'));
    });
  }

  async function migrateOne(cardId) {
    const raw = readLocalRaw(cardId);
    if (!raw) return { migrated: false, freedChars: 0 };
    let legacy;
    try { legacy = JSON.parse(raw); } catch { return { migrated: false, freedChars: 0 }; }
    if (!legacy || typeof legacy !== 'object' || typeof legacy.painting !== 'string' || !legacy.painting.startsWith('data:image/')) {
      return { migrated: false, freedChars: 0 };
    }

    const updatedAt = Math.max(0, Number(legacy.updatedAt || Date.now()));
    const blob = dataUrlToBlob(legacy.painting);
    const record = {
      cardId,
      painting: blob,
      finished: Boolean(legacy.finished),
      updatedAt,
      migratedFrom: 'localStorage-png-data-url'
    };

    // Atomic insert-if-absent: an older local copy must never replace a painting
    // already in IndexedDB (including a concurrent tab/iframe migration).
    const db = await openDb();
    const inserted = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      let added = false;
      const request = store.get(cardId);
      request.onsuccess = () => {
        if (!request.result) { store.add(record); added = true; }
      };
      tx.oncomplete = () => resolve(added);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Legacy painting migration failed'));
    });
    if (!inserted) return { migrated: false, conflict: true, freedChars: 0 };
    // Only compact the identical, successfully copied legacy value.

    const before = raw.length;
    if (readLocalRaw(cardId) === raw) writeSmallMeta(cardId, { finished: record.finished, started: true, updatedAt }, raw);
    const after = readLocalRaw(cardId)?.length || 0;
    return { migrated: true, freedChars: Math.max(0, before - after), bytes: blob.size };
  }

  async function migrateLegacy() {
    if (migrationPromise) return migrationPromise;
    migrationPromise = (async () => {
      const ids = [];
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const key = localStorage.key(i);
          if (key?.startsWith(PREFIX)) ids.push(key.slice(PREFIX.length));
        }
      } catch { /* no-op */ }

      let migrated = 0;
      let freedChars = 0;
      let bytes = 0;
      const failed = [], conflicts = [];
      for (const cardId of ids) {
        try {
          const result = await migrateOne(cardId);
          if (result.conflict) conflicts.push(cardId);
          if (result.migrated) {
            migrated += 1;
            freedChars += result.freedChars || 0;
            bytes += result.bytes || 0;
          }
        } catch (error) {
          console.error(`Could not migrate coloring card ${cardId}`, error);
          failed.push(cardId);
        }
      }

      const detail = { migrated, failed, conflicts, freedChars, bytes, version: VERSION };
      try { window.dispatchEvent(new CustomEvent('life-rpg:coloring-storage-migrated', { detail })); } catch { /* no-op */ }

      const app = window.LifeRPGApp;
      if (conflicts.length) app?.showToast?.("Coloring: older local copies and existing paintings are both retained.");
      if (migrated && app?.saveState) {
        // The giant localStorage PNGs may have been what blocked the canonical save.
        // Retry it after space was reclaimed; no cloud wipe or state reset occurs.
        try { app.saveState({ source: 'coloring-storage-migration', suppressUiRefresh: true }); } catch { /* no-op */ }
        try { app.showToast?.(`Coloring storage rescued · ${migrated} painting${migrated === 1 ? '' : 's'} preserved outside localStorage.`); } catch { /* no-op */ }
      }
      return detail;
    })();
    return migrationPromise;
  }

  async function getPainting(cardId) {
    await migrateLegacy();
    const record = await getRecord(cardId);
    if (record?.painting) {
      writeSmallMeta(cardId, { finished: record.finished, started: true, updatedAt: record.updatedAt });
      return record.painting;
    }

    // Defensive compatibility for a single unmigrated legacy key.
    const raw = readLocalRaw(cardId);
    try {
      const legacy = JSON.parse(raw || 'null');
      if (legacy?.painting) return legacy.painting;
    } catch { throw new Error('Unreadable legacy painting; original data retained'); }
    if (readMetaSync(cardId).started) throw new Error('Saved painting could not be located; original metadata retained');
    return null;
  }

  async function savePainting(cardId, painting, meta = {}) {
    await migrateLegacy();
    const localMeta = readMetaSync(cardId);
    const blob = painting instanceof Blob ? painting : dataUrlToBlob(painting);
    if (!blob.size || !blob.type.startsWith('image/')) throw new Error('Invalid painting');
    const record = await mutateRecord(cardId, previous => ({
      ...previous, cardId, painting: blob,
      finished: meta.finished === undefined ? Boolean(previous ? previous.finished : localMeta.finished) : Boolean(meta.finished),
      updatedAt: Date.now()
    }));
    writeSmallMeta(cardId, { finished: record.finished, started: true, updatedAt: record.updatedAt });
    return record;
  }

  async function setFinished(cardId, finished) {
    await migrateLegacy();
    const meta = readMetaSync(cardId);
    const record = await mutateRecord(cardId, previous => previous ? {...previous, finished: Boolean(finished), updatedAt: Date.now()} : null);
    if (!record && meta.started) throw new Error('Saved painting is unavailable; existing data retained');
    if (!writeSmallMeta(cardId, { finished: Boolean(finished), started: Boolean(record?.painting || meta.started), updatedAt: record?.updatedAt || Date.now() }) && !record)
      throw new Error('Could not save completion status');
    return true;
  }

  async function createPaintingUrl(cardId) {
    const painting = await getPainting(cardId);
    if (!painting) return null;
    if (painting instanceof Blob) return { url: URL.createObjectURL(painting), revoke: true };
    return { url: String(painting), revoke: false };
  }

  async function estimate() {
    const localMeta = [];
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key?.startsWith(PREFIX)) localMeta.push({ key, chars: (localStorage.getItem(key) || '').length });
      }
    } catch { /* no-op */ }
    let browser = null;
    try { browser = await navigator.storage?.estimate?.(); } catch { /* no-op */ }
    return { localMeta, browser };
  }

  window.LifeRPGColoringStorage = {
    version: VERSION,
    migrateLegacy,
    migrateOne,
    readMetaSync,
    getPainting,
    savePainting,
    setFinished,
    createPaintingUrl,
    estimate,
    _test: { dataUrlToBlob, openDb, getRecord, putRecord, writeSmallMeta }
  };

  // Start immediately on the main app page so localStorage is reclaimed even if
  // the user never opens Coloring Studio in this session.
  migrateLegacy().catch(error => console.error('Coloring storage migration failed', error));
})();
