/* Pure logic tests for the atomic swap and mock DEX labs.
 * No DOM, no browser and no network are needed. */
"use strict";

const assert = require("assert");
const crypto = require("crypto");
const ethers = require("../src/vendor/ethers-5.8.0.umd.min.js");
const atomic = require("../src/atomic-swap-lab.js");
const dex = require("../src/dex-swap-lab.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("ok - " + name);
  } catch (error) {
    console.error("not ok - " + name);
    throw error;
  }
}

function approx(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, message + ": got " + actual + ", expected " + expected);
}

function sha256Hex(text) {
  return "0x" + crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

function merge(base, extra) {
  const out = {};
  Object.keys(base || {}).forEach(function (key) { out[key] = base[key]; });
  Object.keys(extra || {}).forEach(function (key) { out[key] = extra[key]; });
  return out;
}

function atomicStateFor(scenarioKey, override) {
  const scenario = atomic.ATOMIC_SCENARIOS[scenarioKey];
  assert.ok(scenario, "scenario exists: " + scenarioKey);
  const raw = merge(scenario.config, merge({ scenarioKey: scenarioKey }, override || {}));
  const config = atomic.atomicBuildConfig(raw, ethers);
  assert.deepStrictEqual(atomic.atomicSetupErrors(config), [], "atomic setup errors for " + scenarioKey);
  return atomic.atomicCreateState(config);
}

function runAtomicToEnd(scenarioKey, override) {
  let state = atomic.atomicStartSwap(atomicStateFor(scenarioKey, override));
  let guard = 0;
  while (state.status === "active" && guard < 12) {
    state = atomic.atomicNextStep(state);
    guard += 1;
  }
  assert.ok(guard < 12, "atomic scenario terminates: " + scenarioKey);
  return state;
}

function dexStateFor(scenarioKey, override) {
  const scenario = dex.DEX_SCENARIOS[scenarioKey];
  assert.ok(scenario, "dex scenario exists: " + scenarioKey);
  return dex.dexCreateState(merge(merge(scenario.config, { scenarioKey: scenarioKey }), override || {}));
}

test("atomic sha256 helper matches Node crypto", function () {
  const result = atomic.atomicHashText("keysense-demo-secret", ethers);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.hash, sha256Hex("keysense-demo-secret"));
  assert.strictEqual(result.error, null);
  const missing = atomic.atomicHashText("anything", null);
  assert.strictEqual(missing.ok, false);
  assert.strictEqual(missing.hash, null);
  assert.match(missing.error, /ethers is not loaded/);
});

test("atomic timelock validation covers safe, gap mismatch and short Chain B", function () {
  const safe = atomic.atomicValidateTimelocks(24, 12);
  assert.strictEqual(safe.safe, true);
  assert.strictEqual(safe.gap, 12);
  assert.strictEqual(safe.gapSafe, true);
  const mismatch = atomic.atomicValidateTimelocks(16, 18);
  assert.strictEqual(mismatch.safe, false);
  assert.strictEqual(mismatch.gapSafe, false);
  assert.match(mismatch.warnings.join(" "), /Unsafe timelock gap/);
  const shortB = atomic.atomicValidateTimelocks(24, 2);
  assert.strictEqual(shortB.gapSafe, true);
  assert.strictEqual(shortB.bLongEnough, false);
  assert.strictEqual(shortB.safe, false);
  assert.match(shortB.warnings.join(" "), /very short/);
  const invalid = atomic.atomicValidateTimelocks("nope", 12);
  assert.strictEqual(invalid.valid, false);
  assert.strictEqual(invalid.errors.length, 1);
});

test("atomic build config computes real hashlock and reports missing ethers or secret", function () {
  const config = atomic.atomicBuildConfig({ secret: "demo-secret", revealSecret: "demo-secret", timelockA: 24, timelockB: 12 }, ethers);
  assert.strictEqual(config.expectedHash, sha256Hex("demo-secret"));
  assert.strictEqual(config.revealHash, config.expectedHash);
  assert.deepStrictEqual(atomic.atomicSetupErrors(config), []);
  const noEthers = atomic.atomicBuildConfig({ secret: "demo-secret", timelockA: 24, timelockB: 12 }, {});
  assert.strictEqual(noEthers.ethersAvailable, false);
  assert.strictEqual(noEthers.expectedHash, null);
  assert.ok(atomic.atomicSetupErrors(noEthers).some(function (line) { return /ethers is not loaded/.test(line); }));
  const empty = atomic.atomicBuildConfig({ secret: "", revealSecret: "", timelockA: 24, timelockB: 12 }, ethers);
  assert.strictEqual(empty.expectedHash, null);
  assert.ok(atomic.atomicSetupErrors(empty).includes("Enter a demo secret."));
});

