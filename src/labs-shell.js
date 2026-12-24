/* Shared helper for the lab pages.
 * The menu, the small screen menu toggle and the theme switch are shared with
 * index.html and live in src/site-nav.js. This file only carries the clipboard
 * helper that the lab scripts call. */
(function () {
  'use strict';
  window.labCopyText = function (text, onOk, onFail) {
    function fail() { if (typeof onFail === 'function') onFail(); }
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') { fail(); return; }
    try { navigator.clipboard.writeText(String(text)).then(function () { if (typeof onOk === 'function') onOk(); }, fail); }
    catch (_) { fail(); }
  };
})();
