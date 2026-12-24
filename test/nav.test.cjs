/* Pure logic tests for the shared site navigation definition.
 * No DOM, no browser and no network are needed. */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.join(__dirname, "..");

const ctx = {};
ctx.globalThis = ctx;
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "src/site-nav.js"), "utf8"), ctx, { filename: "src/site-nav.js" });
const nav = ctx.KeySenseNav;
const plain = value => JSON.parse(JSON.stringify(value));
assert.ok(nav, "site-nav exposes KeySenseNav");

assert.strictEqual(nav.DEFAULT_VIEW, "start", "default view is Start here");
assert.deepStrictEqual(plain(nav.groups()).map(g => g.label), ["Start here", "Learn", "Try", "Labs", "Practise"], "group labels and order");
assert.deepStrictEqual(plain(nav.subgroups()), { addresses: "Addresses", sign: "Sign and send" }, "lab subgroup labels are menu groupings only");
const items = plain(nav.items());
assert.deepStrictEqual(
  items.map(item => item.label),
  ["Guided path", "About and verification", "Wallet course", "Chain reference", "Seed to address", "How it works", "Wallet looks empty?", "Address and Signing Lab", "Vanity Lab", "Brain Wallet Lab", "Offline signer", "Transaction Lab", "Simulators", "Recovery", "Scam drills"],
  "menu labels and order"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "start").map(item => item.label),
  ["Guided path", "About and verification"],
  "Start here group"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "learn").map(item => item.label),
  ["Wallet course", "Chain reference"],
  "Learn group"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "try").map(item => item.label),
  ["Seed to address", "How it works", "Wallet looks empty?"],
  "Try group"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "labs").map(item => item.label),
  ["Address and Signing Lab", "Vanity Lab", "Brain Wallet Lab", "Offline signer", "Transaction Lab", "Simulators"],
  "Labs group keeps address and sign groupings as labels"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "practise").map(item => item.label),
  ["Recovery", "Scam drills"],
  "Practise group"
);
assert.strictEqual(nav.groupOf("vanity"), "labs", "Vanity Lab is a lab");
assert.strictEqual(nav.groupOf("brain"), "labs", "Brain Wallet Lab is a lab");
assert.strictEqual(nav.groupOf("start"), "start", "Guided path is Start here");
assert.strictEqual(nav.groupLabel("labs"), "Labs", "group label lookup");
assert.strictEqual(nav.item("wallet").subgroup, "addresses", "Address and Signing Lab is under Addresses");
assert.strictEqual(nav.item("signer").subgroup, "sign", "Offline signer is under Sign and send");
assert.strictEqual(nav.item("transactions").page, "labs/transactions.html", "Transaction Lab stays a separate network page");

const viewHashes = {
  start: "start",
  about: "about",
  derive: "home",
  learn: "key-paths",
  empty: "wallet-empty",
  experiments: "advanced-practice",
  course: "wallet-course",
  guide: "blockchain-guide",
  vanity: "vanity",
  brain: "brain",
  scams: "scam-drills"
};
Object.keys(viewHashes).forEach(function (id) {
  assert.strictEqual(nav.hashForTab(id), "#" + viewHashes[id], id + " hash");
  assert.strictEqual(nav.tabForHash("#" + viewHashes[id]), id, id + " hash resolves");
  assert.strictEqual(nav.item(id).href, "./index.html#" + viewHashes[id], id + " href");
});
const pageIds = { wallet: "./labs/wallet-lab.html", signer: "./labs/wallet-lab.html#offlineSigner", transactions: "./labs/transactions.html", simulators: "./labs/simulators.html" };
Object.keys(pageIds).forEach(function (id) {
  assert.strictEqual(nav.hashForTab(id), "", id + " is a separate page or anchored tab");
  assert.strictEqual(nav.item(id).href, pageIds[id], id + " page href");
});
assert.strictEqual(nav.hrefFor("wallet", "index"), "./labs/wallet-lab.html", "index page link into labs folder");
assert.strictEqual(nav.hrefFor("signer", "index"), "./labs/wallet-lab.html#offlineSigner", "index link to offline signer stays on offline page");
assert.strictEqual(nav.hrefFor("wallet", "wallet"), "./wallet-lab.html", "lab sibling link");
assert.strictEqual(nav.hrefFor("transactions", "wallet"), "./transactions.html", "lab sibling Transaction link");
assert.strictEqual(nav.hrefFor("derive", "index"), "./index.html#home", "index hash link from index");
assert.strictEqual(nav.hrefFor("derive", "wallet"), "../index.html#home", "index hash link from lab page");
assert.strictEqual(nav.tabForHash(""), "start", "empty hash opens Start here");
assert.strictEqual(nav.tabForHash("#"), "start", "bare hash opens Start here");
assert.strictEqual(nav.tabForHash("#start-here"), "start", "Start here alias resolves");
assert.strictEqual(nav.tabForHash("#recovery"), "experiments", "Recovery alias resolves to the existing practice view");
assert.strictEqual(nav.tabForHash("#mainContent"), "", "unknown anchor leaves view alone");
assert.strictEqual(nav.tabForHash("#vanity"), "vanity", "deep link opens Vanity Lab");
assert.strictEqual(nav.tabForHash("#brain"), "brain", "deep link opens Brain Wallet Lab");
assert.strictEqual(nav.item("missing"), null, "unknown item returns null");
assert.strictEqual(nav.groupOf("missing"), "", "unknown group returns empty");

const copy = nav.items();
copy[0].label = "Changed";
assert.strictEqual(nav.item("start").label, "Guided path", "callers receive copies, not shared state");

console.log("nav tests passed: 1");
