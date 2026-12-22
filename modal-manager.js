(() => {
  const ROOT_CLASS = "rpg-modal-open";
  let locked = false;
  let lockedScrollY = 0;
  const observed = new WeakSet();

  function openDialogs() {
    return [...document.querySelectorAll("dialog[open]")];
  }

  function lockPage() {
    if (locked) return;
    locked = true;
    lockedScrollY = window.scrollY || window.pageYOffset || 0;
    const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    document.documentElement.style.setProperty("--rpg-scroll-lock-top", `${-lockedScrollY}px`);
    document.documentElement.style.setProperty("--rpg-scrollbar-compensation", `${scrollbarWidth}px`);
    document.documentElement.classList.add(ROOT_CLASS);
    document.body.classList.add(ROOT_CLASS);
  }

  function unlockPage() {
    if (!locked) return;
    locked = false;
    document.documentElement.classList.remove(ROOT_CLASS);
    document.body.classList.remove(ROOT_CLASS);
    document.documentElement.style.removeProperty("--rpg-scroll-lock-top");
    document.documentElement.style.removeProperty("--rpg-scrollbar-compensation");
    window.scrollTo({ left: 0, top: lockedScrollY, behavior: "instant" });
  }

  function syncLock() {
    if (openDialogs().length) lockPage();
    else unlockPage();
  }

  function observeDialog(dialog) {
    if (observed.has(dialog)) return;
    observed.add(dialog);
    const observer = new MutationObserver(syncLock);
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    dialog.addEventListener("close", syncLock);
    dialog.addEventListener("cancel", () => queueMicrotask(syncLock));
  }

  // The book journal is mounted lazily, after DOMContentLoaded.
  // Observe new body children and register the dialog synchronously when we open it.
  function show(dialog) {
    if (!dialog || dialog.open) return;
    observeDialog(dialog);
    lockPage();
    try { dialog.showModal(); }
    catch (error) { syncLock(); throw error; }
  }
  window.LifeRPGModalManager = { show };
  function init() {
    document.querySelectorAll("dialog").forEach(observeDialog);
    const observer = new MutationObserver(changes => {
      for (const change of changes) for (const node of change.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches("dialog")) observeDialog(node);
        node.querySelectorAll("dialog").forEach(observeDialog);
      }
      syncLock();
    });
    observer.observe(document.body, { childList: true });
    syncLock();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
