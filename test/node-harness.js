/* Terminal test runner. Zero dependencies: Node loads the same vendored
 * libraries the browser does and evaluates the same src/*.js files in a vm
 * context, so this exercises the shipped code rather than a reimplementation.
 *
 *   npm test
 */
"use strict";

const fs = require("fs");
const vm = require("vm");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

/* Files the page loads, minus main.js and ui.js, which are the only two that
 * touch the DOM. Keep this in the same order as index.html. */
const APP_FILES = [
  "src/site-nav.js",
  "src/vendor/keysense-hashes.js",
  "src/bip39-wordlists.js",
  "src/constants.js",
  "src/html-escape.js",
  "src/secure-random.js",
  "src/crypto-utils.js",
  "src/address-decoder.js",
  "src/derivation-context.js",
  "src/slip10-ed25519.js",
  "src/hd-paths.js",
  "src/vanity-service.js",
  "src/address-service.js",
  "src/brain-wallet-service.js",
  "src/bip39-helper.js",
  "src/entropy-generator.js",
  "src/entropy-compare.js",
  "src/course-content.js",
  "src/course.js",
  "src/learn-recovery.js",
  "src/restore-lab.js",
  "src/path-puzzle.js",
  "src/learn-live.js",
  "src/path-recovery.js",
  "src/tree-inspector.js"
];

/* Files that legitimately differ between index.html and the self-test page. */
const EXPECTED_DIFF = new Set(["src/main.js", "src/ui.js", "src/paper-wallet.js"]);