test("atomic happy path enforces both locks and completes with one secret", function () {
  const initial = atomicStateFor("happy");
  let state = atomic.atomicStartSwap(initial);
  assert.strictEqual(initial.status, "idle", "start must not mutate the old state");
  assert.strictEqual(state.status, "active");
  assert.strictEqual(state.chainA.locked, 1);
  assert.strictEqual(state.chainA.expiry, state.chainA.lockBlock + 24);
  assert.strictEqual(state.balances.alice["SIM-BTC"], 0);
  assert.strictEqual(state.steps.lockA.status, "done");

  const beforeStep = JSON.stringify(state);
  state = atomic.atomicNextStep(state);
  assert.strictEqual(JSON.stringify(atomic.atomicNextStep(state)), JSON.stringify(atomic.atomicNextStep(state)));
  assert.notStrictEqual(JSON.stringify(state), beforeStep, "next step returns a new state");
  assert.strictEqual(state.chainB.locked, 1);
  assert.strictEqual(state.chainB.lockHash, state.chainA.lockHash);
  assert.strictEqual(state.secretRevealed, false);
  assert.strictEqual(state.balances.bob["SIM-ALT"], 0);

  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.chainB.claimed, 1);
  assert.strictEqual(state.chainB.recipient, "Alice");
  assert.strictEqual(state.secretRevealed, true);
  assert.strictEqual(state.revealedSecret, "keysense-demo-secret");
  assert.strictEqual(state.balances.alice["SIM-ALT"], 1);

  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.status, "complete");
  assert.strictEqual(state.outcome.code, "complete");
  assert.strictEqual(state.outcome.tone, "success");
  assert.strictEqual(state.chainA.claimed, 1);
  assert.strictEqual(state.chainA.recipient, "Bob");
  assert.strictEqual(state.chainB.locked, 0);
  assert.strictEqual(state.chainA.locked, 0);
  assert.deepStrictEqual(state.balances.alice, { "SIM-BTC": 0, "SIM-ALT": 1 });
  assert.deepStrictEqual(state.balances.bob, { "SIM-BTC": 1, "SIM-ALT": 0 });
  assert.strictEqual(state.steps.claimA.status, "done");
  assert.strictEqual(atomic.atomicNextStep(state).status, "complete", "terminal state does not advance");
});

test("atomic wrong secret is rejected by the hashlock and both sides refund", function () {
  const state = runAtomicToEnd("wrongSecret");
  assert.strictEqual(state.status, "stopped");
  assert.strictEqual(state.outcome.code, "wrong_secret");
  assert.strictEqual(state.secretRevealed, false);
  assert.strictEqual(state.revealAttempt, "keysense-demo-wrong");
  assert.strictEqual(state.steps.claimB.status, "failed");
  assert.strictEqual(state.steps.claimA.status, "skipped");
  assert.strictEqual(state.chainB.refunded, 1);
  assert.strictEqual(state.chainA.refunded, 1);
  assert.strictEqual(state.chainB.claimed, 0);
  assert.strictEqual(state.chainA.claimed, 0);
  assert.deepStrictEqual(state.balances.alice, { "SIM-BTC": 1, "SIM-ALT": 0 });
  assert.deepStrictEqual(state.balances.bob, { "SIM-BTC": 0, "SIM-ALT": 1 });
});

