/**
 * website-care-report-builder — js/store.js
 *
 * Persistence layer: versioned localStorage with a corrupt-data fallback.
 * All data stays in this browser — nothing is sent anywhere. The pure
 * validation/import logic lives in js/care.js; this file only moves bytes
 * between localStorage, files and the app state.
 */

'use strict';

(function () {
  var STORAGE_KEY = 'website-care-report-builder:v1';
  var core = window.CareCore;

  /** Load state from localStorage; empty state when absent or corrupt. */
  function load() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return core.emptyState();
      var result = core.importJSON(raw);
      return result.ok ? result.state : core.emptyState();
    } catch (err) {
      return core.emptyState();
    }
  }

  /** Persist state. Returns false when storage is full/blocked. */
  function save(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, core.exportJSON(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  function clear() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (err) { /* nothing to clear */ }
  }

  /** Trigger a browser download of text content as a file. */
  function download(filename, text, mimeType) {
    var blob = new Blob([text], { type: (mimeType || 'text/plain') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  window.CareStore = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    clear: clear,
    download: download,
  };
})();