function scriptSrcList(html) {
  const out = [];
  const re = /<script[^>]+src="([^"]+)"/g;
  let m;
  /* The ?v=<hash> stamp is a caching detail, not a different asset, so it is
   * stripped before comparison. */
  while ((m = re.exec(html))) out.push(m[1].replace(/\?v=[0-9a-f]+$/, "").replace(/^\.\//, ""));
  return out;
}

function styleSrcList(html) {
  const out = [];
  const re = /<link[^>]+href="([^"]+\.css)/g;
  let m;
  while ((m = re.exec(html))) out.push(m[1].replace(/\?v=[0-9a-f]+$/, "").replace(/^\.\//, ""));
  return out;
}

/* Guard against the self-test page drifting away from what the app loads.
 * Without this, someone adds a script tag to index.html in six months and the
 * suite silently stops covering it. Stylesheets are checked for the same
 * reason: the visual system tokens live in their own file, and a page that
 * links the drawings without the tokens renders black on black. */
function checkDrift() {
  let selfTest;
  try { selfTest = read("test/self-test.html"); }
  catch (e) { return { skipped: true, reason: "test/self-test.html not present" }; }

  const app = scriptSrcList(read("index.html")).filter((s) => !EXPECTED_DIFF.has(s));
  const test = scriptSrcList(selfTest)
    .filter((s) => !s.startsWith("test/") && !s.startsWith("vectors") && !s.startsWith("run-vectors") && !s.startsWith("report"))
    .map((s) => s.replace(/^\.\.\//, ""))
    .filter((s) => !EXPECTED_DIFF.has(s));

  const missing = app.filter((s) => test.indexOf(s) === -1);
  const extra = test.filter((s) => app.indexOf(s) === -1);
  const orderMismatch = missing.length === 0 && extra.length === 0 && app.join("\n") !== test.join("\n");

  function nonDeferred(html) {
    const out = [];
    const re = /<script\b[^>]*>/gi;
    let m;
    while ((m = re.exec(html))) {
      if (!/\bdefer\b/i.test(m[0])) out.push(m[0]);
    }
    return out;
  }
  const nonDeferredScripts = nonDeferred(read("index.html")).concat(nonDeferred(selfTest));

  const appCss = styleSrcList(read("index.html"));
  const testCss = styleSrcList(selfTest).map((s) => s.replace(/^\.\.\//, ""));
  const cssMissing = appCss.filter((s) => testCss.indexOf(s) === -1);
  const cssExtra = testCss.filter((s) => appCss.indexOf(s) === -1);

  const nodeSkips = new Set([
    "src/vendor/ethers-5.8.0.umd.min.js", "src/vendor/qrcode-1.5.1.min.js",
    "src/vendor/tweetnacl-1.0.3-nacl-fast.min.js", "src/learn-visuals.js"
  ]);
  const expectedAppFiles = scriptSrcList(read("index.html"))
    .filter((s) => !EXPECTED_DIFF.has(s) && !nodeSkips.has(s));
  const appFilesMismatch = expectedAppFiles.join("\n") !== APP_FILES.join("\n");

  return {
    skipped: false, missing, extra, orderMismatch, nonDeferredScripts,
    cssMissing, cssExtra, appFilesMismatch, expectedAppFiles,
    ok: missing.length === 0 && extra.length === 0 && !orderMismatch &&
      appFilesMismatch === false && nonDeferredScripts.length === 0 &&
      cssMissing.length === 0 && cssExtra.length === 0
  };
}

/* Wrap the context's Math so calls to Math.random are counted. The whole
 * point of the RNG guards below is that key material never comes from
 * Math.random, so a call anywhere in a loaded module during the run is a
 * failure. Object.create(Math) keeps every other Math method working; only
 * random is overridden. */
function makeCountingMath() {
  const realRandom = Math.random;
  let calls = 0;
  const math = Object.create(Math);
  math.random = function () { calls++; return realRandom.apply(this, arguments); };
  return { math, calls: () => calls };
}

/* Build a fresh vm context. overrides lets a sub-test replace any global the
 * app sees, most importantly crypto: pass { crypto: undefined } to simulate a
 * browser without Web Crypto, or { crypto: { getRandomValues: stub } } to
 * simulate a broken or substituted implementation. Fresh context per sub-case
 * matters because secureRandomCanaryCheck caches its result. */
function buildContext(overrides) {
  overrides = overrides || {};
  const nacl = require(path.join(root, "src/vendor/tweetnacl-1.0.3-nacl-fast.min.js"));
  const counter = makeCountingMath();

  const base = {
    nacl,
    console, crypto, TextEncoder, TextDecoder, atob, btoa,
    Promise, BigInt, Uint8Array, Uint32Array, ArrayBuffer, DataView,
    Array, String, Number, Boolean, Object, JSON, Math: counter.math, Date, Error, RegExp, Symbol,
    parseInt, parseFloat, isNaN, isFinite, setTimeout, clearTimeout,
    require, module: undefined
  };
  for (const k in overrides) if (Object.prototype.hasOwnProperty.call(overrides, k)) base[k] = overrides[k];

  const ctx = vm.createContext(base);
  ctx.globalThis = ctx;
  ctx.window = undefined;
  ctx.self = ctx;
  // Evaluate the browser bundle inside this context so it sees the same
  // substituted random source as the application, not Node's healthy source.
  vm.runInContext(read("src/vendor/ethers-5.8.0.umd.min.js"), ctx,
    { filename: "src/vendor/ethers-5.8.0.umd.min.js" });

  const loaded = [];
  for (const f of APP_FILES) {
    let src;
    try { src = read(f); }
    catch (e) { continue; }          /* not created yet, later phases add these */
    vm.runInContext(src, ctx, { filename: f });
    loaded.push(f);
  }
  vm.runInContext(read("test/vectors.js"), ctx, { filename: "test/vectors.js" });
  vm.runInContext(read("test/run-vectors.js"), ctx, { filename: "test/run-vectors.js" });
  return { ctx, loaded, mathRandomCalls: counter.calls };
}

function loadContext() {
  return buildContext({});
}

/* ---- RNG fail-closed suite ----
 *
 * A random source can silently fail or be replaced by something weaker.
 * secure-random.js is written to fail closed, but that is only a claim until a
 * test forces every failure mode and watches it refuse to produce output.
 *
 * Each sub-case runs the real shipped modules in a fresh context with crypto
 * present, absent, or stubbed to misbehave, and checks that the failure
 * happens loudly instead of quietly handing back key material. */

const RNG_D50 = "12345612345612345612345612345612345612345612345612";

const RNG_GOOD_BODY = `
var out = [];
var ok = secureRandomAvailable();
out.push(["available", true, ok]);
var byteOk = false;
try { var b = secureRandomByte(); byteOk = Number.isInteger(b) && b >= 0 && b <= 255; } catch (e) { byteOk = false; }
out.push(["byte-is-integer-0-255", true, byteOk]);
var canary = secureRandomCanaryCheck();
out.push(["canary-ok", true, canary.ok]);
out.push(["random-mnemonic-valid", true, ethers.utils.isValidMnemonic(randomMnemonic(12, "en"))]);
var mixed = null, mixedThrew = false;
try { mixed = entropyToMnemonic(RNG_D50, "", 12, "en", {}); } catch (e) { mixedThrew = true; }
out.push(["mixed-mode-works", true, !mixedThrew && !!mixed && !!mixed.phrase]);
if (mixed) {
  out.push(["mixed-phrase-12-words", 12, mixed.phrase.split(" ").length]);
  out.push(["mixed-salt-64-hex", true, /^[0-9a-f]{64}$/.test(String(mixed.saltHex || ""))]);
}
out;
`;

/* Runs in a context where crypto.getRandomValues is missing or absent. The
 * key assertions: the tool reports unavailability instead of guessing, mixed
 * mode refuses to run, and deterministic mode (the documented escape hatch)
 * still works because it never touches the CSPRNG. */
const RNG_UNAVAILABLE_BODY = `
var out = [];
out.push(["available", false, secureRandomAvailable()]);
var byteThrew = false;
try { secureRandomByte(); } catch (e) { byteThrew = /getRandomValues/.test(String((e && e.message) || e)); }
out.push(["byte-throws-getRandomValues", true, byteThrew]);
var canary = secureRandomCanaryCheck();
out.push(["canary-not-ok", false, canary.ok]);
out.push(["canary-reason", true, canary.ok === false && typeof canary.reason === "string" && /not available|crypto\\.getRandomValues/.test(canary.reason)]);
var mixedThrew = false;
try { entropyToMnemonic(RNG_D50, "", 12, "en", {}); } catch (e) { mixedThrew = true; }
out.push(["mixed-mode-throws-without-crypto", true, mixedThrew]);
var det = null, detThrew = false;
try { det = entropyToMnemonic(RNG_D50, "", 12, "en", { deterministic: true }); } catch (e) { detThrew = true; }
out.push(["deterministic-escape-hatch-works", true, !detThrew && !!det && !!det.phrase]);
if (!detThrew && det) {
  out.push(["deterministic-phrase-12-words", 12, det.phrase.split(" ").length]);
  out.push(["deterministic-no-salt", null, det.saltHex]);
}
out;
`;

/* Every degenerate RNG stub must trip the canary. The canary distinguishes
 * identical calls, an all-zero buffer, and a single repeated byte; each branch
 * is exercised with a stub designed to hit exactly that branch. CANARY_REASON
 * is injected as a context global holding the regex source that must match
 * the canary's failure reason. */
const RNG_CANARY_BODY = `
var out = [];
var canary = secureRandomCanaryCheck();
out.push(["canary-not-ok", false, canary.ok]);
out.push(["reason-pattern", true, new RegExp(CANARY_REASON).test(canary.reason || "")]);
out;
`;

const RNG_BLOCKED_GENERATION_BODY = `
var out = [];
var draws = 0;
function blocked(name, fn) {
  var threw = false;
  try { fn(); } catch (e) { threw = true; }
  out.push([name, true, threw]);
}
blocked("random-mnemonic-blocked", function () { randomMnemonic(12, "en"); });
blocked("simulated-die-blocked", function () { secureDieFace(); });
blocked("simulated-coin-blocked", function () { secureCoinFace(); });
blocked("mixed-entropy-blocked", function () { entropyToMnemonic(RNG_D50, "", 12, "en", {}); });
var miner = createVanityMiner({ onFound: function () { draws++; } });
blocked("vanity-start-blocked", function () { miner.start("0xa", "prefix"); });
out.push(["vanity-not-running", false, miner.isRunning()]);
out.push(["vanity-no-result", 0, draws]);
var replay = entropyToMnemonic(RNG_D50, "", 12, "en", { deterministic: true });
out.push(["typed-replay-works", true, ethers.utils.isValidMnemonic(replay.phrase)]);
var salted = entropyToMnemonic(RNG_D50, "", 12, "en", { saltHex: "01".repeat(32) });
out.push(["explicit-salt-replay-works", true, ethers.utils.isValidMnemonic(salted.phrase)]);
out;
`;

function rngSubCase(name, cryptoOverride, body, canaryReason) {
  const rows = [];
  let built;
  try {
    built = buildContext({ crypto: cryptoOverride, RNG_D50, CANARY_REASON: canaryReason || "" });
  } catch (e) {
    rows.push({ group: "rng", id: name + ":load", expected: "modules load", actual: "threw: " + (e && e.message || e), pass: false });
    return rows;
  }
  let out;
  try {
    out = vm.runInContext(body, built.ctx, { filename: "rng-" + name + ".js" });
  } catch (e) {
    rows.push({ group: "rng", id: name + ":runner", expected: "ran", actual: "threw: " + (e && e.message || e), pass: false });
    return rows;
  }
  out.forEach((r) => {
    rows.push({ group: "rng", id: name + ":" + r[0], expected: r[1], actual: r[2], pass: String(r[1]) === String(r[2]) });
  });
  return rows;
}

function runRngFailClosed() {
  const rows = [];

  /* 1. Healthy platform: everything is available and produces output. */
  rows.push.apply(rows, rngSubCase("crypto-present", crypto, RNG_GOOD_BODY));

  /* 2. No crypto at all (typeof crypto === "undefined"). */
  rows.push.apply(rows, rngSubCase("crypto-absent", undefined, RNG_UNAVAILABLE_BODY));

  /* 3. crypto exists but getRandomValues does not. Same failure shape. */
  rows.push.apply(rows, rngSubCase("crypto-missing-grv", {}, RNG_UNAVAILABLE_BODY));

  /* 4. getRandomValues returns all zeros. The canary checks "identical" before
   * "all-zero", so to hit the all-zero branch specifically the two draws must
   * differ: first buffer zeroed, second non-zero. */
  let z = 0;
  const zeroStub = { getRandomValues: (b) => { b.fill((z++ % 2 === 0) ? 0 : 0x42); return b; } };
  rows.push.apply(rows, rngSubCase("grv-all-zeros", zeroStub, RNG_CANARY_BODY, "all-zero"));

  /* 5. getRandomValues returns the same bytes on every call. */
  const fill = new Uint8Array(32);
  fill.fill(0xAB);
  const identicalStub = { getRandomValues: (b) => { b.set(fill); return b; } };
  rows.push.apply(rows, rngSubCase("grv-identical-calls", identicalStub, RNG_CANARY_BODY, "identical"));

  /* 6. getRandomValues returns a constant byte that changes per call: each
   * buffer is a single repeated byte, so the two draws differ but are still
   * degenerate. This hits the canary's "repeated byte" branch. */
  let n = 0;
  const repeatedStub = { getRandomValues: (b) => { b.fill((n++ % 2 === 0) ? 0x42 : 0x43); return b; } };
  rows.push.apply(rows, rngSubCase("grv-repeated-byte", repeatedStub, RNG_CANARY_BODY, "repeated byte"));

  const brokenSources = [
    ["blocked-absent", undefined],
    ["blocked-missing", {}],
    ["blocked-throws", { getRandomValues: () => { throw new Error("unavailable"); } }],
    ["blocked-zero", { getRandomValues: b => { b.fill(0); return b; } }],
    ["blocked-identical", { getRandomValues: b => { for (let i = 0; i < b.length; i++) b[i] = i; return b; } }]
  ];
  let repeatCall = 0, secondCall = 0;
  brokenSources.push(["blocked-repeated-byte", { getRandomValues: b => { b.fill(++repeatCall); return b; } }]);
  brokenSources.push(["blocked-second-draw-zero", { getRandomValues: b => {
    for (let i = 0; i < b.length; i++) b[i] = secondCall ? 0 : i;
    secondCall++; return b;
  } }]);
  for (const [name, source] of brokenSources) {
    rows.push.apply(rows, rngSubCase(name, source, RNG_BLOCKED_GENERATION_BODY));
  }
  return rows;
}

/* ---- Vendor pin drift guard ----
 *
 * keysense-hashes.js is a build artifact. tools/build-crypto.sh --check proves
 * it reproduces from its pinned inputs, but that needs npm and network, so it
 * does not belong in every npm test. This static guard reads the committed
 * file's banner and checks it still names the exact @noble/hashes and esbuild
 * versions that the build script pins, so a hand-edit or a rebuild against a
 * different version cannot slip in silently. The actual hash OUTPUT is already
 * pinned by the Sui (blake2b) and Aptos (sha3_256) address vectors. */
function checkVendorPins() {
  const rows = [];
  let buildScript, header;
  try {
    buildScript = read("tools/build-crypto.sh");
    header = read("src/vendor/keysense-hashes.js").split("\n").slice(0, 3).join("\n");
  } catch (e) {
    rows.push({ group: "vendor", id: "pins", expected: "build script + hashes present", actual: "missing: " + (e && e.message || e), pass: false });
    return rows;
  }
  const noble = (buildScript.match(/NOBLE_VERSION="([0-9.]+)"/) || [])[1];
  const esbuild = (buildScript.match(/ESBUILD_VERSION="([0-9.]+)"/) || [])[1];
  const bannerNoble = (header.match(/@noble\/hashes@(\d+\.\d+\.\d+)/) || [])[1];
  const bannerEsbuild = (header.match(/esbuild@(\d+\.\d+\.\d+)/) || [])[1];

  rows.push({ group: "vendor", id: "banner-noble-version", expected: noble, actual: bannerNoble, pass: noble !== undefined && noble === bannerNoble });
  rows.push({ group: "vendor", id: "banner-esbuild-version", expected: esbuild, actual: bannerEsbuild, pass: esbuild !== undefined && esbuild === bannerEsbuild });
  rows.push({ group: "vendor", id: "header-intact", expected: true, actual: /Do not edit by hand/.test(header), pass: /Do not edit by hand/.test(header) });
  return rows;
}


/* ---------------------------------------------------------------- visuals --
 * The visual system primitives are DOM builders, so they get a stubbed DOM and
 * structural assertions rather than a browser: what each primitive actually
 * emits is what the diagrams depend on. The last check is the one that matters
 * most, because it is the rule the design rests on: loading the module must
 * build nothing, so nothing can animate on first paint.
 */
function checkVisuals() {
  const rows = [];
  const added = [];
  let reduced = false;

  function makeEl(tag) {
    return {
      tagName: tag,
      children: [],
      attrs: {},
      textContent: "",
      style: {},
      open: false,
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { added.push(c); this.children.push(c); return c; },
      get offsetWidth() { return 1; },
      getTotalLength() { return 100; },
      getBoundingClientRect() { return { width: 1 }; }
    };
  }

  const stubWindow = {
    matchMedia() { return { matches: reduced }; },
    setTimeout(fn) { return 0; }
  };
  const stubDocument = { createElementNS: (ns, tag) => makeEl(tag) };

  const before = added.length;
  const priorWindow = global.window;
  const priorDocument = global.document;
  let V = null;
  try {
    global.window = stubWindow;
    global.document = stubDocument;
    const file = path.join(root, "src", "learn-visuals.js");
    delete require.cache[require.resolve(file)];
    require(file);
    V = stubWindow.KeySenseVisuals;
  } catch (e) {
    rows.push({ group: "visuals", id: "module-loads", expected: "loads with a stubbed DOM", actual: String(e && e.message || e), pass: false });
    global.window = priorWindow;
    global.document = priorDocument;
    return rows;
  }

  const builtOnLoad = added.length - before;
  rows.push({ group: "visuals", id: "declares-nothing-on-load", expected: "0 elements built at load time", actual: builtOnLoad + " elements built", pass: builtOnLoad === 0 });

  const api = ["box", "arrow", "branch", "group", "flow", "legend", "chart", "diagram", "fadeValue", "drawTrace", "pulseOnce", "reducedMotion", "role"];
  const missing = api.filter((n) => !V || typeof V[n] !== "function");
  rows.push({ group: "visuals", id: "exposes-every-primitive", expected: api.join(", "), actual: missing.length ? "missing " + missing.join(", ") : "all present", pass: missing.length === 0 });

  const roles = V ? Object.keys(V.ROLES) : [];
  rows.push({ group: "visuals", id: "five-roles", expected: 5, actual: roles.length, pass: roles.length === 5 });

  /* Every role needs a shape rule, or colour becomes the only channel and the
   * drawing stops working in greyscale, for a colour blind reader, and in a
   * black and white print. */
  const shapeLess = roles.filter((r) => {
    const cfg = V.ROLES[r];
    return !(cfg.radius !== undefined || cfg.dash || cfg.double || cfg.hatch);
  });
  rows.push({ group: "visuals", id: "every-role-has-a-second-channel", expected: "a shape rule per role", actual: shapeLess.length ? "naked: " + shapeLess.join(", ") : "all five carry one", pass: shapeLess.length === 0 });

  const grammar = V ? Object.keys(V.MOTION).sort().join(",") : "";
  rows.push({ group: "visuals", id: "motion-grammar-is-fixed", expected: "micro,trace,value = 120,240,600", actual: grammar + " = " + (V ? Object.values(V.MOTION).join(",") : ""), pass: V && grammar === "micro,trace,value" && V.MOTION.micro === 120 && V.MOTION.value === 240 && V.MOTION.trace === 600 });

  /* Shape channels, checked on the output rather than the table. */
  const secret = V.box({ x: 0, y: 0, w: 10, h: 10, label: "s", role: "secret" });
  const secretRect = secret.children[0];
  const publicBox = V.box({ x: 0, y: 0, w: 10, h: 10, label: "p", role: "public" });
  const addressBox = V.box({ x: 0, y: 0, w: 10, h: 10, label: "a", role: "address" });
  const hashedBox = V.box({ x: 0, y: 0, w: 10, h: 10, label: "h", role: "hashed" });
  rows.push({ group: "visuals", id: "square-vs-rounded-corners", expected: "secret rx 0, public rx 6", actual: "secret " + secretRect.attrs.rx + ", public " + publicBox.children[0].attrs.rx, pass: secretRect.attrs.rx === "0" && publicBox.children[0].attrs.rx === "6" });
  rows.push({ group: "visuals", id: "address-double-border", expected: "2 rects", actual: addressBox.children.filter((c) => c.tagName === "rect").length + " rects", pass: addressBox.children.filter((c) => c.tagName === "rect").length === 2 });
  rows.push({ group: "visuals", id: "hashed-dashed", expected: "a dash pattern applied as CSS", actual: hashedBox.children[0].style.strokeDasharray || "(none)", pass: !!hashedBox.children[0].style.strokeDasharray });
  rows.push({ group: "visuals", id: "role-colour-comes-from-the-token", expected: "var(--viz-secret)", actual: secretRect.style.stroke, pass: secretRect.style.stroke === "var(--viz-secret)" });

  const arrow = V.arrow({ from: [0, 0], to: [10, 10], role: "public" });
  const arrowPath = arrow.children[0];
  rows.push({ group: "visuals", id: "arrow-carries-its-marker", expected: "marker-end on the public marker", actual: arrowPath.attrs["marker-end"], pass: arrowPath.attrs["marker-end"] === "url(#vizArrow-public)" });

  const chartRows = [
    { label: "weak", value: 30, display: "2^30" },
    { label: "mine", value: 128, display: "2^128", mine: true }
  ];
  const chart = V.chart({ rows: chartRows, log10: true, width: 400 });
  const bars = chart.children.filter((c) => c.tagName === "rect" && c.attrs.height === "14");
  const marked = chart.children.filter((c) => c.tagName === "rect" && c.style.stroke === "var(--text)");
  rows.push({ group: "visuals", id: "chart-draws-one-bar-per-row", expected: 2, actual: bars.length, pass: bars.length === 2 });
  rows.push({ group: "visuals", id: "chart-marks-the-readers-own-value", expected: "1 outlined row plus a label", actual: marked.length + " outlined", pass: marked.length === 1 && chart.children.some((c) => c.textContent === "yours") });

  const dia = V.diagram({ width: 100, height: 50, ariaLabel: "test", children: [] });
  const defs = dia.children[0];
  const markers = defs.children.filter((c) => c.tagName === "marker").length;
  const hatches = defs.children.filter((c) => c.tagName === "pattern").length;
  rows.push({ group: "visuals", id: "defs-cover-every-role", expected: "5 markers and 5 patterns", actual: markers + " markers, " + hatches + " patterns", pass: markers === 5 && hatches === 5 });
  rows.push({ group: "visuals", id: "diagram-is-labelled-for-screen-readers", expected: "role img with the given label", actual: dia.attrs.role + " / " + dia.attrs["aria-label"], pass: dia.attrs.role === "img" && dia.attrs["aria-label"] === "test" });

  /* Legend text is generated from the same table, so it cannot drift from the
   * drawings. If someone renames a role and forgets the legend, this fails. */
  const legend = V.legend(["secret"]);
  rows.push({ group: "visuals", id: "legend-text-comes-from-the-role-table", expected: V.ROLES.secret.label, actual: legend.children[1].textContent, pass: legend.children[1].textContent === V.ROLES.secret.label });

  /* The bug this exists for, found by looking at rendered pixels rather than at
   * the code: var() is not valid in an SVG presentation attribute, so
   * stroke="var(--viz-secret)" paints nothing and every diagram came out as
   * unstyled black shapes while all the structural assertions above passed.
   * Paintable properties must go through CSS, so anything left in an attribute
   * that mentions var( is a regression. In a real browser the painted values do
   * live in an attribute named "style", so a browser-side version of this check
   * has to exclude that one attribute; here the stub keeps style off attrs
   * entirely, which is the same thing. */
  const painted = [V.diagram({ width: 200, height: 100, ariaLabel: "walk", children: [
    V.group({ x: 0, y: 0, w: 190, h: 90, title: "g", children: [
      V.box({ x: 6, y: 20, w: 60, h: 30, label: "secret", role: "secret" }),
      V.box({ x: 76, y: 20, w: 60, h: 30, label: "address", role: "address" }),
      V.box({ x: 6, y: 56, w: 60, h: 30, label: "warn", role: "warn" }),
      V.arrow({ from: [66, 35], to: [76, 35], role: "public", label: "to" }),
      V.legend(["secret", "public"])
    ] })
  ] }), V.chart({ rows: [{ label: "a", value: 1 }, { label: "b", value: 9, mine: true }], width: 200 })];
  const offences = [];
  const walk = (node, path) => {
    if (!node || !node.tagName) return;
    Object.keys(node.attrs || {}).forEach((k) => {
      if (String(node.attrs[k]).indexOf("var(") !== -1) offences.push(path + "/" + node.tagName + "@" + k);
    });
    if (node.tagName === "text" && !node.style.fill) offences.push(path + "/text without a fill");
    (node.children || []).forEach((c, i) => walk(c, path + "/" + node.tagName + "[" + i + "]"));
  };
  painted.forEach((tree, i) => walk(tree, "tree" + i));
  rows.push({ group: "visuals", id: "no-var-in-presentation-attributes", expected: "every colour applied as CSS", actual: offences.length ? offences.slice(0, 3).join(", ") : "clean across " + painted.length + " diagrams", pass: offences.length === 0 });

  /* The warn role is the one role whose whole job is to look wrong, so it keeps
   * the hatch fill as its second channel. */
  const warnBox = V.box({ x: 0, y: 0, w: 40, h: 20, label: "w", role: "warn" });
  rows.push({ group: "visuals", id: "warn-role-keeps-its-hatch", expected: "the hatch pattern is used as fill", actual: warnBox.children[0].style.fill, pass: /url\(#vizHatch-warn\)/.test(warnBox.children[0].style.fill || "") });

  /* Reduced motion: every primitive must become an instant state change. */
  reduced = true;
  const tracePath = makeEl("path");
  V.drawTrace(tracePath);
  const faded = makeEl("div");
  V.fadeValue(faded);
  rows.push({ group: "visuals", id: "reduced-motion-is-instant", expected: "no dash offset animation, opacity set at once", actual: "dasharray " + JSON.stringify(tracePath.style.strokeDasharray) + ", opacity " + faded.style.opacity, pass: tracePath.style.strokeDasharray === "" && faded.style.opacity === "1" });
  rows.push({ group: "visuals", id: "reduced-motion-is-detected", expected: true, actual: V.reducedMotion(), pass: V.reducedMotion() === true });
  reduced = false;

  /* Hand the real globals back only now: the primitives resolve document and
   * window at call time, so restoring them earlier would break the assertions
   * above rather than the module. */
  global.window = priorWindow;
  global.document = priorDocument;
  return rows;
}

/* The stamps are what stop a cached old asset being reachable, so a forgotten
 * re-stamp is a shipping hazard, not a style nit. This runs the same checker the
 * deploy uses, in check mode. */
function checkAssetStamps() {
  const { execFileSync } = require("child_process");
  try {
    execFileSync(process.execPath, [path.join(root, "tools", "stamp-assets.js"), "--check"], { stdio: "pipe" });
    return [{ group: "assets", id: "stamps-current", expected: "every asset stamp matches its file", actual: "all current", pass: true }];
  } catch (e) {
    const out = String((e.stdout || "") + (e.stderr || "")).trim().split("\n").slice(0, 3).join(" / ");
    return [{ group: "assets", id: "stamps-current", expected: "every asset stamp matches its file", actual: out || "checker failed", pass: false }];
  }
}

/* ---- drawings fit their canvas ---------------------------------------------
 * A geometry gate over the real drawing builders, run in node with a stubbed
 * DOM. It exists because one drawing shipped with 792 pixels of content in a 760
 * pixel canvas: the fourth box of the words-to-bits flow rendered 32 pixels past
 * the right edge of its own viewBox and was clipped, and every assertion passed.
 * The other three boxes were fine, which is why only a reader looking at the
 * right hand end of that one drawing could see it.
 *
 * A drawing that produces no canvas is a FAILURE here, never a skip: an absent
 * measurement reported as a pass is the defect this gate was written to catch.
 *
 * Limits, stated rather than implied: box rectangles are measured, the arrow
 * paths are not, because their geometry lives in a `d` string whose absolute and
 * relative commands would need a real parser to read honestly. Rows drawn with
 * V.flow cannot carry this defect at all, since the canvas comes back from the
 * row itself.
 */
function checkDrawingGeometry() {
  const rows = [];
  let makeEl = null;
  let host = null;
  let stubWindow = null;

  function element(tag) {
    const el = {
      tagName: tag,
      children: [],
      attrs: {},
      style: {},
      textContent: "",
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { width: 1, height: 1, top: 0, left: 0, right: 1, bottom: 1 }; },
      get offsetWidth() { return 1; },
      getTotalLength() { return 100; }
    };
    return el;
  }

  makeEl = element;
  host = element("div");
  stubWindow = {
    matchMedia() { return { matches: false }; },
    setTimeout() { return 0; },
    KeySenseVisuals: null
  };

  const priorWindow = global.window;
  const priorDocument = global.document;
  try {
    global.window = stubWindow;
    global.document = {
      createElementNS: (ns, tag) => makeEl(tag),
      createElement: (tag) => makeEl(tag),
      getElementById: () => host,
      querySelector: () => null
    };
    const visFile = path.join(root, "src", "learn-visuals.js");
    delete require.cache[require.resolve(visFile)];
    require(visFile);
    /* The drawing builders are plain top level functions in a browser script,
     * so they are evaluated in this context to become reachable here. */
    const vm = require("vm");
    vm.runInThisContext(fs.readFileSync(path.join(root, "src", "learn-live.js"), "utf8"), { filename: "learn-live.js" });
  } catch (e) {
    global.window = priorWindow;
    global.document = priorDocument;
    rows.push({ group: "drawings", id: "builders-load", expected: "the drawing builders load with a stubbed DOM", actual: String((e && e.message) || e), pass: false });
    return rows;
  }

  const breakdown = {
    valid: true, wordCount: 12, entropyBits: 128, checksumBits: 4,
    words: [{ word: "abandon", binary: "00000000000" }, { word: "zoo", binary: "11111111111" }]
  };
  const mk = { masterPrivateKeyHex: "a".repeat(64), chainCodeHex: "b".repeat(64) };
  const cmp = { normal: { path: "m/44'/60'/0'/0/0" }, hardened: { path: "m/44'/60'/0'/0'" } };
  const pipe = {
    evm: { privateKeyHex: "11".repeat(32), keccakHashHex: "22".repeat(32), address: "0x" + "33".repeat(20) },
    btc: { privateKeyHex: "44".repeat(32), hash160Hex: "55".repeat(20), address: "bc1q" + "66".repeat(10) }
  };
  const builders = [
    ["wordsToBits", () => global.learnDiagramWordsToBits(host, breakdown)],
    ["randomnessChart", () => global.learnDiagramRandomnessChart(host, breakdown)],
    ["seedSplit", () => global.learnDiagramSeedSplit(host, mk)],
    ["pathLadder", () => global.learnDiagramPathLadder(host, "m/44'/60'/0'/0/0")],
    ["hardenedBranch", () => global.learnDiagramHardenedBranch(host, cmp, "m/44'/60'/0'/0/0")],
    ["addressPipeline", () => global.learnDiagramAddressPipeline(host, pipe)],
    ["formats", () => global.learnDiagramFormats(host)]
  ];

  function extents(el, acc) {
    const a = el.attrs || {};
    if (a.x !== undefined && a.width !== undefined) acc.x = Math.max(acc.x, Number(a.x) + Number(a.width));
    if (a.y !== undefined && a.height !== undefined) acc.y = Math.max(acc.y, Number(a.y) + Number(a.height));
    (el.children || []).forEach((c) => extents(c, acc));
    return acc;
  }

  let measured = 0;
  const naturalMissing = [];
  builders.forEach(([name, build]) => {
    host.children.length = 0;
    host.textContent = "";
    let threw = null;
    try { build(); } catch (e) { threw = String((e && e.message) || e); }
    if (threw) {
      rows.push({ group: "drawings", id: name, expected: "a drawing inside its own canvas", actual: "builder threw: " + threw, pass: false });
      return;
    }
    const svg = host.children.filter((c) => c.tagName === "svg")[0];
    if (!svg) {
      rows.push({ group: "drawings", id: name, expected: "a drawing inside its own canvas", actual: "produced no drawing (could not measure)", pass: false });
      return;
    }
    const vb = String(svg.attrs.viewBox || "").split(/\s+/).map(Number);
    if (vb.length !== 4 || vb.some((n) => !isFinite(n))) {
      rows.push({ group: "drawings", id: name, expected: "a canvas with a readable viewBox", actual: "viewBox: " + JSON.stringify(svg.attrs.viewBox || null), pass: false });
      return;
    }
    const ext = extents(svg, { x: 0, y: 0 });
    measured++;
    /* The phone layout scrolls the host at --viz-natural, so that variable has
     * to be the canvas width. If a drawing is redrawn wider and the variable is
     * forgotten, a phone would scroll it to the wrong size. */
    if (String(svg.attrs.style || "").indexOf("--viz-natural:" + vb[2] + "px") === -1) {
      naturalMissing.push(name + " (canvas " + vb[2] + ", style " + JSON.stringify(svg.attrs.style || "").slice(0, 60) + ")");
    }
    const fitsX = ext.x <= vb[2] + 0.5;
    const fitsY = ext.y <= vb[3] + 0.5;
    const far = Math.max(ext.x - vb[2], ext.y - vb[3]);
    rows.push({
      group: "drawings", id: name,
      expected: "content inside a " + vb[2] + " by " + vb[3] + " canvas",
      actual: "content ends at " + Math.round(ext.x) + " by " + Math.round(ext.y) +
        (fitsX && fitsY ? " (inside)" : " (OVERFLOWS by " + Math.round(far) + ", so it is clipped)"),
      pass: fitsX && fitsY
    });
  });

  rows.push({
    group: "drawings", id: "declares-natural-width",
    expected: "every drawing carries --viz-natural equal to its canvas width",
    actual: naturalMissing.length ? naturalMissing.join("; ") : "all match",
    pass: naturalMissing.length === 0
  });

  rows.push({
    group: "drawings", id: "all-measured",
    expected: builders.length + " drawings measured",
    actual: measured + " measured, " + (builders.length - measured) + " not measured",
    pass: measured === builders.length
  });

  global.window = priorWindow;
  global.document = priorDocument;
  return rows;
}

/* Page hygiene: secret inputs suppress autocomplete/spellcheck, and current
 * public docs/code no longer mention the removed InsightFlare integration. */
function checkPageHygiene() {
  const rows = [];
  const html = read("index.html");
  const attrs = ['autocomplete="off"', 'autocapitalize="off"', 'autocorrect="off"', 'spellcheck="false"'];
  const fields = ["mnemonic", "bip39Pass", "devExtKeyInput", "brainPass", "brainBip39Pass"];
  fields.forEach((id) => {
    const re = new RegExp('<(?:textarea|input)\\b[^>]*\\bid="' + id + '"[^>]*>', "i");
    const m = html.match(re);
    const tag = m ? m[0] : "";
    const missing = attrs.filter((a) => tag.indexOf(a) === -1);
    rows.push({
      group: "hygiene", id: "secret-input-" + id,
      expected: "all privacy attributes on #" + id,
      actual: tag ? (missing.length ? "missing " + missing.join(", ") : "all present") : "field not found",
      pass: !!tag && missing.length === 0
    });
  });
  const current = ["index.html", "README.md", "PRIVACY.md", "SECURITY.md", "RELEASE.md",
    "audit/AUDIT.md", "wiki/Home.md", "wiki/Security.md", "tools/package-site.js"];
  const hits = [];
  current.forEach((f) => {
    const text = read(f);
    if (/InsightFlare|stats\.withkeshav\.com/i.test(text)) hits.push(f);
  });
  rows.push({
    group: "hygiene", id: "removed-tracker-not-in-current-docs",
    expected: "no InsightFlare or stats.withkeshav.com in current public docs/code",
    actual: hits.length ? hits.join(", ") : "clean",
    pass: hits.length === 0
  });
  const mainSrc = read("src/main.js");
  const noHttps = !/needs\s+https/i.test(html) && !/needs\s+https/i.test(mainSrc);
  rows.push({
    group: "hygiene", id: "no-false-https-requirement",
    expected: "no Needs HTTPS claim in index.html or src/main.js",
    actual: noHttps ? "clean" : "stale Needs HTTPS text remains",
    pass: noHttps
  });
  const extraToolsSrc = read("src/address-decoder.js") + "\n" + read("src/restore-lab.js");
  const extraToolsNoNetworkOrStorage = !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/.test(extraToolsSrc) &&
    !/\b(localStorage|sessionStorage|indexedDB)\b/.test(extraToolsSrc);
  rows.push({
    group: "hygiene", id: "decoder-and-restore-make-no-network-or-storage-calls",
    expected: "no network or storage calls in the new tools",
    actual: extraToolsNoNetworkOrStorage ? "clean" : "network or storage call found",
    pass: extraToolsNoNetworkOrStorage
  });
  const noSubtle = mainSrc.indexOf("crypto.subtle") === -1;
  rows.push({
    group: "hygiene", id: "brain-wallet-no-subtle-gate",
    expected: "Brain Wallet does not gate on crypto.subtle",
    actual: noSubtle ? "clean" : "crypto.subtle gate remains",
    pass: noSubtle
  });
  const oldRngCopy = /instead of the browser's RNG|becomes your seed|does not depend on this machine|becomes the entropy/i.test(html);
  rows.push({
    group: "hygiene", id: "entropy-copy-matches-mixed-default",
    expected: "no copy claiming typed input replaces browser mixing",
    actual: oldRngCopy ? "old copy remains" : "clean",
    pass: !oldRngCopy
  });
  const emptyPrompts = (html.match(/<details[^>]*>\s*<summary>[^<]*Predict first:[^<]*<\/summary>\s*<\/details>/g) || []).length;
  rows.push({
    group: "hygiene", id: "predict-first-not-empty-disclosure",
    expected: "0 empty Predict first details",
    actual: emptyPrompts + " empty",
    pass: emptyPrompts === 0
  });
  return rows;
}

/* Every offered BIP39 language must validate, canonicalize and derive through
 * the same path as English. Fixed entropy bytes 00..0f give one reproducible
 * phrase and address per wordlist; the addresses are regression locks on the
 * wordlist plumbing (English output is unchanged). */
function checkMnemonicLanguages(ctx) {
  const expected = {
    en: { evm: "0x83f1caAdaBeEC2945b73087F803d404F054Cc2B7", sol: "Gr8Zs6CuR8trZ5eD8innhZKBU4p5DToXicfu2tPRsJXZ" },
    cz: { evm: "0xBF33b8ba7aaf2401E19ebD1A138B7ece246F2488", sol: "Gm3pytzNAsak6Z1Vyf1UBxXDZgXDJNXTjbP2SGvU1Mna" },
    es: { evm: "0xcEaF9C931B0cbc08262b4472BF06285784217E27", sol: "DfjpdZK6yAxmMc36HFpA8YCwCiAdiVxnQ3JF11XDY5jh" },
    fr: { evm: "0x077fCfDEc6cF0c901ae2F3e3a4FEd49f2c3156bE", sol: "J9BDeTDQvNYZpYLLz7GJr6U42UFnfD5EJuDLEYpqnE8b" },
    it: { evm: "0x770eBAeF2af472AC2e9f2CBaC525c18280d6e672", sol: "HXSPY3tsz5C6fQm8GUj3dj3NpU7jjnrEm2Us1YJiKqnQ" },
    ja: { evm: "0x7adD6A89093a2982285ec2ddD2A37aBbBF2c08c3", sol: "4iTwQytMy5T3NfJ857Z1PUJwi5rE6h2xa9sXDXYVGcoL" },
    ko: { evm: "0x4f592D71EFC0dfc9785eFEaF133117b495fe31D6", sol: "6AT4C8MuRFqF9cMebb6zMrbmFwbFG579TrHpEe3TV7Gg" },
    zh: { evm: "0x2AF9Af992fddd83057178C8ab82C10EbB3014DE5", sol: "31runKNc43bjvy5QFaLVfGgEPvAacQuNqkh9jW5YKNej" },
    zh_tw: { evm: "0x0392C6886a8Cd099A8b5cDaB16cba7beB933750F", sol: "BjmyLZsci9CKs3PK2oW2zPrPDsr6f3VyNSyrZhN1wg4c" }
  };
  const data = vm.runInContext(`(function () {
    var expected = ${JSON.stringify(expected)};
    var langs = Object.keys(expected);
    var ent = new Uint8Array(16);
    for (var i = 0; i < 16; i++) ent[i] = i;
    var entHex = ethers.utils.hexlify(ent);
    var rows = [];
    langs.forEach(function (lang) {
      var wl = ethers.wordlists[lang];
      var phrase = ethers.utils.entropyToMnemonic(ent, wl);
      var info = findValidMnemonicWordlist(phrase, "en");
      var context = getDerivationContext(phrase, "", wl);
      var evm = new ethers.Wallet(context.root.derivePath("m/44'/60'/0'/0/0").privateKey).address;
      var sol = base58Encode(deriveEd25519Key(phrase, "m/44'/501'/0'/0'", "", context).publicKey);
      var nfc = getDerivationContext(phrase.normalize("NFC"), "", wl);
      var spaced = getDerivationContext(phrase.replace(/ /g, "  "), "", wl);
      var direct = ethers.utils.HDNode.fromMnemonic(phrase, "", wl);
      var breakdown = learnEntropyBreakdown(phrase, lang);
      var firstWordNfc = phrase.split(/\\s+/)[0].normalize("NFC");
      rows.push({
        lang: lang,
        valid: ethers.utils.isValidMnemonic(phrase, wl),
        detected: info ? info.lang : null,
        roundTrip: ethers.utils.mnemonicToEntropy(phrase, wl) === entHex,
        evmOk: evm === expected[lang].evm,
        solOk: sol === expected[lang].sol,
        nfcSame: nfc.seedHex === context.seedHex,
        spacedSame: spaced.seedHex === context.seedHex,
        rootParity: direct.privateKey === context.root.privateKey,
        breakdownOk: breakdown.valid && !breakdown.usedFallback && breakdown.lang === lang,
        wordIndexOk: wordIndexInWordlist(firstWordNfc, wl) >= 0
      });
    });
    var esPhrase = ethers.utils.entropyToMnemonic(ent, ethers.wordlists.es);
    var esWords = esPhrase.split(" ");
    var partial = findMatchingWordlistForWords(esWords.slice(0, 11).join(" "), "en");
    var fallback = learnEntropyBreakdown("", "es");
    rows.push({
      lang: "helpers",
      partialDetected: partial ? partial.lang : null,
      fallbackLang: fallback.lang,
      fallbackUsed: fallback.usedFallback,
      fallbackValid: fallback.valid
    });
    return rows;
  })()`, ctx);
  const rows = [];
  for (const r of data) {
    if (r.lang === "helpers") {
      rows.push({ group: "languages", id: "partial-wordlist-detection", expected: "es", actual: String(r.partialDetected), pass: r.partialDetected === "es" });
      rows.push({ group: "languages", id: "fallback-uses-english-test-phrase", expected: "valid English fallback even when selector is Spanish", actual: "lang=" + r.fallbackLang + " usedFallback=" + r.fallbackUsed + " valid=" + r.fallbackValid, pass: r.fallbackLang === "en" && r.fallbackUsed === true && r.fallbackValid === true });
      continue;
    }
    const l = r.lang;
    rows.push({ group: "languages", id: l + "-phrase-valid", expected: "valid in " + l + " wordlist", actual: String(r.valid), pass: r.valid });
    rows.push({ group: "languages", id: l + "-detected-language", expected: l, actual: String(r.detected), pass: r.detected === l });
    rows.push({ group: "languages", id: l + "-entropy-round-trip", expected: "0x000102030405060708090a0b0c0d0e0f", actual: String(r.roundTrip), pass: r.roundTrip });
    rows.push({ group: "languages", id: l + "-evm-address", expected: expected[l].evm, actual: String(r.evmOk), pass: r.evmOk });
    rows.push({ group: "languages", id: l + "-solana-address", expected: expected[l].sol, actual: String(r.solOk), pass: r.solOk });
    rows.push({ group: "languages", id: l + "-nfc-and-spacing-canonicalize", expected: "same seed", actual: "nfc=" + r.nfcSame + " spaced=" + r.spacedSame, pass: r.nfcSame && r.spacedSame });
    rows.push({ group: "languages", id: l + "-root-parity", expected: "direct HDNode.fromMnemonic root matches", actual: String(r.rootParity), pass: r.rootParity });
    rows.push({ group: "languages", id: l + "-learn-breakdown", expected: "valid non-fallback breakdown in same language", actual: String(r.breakdownOk), pass: r.breakdownOk });
    rows.push({ group: "languages", id: l + "-word-index-nfc", expected: "index found for NFC word", actual: String(r.wordIndexOk), pass: r.wordIndexOk });
  }
  return rows;
}

/* Local address decoder: known vector formats, invalid checksums and the
 * private-key warning. Pure string parsing; no network. */
function checkAddressDecoder(ctx) {
  const inputs = [
    "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu",
    "BC1QCR8TE4KR609GCAWUTMRZA0J4XV80JY8Z306FYU",
    "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr",
    "1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA",
    "37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf",
    "LUWPbpM43E2p7ZSh8cyTBEkvpHmr3cB8Ez",
    "DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC",
    "TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH",
    "cosmos19rl4cm2hmr8afy4kldpxz3fka4jguq0auqdal4",
    "0x9858EfFD232B4033E47d90003D41EC34EcaEda94",
    "0x9858efFD232B4033E47d90003D41EC34EcaEda94",
    "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk",
    "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv",
    "1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabB",
    "0x9858EfFD232B4033E47d90003D41EC34EcaEda95",
    "Bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu",
    "hello",
    ""
  ];
  const data = vm.runInContext(`(function (inputs) {
    var wif = utxoWIF("0x" + "11".repeat(32), 0x80);
    var all = inputs.concat([wif]);
    return all.map(function (input) {
      var r = inspectAddress(input);
      var map = {};
      (r.rows || []).forEach(function (row) { map[row.label] = row.value; });
      return { input: input, ok: r.ok, title: r.title, summary: r.summary, rows: map, notes: r.notes || [] };
    });
  })(${JSON.stringify(inputs)})`, ctx);
  const byInput = {};
  data.forEach((r) => { byInput[r.input] = r; });
  const rows = [];
  function expectCase(id, input, ok, titlePart, rowChecks) {
    const r = byInput[input];
    let pass = !!r && r.ok === ok && String(r.title || "").indexOf(titlePart) !== -1;
    const actual = r ? (r.ok + " | " + r.title + " | " + JSON.stringify(r.rows)) : "missing";
    if (pass && rowChecks) {
      for (const k in rowChecks) {
        if (String(r.rows[k] || "").indexOf(rowChecks[k]) === -1) { pass = false; break; }
      }
    }
    rows.push({ group: "address-decoder", id, expected: ok + " | " + titlePart, actual, pass });
  }
  expectCase("bech32-native-segwit", inputs[0], true, "P2WPKH", { Network: "Bitcoin mainnet", Checksum: "valid (bech32)" });
  expectCase("bech32-uppercase-accepted", inputs[1], true, "P2WPKH");
  expectCase("bech32m-taproot", inputs[2], true, "P2TR", { Format: "bech32m" });
  expectCase("bitcoin-legacy", inputs[3], true, "Bitcoin Legacy address");
  expectCase("bitcoin-p2sh", inputs[4], true, "Bitcoin P2SH address");
  expectCase("litecoin-legacy", inputs[5], true, "Litecoin Legacy address");
  expectCase("dogecoin-legacy", inputs[6], true, "Dogecoin Legacy address");
  expectCase("tron-account", inputs[7], true, "Tron account address");
  expectCase("cosmos-account", inputs[8], true, "Cosmos account address", { "Prefix / HRP": "cosmos" });
  expectCase("evm-checksum-valid", inputs[9], true, "EVM hex address", { Checksum: "valid (EIP-55" });
  expectCase("evm-checksum-invalid", inputs[10], false, "checksum problem");
  expectCase("solana-no-checksum", inputs[11], true, "Solana address", { Checksum: "none" });
  expectCase("bech32-bad-checksum", inputs[12], false, "Bech32 checksum does not match");
  expectCase("base58-bad-checksum", inputs[13], false, "Base58 checksum does not match");
  expectCase("evm-bad-checksum", inputs[14], false, "checksum problem");
  expectCase("bech32-mixed-case", inputs[15], false, "Bech32 address problem");
  expectCase("unrecognised", inputs[16], false, "Not a recognised public address");
  expectCase("empty", inputs[17], false, "Enter a public address");
  const wifRow = data[data.length - 1];
  rows.push({
    group: "address-decoder", id: "wif-private-key-warning",
    expected: "refuse and warn",
    actual: wifRow.ok + " | " + wifRow.title,
    pass: wifRow.ok === false && /WIF private key/.test(wifRow.title)
  });
  return rows;
}

/* Restore practice: fixed public phrase, one setting changed at a time. */
function checkRestoreLab(ctx) {
  return Promise.resolve(vm.runInContext(`(async function () {
    var out = {};
    var keys = Object.keys(RESTORE_SCENARIOS);
    for (var i = 0; i < keys.length; i++) {
      out[keys[i]] = await deriveRestoreScenario(keys[i]);
    }
    return out;
  })()`, ctx)).then((d) => {
    const expected = {
      none: { address: "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", fingerprint: "0x73c5da0a", path: "m/84'/0'/0'/0/0" },
      passphrase: { address: "bc1qv5rmq0kt9yz3pm36wvzct7p3x6mtgehjul0feu", fingerprint: "0xb4e3f5ed", path: "m/84'/0'/0'/0/0" },
      purpose44: { address: "1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA", fingerprint: "0x73c5da0a", path: "m/44'/0'/0'/0/0" },
      purpose86: { address: "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr", fingerprint: "0x73c5da0a", path: "m/86'/0'/0'/0/0" },
      account1: { address: "bc1qku0qh0mc00y8tk0n65x2tqw4trlspak0fnjmfz", fingerprint: "0x73c5da0a", path: "m/84'/0'/1'/0/0" },
      index1: { address: "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g", fingerprint: "0x73c5da0a", path: "m/84'/0'/0'/0/1" },
      coinEth: { address: "0x9858EfFD232B4033E47d90003D41EC34EcaEda94", fingerprint: "0x73c5da0a", path: "m/44'/60'/0'/0/0" }
    };
    const rows = [];
    Object.keys(expected).forEach((k) => {
      const r = d[k] || {};
      const e = expected[k];
      rows.push({
        group: "restore-lab", id: "scenario-" + k,
        expected: e.address + " at " + e.path + " fingerprint " + e.fingerprint,
        actual: r.address + " at " + r.path + " fingerprint " + r.fingerprint + " ok=" + r.ok,
        pass: !!r.ok && r.address === e.address && r.path === e.path && r.fingerprint === e.fingerprint
      });
    });
    rows.push({
      group: "restore-lab", id: "bad-word-fails-checksum",
      expected: "invalid phrase, no address",
      actual: JSON.stringify({ ok: d.badword.ok, invalid: d.badword.invalid, valid: d.badword.valid, address: d.badword.address }),
      pass: d.badword.ok === false && d.badword.invalid === true && d.badword.valid === false && d.badword.address == null
    });
    return rows;
  });
}

/* Path recovery: every unique path is scanned, aliases group into one row,
 * EVM and bech32 compare case-insensitively, Base58 stays exact. */
function checkPathRecovery(ctx) {
  return Promise.resolve(vm.runInContext(`(async function () {
    var rows = [];
    var mn = KEYSENSE_VECTORS.mnemonics.abandon12;
    var wl = getWordlist("en");
    var ctxBase = getDerivationContext(mn, "", wl);
    for (var i = 0; i < WALLET_PATHS.length; i++) {
      var e = WALLET_PATHS[i];
      var node = ctxBase.root.derivePath(e.path);
      var derived = await formatAddress(mn, e.path, e.purpose, e.coinType, node.privateKey, "", ctxBase);
      var scan = await scanPathsForAddress(mn, "", derived.address, ctxBase, wl);
      rows.push({
        id: "path-" + e.path,
        pass: scan.matches.length === 1 && scan.matches[0].path === e.path,
        actual: "matches=" + scan.matches.length + " paths=" + scan.matches.map(function (m) { return m.path; }).join(",") + " target=" + derived.address
      });
    }
    var byId = {};
    KEYSENSE_VECTORS.addresses.forEach(function (a) { byId[a.id] = a; });
    var eth = byId["eth-0"].expected;
    var ethScan = await scanPathsForAddress(mn, "", eth, ctxBase, wl);
    var ethLower = await scanPathsForAddress(mn, "", eth.toLowerCase(), ctxBase, wl);
    rows.push({ id: "aliases-grouped-one-row", pass: ethScan.matches.length === 1 && ethScan.matches[0].names.length === 4, actual: JSON.stringify(ethScan.matches) });
    rows.push({ id: "evm-case-insensitive-lower", pass: ethLower.matches.length === 1, actual: "matches=" + ethLower.matches.length });
    var native = byId["btc-native-0"].expected;
    var nativeUp = await scanPathsForAddress(mn, "", native.toUpperCase(), ctxBase, wl);
    rows.push({ id: "bech32-case-insensitive-upper", pass: nativeUp.matches.length === 1 && nativeUp.matches[0].path === "m/84'/0'/0'/0/0", actual: "matches=" + nativeUp.matches.length });
    var taproot = byId["btc-taproot-0"].expected;
    var tapUp = await scanPathsForAddress(mn, "", taproot.toUpperCase(), ctxBase, wl);
    rows.push({ id: "taproot-bech32-case-insensitive-upper", pass: tapUp.matches.length === 1, actual: "matches=" + tapUp.matches.length });
    var cosmos = byId["cosmos-0"].expected;
    var cosmosUp = await scanPathsForAddress(mn, "", cosmos.toUpperCase(), ctxBase, wl);
    rows.push({ id: "cosmos-upper-matches-new-scope", pass: cosmosUp.matches.length === 1 && cosmosUp.matches[0].path === "m/44'/118'/0'/0/0", actual: "matches=" + cosmosUp.matches.length });
    function corruptCase(addr) {
      var s = String(addr);
      for (var j = 0; j < s.length; j++) {
        var c = s.charAt(j);
        if (/[A-Za-z]/.test(c)) {
          var flipped = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
          return s.slice(0, j) + flipped + s.slice(j + 1);
        }
      }
      return s;
    }
    var base58 = { tron: "tron-0", solana: "solana-0", "btc-legacy": "btc-legacy-0", ltc: "ltc-legacy-0", doge: "doge-legacy-0" };
    for (var k in base58) {
      var target = byId[base58[k]].expected;
      var bad = corruptCase(target);
      var scanBad = await scanPathsForAddress(mn, "", bad, ctxBase, wl);
      rows.push({ id: "base58-exact-" + k, pass: scanBad.matches.length === 0, actual: "bad=" + bad + " matches=" + scanBad.matches.length });
    }
    var ent = new Uint8Array(16);
    for (var j = 0; j < 16; j++) ent[j] = j;
    var esPhrase = ethers.utils.entropyToMnemonic(ent, ethers.wordlists.es);
    var esCtx = getDerivationContext(esPhrase, "", ethers.wordlists.es);
    var esNode = esCtx.root.derivePath("m/44'/60'/0'/0/0");
    var esAddr = (await formatAddress(esPhrase, "m/44'/60'/0'/0/0", 44, 60, esNode.privateKey, "", esCtx)).address;
    var esScan = await scanPathsForAddress(esPhrase, "", esAddr, null, null);
    rows.push({ id: "non-english-recovery-detects-wordlist", pass: esScan.matches.length === 1 && esScan.matches[0].path === "m/44'/60'/0'/0/0", actual: "matches=" + esScan.matches.length });
    return rows;
  })()`, ctx)).then((data) => data.map((r) => ({ group: "path-recovery", id: r.id, expected: "rule satisfied", actual: r.actual, pass: !!r.pass })));
}

/* Tree inspector: purpose/coin metadata, Taproot, chain-appropriate addresses,
 * full xprv/xpub with copy controls, and wordlist threading. */
function checkTreeInspector(ctx) {
  return Promise.resolve(vm.runInContext(`(async function () {
    var rows = [];
    var mn = KEYSENSE_VECTORS.mnemonics.abandon12;
    var wl = getWordlist("en");
    var ctxBase = getDerivationContext(mn, "", wl);
    var model = buildTreeModel(mn, "");
    function findNode(node, path) {
      if (node.path === path) return node;
      var kids = node.children || [];
      for (var i = 0; i < kids.length; i++) {
        var hit = findNode(kids[i], path);
        if (hit) return hit;
      }
      return null;
    }
    var p86 = findNode(model, "m/86'");
    var tapLeaf = findNode(model, "m/86'/0'/0'/0/0");
    rows.push({ id: "taproot-purpose-present", pass: !!p86 && !!tapLeaf && tapLeaf.purpose === 86 && tapLeaf.coinType === 0, actual: p86 ? p86.label : "missing" });
    var byId = {};
    KEYSENSE_VECTORS.addresses.forEach(function (a) { byId[a.id] = a; });
    var checks = [
      ["m/44'/60'/0'/0/0", "eth-0", "EVM address"],
      ["m/44'/0'/0'/0/0", "btc-legacy-0", "Bitcoin"],
      ["m/84'/0'/0'/0/0", "btc-native-0", "Bitcoin"],
      ["m/86'/0'/0'/0/0", "btc-taproot-0", "Bitcoin"],
      ["m/44'/118'/0'/0/0", "cosmos-0", "Cosmos"],
      ["m/44'/195'/0'/0/0", "tron-0", "Tron"],
      ["m/44'/501'/0'/0'", "solana-0", "Solana"]
    ];
    for (var i = 0; i < checks.length; i++) {
      var path = checks[i][0];
      var node = findNode(model, path);
      var info = await deriveNodeInfo(mn, path, "", ctxBase, node, wl);
      var expected = byId[checks[i][1]].expected;
      rows.push({
        id: "node-address-" + checks[i][1],
        pass: info.address === expected && String(info.addressLabel || "").indexOf(checks[i][2]) !== -1 && !info.error,
        actual: "label=" + info.addressLabel + " address=" + info.address + " error=" + info.error
      });
    }
    var leafInfo = await deriveNodeInfo(mn, "m/86'/0'/0'/0/0", "", ctxBase, tapLeaf, wl);
    var html = nodeInfoToHtml(leafInfo);
    rows.push({
      id: "full-xprv-xpub-with-copy",
      pass: !!leafInfo.extendedKey && !!leafInfo.neuteredKey && leafInfo.extendedKey.length > 40 && leafInfo.neuteredKey.length > 40 && html.indexOf(leafInfo.extendedKey) !== -1 && html.indexOf(leafInfo.neuteredKey) !== -1 && html.indexOf('data-tree-copy="tree-info-xprv"') !== -1 && html.indexOf('data-tree-copy="tree-info-xpub"') !== -1,
      actual: "xprvLen=" + (leafInfo.extendedKey || "").length + " xpubLen=" + (leafInfo.neuteredKey || "").length + " htmlHasCopy=" + (html.indexOf("data-tree-copy") !== -1)
    });
    var rootInfo = await deriveNodeInfo(mn, "m", "", ctxBase, model, wl);
    rows.push({ id: "root-does-not-claim-evm-address", pass: !rootInfo.address && !rootInfo.addressLabel && nodeInfoToHtml(rootInfo).indexOf("Choose a coin branch") !== -1, actual: "address=" + rootInfo.address + " label=" + rootInfo.addressLabel });
    var ent = new Uint8Array(16);
    for (var j = 0; j < 16; j++) ent[j] = j;
    var esPhrase = ethers.utils.entropyToMnemonic(ent, ethers.wordlists.es);
    var esCtx = getDerivationContext(esPhrase, "", ethers.wordlists.es);
    var esLeaf = findNode(model, "m/44'/60'/0'/0/0");
    var esInfo = await deriveNodeInfo(esPhrase, "m/44'/60'/0'/0/0", "", esCtx, esLeaf, ethers.wordlists.es);
    rows.push({ id: "tree-non-english-address", pass: esInfo.address === "0xcEaF9C931B0cbc08262b4472BF06285784217E27", actual: esInfo.address });
    return rows;
  })()`, ctx)).then((data) => data.map((r) => ({ group: "tree-inspector", id: r.id, expected: "rule satisfied", actual: r.actual, pass: !!r.pass })));
}

/* Derivation context: one canonical seed/root for every chain, one-slot cache,
 * explicit invalidation, 64-byte seed binding, and the pinned parity vectors
 * for uppercase and double-spaced mnemonics. */
function checkDerivationContext(ctx) {
  const data = vm.runInContext(`(function () {
    var base = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    var upper = base.toUpperCase();
    var doubled = base.replace(/ /g, "  ");
    var out = {};
    clearDerivationContext();
    var canon = getDerivationContext(base, "");
    var again = getDerivationContext(base, "");
    out.cacheHit = canon === again;
    clearDerivationContext();
    var fresh = getDerivationContext(base, "");
    out.cacheCleared = canon !== fresh;
    try {
      var up = getDerivationContext(upper, "");
      var dbl = getDerivationContext(doubled, "");
      out.canonicalizes = up.canonicalMnemonic === base && dbl.canonicalMnemonic === base;
      out.sameSeed = up.seedHex === canon.seedHex && dbl.seedHex === canon.seedHex;
      out.sameRoot = up.root.privateKey === canon.root.privateKey && dbl.root.privateKey === canon.root.privateKey;
      var solPath = "m/44'/501'/0'/0'";
      var solBase = base58Encode(deriveEd25519Key(base, solPath, "").publicKey);
      var solUp = base58Encode(deriveEd25519Key(upper, solPath, "").publicKey);
      var solDbl = base58Encode(deriveEd25519Key(doubled, solPath, "").publicKey);
      out.sameSolana = solUp === solBase && solDbl === solBase;
      out.solanaBase = solBase;
      var evmBase = new ethers.Wallet(canon.root.derivePath("m/44'/60'/0'/0/0").privateKey).address;
      var evmUp = new ethers.Wallet(up.root.derivePath("m/44'/60'/0'/0/0").privateKey).address;
      var evmDbl = new ethers.Wallet(dbl.root.derivePath("m/44'/60'/0'/0/0").privateKey).address;
      out.sameEvm = evmUp === evmBase && evmDbl === evmBase;
      out.evmBase = evmBase;
    } catch (e) { out.canonicalError = String(e && e.message || e); }
    function throws(fn) { try { fn(); return false; } catch (e) { return true; } }
    out.rejectsTrailing = throws(function () { getDerivationContext(base + " ", ""); });
    out.rejectsTab = throws(function () { getDerivationContext(base.replace(/ /g, "\t"), ""); });
    var trezor = getDerivationContext(base, "TREZOR");
    out.passphraseSeed = trezor.seedHex === "0xc55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04";
    var direct = ethers.utils.HDNode.fromMnemonic(base, "TREZOR");
    out.passphraseRoot = trezor.root.privateKey === direct.privateKey && trezor.root.extendedKey === direct.extendedKey;
    out.rejectsShortSeed = throws(function () {
      deriveEd25519Key(base, "m/44'/501'/0'/0'", "", { canonicalMnemonic: base, passphrase: "", wordlist: null, seed: new Uint8Array(32), seedHex: "0x" + "00".repeat(32), root: canon.root });
    });
    out.rejectsWrongContext = throws(function () {
      deriveEd25519Key(base, "m/44'/501'/0'/0'", "", trezor);
    });
    return out;
  })()`, ctx);
  const rows = [
    ["derivation-cache-hit", true, data.cacheHit],
    ["derivation-cache-clear", true, data.cacheCleared],
    ["uppercase-and-double-space-canonicalize", true, !!data.canonicalizes],
    ["uppercase-double-space-same-seed", true, !!data.sameSeed],
    ["uppercase-double-space-same-root", true, !!data.sameRoot],
    ["uppercase-double-space-same-solana", true, !!data.sameSolana],
    ["uppercase-double-space-same-evm", true, !!data.sameEvm],
    ["invalid-spacing-rejected", true, data.rejectsTrailing && data.rejectsTab],
    ["bip39-passphrase-official-seed", true, !!data.passphraseSeed],
    ["bip39-passphrase-root-matches", true, !!data.passphraseRoot],
    ["short-ed25519-seed-rejected", true, !!data.rejectsShortSeed],
    ["mismatched-context-rejected", true, !!data.rejectsWrongContext]
  ];
  return rows.map(([id, expected, actual]) => ({
    group: "derivation", id,
    expected: String(expected),
    actual: data.canonicalError && id.indexOf("uppercase") !== -1 ? data.canonicalError : String(actual),
    pass: !!actual
  }));
}

function main() {
  const drift = checkDrift();
  const { ctx, loaded, mathRandomCalls } = loadContext();

  const skipped = APP_FILES.filter((f) => loaded.indexOf(f) === -1);
  if (skipped.length) {
    console.log("# not yet created, skipped: " + skipped.join(", "));
  }

  Promise.resolve(vm.runInContext("runAllVectors()", ctx)).then((results) => Promise.all([
    results,
    Promise.resolve(checkMnemonicLanguages(ctx)),
    Promise.resolve(checkAddressDecoder(ctx)),
    checkPathRecovery(ctx),
    checkTreeInspector(ctx),
    checkRestoreLab(ctx)
  ])).then(([results, languages, addressDecoder, pathRecovery, treeInspector, restoreLab]) => {
    results = results.concat(languages).concat(addressDecoder).concat(pathRecovery).concat(treeInspector).concat(restoreLab);
    let failed = 0, unfrozen = 0, pending = 0;
    let group = "";

    /* Math.random tripwire. The whole point of secure-random.js is that key
     * material never comes from Math.random, so any call made by a loaded
     * module during the run is a regression. Measured 0 on the full suite. */
    results.push({
      group: "rng", id: "no-math-random-calls", expected: 0,
      actual: mathRandomCalls(), pass: mathRandomCalls() === 0
    });
    results = results.concat(runRngFailClosed()).concat(checkVendorPins()).concat(checkVisuals()).concat(checkDrawingGeometry()).concat(checkAssetStamps()).concat(checkDerivationContext(ctx)).concat(checkPageHygiene());

    for (const r of results) {
      if (r.group !== group) { group = r.group; console.log("\n# " + group); }
      if (r.pass) {
        console.log("ok     " + r.id);
      } else {
        if (r.unfrozen) { unfrozen++; console.log("FREEZE " + r.id + "\n         record: " + r.actual); continue; }
        if (r.pending) { pending++; console.log("pend   " + r.id + "  (" + r.error + ")"); continue; }
        failed++;
        console.log("NOT OK " + r.id);
        console.log("         expected " + r.expected);
        console.log("         actual   " + r.actual);
        if (r.error) console.log("         error    " + r.error);
      }
    }

    console.log("\n# asset drift guard");
    if (drift.skipped) console.log("skip   " + drift.reason);
    else if (drift.ok) console.log("ok     self-test.html loads the same scripts and stylesheets as index.html");
    else {
      failed++;
      console.log("NOT OK self-test.html has drifted from index.html");
      if (drift.missing.length) console.log("         missing from self-test: " + drift.missing.join(", "));
      if (drift.extra.length) console.log("         extra in self-test:     " + drift.extra.join(", "));
      if (drift.orderMismatch) console.log("         script order differs from index.html");
      if (drift.nonDeferredScripts.length) console.log("         scripts missing defer: " + drift.nonDeferredScripts.join(" | "));
      if (drift.appFilesMismatch) console.log("         APP_FILES order differs from index.html: " + drift.expectedAppFiles.join(", "));
      if (drift.cssMissing.length) console.log("         stylesheets missing from self-test: " + drift.cssMissing.join(", "));
      if (drift.cssExtra.length) console.log("         stylesheets extra in self-test:     " + drift.cssExtra.join(", "));
    }

    const passed = results.filter((r) => r.pass).length;
    console.log("\n" + passed + " passed, " + failed + " failed" +
      (unfrozen ? ", " + unfrozen + " awaiting freeze" : "") +
      (pending ? ", " + pending + " pending implementation" : ""));
    process.exit(failed ? 1 : 0);
  }).catch((e) => {
    console.error("harness error: " + (e && e.stack ? e.stack : e));
    process.exit(1);
  });
}

main();