test("atomic Alice stalls and both refunds follow their own timelocks", function () {
  let state = atomic.atomicStartSwap(atomicStateFor("aliceStalls"));
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.chainB.locked, 1);
  const bExpiry = state.chainB.expiry;
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.phase, "refunding");
  assert.strictEqual(state.steps.claimB.status, "failed");
  assert.strictEqual(state.chainB.height, bExpiry);
  assert.strictEqual(state.chainB.locked, 1);
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.chainB.refunded, 1);
  assert.strictEqual(state.chainA.locked, 1, "Chain A is still locked when shorter Chain B refunds");
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.chainA.refunded, 1);
  assert.strictEqual(state.status, "stopped");
  assert.strictEqual(state.outcome.code, "alice_stalled");
  assert.deepStrictEqual(state.balances.alice, { "SIM-BTC": 1, "SIM-ALT": 0 });
  assert.deepStrictEqual(state.balances.bob, { "SIM-BTC": 0, "SIM-ALT": 1 });
});

test("atomic Bob refuses an unsafe timelock mismatch before locking", function () {
  let state = atomic.atomicStartSwap(atomicStateFor("timelockMismatch"));
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.steps.lockB.status, "failed");
  assert.strictEqual(state.chainB.locked, 0);
  assert.strictEqual(state.chainB.lockBlock, null);
  assert.strictEqual(state.phase, "refunding");
  assert.strictEqual(state.steps.claimB.status, "skipped");
  assert.strictEqual(state.steps.claimA.status, "skipped");
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.status, "stopped");
  assert.strictEqual(state.outcome.code, "bob_refused");
  assert.strictEqual(state.chainA.refunded, 1);
  assert.strictEqual(state.chainB.refunded, 0);
  assert.deepStrictEqual(state.balances.alice, { "SIM-BTC": 1, "SIM-ALT": 0 });
});

test("atomic short Chain B timelock expires before Alice can claim", function () {
  let state = atomic.atomicStartSwap(atomicStateFor("bobLateShort"));
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.chainB.locked, 1);
  assert.strictEqual(state.chainB.expiry - state.chainB.lockBlock, 2);
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.steps.claimB.status, "failed");
  assert.match(state.steps.claimB.note, /at or after refund block/);
  while (state.status === "active") state = atomic.atomicNextStep(state);
  assert.strictEqual(state.outcome.code, "claim_expired");
  assert.strictEqual(state.chainB.refunded, 1);
  assert.strictEqual(state.chainA.refunded, 1);
  assert.deepStrictEqual(state.balances.bob, { "SIM-BTC": 0, "SIM-ALT": 1 });
});

test("atomic fee spike lets Bob miss Chain A while Alice keeps both assets", function () {
  let state = atomic.atomicStartSwap(atomicStateFor("feeSpike"));
  state = atomic.atomicNextStep(state);
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.chainB.claimed, 1);
  assert.strictEqual(state.secretRevealed, true);
  const aExpiry = state.chainA.expiry;
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.steps.claimA.status, "failed");
  assert.ok(state.chainA.height >= aExpiry, "late claim lands at or after expiry");
  assert.strictEqual(state.phase, "refunding");
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.status, "stopped");
  assert.strictEqual(state.outcome.code, "bob_claim_late");
  assert.strictEqual(state.outcome.tone, "error");
  assert.deepStrictEqual(state.balances.alice, { "SIM-BTC": 1, "SIM-ALT": 1 });
  assert.deepStrictEqual(state.balances.bob, { "SIM-BTC": 0, "SIM-ALT": 0 });
  assert.strictEqual(state.chainB.claimed, 1);
  assert.strictEqual(state.chainA.refunded, 1);
});

test("atomic Bob checks the Chain A hashlock before locking Chain B", function () {
  let state = atomic.atomicStartSwap(atomicStateFor("happy"));
  state.chainA.lockHash = "0x" + "00".repeat(32);
  state = atomic.atomicNextStep(state);
  assert.strictEqual(state.steps.lockB.status, "failed");
  assert.strictEqual(state.chainB.locked, 0);
  assert.strictEqual(state.phase, "refunding");
});

