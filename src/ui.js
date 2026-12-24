

/* The theme switch is shared with the lab pages and lives in src/site-nav.js.
 * The menu, its small screen toggle and the current item state live there too. */
function applyTheme(theme) {
  if (window.KeySenseNav) window.KeySenseNav.applyTheme(theme);
}

function initTheme() {
  if (window.KeySenseNav) window.KeySenseNav.initTheme();
}

function initTabs() {
  const nav = window.KeySenseNav || null;
  const tabs = Array.from(document.querySelectorAll(".tab"));
  /* The address bar names the current view, such as index.html#vanity, so a
   * link can open a view directly and Back and Forward move between views.
   * Some browsers refuse history changes on file:// pages, so the write is
   * wrapped and falls back to setting the fragment, which works everywhere. */
  function rememberView(name) {
    const wanted = nav ? nav.hashForTab(name) : "";
    if (!wanted || location.hash === wanted) return;
    try { history.pushState(null, "", wanted); }
    catch (_) { try { location.hash = wanted.slice(1); } catch (_) {} }
  }
  /* Back, Forward and a typed or pasted fragment all arrive here. A fragment
   * that is not a view leaves the current view alone. */
  function followAddress() {
    const name = nav ? nav.tabForHash(location.hash) : "";
    const tab = name ? tabs.find(item => item.getAttribute("data-tab") === name) : null;
    if (tab && !tab.classList.contains("active")) activate(tab);
  }
  function activate(tab) {
    const target = tab.getAttribute("data-tab");
    tabs.forEach(function (item) {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
      item.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll(".tab-content").forEach(function (panel) {
      panel.classList.toggle("active", panel.getAttribute("data-content") === target);
    });
    document.body.dataset.view = target;
    document.dispatchEvent(new CustomEvent("keysense:tabchange", { detail: { name: target } }));
  }
  /* A choice made in the menu switches the view and names it in the address
   * bar. The first view at load, and a view reached with Back or Forward,
   * only follows the address bar and never rewrites it. */
  function choose(tab) {
    activate(tab);
    rememberView(tab.getAttribute("data-tab"));
  }
  tabs.forEach(function (tab, index) {
    const name = tab.getAttribute("data-tab");
    tab.id = "tab-" + name;
    tab.setAttribute("aria-controls", "panel-" + name);
    const panel = document.querySelector('[data-content="' + name + '"]');
    if (panel) { panel.id = "panel-" + name; panel.setAttribute("aria-labelledby", tab.id); }
    tab.addEventListener("click", function () { choose(tab); });
    tab.addEventListener("keydown", function (event) {
      let next;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % tabs.length;
      if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      if (next !== undefined) { event.preventDefault(); choose(tabs[next]); tabs[next].focus(); }
    });
  });
  window.addEventListener("hashchange", followAddress);
  window.addEventListener("popstate", followAddress);
  /* A link with a fragment opens its view at once. Without one the page opens
   * its default view (Start here) and the address bar is left as it is. */
  const linked = nav ? nav.tabForHash(location.hash) : "";
  const defaultName = nav ? nav.DEFAULT_VIEW : "";
  const initial = tabs.find(tab => tab.getAttribute("data-tab") === linked)
    || tabs.find(tab => tab.getAttribute("data-tab") === defaultName)
    || tabs[0];
  if (initial) activate(initial);
}

function initLearnPath() {
  /* Step state lives only in this closure variable. No localStorage, no seed
   * material: moving between steps toggles visibility and nothing else. */
  const steps = document.querySelectorAll(".learn-step");
  const contents = document.querySelectorAll(".learn-content");
  const prevBtn = document.getElementById("learnPrev");
  const nextBtn = document.getElementById("learnNext");
  const progress = document.getElementById("learnProgress");
  if (!steps.length || !contents.length) return;

  let current = 0;

  function showStep(idx) {
    idx = Math.max(0, Math.min(idx, steps.length - 1));
    current = idx;
    steps.forEach(function (s, i) {
      s.classList.toggle("active", i === idx);
      s.setAttribute("aria-current", i === idx ? "step" : "false");
    });
    contents.forEach(function (c, i) {
      c.style.display = i === idx ? "block" : "none";
    });
    if (prevBtn) {
      prevBtn.disabled = idx === 0;
      prevBtn.style.visibility = idx === 0 ? "hidden" : "visible";
    }
    if (nextBtn) { nextBtn.textContent = idx === steps.length - 1 ? "Last step" : "Next"; nextBtn.disabled = idx === steps.length - 1; }
    if (progress) progress.textContent = (idx + 1) + " of " + steps.length;
  }

  steps.forEach(function (s, i) {
    s.addEventListener("click", function () { showStep(i); });
  });
  if (prevBtn) prevBtn.addEventListener("click", function () { showStep(current - 1); });
  if (nextBtn) nextBtn.addEventListener("click", function () {
    if (current === steps.length - 1) return;
    showStep(current + 1);
  });

  showStep(0);
}

function initSecretFields() {
  document.querySelectorAll("[data-secret-toggle]").forEach(function (button) {
    const input = document.getElementById(button.getAttribute("data-secret-toggle"));
    if (!input) return;
    button.addEventListener("click", function () {
      const revealed = input.type === "text";
      input.type = revealed ? "password" : "text";
      button.textContent = revealed ? "Show" : "Hide";
      button.setAttribute("aria-pressed", String(!revealed));
      button.setAttribute("aria-label", revealed ? "Show passphrase" : "Hide passphrase");
    });
  });
}


function initLearnSections() {
  const tabs = Array.from(document.querySelectorAll(".learn-tab[data-learn-section]"));
  if (!tabs.length) return;
  const walk = document.getElementById("learnWalkthroughCard");
  const nav = document.getElementById("learnNav");
  const groups = Array.from(document.querySelectorAll("[data-learn-group]"));
  function show(name) {
    const valid = tabs.some(tab => tab.getAttribute("data-learn-section") === name);
    if (!valid) name = "walkthrough";
    tabs.forEach(function (tab) {
      const on = tab.getAttribute("data-learn-section") === name;
      tab.classList.toggle("active", on);
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    if (walk) walk.hidden = name !== "walkthrough";
    if (nav) nav.hidden = name !== "walkthrough";
    groups.forEach(function (group) { group.hidden = group.getAttribute("data-learn-group") !== name; });
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () { show(tab.getAttribute("data-learn-section")); });
    tab.addEventListener("keydown", function (event) {
      let next;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index + tabs.length - 1) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      if (next !== undefined) {
        event.preventDefault();
        show(tabs[next].getAttribute("data-learn-section"));
        tabs[next].focus();
      }
    });
  });
  show("walkthrough");
}

function initRecoverySections() {
  const tabs = Array.from(document.querySelectorAll(".recovery-tabs [data-recovery-section]"));
  if (!tabs.length) return;
  const panels = Array.from(document.querySelectorAll("[data-recovery-panel]"));
  function show(name) {
    const valid = tabs.some(tab => tab.getAttribute("data-recovery-section") === name);
    if (!valid) name = "missing";
    tabs.forEach(function (tab) {
      const on = tab.getAttribute("data-recovery-section") === name;
      tab.classList.toggle("active", on);
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (panel) { panel.hidden = panel.getAttribute("data-recovery-panel") !== name; });
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () { show(tab.getAttribute("data-recovery-section")); });
    tab.addEventListener("keydown", function (event) {
      let next;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index + tabs.length - 1) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      if (next !== undefined) {
        event.preventDefault();
        show(tabs[next].getAttribute("data-recovery-section"));
        tabs[next].focus();
      }
    });
  });
  show("missing");
}

function initUiBasics() {
  initTheme();
  initTabs();
  initLearnPath();
  initSecretFields();
  initLearnSections();
  initRecoverySections();
}
