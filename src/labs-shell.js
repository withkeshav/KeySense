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

/* Local lab tabs. A group is a set of buttons with data-lab-tab and panels
 * with data-lab-panel, all sharing data-lab-group. The helper only toggles
 * local visibility and optional hashes; no lab data leaves the page. */
(function () {
  'use strict';
  window.initKeySenseLabTabs = function (group, options) {
    options = options || {};
    var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-lab-tab][data-lab-group="' + group + '"]'));
    var panels = Array.prototype.slice.call(document.querySelectorAll('[data-lab-panel][data-lab-group="' + group + '"]'));
    if (!buttons.length || !panels.length) return null;
    var hashNames = options.hashNames || {};
    var hashToId = {};
    Object.keys(hashNames).forEach(function (id) { hashToId[hashNames[id]] = id; });
    var api = {};
    function activate(id, updateHash) {
      var matched = false;
      buttons.forEach(function (btn) {
        var on = btn.getAttribute('data-lab-tab') === id;
        if (on) matched = true;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', String(on));
        btn.tabIndex = on ? 0 : -1;
      });
      if (!matched) return false;
      panels.forEach(function (panel) {
        var on = panel.getAttribute('data-lab-panel') === id;
        panel.hidden = !on;
        panel.classList.toggle('lab-panel-active', on);
      });
      if (updateHash && hashNames[id]) {
        try { history.replaceState(null, '', '#' + hashNames[id]); window.dispatchEvent(new Event('hashchange')); }
        catch (_) {}
      }
      if (typeof options.onActivate === 'function') options.onActivate(id);
      return true;
    }
    function fromHash() {
      var hash = String(location.hash || '').replace(/^#/, '');
      return hashToId[hash] || null;
    }
    buttons.forEach(function (btn, index) {
      btn.addEventListener('click', function () { activate(btn.getAttribute('data-lab-tab'), true); });
      btn.addEventListener('keydown', function (event) {
        var next;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % buttons.length;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + buttons.length - 1) % buttons.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = buttons.length - 1;
        if (next !== undefined) {
          event.preventDefault();
          var target = buttons[next];
          activate(target.getAttribute('data-lab-tab'), true);
          target.focus();
        }
      });
    });
    var initial = fromHash() || options.defaultTab || buttons[0].getAttribute('data-lab-tab');
    activate(initial, false);
    window.addEventListener('hashchange', function () {
      var id = fromHash();
      if (id) activate(id, false);
    });
    api.activate = activate;
    return api;
  };
})();