test("dex quote follows exact-input constant product formula with fee and slippage", function () {
  const q = dex.dexComputeQuote({ reserveIn: 10000, reserveOut: 10000, amountIn: 25, feePct: 0.3, slippagePct: 1 });
  assert.strictEqual(q.ok, true);
  const fee = 0.003;
  const effective = 25 * (1 - fee);
  const expectedOut = (effective * 10000) / (10000 + effective);
  approx(q.amountOut, expectedOut, 1e-12, "amountOut");
  approx(q.effectiveIn, effective, 1e-12, "effectiveIn");
  approx(q.minReceived, expectedOut * 0.99, 1e-12, "minimum received");
  approx(q.poolSharePct, 0.25, 1e-12, "pool share");
  approx(q.priceImpactPct, (1 - (expectedOut / 25)) * 100, 1e-12, "price impact");
  approx(q.newReserveIn, 10025, 1e-12, "new reserve in");
  approx(q.newReserveOut, 10000 - expectedOut, 1e-12, "new reserve out");
  assert.ok(q.kAfter > q.kBefore, "fees grow k");
  assert.strictEqual(dex.dexComputeQuote({ reserveIn: 1000, reserveOut: 1000, amountIn: 0, feePct: 0.3, slippagePct: 1 }).ok, false);
});

test("dex quote with zero fee matches pure constant product impact", function () {
  const q = dex.dexComputeQuote({ reserveIn: 1000, reserveOut: 2000, amountIn: 100, feePct: 0, slippagePct: 0.5 });
  const expectedOut = (100 * 2000) / (1000 + 100);
  approx(q.amountOut, expectedOut, 1e-12, "zero fee output");
  approx(q.spotPrice, 2, 1e-12, "spot price");
  approx(q.executionPrice, expectedOut / 100, 1e-12, "execution price");
  approx(q.priceImpactPct, (100 / 1100) * 100, 1e-12, "zero fee impact");
});

test("dex normal path needs approval, moves through pending, then confirms", function () {
  let state = dexStateFor("normal");
  assert.strictEqual(state.status, "idle");
  assert.strictEqual(state.allowance.type, "none");
  state = dex.dexSubmitSwap(state);
  assert.strictEqual(state.status, "pending");
  assert.strictEqual(state.pending.submittedBlock, 100);
  assert.deepStrictEqual(state.reserves, { a: 10000, b: 10000 }, "pending does not change reserves");
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "reverted");
  assert.strictEqual(state.outcome.reason, "allowance_not_approved");
  assert.deepStrictEqual(state.balances, { userA: 100, userB: 0 });
  assert.deepStrictEqual(state.reserves, { a: 10000, b: 10000 });

  let fresh = dexStateFor("normal");
  fresh = dex.dexApprove(fresh, "exact");
  assert.strictEqual(fresh.status, "idle");
  assert.strictEqual(fresh.allowance.type, "exact");
  assert.strictEqual(fresh.allowance.amount, 25);
  assert.strictEqual(fresh.mockBlock, 101);
  assert.strictEqual(fresh.lastAction.kind, "approval");
  const allowanceAfterApprove = JSON.stringify(fresh.allowance);

  fresh = dex.dexSubmitSwap(fresh);
  assert.strictEqual(fresh.status, "pending");
  assert.deepStrictEqual(fresh.reserves, { a: 10000, b: 10000 });
  const quote = fresh.pending.quote;
  assert.strictEqual(fresh.pending.minReceived, quote.minReceived);
  fresh = dex.dexMinePending(fresh);
  assert.strictEqual(fresh.status, "confirmed");
  assert.strictEqual(fresh.outcome.reason, "confirmed");
  assert.strictEqual(fresh.outcome.tone, "success");
  assert.strictEqual(fresh.pending, null);
  assert.strictEqual(fresh.mockBlock, 102);
  approx(fresh.balances.userA, 75, 1e-12, "user A balance");
  approx(fresh.balances.userB, quote.amountOut, 1e-12, "user B balance");
  approx(fresh.reserves.a, 10025, 1e-12, "reserve A");
  approx(fresh.reserves.b, 10000 - quote.amountOut, 1e-12, "reserve B");
  approx(fresh.outcome.actualQuote.amountOut, quote.amountOut, 1e-12, "actual output");
  assert.ok(fresh.reserves.a * fresh.reserves.b > 10000 * 10000, "k grows with fee");
  assert.strictEqual(fresh.allowance.type, "none", "exact allowance is spent on success");
  assert.notStrictEqual(JSON.stringify(fresh.allowance), allowanceAfterApprove);
});

