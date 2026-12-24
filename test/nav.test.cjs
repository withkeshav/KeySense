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

assert.strictEqual(nav.DEFAULT_VIEW, "derive", "default view is Seed to address");
assert.deepStrictEqual(plain(nav.groups()).map(g => g.label), ["Tools", "Learning", "Labs"], "group labels and order");
const items = plain(nav.items());
assert.deepStrictEqual(
  items.map(item => item.label),
  ["Seed to address", "Key paths", "Advanced practice", "Wallet course", "Blockchain guide", "Vanity Lab", "Brain Wallet Lab", "Wallet Lab", "Transaction Lab", "Simulators"],
  "menu labels and order"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "tools").map(item => item.label),
  ["Seed to address", "Key paths", "Advanced practice"],
  "Tools group"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "learning").map(item => item.label),
  ["Wallet course", "Blockchain guide"],
  "Learning group"
);
assert.deepStrictEqual(
  items.filter(item => item.group === "labs").map(item => item.label),
  ["Vanity Lab", "Brain Wallet Lab", "Wallet Lab", "Transaction Lab", "Simulators"],
  "Labs group includes Vanity Lab and Brain Wallet Lab"
);
assert.strictEqual(nav.groupOf("vanity"), "labs", "Vanity Lab is a lab");
assert.strictEqual(nav.groupOf("brain"), "labs", "Brain Wallet Lab is a lab");
assert.strictEqual(nav.groupLabel("labs"), "Labs", "group label lookup");

const viewHashes = {
  derive: "home",
  learn: "key-paths",
  experiments: "advanced-practice",
  course: "wallet-course",
  guide: "blockchain-guide",
  vanity: "vanity",
  brain: "brain"
};
Object.keys(viewHashes).forEach(function (id) {
  assert.strictEqual(nav.hashForTab(id), "#" + viewHashes[id], id + " hash");
  assert.strictEqual(nav.tabForHash("#" + viewHashes[id]), id, id + " hash resolves");
  assert.strictEqual(nav.item(id).href, "./index.html#" + viewHashes[id], id + " href");
});
const pageIds = { wallet: "./labs/wallet-lab.html", transactions: "./labs/transactions.html", simulators: "./labs/simulators.html" };
Object.keys(pageIds).forEach(function (id) {
  assert.strictEqual(nav.hashForTab(id), "", id + " is a separate page");
  assert.strictEqual(nav.item(id).href, pageIds[id], id + " page href");
});
assert.strictEqual(nav.hrefFor("wallet", "index"), "./labs/wallet-lab.html", "index page link into labs folder");
assert.strictEqual(nav.hrefFor("wallet", "wallet"), "./wallet-lab.html", "lab sibling link");
assert.strictEqual(nav.hrefFor("transactions", "wallet"), "./transactions.html", "lab sibling Transaction link");
assert.strictEqual(nav.hrefFor("derive", "index"), "./index.html#home", "index hash link from index");
assert.strictEqual(nav.hrefFor("derive", "wallet"), "../index.html#home", "index hash link from lab page");
assert.strictEqual(nav.tabForHash(""), "derive", "empty hash opens Seed to address");
assert.strictEqual(nav.tabForHash("#"), "derive", "bare hash opens Seed to address");
assert.strictEqual(nav.tabForHash("#mainContent"), "", "unknown anchor leaves view alone");
assert.strictEqual(nav.tabForHash("#vanity"), "vanity", "deep link opens Vanity Lab");
assert.strictEqual(nav.tabForHash("#brain"), "brain", "deep link opens Brain Wallet Lab");
assert.strictEqual(nav.item("missing"), null, "unknown item returns null");
assert.strictEqual(nav.groupOf("missing"), "", "unknown group returns empty");

const copy = nav.items();
copy[0].label = "Changed";
assert.strictEqual(nav.item("derive").label, "Seed to address", "callers receive copies, not shared state");

console.log("nav tests passed: 1");
