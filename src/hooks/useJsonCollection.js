import { useCallback, useEffect, useState } from "react";
import { notify } from "../utils/notify";
import { readBrowserCollection, writeBrowserCollection } from "../utils/browserStorage";

const collectionUpdateEvent = "app-json-collection-updated";
const pollIntervalMs = 60000;
const collectionCacheTtlMs = 30000;
const browserOnly = false;
const stores = new Map();
const initialLoadListeners = new Set();
let initialLoads = 0;
const publishInitialLoads = () => initialLoadListeners.forEach((listener) => listener());
export const subscribeInitialLoads = (listener) => {
  initialLoadListeners.add(listener);
  return () => initialLoadListeners.delete(listener);
};
export const getInitialLoads = () => initialLoads;

function getStore(name) {
  if (!stores.has(name)) {
    stores.set(name, {
      items: [], loaded: false, loading: null, subscribers: new Set(),
      pollTimer: null, focusHandler: null, errorShown: false,
      pendingWrites: 0, writeQueue: Promise.resolve(), generation: 0,
      lastLoadedAt: 0,
    });
  }
  return stores.get(name);
}

function publish(name, items, loaded = true) {
  const store = getStore(name);
  store.items = Array.isArray(items) ? items : [];
  store.loaded = loaded;
  store.subscribers.forEach((subscriber) => subscriber(store.items, store.loaded));
}

async function loadStore(name, { quiet = false, force = false } = {}) {
  const store = getStore(name);
  if (store.loading) return store.loading;
  if (store.pendingWrites) return store.items;

  // Keep an already-loaded collection in memory while navigating between pages.
  // This prevents remounting a page from immediately downloading the same JSON
  // collection again. Background/focus polling can still refresh stale data.
  const cacheAge = Date.now() - store.lastLoadedAt;
  if (!force && store.loaded && store.lastLoadedAt > 0 && cacheAge < collectionCacheTtlMs) {
    return store.items;
  }
  const generation = store.generation;
  const initialLoad = !store.loaded;
  if (initialLoad) {
    initialLoads += 1;
    publishInitialLoads();
  }
  store.loading = readBrowserCollection(name, { cachedItems: store.items })
    .then((items) => {
      if (generation === store.generation && !store.pendingWrites) {
        if (items !== store.items || !store.loaded) publish(name, items);
        store.lastLoadedAt = Date.now();
      }
      store.errorShown = false;
      return items;
    })
    .catch((error) => {
      console.error(`Unable to load ${name}:`, error);
      if (!store.loaded) publish(name, []);
      if (!quiet && !store.errorShown) {
        store.errorShown = true;
        notify(`Unable to load ${name}. Please check the central server.`, "error");
      }
      return store.items;
    })
    .finally(() => {
      store.loading = null;
      if (initialLoad) {
        initialLoads -= 1;
        publishInitialLoads();
      }
    });
  return store.loading;
}

function startPolling(name) {
  const store = getStore(name);
  if (browserOnly || store.pollTimer) return;
  store.pollTimer = window.setInterval(() => {
    if (document.visibilityState === "visible" && navigator.onLine && !store.pendingWrites) loadStore(name, { quiet: true, force: true });
  }, pollIntervalMs);
  store.focusHandler = () => {
    if (document.visibilityState === "visible" && navigator.onLine && !store.pendingWrites) loadStore(name, { quiet: true });
  };
  window.addEventListener("focus", store.focusHandler);
}

function stopPolling(name) {
  const store = getStore(name);
  if (store.subscribers.size) return;
  window.clearInterval(store.pollTimer);
  store.pollTimer = null;
  if (store.focusHandler) window.removeEventListener("focus", store.focusHandler);
  store.focusHandler = null;
}

export function useJsonCollection(name, options = {}) {
  const enabled = options?.enabled !== false;
  const store = getStore(name);
  const [snapshot, setSnapshot] = useState(() => ({ items: store.items, loaded: store.loaded }));

  useEffect(() => {
    const subscriber = (items, loaded) => setSnapshot((current) =>
      current.items === items && current.loaded === loaded ? current : { items, loaded }
    );
    store.subscribers.add(subscriber);
    subscriber(store.items, store.loaded);
    if (enabled) {
      loadStore(name, { quiet: store.loaded });
      startPolling(name);
    }
    return () => {
      store.subscribers.delete(subscriber);
      stopPolling(name);
    };
  }, [name, store, enabled]);

  useEffect(() => {
    const syncCollection = (event) => {
      if (event?.detail?.name !== name || event.detail.internal || !Array.isArray(event.detail.items)) return;
      // Ignore reads started before the transaction committed.
      store.generation += 1;
      store.lastLoadedAt = Date.now();
      publish(name, event.detail.items);
    };
    window.addEventListener(collectionUpdateEvent, syncCollection);
    return () => window.removeEventListener(collectionUpdateEvent, syncCollection);
  }, [name, store]);

  const load = useCallback(() => loadStore(name, { force: true }), [name]);
  const setItems = useCallback((nextValue, { expectedItems, rebase, adjustmentPatch } = {}) => {
    const currentStore = getStore(name);
    const previousItems = currentStore.items;
    if (expectedItems && expectedItems !== previousItems) {
      notify("موجودی تغییر کرده است. دوباره اقدام کنید.", "warning");
      return Promise.resolve(false);
    }
    const nextItems = typeof nextValue === "function" ? nextValue(previousItems) : nextValue;
    if (!Array.isArray(nextItems)) {
      notify(`Invalid data format for ${name}.`, "error");
      return Promise.resolve(false);
    }
    currentStore.generation += 1;
    currentStore.pendingWrites += 1;
    publish(name, nextItems);
    const save = async () => {
      try {
        // Finish any earlier read before choosing an optimistic concurrency revision.
        if (currentStore.loading && !adjustmentPatch) await currentStore.loading;
        const savedItems = await writeBrowserCollection(name, nextItems, previousItems, { rebase, adjustmentPatch });
        // A newer optimistic change must not be overwritten by an older save.
        if (currentStore.items === nextItems) publish(name, savedItems);
        currentStore.lastLoadedAt = Date.now();
        window.dispatchEvent(new CustomEvent(collectionUpdateEvent, { detail: { name, items: savedItems, internal: true } }));
        return true;
      } catch (error) {
        console.error(`Unable to save ${name}:`, error);
        if (currentStore.items === nextItems) publish(name, previousItems);
        notify(error.message || `Unable to save ${name}.`, "error");
        // Let the caller's reload start after any invalidated polling read.
        if (adjustmentPatch && currentStore.loading) await currentStore.loading;
        return false;
      } finally {
        currentStore.pendingWrites -= 1;
      }
    };
    const result = currentStore.writeQueue.then(save, save);
    currentStore.writeQueue = result.then(() => undefined);
    return result;
  }, [name]);

  return [snapshot.items, setItems, load, snapshot.loaded];
}
