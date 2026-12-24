/* Site-wide menu and shell for KeySense.
 *
 * One definition of the menu (GROUPS and ITEMS below) is rendered into every
 * page that has a <nav class="app-nav"> element: index.html and the three lab
 * pages. All four pages therefore show the same groups, labels and order, and
 * they mark the current destination the same way. Opening a lab page keeps the
 * reader inside one product instead of moving them to a second site.
 *
 * This file holds:
 *   - the menu definition and its pure helpers (no DOM needed; npm test checks them)
 *   - the renderer, which builds the menu with DOM calls and no HTML strings
 *   - the small screen menu toggle, the current item state and the theme switch
 *
 * src/ui.js switches between the views of index.html and keeps the address bar
 * in step with them. It asks this file for the hash and view mapping, so a link
 * such as index.html#vanity opens that view from any page.
 *
 * No network access, no inline script and no wallet data. The theme preference
 * uses the same stored key as before. Works from file:// and under the page
 * Content Security Policy. */
(function (root) {
  'use strict';

  /* The view that opens when index.html has no fragment. */
  var DEFAULT_VIEW = 'start';
  /* Same stored key as src/constants.js. It is repeated here because this file
   * is loaded first, before that file exists. */
  var THEME_KEY = 'hd-tool-theme';
  var SMALL_SCREEN = '(max-width: 760px)';

  var GROUPS = [
    { id: 'start', label: 'Start here' },
    { id: 'learn', label: 'Learn' },
    { id: 'try', label: 'Try' },
    { id: 'labs', label: 'Labs' },
    { id: 'practise', label: 'Practise' }
  ];
  var SUBGROUPS = {
    addresses: 'Addresses',
    sign: 'Sign and send'
  };
  var HASH_ALIASES = { 'start-here': 'start', 'recovery': 'experiments' };

  /* An item with a hash is a view inside index.html. Its id matches the
   * data-tab and data-content values on that page. An item with a page is its
   * own document or anchored tab, and its id matches data-lab-page on that page.
   * Lab pages live in labs/; index.html and the lab pages share this one menu.
   * Addresses and Sign and send are labels only; they always link to the
   * separate offline or network page, never to a combined page. */
  var ITEMS = [
    { id: 'start', label: 'Guided path', group: 'start', hash: 'start' },
    { id: 'about', label: 'About and verification', group: 'start', hash: 'about' },
    { id: 'course', label: 'Wallet course', group: 'learn', hash: 'wallet-course' },
    { id: 'guide', label: 'Chain reference', group: 'learn', hash: 'blockchain-guide' },
    { id: 'derive', label: 'Seed to address', group: 'try', hash: 'home' },
    { id: 'learn', label: 'How it works', group: 'try', hash: 'key-paths' },
    { id: 'empty', label: 'Wallet looks empty?', group: 'try', hash: 'wallet-empty' },
    { id: 'wallet', label: 'Address and Signing Lab', group: 'labs', subgroup: 'addresses', page: 'labs/wallet-lab.html' },
    { id: 'vanity', label: 'Vanity Lab', group: 'labs', subgroup: 'addresses', hash: 'vanity' },
    { id: 'brain', label: 'Brain Wallet Lab', group: 'labs', subgroup: 'addresses', hash: 'brain' },
    { id: 'signer', label: 'Offline signer', group: 'labs', subgroup: 'sign', page: 'labs/wallet-lab.html#offlineSigner' },
    { id: 'transactions', label: 'Transaction Lab', group: 'labs', subgroup: 'sign', page: 'labs/transactions.html' },
    { id: 'simulators', label: 'Simulators', group: 'labs', page: 'labs/simulators.html' },
    { id: 'experiments', label: 'Recovery', group: 'practise', hash: 'advanced-practice' },
    { id: 'scams', label: 'Scam drills', group: 'practise', hash: 'scam-drills' }
  ];
  ITEMS.forEach(function (item) {
    item.href = item.hash ? './index.html#' + item.hash : './' + item.page;
  });

  function hrefFor(item, pageId) {
    if (!item) return '';
    if (item.hash) return (pageId === 'index' ? './index.html' : '../index.html') + '#' + item.hash;
    if (item.page) {
      if (pageId === 'index') return './' + item.page;
      return './' + item.page.slice(item.page.lastIndexOf('/') + 1);
    }
    return '';
  }

  /* ---- Pure helpers ------------------------------------------------------ */

  function findItem(id) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i];
    return null;
  }
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function groupLabel(groupId) {
    for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === groupId) return GROUPS[i].label;
    return '';
  }

  var api = {
    DEFAULT_VIEW: DEFAULT_VIEW,
    groups: function () { return copy(GROUPS); },
    subgroups: function () { return copy(SUBGROUPS); },
    items: function () { return copy(ITEMS); },
    item: function (id) { var found = findItem(id); return found ? copy(found) : null; },
    groupOf: function (id) { var found = findItem(id); return found ? found.group : ''; },
    groupLabel: groupLabel,
    hrefFor: function (id, pageId) { return hrefFor(findItem(id), pageId || 'index'); },
    /* The address bar fragment for a view, such as '#key-paths'. Empty for a
     * separate page or an unknown id. */
    hashForTab: function (id) {
      var found = findItem(id);
      return found && found.hash ? '#' + found.hash : '';
    },
    /* The view for an address bar fragment. No fragment means the default
     * view. A fragment that is not a view (a skip link, a section anchor)
     * gives an empty string, so the caller leaves the current view alone. */
    tabForHash: function (hash) {
      var name = String(hash == null ? '' : hash).replace(/^#/, '');
      if (name === '') return DEFAULT_VIEW;
      if (HASH_ALIASES[name]) return HASH_ALIASES[name];
      for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].hash === name) return ITEMS[i].id;
      return '';
    }
  };
  root.KeySenseNav = api;

  /* ---- Rendering and behaviour (needs a DOM) ----------------------------- */

  if (typeof document === 'undefined') return;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.appendChild(document.createTextNode(text));
    return node;
  }
  function setText(id, text) {
    var node = document.getElementById(id);
    if (node) node.textContent = text;
  }
  /* A small line icon drawn here. No glyph characters and no external file. */
  function icon(path, width, height, className) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    if (className) svg.setAttribute('class', className);
    var shape = document.createElementNS(ns, 'path');
    shape.setAttribute('d', path);
    shape.setAttribute('fill', 'none');
    shape.setAttribute('stroke', 'currentColor');
    shape.setAttribute('stroke-width', '2');
    shape.setAttribute('stroke-linecap', 'round');
    shape.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(shape);
    return svg;
  }
  function labelId(groupId) { return 'nav' + groupId.charAt(0).toUpperCase() + groupId.slice(1); }
  function smallScreen() { return window.matchMedia(SMALL_SCREEN).matches; }

  function themeIcon(kind) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var shape = document.createElementNS(ns, 'path');
    shape.setAttribute('fill', 'none');
    shape.setAttribute('stroke', 'currentColor');
    shape.setAttribute('stroke-width', '1.6');
    shape.setAttribute('stroke-linecap', 'round');
    shape.setAttribute('stroke-linejoin', 'round');
    if (kind === 'sun') {
      shape.setAttribute('d', 'M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.8 3.8l1 1M11.2 11.2l1 1M12.2 3.8l-1 1M4.8 11.2l-1 1');
      var circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', '8'); circle.setAttribute('cy', '8'); circle.setAttribute('r', '2.6');
      circle.setAttribute('fill', 'none'); circle.setAttribute('stroke', 'currentColor'); circle.setAttribute('stroke-width', '1.6');
      svg.appendChild(circle);
    } else {
      shape.setAttribute('d', 'M12.8 9.7A5.2 5.2 0 0 1 6.3 3.2 5.2 5.2 0 1 0 12.8 9.7Z');
    }
    svg.appendChild(shape);
    return svg;
  }
  function addThemeIcons(button) {
    if (!button || button.querySelector('.theme-icon')) return;
    var sun = el('span', 'theme-icon theme-icon-sun');
    sun.appendChild(themeIcon('sun'));
    var moon = el('span', 'theme-icon theme-icon-moon');
    moon.appendChild(themeIcon('moon'));
    button.insertBefore(sun, button.firstChild);
    button.insertBefore(moon, sun.nextSibling);
  }
  function buildThemeToggle() {
    var button = el('button', 'theme-toggle');
    button.type = 'button';
    button.id = 'themeToggle';
    button.setAttribute('aria-label', 'Toggle light and dark theme');
    button.appendChild(el('span', 'thumb')).setAttribute('aria-hidden', 'true');
    button.appendChild(el('span', null, 'Light')).id = 'themeLabel';
    addThemeIcons(button);
    return button;
  }
  /* Shared brand block for the lab pages. They now carry the same creator
   * credit, page boundary badge and theme control as index.html. */
  function buildHeader(pageId) {
    var header = el('header');
    var main = el('div', 'header-main');
    var title = el('p', 'brand-title');
    var home = el('a');
    home.href = '../index.html';
    home.appendChild(el('span', 'accent', 'Key'));
    home.appendChild(document.createTextNode('Sense'));
    title.appendChild(home);
    main.appendChild(title);
    main.appendChild(el('div', 'subtitle', 'Wallets, understood.'));
    var creator = el('div', 'creator', 'Created by ');
    var link = el('a');
    link.href = 'https://www.withkeshav.com';
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'Keshav Maheshwari';
    link.style.color = 'var(--accent)';
    link.style.textDecoration = 'none';
    link.appendChild(el('strong', null, 'Keshav Maheshwari'));
    creator.appendChild(link);
    main.appendChild(creator);
    var side = el('div', 'header-side');
    var badge = el('a', 'offline-badge' + (pageId === 'transactions' ? ' online-badge' : ''));
    badge.href = '../index.html#about';
    badge.style.textDecoration = 'none';
    if (pageId === 'transactions') {
      badge.title = 'This page contacts a public provider only after you click a button.';
      badge.textContent = '● Online only on click';
    } else {
      badge.title = 'This page works offline and makes no network requests.';
      badge.textContent = '● Offline page';
    }
    side.appendChild(badge);
    side.appendChild(buildThemeToggle());
    header.appendChild(main);
    header.appendChild(side);
    return header;
  }

  function buildToggle() {
    var button = el('button', 'mobile-nav-toggle');
    button.type = 'button';
    button.id = 'mobileNavToggle';
    button.setAttribute('aria-controls', 'sectionNavigation');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', 'Open navigation');
    var current = el('span', 'mobile-nav-current');
    var category = el('span', 'mobile-nav-category');
    category.id = 'mobileNavCategory';
    var label = el('strong');
    label.id = 'mobileNavCurrent';
    current.appendChild(category);
    current.appendChild(label);
    var action = el('span', 'mobile-nav-action');
    var actionText = el('span', null, 'Menu');
    actionText.id = 'mobileNavAction';
    action.appendChild(actionText);
    action.appendChild(icon('M1 1.5 6 6.5 11 1.5', 12, 8, 'mobile-nav-chevron'));
    button.appendChild(current);
    button.appendChild(action);
    return button;
  }

  function buildTab(item) {
    /* A view of the current page. ui.js gives it its tab state and behaviour. */
    var button = el('button', 'tab nav-item');
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('data-tab', item.id);
    button.setAttribute('data-nav', item.id);
    button.setAttribute('aria-describedby', labelId(item.group));
    button.appendChild(el('span', 'nav-item-label', item.label));
    return button;
  }
  function buildLink(item, pageId) {
    var link = el('a', 'nav-item');
    link.href = hrefFor(item, pageId);
    link.setAttribute('data-nav', item.id);
    link.appendChild(el('span', 'nav-item-label', item.label));
    /* A trailing arrow marks the items that open their own page. */
    if (item.page) link.appendChild(icon('M2.5 6h7M6.5 3l3 3-3 3', 12, 12, 'nav-item-icon'));
    return link;
  }
  function listRow(link) {
    var row = el('li');
    row.appendChild(link);
    return row;
  }

  function buildMenu(pageId) {
    var inline = pageId === 'index';
    var menu = el('div', 'nav-menu');
    menu.id = 'sectionNavigation';
    GROUPS.forEach(function (group) {
      var groupBox = el('div', 'nav-group');
      var label = el(inline ? 'span' : 'p', 'nav-section-label', group.label);
      label.id = labelId(group.id);
      groupBox.appendChild(label);
      var list = el(inline ? 'div' : 'ul', 'nav-list');
      list.setAttribute('aria-labelledby', label.id);
      var lastSubgroup = null;
      ITEMS.forEach(function (item) {
        if (item.group !== group.id) return;
        if (item.subgroup && item.subgroup !== lastSubgroup) {
          var sub = el('span', 'nav-subgroup-label', SUBGROUPS[item.subgroup] || '');
          sub.setAttribute('role', 'presentation');
          list.appendChild(sub);
        }
        lastSubgroup = item.subgroup || null;
        var row;
        if (inline) row = item.hash ? buildTab(item) : buildLink(item, pageId);
        else row = listRow(buildLink(item, pageId));
        list.appendChild(row);
      });
      groupBox.appendChild(list);
      menu.appendChild(groupBox);
    });
    return menu;
  }

  function render(nav, pageId) {
    if (nav.replaceChildren) nav.replaceChildren();
    else nav.textContent = '';
    nav.appendChild(buildToggle());
    nav.appendChild(buildMenu(pageId));
  }

  /* Marks the current destination and names it on the small screen toggle. */
  function setCurrent(nav, id) {
    var nodes = nav.querySelectorAll('.nav-item');
    Array.prototype.forEach.call(nodes, function (node) {
      if (id && node.getAttribute('data-nav') === id) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
    var item = findItem(id);
    if (!item) return;
    setText('mobileNavCurrent', item.label);
    setText('mobileNavCategory', groupLabel(item.group));
  }

  function setMenuOpen(nav, open) {
    var toggle = nav.querySelector('.mobile-nav-toggle');
    var menu = nav.querySelector('.nav-menu');
    if (!toggle || !menu) return;
    menu.setAttribute('data-open', String(open));
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    setText('mobileNavAction', open ? 'Close' : 'Menu');
  }

  function wire(nav, pageId) {
    nav.addEventListener('click', function (event) {
      var target = event.target.closest ? event.target.closest('.mobile-nav-toggle, .nav-item') : null;
      if (!target) return;
      var toggle = nav.querySelector('.mobile-nav-toggle');
      if (target.classList.contains('mobile-nav-toggle')) {
        setMenuOpen(nav, target.getAttribute('aria-expanded') !== 'true');
        return;
      }
      /* Choosing a view on a small screen folds the menu away again and puts
       * focus back on its toggle, ready for the next choice. */
      if (smallScreen()) { setMenuOpen(nav, false); if (toggle) toggle.focus(); }
    });
    nav.addEventListener('keydown', function (event) {
      var toggle = nav.querySelector('.mobile-nav-toggle');
      if (event.key !== 'Escape' || !toggle || toggle.getAttribute('aria-expanded') !== 'true') return;
      setMenuOpen(nav, false);
      toggle.focus();
    });
    /* A wide screen always shows the menu, so an open state left over from a
     * small screen must not stay announced. */
    var query = window.matchMedia(SMALL_SCREEN);
    if (query.addEventListener) query.addEventListener('change', function (event) { if (!event.matches) setMenuOpen(nav, false); });
    document.addEventListener('keysense:tabchange', function (event) {
      var name = event && event.detail ? event.detail.name : '';
      if (pageId === 'index' && name) setCurrent(nav, name);
    });
  }

  /* Theme switch, shared by every page. The label names the theme in use. */
  function applyTheme(theme) {
    var name = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', name);
    setText('themeLabel', name === 'light' ? 'Light' : 'Dark');
    var button = document.getElementById('themeToggle');
    if (button) button.setAttribute('aria-label', name === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    try { localStorage.setItem(THEME_KEY, name); } catch (_) {}
  }
  function initTheme() {
    var theme = 'light';
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') theme = saved;
      else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark';
    } catch (_) {}
    var button = document.getElementById('themeToggle');
    addThemeIcons(button);
    applyTheme(theme);
    if (!button || button.getAttribute('data-theme-ready') === 'true') return;
    button.setAttribute('data-theme-ready', 'true');
    button.addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }
  api.applyTheme = applyTheme;
  api.initTheme = initTheme;

  function currentPageItem(pageId, hash) {
    if (pageId === 'wallet' && (hash === '#offlineSigner' || hash === '#signer')) return 'signer';
    return pageId;
  }

  function boot() {
    var pageId = document.body.getAttribute('data-lab-page') || 'index';
    var nav = document.querySelector('nav.app-nav');
    if (nav) {
      var sidebar = nav.closest('.app-sidebar');
      if (sidebar && !sidebar.querySelector('header')) sidebar.insertBefore(buildHeader(pageId), sidebar.firstChild);
      render(nav, pageId);
      wire(nav, pageId);
      var id = pageId === 'index' ? api.tabForHash(location.hash) : currentPageItem(pageId, location.hash);
      setCurrent(nav, id);
      if (pageId !== 'index') {
        window.addEventListener('hashchange', function () { setCurrent(nav, currentPageItem(pageId, location.hash)); });
      }
    }
    initTheme();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof globalThis !== 'undefined' ? globalThis : this);
