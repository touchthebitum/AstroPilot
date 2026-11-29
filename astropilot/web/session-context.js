"use strict";
// Capture the identity at page load; never silently adopt a replacement server.
(() => {
  const binding = globalThis.NightMeritSessionBinding;
  const browser = globalThis.window;
  if (!binding?.session_id || !binding?.storage_scope || !browser?.fetch || !browser.location) return;
  const original = browser.fetch.bind(browser);
  const diagnostic = new Set(['/v1/launcher-context', '/v1/runtime-identity', '/v1/data-context']);
  let storageBlocked = false;
  const scopeKey = 'nightmerit.browser-kit-scope.v1';
  const namespaceRoot = 'nightmerit.copy-storage.v1:';
  let storageReady = false, prefix = null, storage;
  function requireStorage() {
    if (!storageReady || storageBlocked) throw Error('kit_storage_identity_unavailable');
    return storage;
  }
  // The facade is bound now, but pending state waits for durable ownership.
  globalThis.NightMeritStorage = Object.freeze({
    getItem: key => requireStorage().getItem(prefix + key),
    setItem: (key, value) => requireStorage().setItem(prefix + key, value),
    removeItem: key => requireStorage().removeItem(prefix + key),
    key: index => { const key = keys()[index]; return key === undefined ? null : key.slice(prefix.length); },
    get length() { return keys().length; },
  });
  function keys() {
    const raw = requireStorage();
    return Array.from({length:raw.length}, (_, i) => raw.key(i))
      .filter(key => key !== null && (prefix ? key.startsWith(prefix)
        : key !== scopeKey && !key.startsWith(namespaceRoot)));
  }
  globalThis.NightMeritStorageEvent = event => {
    if (!storageReady || storageBlocked || event.storageArea && event.storageArea !== storage) return null;
    if (event.key === null) return event;
    if (prefix ? !event.key.startsWith(prefix)
        : event.key === scopeKey || event.key.startsWith(namespaceRoot)) return null;
    return {key:event.key.slice(prefix.length), newValue:event.newValue, oldValue:event.oldValue};
  };
  function openDatabase(name, existingOnly = false) {
    return new Promise((resolve, reject) => {
      let request, settled = false, missing = false;
      const timer = setTimeout(() => finish(Error('kit_storage_identity_timeout')), 5000);
      function finish(error, db) {
        if (settled) { db?.close(); return; }
        settled = true; clearTimeout(timer);
        if (error) { try { request?.transaction?.abort(); } catch (_) {} reject(error); }
        else resolve(db);
      }
      try {
        request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => {
          if (existingOnly) { missing = true; request.transaction.abort(); }
          else request.result.createObjectStore('identity');
        };
        request.onblocked = () => finish(Error('kit_storage_identity_blocked'));
        request.onerror = () => finish(missing ? null : Error('kit_storage_identity_unavailable'), null);
        request.onsuccess = () => finish(null, request.result);
      } catch (error) { finish(error); }
    });
  }
  function record(db, storeName, key, candidate = undefined) {
    return new Promise((resolve, reject) => {
      let tx, result, settled = false;
      const timer = setTimeout(() => finish(Error('kit_storage_identity_timeout')), 5000);
      function finish(error) {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error) { try { tx?.abort(); } catch (_) {} reject(error); }
        else resolve(result);
      }
      try {
        tx = db.transaction(storeName, candidate === undefined ? 'readonly' : 'readwrite');
        const store = tx.objectStore(storeName), read = store.get(key);
        read.onsuccess = () => {
          result = read.result;
          // One transaction serializes competing claims by fresh tabs.
          if (result === undefined && candidate !== undefined) { result = candidate; store.put(candidate, key); }
        };
        tx.oncomplete = () => finish();
        tx.onerror = tx.onabort = () => finish(Error('kit_storage_identity_transaction'));
      } catch (error) { finish(error); }
    });
  }
  function validOwner(value) {
    return value && Object.keys(value).sort().join(',') === 'scope,version'
      && value.version === 1 && typeof value.scope === 'string' && value.scope.length > 0;
  }
  async function unownedStateExists() {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith('astropilot.') || key?.startsWith(namespaceRoot)) return true;
    }
    for (const name of ['fieldObservationRecovery', `fieldObservationRecovery${namespaceRoot}${binding.storage_scope}:`]) {
      const journal = await openDatabase(name, true);
      if (!journal) continue;
      try { if ((await record(journal, 'journal', 'inventory')) !== undefined) return true; }
      finally { journal.close(); }
    }
    return false;
  }
  async function initializeStorage() {
    storage = browser.localStorage;
    const db = await openDatabase('nightmerit.browser-storage-identity.v1');
    try {
      let owner = await record(db, 'identity', 'legacy-owner');
      if (owner === undefined) {
        const previous = storage.getItem(scopeKey);
        // Missing ownership evidence must not turn old UUIDs/journals into ours.
        if (!previous && await unownedStateExists()) throw Error('kit_storage_identity_ambiguous');
        owner = await record(db, 'identity', 'legacy-owner', {version:1, scope:previous || binding.storage_scope});
      }
      if (!validOwner(owner)) throw Error('kit_storage_identity_corrupt');
      const previous = storage.getItem(scopeKey);
      if (previous && previous !== owner.scope) throw Error('kit_storage_identity_ambiguous');
      storage.setItem(scopeKey, owner.scope);
      prefix = owner.scope === binding.storage_scope ? '' : `${namespaceRoot}${binding.storage_scope}:`;
      globalThis.NightMeritStorageNamespace = prefix;
      storageReady = true;
    } finally { db.close(); }
  }
  const ready = initializeStorage().then(() => true).catch(() => {
    storageBlocked = true; changed(); return false;
  });
  globalThis.NightMeritStorageReady = ready;
  function changed() {
    const show = () => {
      let notice = document.querySelector('#kit-session-changed-notice');
      if (!notice) { notice = document.createElement('p'); notice.id = 'kit-session-changed-notice'; notice.setAttribute('role', 'alert'); document.body.prepend(notice); }
      notice.textContent = storageBlocked
        ? 'Cette fenêtre ne peut pas conserver ou vérifier son identité durable dans le navigateur. Les données en attente restent conservées ; aucune donnée ne doit être réinitialisée. Fermez cet onglet et vérifiez la copie ouverte avant de poursuivre.'
        : 'Cette page appartient à une ancienne session ou à une autre copie. Rechargez-la puis vérifiez le dossier dans « Version et données » avant de continuer.';
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show, {once:true});
  }
  async function sameServer(signal) {
    const reply = await original(new URL('/v1/launcher-context', browser.location.href), {method:'GET',cache:'no-store',signal});
    if (!reply.ok) return false;
    let identity; try { identity = await reply.json(); } catch (_) { return false; }
    return identity.status === 'managed' && identity.service === 'application' && identity.session_id === binding.session_id;
  }
  if (storageBlocked) changed();
  browser.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, browser.location.href);
    if (url.origin !== browser.location.origin || !url.pathname.startsWith('/v1/') || diagnostic.has(url.pathname)) return original(input, init);
    await ready;
    if (storageBlocked) { changed(); throw Error('kit_session_changed'); }
    const method = (init.method || (typeof input === 'object' ? input.method : null) || 'GET').toUpperCase();
    if (!['GET','HEAD','OPTIONS'].includes(method) && !(await sameServer(init.signal))) {
      changed(); throw Error('kit_session_changed');
    }
    const headers = new Headers(init.headers || (typeof input === 'object' ? input.headers : undefined));
    headers.set('X-NightMerit-Session', binding.session_id);
    const response = await original(input, {...init,headers});
    if (response.headers.get('X-NightMerit-Session') !== binding.session_id && !(await sameServer(init.signal))) {
      changed(); throw Error('kit_session_changed');
    }
    if (response.status === 409) {
      let detail;try { detail = (await response.clone().json()).detail; } catch (_) {}
      if (detail?.code === 'kit_session_changed') { changed(); throw Error('kit_session_changed'); }
    }
    return response;
  };
})();