test("dex insufficient balance reverts and leaves allowance and reserves alone", function () {
  let state = dexStateFor("normal", { amountIn: 25, userBalanceA: 10, initialAllowance: "none" });
  state = dex.dexApprove(state, "exact");
  state = dex.dexSubmitSwap(state);
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "reverted");
  assert.strictEqual(state.outcome.reason, "insufficient_balance");
  assert.strictEqual(state.allowance.type, "exact");
  assert.strictEqual(state.allowance.amount, 25);
  assert.deepStrictEqual(state.balances, { userA: 10, userB: 0 });
  assert.deepStrictEqual(state.reserves, { a: 10000, b: 10000 });
});

test("dex expired deadline reverts even with approval and balance", function () {
  let state = dexStateFor("expiredDeadline");
  assert.strictEqual(state.deadlineBlock, 100);
  state = dex.dexApprove(state, "exact");
  assert.strictEqual(state.mockBlock, 101);
  state = dex.dexSubmitSwap(state);
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "reverted");
  assert.strictEqual(state.outcome.reason, "deadline_expired");
  assert.strictEqual(state.mockBlock, 102);
  assert.strictEqual(state.allowance.type, "exact");
  assert.deepStrictEqual(state.balances, { userA: 100, userB: 0 });
  assert.deepStrictEqual(state.reserves, { a: 10000, b: 10000 });
});

test("dex price impact above slippage tolerance reverts cleanly", function () {
  let state = dexStateFor("slippageTooLow");
  state = dex.dexApprove(state, "exact");
  state = dex.dexSubmitSwap(state);
  assert.ok(state.pending.quote.priceImpactPct > state.pending.slippagePct);
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "reverted");
  assert.strictEqual(state.outcome.reason, "price_impact_above_tolerance");
  assert.strictEqual(state.allowance.type, "exact");
  assert.deepStrictEqual(state.balances, { userA: 200, userB: 0 });
  assert.deepStrictEqual(state.reserves, { a: 10000, b: 10000 });
});

test("dex low liquidity confirms at high price impact with a warning", function () {
  let state = dexStateFor("lowLiquidity");
  state = dex.dexApprove(state, "exact");
  state = dex.dexSubmitSwap(state);
  const q = state.pending.quote;
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "confirmed");
  assert.strictEqual(state.outcome.reason, "confirmed");
  assert.strictEqual(state.outcome.tone, "warning");
  assert.ok(q.priceImpactPct > 10, "high price impact");
  assert.ok(q.poolSharePct > 15, "large share of pool");
  approx(state.balances.userA, 100, 1e-12, "user A");
  approx(state.balances.userB, q.amountOut, 1e-12, "user B");
  approx(state.reserves.a, 600, 1e-12, "reserve A");
  approx(state.reserves.b, 500 - q.amountOut, 1e-12, "reserve B");
  assert.strictEqual(state.allowance.type, "none");
});

test("dex sandwich confirms when slippage is wide and records attacker profit", function () {
  let state = dexStateFor("sandwich");
  state = dex.dexApprove(state, "exact");
  state = dex.dexSubmitSwap(state);
  const quoted = state.pending.quote.amountOut;
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "confirmed");
  assert.strictEqual(state.outcome.reason, "sandwich");
  assert.strictEqual(state.outcome.tone, "warning");
  const sandwich = state.outcome.sandwich;
  assert.ok(sandwich && sandwich.attacked === true);
  assert.strictEqual(sandwich.victimConfirmed, true);
  assert.ok(sandwich.victimOutB < quoted, "victim receives less than quote");
  assert.ok(sandwich.victimOutB >= sandwich.minReceived, "victim still meets minimum received");
  assert.ok(sandwich.victimLossB > 0, "victim loss recorded");
  assert.ok(sandwich.attackerProfitA > 0, "attacker profit recorded");
  approx(sandwich.victimLossB, quoted - sandwich.victimOutB, 1e-12, "victim loss vs quote");
  approx(state.balances.userB, sandwich.victimOutB, 1e-12, "user B gets victim output");
  approx(state.balances.userA, 100, 1e-12, "user A balance");
  approx(state.reserves.a, 10000 + 500 + 100 - sandwich.backOutA, 1e-9, "final reserve A");
  approx(state.reserves.b, 10000 - sandwich.frontOutB - sandwich.victimOutB + sandwich.frontOutB, 1e-9, "final reserve B");
  assert.strictEqual(state.allowance.type, "none");
});

test("dex sandwich with tight slippage reverts after front-run without moving user funds", function () {
  let state = dexStateFor("sandwich", { slippagePct: 5 });
  state = dex.dexApprove(state, "exact");
  state = dex.dexSubmitSwap(state);
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "reverted");
  assert.strictEqual(state.outcome.reason, "min_received_after_frontrun");
  const sandwich = state.outcome.sandwich;
  assert.ok(sandwich && sandwich.attacked === true);
  assert.strictEqual(sandwich.victimConfirmed, false);
  assert.ok(sandwich.victimOutB < sandwich.minReceived, "front-run breaks minimum received");
  assert.ok(sandwich.attackerProfitA < 0, "attacker loses fees when the victim reverts");
  assert.deepStrictEqual(state.balances, { userA: 200, userB: 0 });
  assert.strictEqual(state.allowance.type, "exact", "reverted swap leaves allowance alone");
  assert.strictEqual(state.allowance.amount, 100);
  assert.notDeepStrictEqual(state.reserves, { a: 10000, b: 10000 }, "attacker trades moved the pool");
  approx(state.reserves.b, 10000, 1e-9, "back-run returns the B reserve to its starting level");
});

test("dex fake token stops the swap and keeps unlimited approval active", function () {
  let state = dexStateFor("fakeToken");
  assert.strictEqual(state.config.tokenTrust, "unverified");
  assert.strictEqual(state.allowance.type, "infinite");
  state = dex.dexSubmitSwap(state);
  assert.strictEqual(state.status, "pending");
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "reverted");
  assert.strictEqual(state.outcome.reason, "unverified_token");
  assert.strictEqual(state.outcome.tone, "warning");
  assert.match(state.outcome.explanation, /Disconnecting does not revoke/);
  assert.strictEqual(state.allowance.type, "infinite");
  assert.deepStrictEqual(state.balances, { userA: 100, userB: 0 });
  assert.deepStrictEqual(state.reserves, { a: 10000, b: 10000 });
});

test("dex unlimited approval remains after a confirmed swap and revoke clears it", function () {
  let state = dexStateFor("normal", { approvalMode: "infinite" });
  state = dex.dexApprove(state, "infinite");
  assert.strictEqual(state.allowance.type, "infinite");
  assert.strictEqual(state.lastAction.tone, "warning");
  state = dex.dexSubmitSwap(state);
  state = dex.dexMinePending(state);
  assert.strictEqual(state.status, "confirmed");
  assert.strictEqual(state.allowance.type, "infinite", "unlimited approval is not spent");
  assert.match(state.outcome.explanation, /unlimited approval is still active/i);

  let revoked = dexStateFor("normal");
  revoked = dex.dexApprove(revoked, "infinite");
  const blockBefore = revoked.mockBlock;
  revoked = dex.dexRevokeApproval(revoked);
  assert.strictEqual(revoked.allowance.type, "none");
  assert.strictEqual(revoked.status, "idle");
  assert.strictEqual(revoked.pending, null);
  assert.strictEqual(revoked.outcome, null);
  assert.strictEqual(revoked.mockBlock, blockBefore + 1);
  assert.strictEqual(revoked.lastAction.kind, "revoke");
});

test("dex mock time advances without extending an already set deadline on unrelated edits", function () {
  let state = dexStateFor("normal");
  assert.strictEqual(state.mockBlock, 100);
  assert.strictEqual(state.deadlineBlock, 120);
  state = dex.dexAdvanceTime(state, 5);
  assert.strictEqual(state.mockBlock, 105);
  assert.strictEqual(state.deadlineBlock, 120);
  state = dex.dexUpdateConfig(state, { amountIn: 30, feePct: 0.3, slippagePct: 1, deadlineBlocks: 20 });
  assert.strictEqual(state.config.amountIn, 30);
  assert.strictEqual(state.deadlineBlock, 120, "editing amount must not extend deadline");
  state = dex.dexUpdateConfig(state, { deadlineBlocks: 30 });
  assert.strictEqual(state.deadlineBlock, 135, "changing deadline sets it from current mock block");
});

test("both lab modules expose browser init functions without touching the DOM at load", function () {
  assert.strictEqual(typeof atomic.initAtomicSwapLab, "function");
  assert.strictEqual(typeof dex.initDexSwapLab, "function");
  assert.strictEqual(typeof globalThis.window, "undefined");
});

console.log("lab-sim tests passed: " + passed);
