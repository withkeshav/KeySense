/* KeySense atomic swap teaching simulator.
 * Classic script. No modules, no network, no storage, no real funds.
 * Pure state helpers are exposed for Node tests and for the browser UI. */
(function (root) {
  "use strict";

  var ATOMIC_MIN_GAP = 4;
  var ATOMIC_MIN_B_TIMELOCK = 4;
  var ATOMIC_DEFAULT_SECRET = "keysense-demo-secret";
  var ATOMIC_DEFAULT_TIMELOCK_A = 24;
  var ATOMIC_DEFAULT_TIMELOCK_B = 12;
  var ATOMIC_START_A = 1000;
  var ATOMIC_START_B = 2000;
  var ATOMIC_UID = 0;

  var ATOMIC_STEPS = [
    { id: "lockA", title: "Alice locks Chain A", detail: "Alice puts 1.0000 SIM-BTC in a hashlock with her refund timelock." },
    { id: "lockB", title: "Bob verifies and locks Chain B", detail: "Bob checks the hash, amount and timelocks, then locks 1.0000 SIM-ALT with the same hashlock." },
    { id: "claimB", title: "Alice reveals the secret to claim Chain B", detail: "Alice reveals the secret preimage on Chain B. The hashlock pays her if the timelock is still open." },
    { id: "claimA", title: "Bob claims Chain A with the revealed secret", detail: "Bob uses the now public secret to claim SIM-BTC on Chain A before its timelock expires." }
  ];

  var ATOMIC_DELTAS = {
    normal: {
      lockA: { a: 1, b: 0 },
      lockB: { a: 1, b: 2 },
      claimB: { a: 1, b: 2 },
      claimA: { a: 2, b: 1 }
    },
    spike: {
      lockA: { a: 2, b: 1 },
      lockB: { a: 3, b: 4 },
      claimB: { a: 3, b: 4 },
      claimA: { a: 16, b: 1 }
    }
  };

  var ATOMIC_SCENARIOS = {
    happy: {
      label: "Happy path",
      description: "Both locks are safe and both claims land in time. One secret unlocks both chains.",
      config: {
        secret: ATOMIC_DEFAULT_SECRET,
        revealSecret: ATOMIC_DEFAULT_SECRET,
        timelockA: 24,
        timelockB: 12,
        feePreset: "normal",
        aliceStalls: false
      }
    },
    aliceStalls: {
      label: "Alice stalls after both locks",
      description: "Alice never claims Chain B. Bob refunds Chain B after its shorter timelock, then Alice refunds Chain A. Principal comes back, fees and time do not.",
      config: {
        secret: ATOMIC_DEFAULT_SECRET,
        revealSecret: ATOMIC_DEFAULT_SECRET,
        timelockA: 24,
        timelockB: 12,
        feePreset: "normal",
        aliceStalls: true
      }
    },
    bobLateShort: {
      label: "Bob locks with a short timelock",
      description: "Bob uses a 2 block timelock on Chain B. Alice's claim confirms too late, so both sides refund. The swap fails safely, but fees and time are spent.",
      config: {
        secret: ATOMIC_DEFAULT_SECRET,
        revealSecret: ATOMIC_DEFAULT_SECRET,
        timelockA: 24,
        timelockB: 2,
        feePreset: "normal",
        aliceStalls: false
      }
    },
    wrongSecret: {
      label: "Wrong secret reveal",
      description: "Alice reveals a value that does not hash to the agreed hashlock. Chain B rejects the claim. No valid secret becomes public, so both sides refund.",
      config: {
        secret: ATOMIC_DEFAULT_SECRET,
        revealSecret: "keysense-demo-wrong",
        timelockA: 24,
        timelockB: 12,
        feePreset: "normal",
        aliceStalls: false
      }
    },
    timelockMismatch: {
      label: "Unsafe timelock mismatch",
      description: "Chain B's timelock is not safely shorter than Chain A's. Bob refuses to lock. Alice refunds Chain A after its timelock.",
      config: {
        secret: ATOMIC_DEFAULT_SECRET,
        revealSecret: ATOMIC_DEFAULT_SECRET,
        timelockA: 16,
        timelockB: 18,
        feePreset: "normal",
        aliceStalls: false
      }
    },
    feeSpike: {
      label: "Fee spike delays Bob's claim",
      description: "A normal swap with a tight but valid timelock gap. A fee spike delays Bob's Chain A claim past expiry. Alice keeps Chain B and can refund Chain A too.",
      config: {
        secret: ATOMIC_DEFAULT_SECRET,
        revealSecret: ATOMIC_DEFAULT_SECRET,
        timelockA: 18,
        timelockB: 8,
        feePreset: "spike",
        aliceStalls: false
      }
    }
  };

  var ATOMIC_STEP_NOTES = {
    ready: {
      title: "Before the swap starts",
      proves: "Alice can choose a secret and show only its hash. Bob can check the amount, hashlock and timelocks before he locks any funds.",
      ifNot: "If the hashlock or timelocks are not agreed first, one side can lock funds with no safe way to claim or refund."
    },
    a_locked: {
      title: "After step 1: Chain A is locked",
      proves: "Alice's SIM-BTC is in a hashlock that pays anyone who knows the secret, or returns to Alice after her timelock. Bob can see the terms without seeing the secret.",
      ifNot: "If Alice does not lock Chain A, Bob does nothing and keeps his SIM-ALT."
    },
    b_locked: {
      title: "After step 2: Chain B is locked",
      proves: "Bob checked the hashlock and timelocks, then locked the same hash on Chain B with a shorter timelock. Alice can now claim Chain B by revealing the secret. Bob still needs that reveal to claim Chain A.",
      ifNot: "If Bob does not lock, or if he locks with unsafe timelocks, Alice refunds Chain A after her timelock and the swap does not happen."
    },
    b_claimed: {
      title: "After step 3: Alice claimed Chain B",
      proves: "Alice revealed the secret and received SIM-ALT. The secret is now public on Chain B. Bob can use the same value to claim SIM-BTC on Chain A.",
      ifNot: "If Alice stalls, reveals the wrong value, or claims after expiry, Chain B stays locked until Bob's refund timelock opens. Then both sides can refund."
    },
    refunding: {
      title: "Refund path in progress",
      proves: "Each chain enforces its own refund timelock. Locked funds can go back to their owner only after expiry. No one can claim after expiry.",
      ifNot: "If timelocks are unsafe, one side can claim the other asset while the other side misses its claim window. That is why Chain A must outlast Chain B by a safe margin."
    },
    completed: {
      title: "After step 4: Swap complete",
      proves: "Bob used the secret revealed on Chain B to claim Chain A. One secret unlocked both locks. Alice has SIM-ALT and Bob has SIM-BTC.",
      ifNot: "If Bob's claim lands after Chain A's timelock, Alice can refund Chain A too. Bob would lose his SIM-ALT. Timing, fees and confirmations matter."
    },
    stopped: {
      title: "Swap stopped and refunded",
      proves: "Locked funds went back to their owner after the relevant timelock opened. The swap never completed, so neither side received the other asset.",
      ifNot: "Refunds protect principal only when timelocks are safe and confirmations land in time. A late claim after the other side revealed the secret can still cause a loss."
    }
  };

  var ATOMIC_RISK_NOTE = "Atomic means one secret links both claims, so a completed swap is all or nothing when both sides follow the steps in time. It does not mean risk free. Contract bugs, fake tokens, fee spikes, slow confirmations and unsafe timelocks can still cause a loss.";

  function atomicClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function atomicResolveEthers(ethersLib) {
    if (ethersLib && ethersLib.utils) return ethersLib;
    if (root && root.ethers && root.ethers.utils) return root.ethers;
    if (typeof ethers !== "undefined" && ethers && ethers.utils) return ethers;
    return null;
  }

  function atomicHashText(text, ethersLib) {
    var lib = atomicResolveEthers(ethersLib);
    if (!lib || !lib.utils || typeof lib.utils.sha256 !== "function" || typeof lib.utils.toUtf8Bytes !== "function") {
      return { ok: false, hash: null, error: "ethers is not loaded. The real SHA-256 hashlock cannot be computed." };
    }
    try {
      var bytes = lib.utils.toUtf8Bytes(String(text == null ? "" : text));
      return { ok: true, hash: lib.utils.sha256(bytes), error: null };
    } catch (e) {
      return { ok: false, hash: null, error: "Could not compute SHA-256: " + (e && e.message ? e.message : String(e)) };
    }
  }

  function atomicIsPositiveInt(value) {
    return typeof value === "number" && isFinite(value) && Math.floor(value) === value && value >= 1;
  }

  function atomicParseTimelock(value) {
    if (value === "" || value === null || value === undefined) return null;
    var n = Number(value);
    return atomicIsPositiveInt(n) ? n : null;
  }

  function atomicValidateTimelocks(timelockA, timelockB) {
    var result = {
      valid: false,
      gap: null,
      minGap: ATOMIC_MIN_GAP,
      minChainB: ATOMIC_MIN_B_TIMELOCK,
      gapSafe: false,
      bLongEnough: false,
      safe: false,
      errors: [],
      warnings: []
    };
    if (!atomicIsPositiveInt(timelockA)) {
      result.errors.push("Chain A timelock must be a whole number of blocks, 1 or more.");
    }
    if (!atomicIsPositiveInt(timelockB)) {
      result.errors.push("Chain B timelock must be a whole number of blocks, 1 or more.");
    }
    if (result.errors.length) return result;
    result.valid = true;
    result.gap = timelockA - timelockB;
    result.gapSafe = result.gap >= ATOMIC_MIN_GAP;
    result.bLongEnough = timelockB >= ATOMIC_MIN_B_TIMELOCK;
    result.safe = result.gapSafe && result.bLongEnough;
    if (!result.gapSafe) {
      result.warnings.push("Unsafe timelock gap: Chain A must be at least " + ATOMIC_MIN_GAP + " blocks longer than Chain B. Bob should refuse to lock.");
    }
    if (!result.bLongEnough) {
      result.warnings.push("Chain B timelock is very short. Alice may not get a claim confirmed before Bob can refund.");
    }
    return result;
  }

  function atomicBuildConfig(raw, ethersLib) {
    raw = raw || {};
    var secret = raw.secret === undefined || raw.secret === null ? ATOMIC_DEFAULT_SECRET : String(raw.secret);
    var revealSecret = raw.revealSecret === undefined || raw.revealSecret === null ? secret : String(raw.revealSecret);
    var timelockA = raw.timelockA === undefined || raw.timelockA === null ? ATOMIC_DEFAULT_TIMELOCK_A : atomicParseTimelock(raw.timelockA);
    var timelockB = raw.timelockB === undefined || raw.timelockB === null ? ATOMIC_DEFAULT_TIMELOCK_B : atomicParseTimelock(raw.timelockB);
    var lib = atomicResolveEthers(ethersLib);
    var ethersAvailable = !!(lib && lib.utils && typeof lib.utils.sha256 === "function" && typeof lib.utils.toUtf8Bytes === "function");
    var hashError = null;
    var expectedHash = null;
    var revealHash = null;
    if (!ethersAvailable) {
      hashError = "ethers is not loaded. The real SHA-256 hashlock cannot be shown.";
    } else {
      if (secret.length === 0) {
        hashError = "Enter a demo secret to compute the hashlock.";
      } else {
        var secretResult = atomicHashText(secret, lib);
        expectedHash = secretResult.ok ? secretResult.hash : null;
        if (!secretResult.ok) hashError = secretResult.error;
      }
      var revealResult = atomicHashText(revealSecret, lib);
      revealHash = revealResult.ok ? revealResult.hash : null;
    }
    return {
      secret: secret,
      revealSecret: revealSecret,
      timelockA: timelockA,
      timelockB: timelockB,
      feePreset: raw.feePreset === "spike" ? "spike" : "normal",
      aliceStalls: !!raw.aliceStalls,
      scenarioKey: raw.scenarioKey || "happy",
      ethersAvailable: ethersAvailable,
      expectedHash: expectedHash,
      revealHash: revealHash,
      hashError: hashError
    };
  }

  function atomicSetupErrors(config) {
    var errors = [];
    if (!config || !config.ethersAvailable) {
      errors.push(config && config.hashError ? config.hashError : "ethers is not loaded. The real SHA-256 hashlock cannot be shown.");
    } else if (!config.secret) {
      errors.push("Enter a demo secret.");
    } else if (!config.expectedHash) {
      errors.push(config.hashError || "Enter a demo secret to compute the hashlock.");
    }
    if (!config || typeof config.secret !== "string" || config.secret.length === 0) {
      if (!errors.length) errors.push("Enter a demo secret.");
    }
    if (!config || !atomicIsPositiveInt(config.timelockA)) {
      errors.push("Chain A timelock must be a whole number of blocks, 1 or more.");
    }
    if (!config || !atomicIsPositiveInt(config.timelockB)) {
      errors.push("Chain B timelock must be a whole number of blocks, 1 or more.");
    }
    return errors;
  }

  function atomicEmptyChain(asset, height) {
    return {
      asset: asset,
      height: height,
      lockBlock: null,
      expiry: null,
      locked: 0,
      claimed: 0,
      refunded: 0,
      claimBlock: null,
      refundBlock: null,
      recipient: null,
      lockHash: null
    };
  }

  function atomicInitialSteps() {
    return {
      lockA: { status: "pending", note: "" },
      lockB: { status: "pending", note: "" },
      claimB: { status: "pending", note: "" },
      claimA: { status: "pending", note: "" },
      refundB: { status: "not_needed", note: "" },
      refundA: { status: "not_needed", note: "" }
    };
  }

  function atomicCreateState(config) {
    var cfg = atomicClone(config || atomicBuildConfig({}));
    return {
      status: "idle",
      phase: "idle",
      config: cfg,
      chainA: atomicEmptyChain("SIM-BTC", ATOMIC_START_A),
      chainB: atomicEmptyChain("SIM-ALT", ATOMIC_START_B),
      balances: {
        alice: { "SIM-BTC": 1, "SIM-ALT": 0 },
        bob: { "SIM-BTC": 0, "SIM-ALT": 1 }
      },
      secretRevealed: false,
      revealedSecret: null,
      revealedHash: null,
      revealAttempt: null,
      revealedBlock: null,
      steps: atomicInitialSteps(),
      refundCause: null,
      refundDetail: null,
      lastAction: null,
      outcome: null
    };
  }

  function atomicDeltasFor(feePreset) {
    return ATOMIC_DELTAS[feePreset === "spike" ? "spike" : "normal"];
  }

  function atomicAdvance(state, delta) {
    state.chainA.height += (delta && delta.a) || 0;
    state.chainB.height += (delta && delta.b) || 0;
  }

  function atomicAdvanceBoth(state, blocks) {
    var wait = Math.max(0, blocks || 0);
    state.chainA.height += wait;
    state.chainB.height += wait;
  }

  function atomicStartSwap(state) {
    if (!state) return state;
    var s = atomicClone(state);
    if (s.status !== "idle") return s;
    var errors = atomicSetupErrors(s.config);
    if (errors.length) {
      s.lastAction = { tone: "error", title: "Cannot start", text: errors.join(" ") };
      return s;
    }
    var deltas = atomicDeltasFor(s.config.feePreset);
    atomicAdvance(s, deltas.lockA);
    s.chainA.lockBlock = s.chainA.height;
    s.chainA.expiry = s.chainA.height + s.config.timelockA;
    s.chainA.locked = 1;
    s.chainA.lockHash = s.config.expectedHash;
    s.balances.alice["SIM-BTC"] -= 1;
    s.steps.lockA = {
      status: "done",
      note: "Locked at block " + s.chainA.lockBlock + ". Refund opens at block " + s.chainA.expiry + "."
    };
    s.status = "active";
    s.phase = "a_locked";
    s.lastAction = {
      tone: "info",
      title: "Chain A locked",
      text: "Alice locked 1.0000 SIM-BTC at block " + s.chainA.lockBlock + ". Refund opens at block " + s.chainA.expiry + "."
    };
    return s;
  }

  function atomicRefuseBobLock(state, stepNote, detail) {
    state.steps.lockB = { status: "failed", note: stepNote };
    state.steps.claimB = { status: "skipped", note: "Chain B was never locked." };
    state.steps.claimA = { status: "skipped", note: "The swap stopped before Bob could claim." };
    state.steps.refundB = { status: "not_needed", note: "" };
    state.steps.refundA = { status: "pending", note: "Wait for Chain A timelock, then Alice refunds." };
    state.phase = "refunding";
    state.refundCause = "bob_refused";
    state.refundDetail = detail;
    state.lastAction = { tone: "error", title: "Bob refused to lock Chain B", text: detail };
    return state;
  }

  function atomicBobLock(state) {
    var c = state.config;
    var A = state.chainA;
    var B = state.chainB;
    var deltas = atomicDeltasFor(c.feePreset);
    atomicAdvance(state, deltas.lockB);
    if (!A.locked || A.claimed || A.refunded || A.lockHash !== c.expectedHash) {
      return atomicRefuseBobLock(state, "Bob could not verify a matching Chain A lock.", "Bob did not find the expected hashlock on Chain A.");
    }
    if (c.timelockA - c.timelockB < ATOMIC_MIN_GAP) {
      return atomicRefuseBobLock(
        state,
        "Bob refused: Chain B's timelock is not safely shorter than Chain A's.",
        "Chain A needs at least " + ATOMIC_MIN_GAP + " more blocks than Chain B. Bob will not lock if his refund window does not end first."
      );
    }
    if (A.height >= A.expiry) {
      return atomicRefuseBobLock(
        state,
        "Bob refused: Chain A's refund window was already open.",
        "Chain A reached block " + A.height + ", at or past its refund block " + A.expiry + ". Bob will not lock after Alice can already refund."
      );
    }
    B.lockBlock = B.height;
    B.expiry = B.height + c.timelockB;
    B.locked = 1;
    B.lockHash = c.expectedHash;
    state.balances.bob["SIM-ALT"] -= 1;
    state.steps.lockB = {
      status: "done",
      note: "Bob locked at block " + B.lockBlock + ". Refund opens at block " + B.expiry + "."
    };
    state.phase = "b_locked";
    state.lastAction = {
      tone: "info",
      title: "Chain B locked",
      text: "Bob verified the hashlock and locked 1.0000 SIM-ALT at block " + B.lockBlock + ". Refund opens at block " + B.expiry + "."
    };
    return state;
  }

  function atomicFailClaimB(state, stepNote, cause, detail, tone, title) {
    var B = state.chainB;
    var A = state.chainA;
    state.steps.claimB = { status: "failed", note: stepNote };
    state.steps.claimA = { status: "skipped", note: "No valid secret was revealed, so Bob cannot claim." };
    if (B.locked) {
      state.steps.refundB = { status: "pending", note: "Wait for Chain B timelock, then Bob refunds." };
    }
    if (A.locked) {
      state.steps.refundA = { status: "pending", note: "Wait for Chain A timelock, then Alice refunds." };
    }
    state.phase = "refunding";
    state.refundCause = cause;
    state.refundDetail = detail;
    state.lastAction = { tone: tone, title: title, text: detail };
    return state;
  }

  function atomicAliceClaim(state) {
    var c = state.config;
    var B = state.chainB;
    var deltas = atomicDeltasFor(c.feePreset);
    atomicAdvance(state, deltas.claimB);
    if (!B.locked || B.claimed || B.refunded) {
      return atomicFailClaimB(
        state,
        "There was no open Chain B lock to claim.",
        "claim_expired",
        "Chain B was not locked, so Alice had nothing to claim.",
        "error",
        "Chain B claim failed"
      );
    }
    if (B.height >= B.expiry) {
      return atomicFailClaimB(
        state,
        "Alice's claim landed at block " + B.height + ", at or after refund block " + B.expiry + ".",
        "claim_expired",
        "Chain B's timelock expired before Alice's claim confirmed. The hashlock no longer pays a claim.",
        "error",
        "Alice missed the Chain B timelock"
      );
    }
    if (!c.revealHash || !c.expectedHash || c.revealHash !== c.expectedHash) {
      state.revealAttempt = c.revealSecret;
      return atomicFailClaimB(
        state,
        "Chain B rejected the reveal value: sha256(value) does not equal the agreed hashlock.",
        "wrong_secret",
        "The value Alice revealed did not hash to H. The hashlock rejected the claim, and no valid secret became public.",
        "error",
        "Wrong secret rejected on Chain B"
      );
    }
    B.locked = 0;
    B.claimed = 1;
    B.claimBlock = B.height;
    B.recipient = "Alice";
    state.balances.alice["SIM-ALT"] += 1;
    state.secretRevealed = true;
    state.revealedSecret = c.revealSecret;
    state.revealedHash = c.revealHash;
    state.revealedBlock = B.height;
    state.steps.claimB = {
      status: "done",
      note: "Alice revealed the secret at block " + B.height + " and received 1.0000 SIM-ALT. Bob can now see the secret."
    };
    state.phase = "b_claimed";
    state.lastAction = {
      tone: "info",
      title: "Secret revealed on Chain B",
      text: "Alice claimed 1.0000 SIM-ALT at block " + B.height + ". The revealed secret is now public, so Bob can use it on Chain A."
    };
    return state;
  }

  function atomicAliceStalls(state) {
    var B = state.chainB;
    var A = state.chainA;
    var wait = B.expiry === null ? 0 : Math.max(0, B.expiry - B.height);
    atomicAdvanceBoth(state, wait);
    state.steps.claimB = { status: "failed", note: "Alice never claimed. Chain B timelock expired at block " + B.expiry + "." };
    state.steps.claimA = { status: "skipped", note: "No secret was revealed, so Bob cannot claim." };
    state.steps.refundB = { status: "pending", note: "Chain B timelock expired. Bob can refund." };
    state.steps.refundA = { status: "pending", note: "Wait for Chain A timelock, then Alice refunds." };
    state.phase = "refunding";
    state.refundCause = "alice_stalled";
    state.refundDetail = "Alice stopped after both locks and never revealed the secret.";
    state.lastAction = {
      tone: "warning",
      title: "Alice stalled",
      text: "Chain B timelock expired without a claim. Bob can refund Chain B now."
    };
    return state;
  }

  function atomicBobClaimFailed(state, stepNote, detail, cause) {
    var A = state.chainA;
    state.steps.claimA = { status: "failed", note: stepNote };
    state.steps.refundA = { status: "pending", note: "Chain A timelock is open. Alice can refund." };
    state.steps.refundB = { status: "not_needed", note: "" };
    state.phase = "refunding";
    state.refundCause = cause;
    state.refundDetail = detail;
    state.lastAction = { tone: "error", title: "Bob could not claim Chain A", text: detail };
    return state;
  }

  function atomicBobClaim(state) {
    var c = state.config;
    var A = state.chainA;
    var deltas = atomicDeltasFor(c.feePreset);
    atomicAdvance(state, deltas.claimA);
    if (!A.locked || A.claimed || A.refunded) {
      return atomicBobClaimFailed(state, "Chain A had no open lock.", "Chain A was not open for Bob to claim.", "bob_claim_failed");
    }
    if (A.height >= A.expiry) {
      return atomicBobClaimFailed(
        state,
        "Bob's claim landed at block " + A.height + ", at or after refund block " + A.expiry + ".",
        "Bob's claim landed at block " + A.height + ", after Chain A's refund window opened at block " + A.expiry + ".",
        "bob_claim_late"
      );
    }
    if (!A.lockHash || !state.secretRevealed || state.revealedHash !== A.lockHash) {
      return atomicBobClaimFailed(
        state,
        "Bob did not have a valid revealed secret for Chain A's hashlock.",
        "Bob could not produce the revealed secret that matches Chain A's hashlock.",
        "bob_claim_failed"
      );
    }
    A.locked = 0;
    A.claimed = 1;
    A.claimBlock = A.height;
    A.recipient = "Bob";
    state.balances.bob["SIM-BTC"] += 1;
    state.steps.claimA = { status: "done", note: "Bob used the revealed secret at block " + A.height + " and received 1.0000 SIM-BTC." };
    state.status = "complete";
    state.phase = "complete";
    state.outcome = {
      code: "complete",
      tone: "success",
      title: "Swap complete",
      summary: "Alice has 1.0000 SIM-ALT. Bob has 1.0000 SIM-BTC.",
      why: "Alice's claim revealed the secret on Chain B. Bob used that same secret to claim Chain A before its timelock expired."
    };
    state.lastAction = {
      tone: "success",
      title: "Swap complete",
      text: "Bob claimed 1.0000 SIM-BTC on Chain A. Both sides now hold the other asset."
    };
    return state;
  }

  function atomicFinalizeOutcome(state) {
    var cause = state.refundCause || "claim_expired";
    var detail = state.refundDetail || "";
    var outcome;
    if (cause === "bob_refused") {
      outcome = {
        code: "bob_refused",
        tone: "warning",
        title: "Swap stopped. Alice refunded.",
        summary: "Bob refused to lock Chain B. Alice got 1.0000 SIM-BTC back after the timelock.",
        why: detail + " Bob kept his SIM-ALT. No principal was lost, but fees and time were spent."
      };
    } else if (cause === "alice_stalled") {
      outcome = {
        code: "alice_stalled",
        tone: "warning",
        title: "Both sides refunded after timeout",
        summary: "Bob refunded 1.0000 SIM-ALT, then Alice refunded 1.0000 SIM-BTC.",
        why: "Alice never revealed the secret. Bob refunded Chain B when its shorter timelock expired, then Alice refunded Chain A. No principal was lost, but fees and time were spent."
      };
    } else if (cause === "wrong_secret") {
      outcome = {
        code: "wrong_secret",
        tone: "warning",
        title: "Wrong secret rejected. Both sides refunded.",
        summary: "Bob refunded 1.0000 SIM-ALT, then Alice refunded 1.0000 SIM-BTC.",
        why: "The reveal value did not hash to H, so Chain B's hashlock rejected the claim. No valid secret became public, so Bob could not claim Chain A. Refunds returned both locks."
      };
    } else if (cause === "bob_claim_late" || cause === "bob_claim_failed") {
      outcome = {
        code: "bob_claim_late",
        tone: "error",
        title: cause === "bob_claim_late" ? "Bob missed the Chain A timelock" : "Bob could not claim Chain A",
        summary: "Alice claimed Chain B, but Bob did not claim Chain A. Alice also refunded Chain A.",
        why: detail + " Alice kept both SIM-ALT and the refunded SIM-BTC. Bob lost his SIM-ALT. A wider timelock gap, a higher fee or a faster confirmation can prevent this. Atomic does not mean risk free."
      };
    } else {
      outcome = {
        code: "claim_expired",
        tone: "warning",
        title: "Alice missed the Chain B timelock. Both sides refunded.",
        summary: "Bob refunded 1.0000 SIM-ALT, then Alice refunded 1.0000 SIM-BTC.",
        why: detail + " The swap failed safely, but fees and time were spent. Chain B's timelock must be long enough for Alice's claim to confirm, while still ending before Chain A's timelock."
      };
    }
    state.status = "stopped";
    state.phase = "stopped";
    state.outcome = outcome;
    state.lastAction = { tone: outcome.tone, title: outcome.title, text: outcome.summary };
    return state;
  }

  function atomicRefundStep(state) {
    var A = state.chainA;
    var B = state.chainB;
    if (B.locked) {
      var waitB = B.expiry === null ? 0 : Math.max(0, B.expiry - B.height);
      atomicAdvanceBoth(state, waitB);
      B.locked = 0;
      B.refunded = 1;
      B.refundBlock = B.height;
      B.recipient = "Bob";
      state.balances.bob["SIM-ALT"] += 1;
      state.steps.refundB = { status: "done", note: "Bob refunded 1.0000 SIM-ALT at block " + B.height + "." };
      state.lastAction = {
        tone: "warning",
        title: "Chain B refunded",
        text: "Chain B timelock expired. Bob got 1.0000 SIM-ALT back at block " + B.height + "."
      };
      if (!A.locked) return atomicFinalizeOutcome(state);
      state.steps.refundA = { status: "pending", note: "Wait for Chain A timelock, then Alice refunds." };
      state.phase = "refunding";
      return state;
    }
    if (A.locked) {
      var waitA = A.expiry === null ? 0 : Math.max(0, A.expiry - A.height);
      atomicAdvanceBoth(state, waitA);
      A.locked = 0;
      A.refunded = 1;
      A.refundBlock = A.height;
      A.recipient = "Alice";
      state.balances.alice["SIM-BTC"] += 1;
      state.steps.refundA = { status: "done", note: "Alice refunded 1.0000 SIM-BTC at block " + A.height + "." };
      state.lastAction = {
        tone: "warning",
        title: "Chain A refunded",
        text: "Chain A timelock expired. Alice got 1.0000 SIM-BTC back at block " + A.height + "."
      };
      return atomicFinalizeOutcome(state);
    }
    return atomicFinalizeOutcome(state);
  }

  function atomicNextStep(state) {
    if (!state) return state;
    if (state.status !== "active") return atomicClone(state);
    var s = atomicClone(state);
    if (s.phase === "a_locked") return atomicBobLock(s);
    if (s.phase === "b_locked") {
      if (s.config.aliceStalls) return atomicAliceStalls(s);
      return atomicAliceClaim(s);
    }
    if (s.phase === "b_claimed") return atomicBobClaim(s);
    if (s.phase === "refunding") return atomicRefundStep(s);
    return s;
  }

  function atomicCurrentStepId(state) {
    if (!state || state.status === "idle") return "lockA";
    if (state.status === "active") {
      if (state.phase === "a_locked") return "lockB";
      if (state.phase === "b_locked") return "claimB";
      if (state.phase === "b_claimed") return "claimA";
      if (state.phase === "refunding") {
        if (state.steps.refundB && state.steps.refundB.status === "pending") return "refundB";
        if (state.steps.refundA && state.steps.refundA.status === "pending") return "refundA";
      }
    }
    return null;
  }

  function atomicNoteKey(state) {
    if (!state) return "ready";
    if (state.status === "idle") return "ready";
    if (state.status === "complete") return "completed";
    if (state.status === "stopped") return "stopped";
    if (state.phase === "refunding") return "refunding";
    return state.phase === "a_locked" || state.phase === "b_locked" || state.phase === "b_claimed" ? state.phase : "ready";
  }

  /* DOM helpers */
  function atomicEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function atomicStyles(el, styles) {
    Object.keys(styles).forEach(function (key) {
      el.style[key] = styles[key];
    });
    return el;
  }

  function atomicToneBox(tone, title, lines) {
    var map = {
      success: { border: "rgba(34, 197, 94, 0.35)", bg: "var(--success-bg)", color: "var(--success)" },
      warning: { border: "rgba(234, 179, 8, 0.4)", bg: "var(--warning-bg)", color: "var(--warning)" },
      error: { border: "rgba(239, 68, 68, 0.35)", bg: "var(--error-bg)", color: "var(--error)" },
      info: { border: "var(--border-strong)", bg: "var(--code-bg)", color: "var(--accent)" }
    };
    var pick = map[tone] || map.info;
    var box = atomicEl("div");
    atomicStyles(box, {
      marginTop: "12px",
      padding: "12px 14px",
      borderRadius: "var(--radius-sm)",
      border: "1px solid " + pick.border,
      background: pick.bg
    });
    var heading = atomicEl("strong", null, title);
    atomicStyles(heading, { color: pick.color, fontSize: "13px", display: "block" });
    box.appendChild(heading);
    (lines || []).forEach(function (line) {
      var p = atomicEl("p", null, line);
      atomicStyles(p, { color: "var(--text)", fontSize: "13px", lineHeight: "1.6", marginTop: "6px" });
      box.appendChild(p);
    });
    return box;
  }

  function atomicFormatNumber(value) {
    return Number(value).toFixed(4);
  }

  function initAtomicSwapLab(hostEl) {
    if (!hostEl || typeof document === "undefined") return null;
    var uid = "atomic-lab-" + (++ATOMIC_UID);
    var reduceMotion = !!(root && root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var scenarioKey = "happy";
    var revealTouched = false;
    var state = null;
    var playing = false;
    var timerId = null;

    hostEl.textContent = "";
    var shell = atomicEl("div");
    atomicStyles(shell, { display: "grid", gap: "16px", color: "var(--text)", minWidth: "0" });
    hostEl.appendChild(shell);

    var banner = atomicEl("div", "warning-box");
    atomicStyles(banner, { marginTop: "0" });
    var bannerTitle = atomicEl("p", null, "SIMULATION ONLY");
    atomicStyles(bannerTitle, { fontWeight: "700", color: "var(--warning)", marginBottom: "4px" });
    banner.appendChild(bannerTitle);
    banner.appendChild(atomicEl("p", null, "Dummy ledgers, dummy secret, fake SIM-BTC and SIM-ALT. No real funds, no real chains and no network requests. Nothing here is a real swap."));
    shell.appendChild(banner);

    /* Scenario preset card */
    var presetCard = atomicEl("section", "card");
    atomicStyles(presetCard, { marginBottom: "0" });
    presetCard.appendChild(atomicEl("h3", "card-title", "Scenario presets"));
    var presetGrid = atomicEl("div", "preset-grid");
    atomicStyles(presetGrid, { marginTop: "0" });
    var presetButtons = {};
    Object.keys(ATOMIC_SCENARIOS).forEach(function (key) {
      var scenario = ATOMIC_SCENARIOS[key];
      var btn = atomicEl("button", "btn-preset");
      btn.type = "button";
      btn.setAttribute("aria-pressed", "false");
      btn.appendChild(atomicEl("span", "preset-name", scenario.label));
      btn.appendChild(atomicEl("span", "preset-path", key === "happy" ? "24 / 12 blocks, normal fees" : scenario.description.split(".")[0] + "."));
      btn.addEventListener("click", function () { applyScenario(key); });
      presetButtons[key] = btn;
      presetGrid.appendChild(btn);
    });
    presetCard.appendChild(presetGrid);
    var presetDesc = atomicEl("p", "hint", "");
    presetDesc.setAttribute("aria-live", "polite");
    presetCard.appendChild(presetDesc);
    shell.appendChild(presetCard);

    /* Terms card */
    var termsCard = atomicEl("section", "card");
    atomicStyles(termsCard, { marginBottom: "0" });
    termsCard.appendChild(atomicEl("h3", "card-title", "Swap terms (simulation)"));
    var fieldsRow = atomicEl("div", "row");
    var secretLabel = atomicEl("label", null, "Demo secret (fake, for teaching)");
    secretLabel.htmlFor = uid + "-secret";
    var secretWrap = atomicEl("div");
    secretWrap.appendChild(secretLabel);
    var secretInput = atomicEl("input");
    secretInput.type = "text";
    secretInput.id = uid + "-secret";
    secretInput.autocomplete = "off";
    secretInput.spellcheck = false;
    secretInput.maxLength = 80;
    secretInput.setAttribute("aria-describedby", uid + "-secret-hint");
    secretWrap.appendChild(secretInput);
    var secretHint = atomicEl("span", "hint", "Shown on purpose. Never paste a real secret or seed phrase.");
    secretHint.id = uid + "-secret-hint";
    atomicStyles(secretHint, { fontSize: "11px", marginTop: "4px" });
    secretWrap.appendChild(secretHint);
    fieldsRow.appendChild(secretWrap);

    var revealLabel = atomicEl("label", null, "Value Alice reveals on claim");
    revealLabel.htmlFor = uid + "-reveal";
    var revealWrap = atomicEl("div");
    revealWrap.appendChild(revealLabel);
    var revealInput = atomicEl("input");
    revealInput.type = "text";
    revealInput.id = uid + "-reveal";
    revealInput.autocomplete = "off";
    revealInput.spellcheck = false;
    revealInput.maxLength = 80;
    revealInput.setAttribute("aria-describedby", uid + "-reveal-hint");
    revealWrap.appendChild(revealInput);
    var revealHint = atomicEl("span", "hint", "Claim succeeds only if this hashes to the same hashlock.");
    revealHint.id = uid + "-reveal-hint";
    atomicStyles(revealHint, { fontSize: "11px", marginTop: "4px" });
    revealWrap.appendChild(revealHint);
    fieldsRow.appendChild(revealWrap);

    var timelockALabel = atomicEl("label", null, "Chain A timelock (blocks)");
    timelockALabel.htmlFor = uid + "-lock-a";
    var timelockAWrap = atomicEl("div");
    timelockAWrap.appendChild(timelockALabel);
    var timelockAInput = atomicEl("input");
    timelockAInput.type = "number";
    timelockAInput.id = uid + "-lock-a";
    timelockAInput.min = "1";
    timelockAInput.max = "200";
    timelockAInput.step = "1";
    timelockAInput.inputMode = "numeric";
    timelockAWrap.appendChild(timelockAInput);
    var lockAHint = atomicEl("span", "hint", "Alice's refund window on Chain A.");
    atomicStyles(lockAHint, { fontSize: "11px", marginTop: "4px" });
    timelockAWrap.appendChild(lockAHint);
    fieldsRow.appendChild(timelockAWrap);

    var timelockBLabel = atomicEl("label", null, "Chain B timelock (blocks)");
    timelockBLabel.htmlFor = uid + "-lock-b";
    var timelockBWrap = atomicEl("div");
    timelockBWrap.appendChild(timelockBLabel);
    var timelockBInput = atomicEl("input");
    timelockBInput.type = "number";
    timelockBInput.id = uid + "-lock-b";
    timelockBInput.min = "1";
    timelockBInput.max = "200";
    timelockBInput.step = "1";
    timelockBInput.inputMode = "numeric";
    timelockBWrap.appendChild(timelockBInput);
    var lockBHint = atomicEl("span", "hint", "Bob's refund window on Chain B.");
    atomicStyles(lockBHint, { fontSize: "11px", marginTop: "4px" });
    timelockBWrap.appendChild(lockBHint);
    fieldsRow.appendChild(timelockBWrap);

    var feeLabel = atomicEl("label", null, "Network fee preset");
    feeLabel.htmlFor = uid + "-fee";
    var feeWrap = atomicEl("div");
    feeWrap.appendChild(feeLabel);
    var feeSelect = atomicEl("select");
    feeSelect.id = uid + "-fee";
    var feeNormal = atomicEl("option", null, "Normal confirmation time");
    feeNormal.value = "normal";
    var feeSpike = atomicEl("option", null, "Fee spike, slow confirmation");
    feeSpike.value = "spike";
    feeSelect.appendChild(feeNormal);
    feeSelect.appendChild(feeSpike);
    feeWrap.appendChild(feeSelect);
    var feeHint = atomicEl("span", "hint", "Mock fee levels change block delays, not real money.");
    atomicStyles(feeHint, { fontSize: "11px", marginTop: "4px" });
    feeWrap.appendChild(feeHint);
    fieldsRow.appendChild(feeWrap);

    termsCard.appendChild(fieldsRow);
    var safetyBox = atomicEl("div");
    termsCard.appendChild(safetyBox);

    var hashGrid = atomicEl("div");
    atomicStyles(hashGrid, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginTop: "14px" });
    var hashPanel = atomicEl("div");
    hashPanel.appendChild(atomicEl("div", "output-label", "Hashlock H = sha256(demo secret)"));
    var hashValue = atomicEl("div", "output-value", "");
    atomicStyles(hashValue, { marginTop: "0", fontSize: "12px" });
    hashPanel.appendChild(hashValue);
    hashGrid.appendChild(hashPanel);
    var revealPanel = atomicEl("div");
    revealPanel.appendChild(atomicEl("div", "output-label", "Hash of the reveal value"));
    var revealHashValue = atomicEl("div", "output-value", "");
    atomicStyles(revealHashValue, { marginTop: "0", fontSize: "12px" });
    revealPanel.appendChild(revealHashValue);
    var revealCheck = atomicEl("p", "hint", "");
    atomicStyles(revealCheck, { marginTop: "6px" });
    revealPanel.appendChild(revealCheck);
    hashGrid.appendChild(revealPanel);
    termsCard.appendChild(hashGrid);
    shell.appendChild(termsCard);

    /* Live state card */
    var liveCard = atomicEl("section", "card");
    atomicStyles(liveCard, { marginBottom: "0" });
    liveCard.appendChild(atomicEl("h3", "card-title", "Live simulated state"));
    var ledgersWrap = atomicEl("div");
    liveCard.appendChild(ledgersWrap);
    shell.appendChild(liveCard);

    /* Controls and timeline card */
    var stepCard = atomicEl("section", "card");
    atomicStyles(stepCard, { marginBottom: "0" });
    stepCard.appendChild(atomicEl("h3", "card-title", "Step timeline and controls"));
    var controls = atomicEl("div", "action-buttons");
    atomicStyles(controls, { marginTop: "0" });
    var startBtn = atomicEl("button", "btn-primary", "Start");
    startBtn.type = "button";
    var nextBtn = atomicEl("button", "btn-secondary", "Next Step");
    nextBtn.type = "button";
    var playBtn = atomicEl("button", "btn-secondary", "Play");
    playBtn.type = "button";
    var pauseBtn = atomicEl("button", "btn-secondary", "Pause");
    pauseBtn.type = "button";
    var resetBtn = atomicEl("button", "btn-secondary", "Reset");
    resetBtn.type = "button";
    [startBtn, nextBtn, playBtn, pauseBtn, resetBtn].forEach(function (btn) { controls.appendChild(btn); });
    stepCard.appendChild(controls);
    var statusRegion = atomicEl("p", "hint", "");
    statusRegion.setAttribute("role", "status");
    statusRegion.setAttribute("aria-live", "polite");
    statusRegion.setAttribute("aria-atomic", "true");
    atomicStyles(statusRegion, { color: "var(--text)", minHeight: "22px" });
    stepCard.appendChild(statusRegion);
    var timelineList = atomicEl("ol");
    atomicStyles(timelineList, { listStyle: "none", padding: "0", margin: "12px 0 0" });
    stepCard.appendChild(timelineList);
    shell.appendChild(stepCard);

    /* Notes card */
    var notesCard = atomicEl("section", "card");
    atomicStyles(notesCard, { marginBottom: "0" });
    notesCard.appendChild(atomicEl("h3", "card-title", "Notes and meaning"));
    var notesWrap = atomicEl("div");
    notesCard.appendChild(notesWrap);
    shell.appendChild(notesCard);

    function readTimelock(input) {
      if (String(input.value).trim() === "") return null;
      var n = Number(input.value);
      return atomicIsPositiveInt(n) ? n : null;
    }

    function buildConfigFromInputs() {
      var scenario = ATOMIC_SCENARIOS[scenarioKey] || ATOMIC_SCENARIOS.happy;
      var timelockA = readTimelock(timelockAInput);
      var timelockB = readTimelock(timelockBInput);
      return atomicBuildConfig({
        secret: secretInput.value,
        revealSecret: revealInput.value,
        timelockA: timelockA === null ? "" : timelockA,
        timelockB: timelockB === null ? "" : timelockB,
        feePreset: feeSelect.value === "spike" ? "spike" : "normal",
        aliceStalls: !!scenario.config.aliceStalls,
        scenarioKey: scenarioKey
      });
    }

    function stopPlayback() {
      playing = false;
      if (timerId !== null) {
        if (root && typeof root.clearInterval === "function") root.clearInterval(timerId);
        timerId = null;
      }
    }

    function applyScenario(key) {
      stopPlayback();
      scenarioKey = ATOMIC_SCENARIOS[key] ? key : "happy";
      var cfg = ATOMIC_SCENARIOS[scenarioKey].config;
      secretInput.value = cfg.secret;
      revealInput.value = cfg.revealSecret;
      revealTouched = cfg.revealSecret !== cfg.secret;
      timelockAInput.value = String(cfg.timelockA);
      timelockBInput.value = String(cfg.timelockB);
      feeSelect.value = cfg.feePreset;
      state = atomicCreateState(buildConfigFromInputs());
      render();
    }

    function resetFromInputs() {
      stopPlayback();
      state = atomicCreateState(buildConfigFromInputs());
      render();
    }

    function syncFromInputs() {
      if (!state || state.status !== "idle") return;
      stopPlayback();
      state = atomicCreateState(buildConfigFromInputs());
      render();
    }

    function onSecretInput() {
      if (!revealTouched) revealInput.value = secretInput.value;
      syncFromInputs();
    }

    function onRevealInput() {
      revealTouched = true;
      syncFromInputs();
    }

    secretInput.addEventListener("input", onSecretInput);
    revealInput.addEventListener("input", onRevealInput);
    [timelockAInput, timelockBInput].forEach(function (input) {
      input.addEventListener("input", syncFromInputs);
    });
    feeSelect.addEventListener("change", syncFromInputs);

    startBtn.addEventListener("click", function () {
      if (!state || state.status !== "idle" || atomicSetupErrors(state.config).length) return;
      stopPlayback();
      state = atomicStartSwap(state);
      render();
    });

    nextBtn.addEventListener("click", function () {
      if (!state || state.status !== "active" || playing) return;
      state = atomicNextStep(state);
      render();
    });

    function tick() {
      if (!playing || !state || state.status !== "active") {
        stopPlayback();
        render();
        return;
      }
      state = atomicNextStep(state);
      render();
      if (!state || state.status !== "active") stopPlayback();
    }

    playBtn.addEventListener("click", function () {
      if (!state || state.status === "complete" || state.status === "stopped") return;
      if (state.status === "idle") {
        if (atomicSetupErrors(state.config).length) return;
        state = atomicStartSwap(state);
      }
      if (!state || state.status !== "active") { render(); return; }
      playing = true;
      if (timerId !== null && root && typeof root.clearInterval === "function") root.clearInterval(timerId);
      timerId = root && typeof root.setInterval === "function" ? root.setInterval(tick, 1200) : null;
      render();
    });

    pauseBtn.addEventListener("click", function () {
      stopPlayback();
      render();
    });

    resetBtn.addEventListener("click", resetFromInputs);

    function renderSafety(config) {
      safetyBox.textContent = "";
      var validation = atomicValidateTimelocks(config.timelockA, config.timelockB);
      if (validation.errors.length) {
        var err = atomicEl("div", "error");
        validation.errors.forEach(function (message) { err.appendChild(atomicEl("p", null, message)); });
        safetyBox.appendChild(err);
        return;
      }
      if (validation.warnings.length) {
        var warn = atomicEl("div", "warning-box");
        var warnTitle = atomicEl("p", null, "Timelock safety check: unsafe");
        atomicStyles(warnTitle, { fontWeight: "700", color: "var(--warning)", marginBottom: "4px" });
        warn.appendChild(warnTitle);
        validation.warnings.forEach(function (message) { warn.appendChild(atomicEl("p", null, message)); });
        if (config.feePreset === "spike") {
          warn.appendChild(atomicEl("p", null, "Fee spike preset: confirmations are slower here. Keep a wider margin."));
        }
        safetyBox.appendChild(warn);
        return;
      }
      var ok = atomicEl("div", "success");
      var okTitle = atomicEl("p", null, "Timelock safety check: passed");
      atomicStyles(okTitle, { fontWeight: "700", color: "var(--success)", marginBottom: "4px" });
      ok.appendChild(okTitle);
      ok.appendChild(atomicEl("p", null, "Chain A outlasts Chain B by " + validation.gap + " blocks. Chain B has " + config.timelockB + " blocks for Alice to claim in this simulation."));
      safetyBox.appendChild(ok);
      if (config.feePreset === "spike") {
        var spike = atomicEl("div", "warning-box");
        spike.appendChild(atomicEl("p", null, "Fee spike preset: confirmations are slower here. A gap that looks safe can still fail if Bob's claim is delayed."));
        safetyBox.appendChild(spike);
      }
    }

    function renderTerms() {
      var config = state.config;
      renderSafety(config);
      if (!config.ethersAvailable) {
        hashValue.textContent = "Unavailable";
        atomicStyles(hashValue, { color: "var(--error)" });
        revealHashValue.textContent = "Unavailable";
        atomicStyles(revealHashValue, { color: "var(--text-muted)" });
        revealCheck.textContent = "ethers is not loaded, so the real hashlock cannot be computed. No swap can start.";
        revealCheck.style.color = "var(--error)";
      } else {
        if (config.expectedHash) {
          hashValue.textContent = config.expectedHash;
          atomicStyles(hashValue, { color: "var(--text)" });
        } else {
          hashValue.textContent = config.hashError || "Enter a demo secret.";
          atomicStyles(hashValue, { color: "var(--warning)" });
        }
        if (config.revealHash) {
          revealHashValue.textContent = config.revealHash;
          atomicStyles(revealHashValue, { color: "var(--text)" });
        } else {
          revealHashValue.textContent = config.hashError || "Unavailable";
          atomicStyles(revealHashValue, { color: "var(--text-muted)" });
        }
        if (config.expectedHash && config.revealHash && config.expectedHash === config.revealHash) {
          revealCheck.textContent = "Reveal value matches the hashlock. Alice's claim on Chain B can pass the hash check.";
          revealCheck.style.color = "var(--success)";
        } else if (config.expectedHash) {
          revealCheck.textContent = "Reveal value does not match the hashlock. Alice's claim on Chain B will fail.";
          revealCheck.style.color = "var(--warning)";
        } else {
          revealCheck.textContent = config.hashError || "Enter a demo secret first.";
          revealCheck.style.color = "var(--text-muted)";
        }
      }
    }

    function renderChainPanel(state, chain, label, roleText, timelock) {
      var panel = atomicEl("div");
      atomicStyles(panel, {
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-sm)",
        background: "var(--code-bg)",
        padding: "14px",
        minWidth: "0"
      });
      var head = atomicEl("div");
      atomicStyles(head, { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "10px" });
      head.appendChild(atomicEl("strong", null, label));
      head.appendChild(atomicEl("span", "badge", chain.asset));
      var stageText = chain.claimed ? "Claimed by " + chain.recipient : chain.refunded ? "Refunded to " + chain.recipient : chain.locked ? "HTLC locked" : "No lock";
      var stageColor = chain.claimed ? "var(--success)" : chain.refunded ? "var(--warning)" : chain.locked ? "var(--accent)" : "var(--text-muted)";
      var stageBadge = atomicEl("span", "badge", stageText);
      stageBadge.style.color = stageColor;
      head.appendChild(stageBadge);
      panel.appendChild(head);

      panel.appendChild(atomicEl("div", "output-label", "Block height"));
      var heightValue = atomicEl("div", "output-value", String(chain.height));
      atomicStyles(heightValue, { marginTop: "0", padding: "8px 10px", fontSize: "12px" });
      panel.appendChild(heightValue);

      panel.appendChild(atomicEl("div", "output-label", "Locked funds now"));
      atomicStyles(panel.lastChild, { marginTop: "10px" });
      var lockedValue = atomicEl("div", "output-value", atomicFormatNumber(chain.locked) + " " + chain.asset);
      atomicStyles(lockedValue, { marginTop: "0", padding: "8px 10px", fontSize: "12px", color: chain.locked ? "var(--warning)" : "var(--text-muted)" });
      panel.appendChild(lockedValue);

      if (chain.lockBlock !== null) {
        var lockLine = atomicEl("p", "hint", "Locked at block " + chain.lockBlock + ". Refund opens at block " + chain.expiry + ".");
        atomicStyles(lockLine, { marginTop: "8px", fontSize: "12px" });
        panel.appendChild(lockLine);
        var remaining = Math.max(0, chain.expiry - chain.height);
        var countdownText;
        if (chain.claimed) countdownText = "Claimed at block " + chain.claimBlock + ". Timelock no longer matters.";
        else if (chain.refunded) countdownText = "Refunded at block " + chain.refundBlock + ". Timelock closed.";
        else if (remaining > 0) countdownText = "Timelock: " + remaining + " blocks until refund opens.";
        else countdownText = "Timelock expired. Refund is open if funds are still locked.";
        var countdown = atomicEl("p", "hint", countdownText);
        atomicStyles(countdown, { marginTop: "4px", fontSize: "12px", color: remaining > 0 || chain.claimed || chain.refunded ? "var(--text-muted)" : "var(--warning)" });
        panel.appendChild(countdown);
        var barOuter = atomicEl("div");
        atomicStyles(barOuter, { height: "8px", background: "var(--surface)", borderRadius: "999px", overflow: "hidden", marginTop: "6px", border: "1px solid var(--border)" });
        var pct = chain.claimed || chain.refunded ? 0 : Math.max(0, Math.min(100, (remaining / Math.max(1, timelock)) * 100));
        var barInner = atomicEl("div");
        atomicStyles(barInner, {
          height: "100%",
          width: pct + "%",
          background: remaining > 0 ? "var(--accent)" : "var(--warning)",
          transition: reduceMotion ? "none" : "width 0.35s ease"
        });
        barOuter.appendChild(barInner);
        panel.appendChild(barOuter);

        panel.appendChild(atomicEl("div", "output-label", "Hashlock on this chain"));
        atomicStyles(panel.lastChild, { marginTop: "10px" });
        var chainHash = atomicEl("div", "output-value", chain.lockHash || "none");
        atomicStyles(chainHash, { marginTop: "0", padding: "8px 10px", fontSize: "11px", wordBreak: "break-all" });
        panel.appendChild(chainHash);
      } else {
        var noneLine = atomicEl("p", "hint", "No hashlock on this chain yet.");
        atomicStyles(noneLine, { marginTop: "8px", fontSize: "12px" });
        panel.appendChild(noneLine);
      }

      var roleLine = atomicEl("p", "hint", roleText);
      atomicStyles(roleLine, { marginTop: "8px", fontSize: "12px" });
      panel.appendChild(roleLine);
      return panel;
    }

    function renderWallet(name, balances) {
      var box = atomicEl("div");
      atomicStyles(box, { border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "12px", background: "var(--surface)", minWidth: "0" });
      box.appendChild(atomicEl("strong", null, name));
      var btc = atomicEl("div", null, "SIM-BTC: " + atomicFormatNumber(balances["SIM-BTC"]));
      var alt = atomicEl("div", null, "SIM-ALT: " + atomicFormatNumber(balances["SIM-ALT"]));
      [btc, alt].forEach(function (line) {
        atomicStyles(line, { fontFamily: "var(--mono)", fontSize: "12px", marginTop: "8px", wordBreak: "break-word" });
        box.appendChild(line);
      });
      return box;
    }

    function renderLedgers() {
      ledgersWrap.textContent = "";
      var chains = atomicEl("div");
      atomicStyles(chains, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" });
      chains.appendChild(renderChainPanel(
        state,
        state.chainA,
        "SIM Chain A",
        state.chainA.claimed ? "Bob claimed with the revealed secret." : state.chainA.refunded ? "Alice refunded after timeout." : "Alice's lock. Bob can claim only before expiry.",
        state.config.timelockA
      ));
      chains.appendChild(renderChainPanel(
        state,
        state.chainB,
        "SIM Chain B",
        state.chainB.claimed ? "Alice claimed by revealing the secret." : state.chainB.refunded ? "Bob refunded after timeout." : "Bob's lock. Alice can claim only before expiry.",
        state.config.timelockB
      ));
      ledgersWrap.appendChild(chains);

      var visibility = atomicEl("div");
      atomicStyles(visibility, {
        marginTop: "12px",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-sm)",
        padding: "12px 14px",
        background: "var(--code-bg)"
      });
      visibility.appendChild(atomicEl("strong", null, "Secret and hash visibility"));
      var hashPublic = atomicEl("p", "hint", "Hash H is public on both chains. It proves the claim condition without showing the secret.");
      var aliceKnows = atomicEl("p", "hint", "Alice knows the secret S: yes. She chose the demo value.");
      var bobLine;
      if (state.secretRevealed) {
        bobLine = "Bob knows the secret S: yes. Alice revealed it on Chain B at block " + state.revealedBlock + ".";
      } else if (state.revealAttempt !== null) {
        bobLine = "Bob knows the secret S: no. Alice tried to reveal \"" + state.revealAttempt + "\" on Chain B, but the hashlock rejected it.";
      } else {
        bobLine = "Bob knows the secret S: no. He only sees the hash until Alice claims Chain B.";
      }
      var bobKnows = atomicEl("p", "hint", bobLine);
      [hashPublic, aliceKnows, bobKnows].forEach(function (line) {
        atomicStyles(line, { marginTop: "4px", fontSize: "12px", wordBreak: "break-word" });
        visibility.appendChild(line);
      });
      ledgersWrap.appendChild(visibility);

      var walletsGrid = atomicEl("div");
      atomicStyles(walletsGrid, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginTop: "12px" });
      walletsGrid.appendChild(renderWallet("Alice's wallet", state.balances.alice));
      walletsGrid.appendChild(renderWallet("Bob's wallet", state.balances.bob));
      ledgersWrap.appendChild(walletsGrid);
      var walletHint = atomicEl("p", "hint", "Wallet balances do not include funds locked in a hashlock.");
      atomicStyles(walletHint, { fontSize: "12px" });
      ledgersWrap.appendChild(walletHint);
    }

    function timelineRows() {
      var rows = ATOMIC_STEPS.map(function (step) {
        return { id: step.id, title: step.title, detail: step.detail, step: state.steps[step.id] };
      });
      [
        { id: "refundB", title: "Timeout path: Bob refunds Chain B", detail: "If Chain B is still locked after its timelock, Bob can take back 1.0000 SIM-ALT." },
        { id: "refundA", title: "Timeout path: Alice refunds Chain A", detail: "If Chain A is still locked after its timelock, Alice can take back 1.0000 SIM-BTC." }
      ].forEach(function (extra) {
        if (state.steps[extra.id] && state.steps[extra.id].status !== "not_needed") {
          rows.push({ id: extra.id, title: extra.title, detail: extra.detail, step: state.steps[extra.id] });
        }
      });
      return rows;
    }

    function renderTimeline() {
      timelineList.textContent = "";
      var currentId = atomicCurrentStepId(state);
      var rows = timelineRows();
      rows.forEach(function (row, index) {
        var step = row.step || { status: "pending", note: "" };
        var isCurrent = step.status === "pending" && row.id === currentId;
        var statusLabel = step.status === "done" ? "DONE" : step.status === "failed" ? "FAILED" : step.status === "skipped" ? "SKIPPED" : isCurrent ? "NOW" : "PENDING";
        var statusColor = step.status === "done" ? "var(--success)" : step.status === "failed" ? "var(--error)" : step.status === "skipped" ? "var(--text-subtle)" : isCurrent ? "var(--accent)" : "var(--text-muted)";
        var item = atomicEl("li");
        atomicStyles(item, {
          display: "flex",
          gap: "10px",
          alignItems: "flex-start",
          padding: "10px 0",
          borderBottom: index === rows.length - 1 ? "none" : "1px solid var(--border)",
          opacity: step.status === "skipped" ? "0.65" : "1"
        });
        var dot = atomicEl("span", "badge", String(index + 1));
        atomicStyles(dot, { flexShrink: "0", minWidth: "26px", textAlign: "center", color: statusColor });
        item.appendChild(dot);
        var copy = atomicEl("div");
        atomicStyles(copy, { flex: "1", minWidth: "0" });
        var titleLine = atomicEl("div");
        atomicStyles(titleLine, { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" });
        titleLine.appendChild(atomicEl("strong", null, row.title));
        var statusBadge = atomicEl("span", "badge", statusLabel);
        statusBadge.style.color = statusColor;
        titleLine.appendChild(statusBadge);
        copy.appendChild(titleLine);
        var detail = atomicEl("p", "hint", row.detail);
        atomicStyles(detail, { marginTop: "4px", fontSize: "12px" });
        copy.appendChild(detail);
        if (step.note) {
          var note = atomicEl("p", "hint", step.note);
          atomicStyles(note, { marginTop: "4px", fontSize: "12px", color: statusColor });
          copy.appendChild(note);
        }
        item.appendChild(copy);
        timelineList.appendChild(item);
      });
    }

    function renderNotes() {
      notesWrap.textContent = "";
      if (state.outcome) {
        var lines = [state.outcome.summary, state.outcome.why];
        notesWrap.appendChild(atomicToneBox(state.outcome.tone, "Outcome: " + state.outcome.title, lines));
      }
      var note = ATOMIC_STEP_NOTES[atomicNoteKey(state)] || ATOMIC_STEP_NOTES.ready;
      var heading = atomicEl("h4", null, note.title);
      atomicStyles(heading, { marginTop: "14px", fontSize: "13px", color: "var(--text)" });
      notesWrap.appendChild(heading);
      var proves = atomicEl("p", null);
      var provesLabel = atomicEl("strong", null, "What this proves: ");
      proves.appendChild(provesLabel);
      proves.appendChild(document.createTextNode(note.proves));
      atomicStyles(proves, { marginTop: "6px", fontSize: "13px", lineHeight: "1.6", color: "var(--text-muted)" });
      notesWrap.appendChild(proves);
      var fails = atomicEl("p", null);
      var failsLabel = atomicEl("strong", null, "If it does not happen: ");
      fails.appendChild(failsLabel);
      fails.appendChild(document.createTextNode(note.ifNot));
      atomicStyles(fails, { marginTop: "6px", fontSize: "13px", lineHeight: "1.6", color: "var(--text-muted)" });
      notesWrap.appendChild(fails);

      var riskBox = atomicEl("div", "warning-box");
      var riskTitle = atomicEl("p", null, "Atomic does not mean risk free");
      atomicStyles(riskTitle, { fontWeight: "700", color: "var(--warning)", marginBottom: "4px" });
      riskBox.appendChild(riskTitle);
      riskBox.appendChild(atomicEl("p", null, ATOMIC_RISK_NOTE));
      notesWrap.appendChild(riskBox);
    }

    function renderControls() {
      var setupErrors = atomicSetupErrors(state.config);
      var status = state.status;
      var canStart = status === "idle" && setupErrors.length === 0;
      var canStep = status === "active" && !playing;
      var canPlay = (status === "active" || (status === "idle" && setupErrors.length === 0)) && !playing;
      var canPause = playing;
      startBtn.disabled = !canStart;
      nextBtn.disabled = !canStep;
      playBtn.disabled = !canPlay;
      pauseBtn.disabled = !canPause;
      startBtn.setAttribute("aria-disabled", String(startBtn.disabled));
      nextBtn.setAttribute("aria-disabled", String(nextBtn.disabled));
      playBtn.setAttribute("aria-disabled", String(playBtn.disabled));
      pauseBtn.setAttribute("aria-disabled", String(pauseBtn.disabled));

      var inputsDisabled = status !== "idle";
      [secretInput, revealInput, timelockAInput, timelockBInput, feeSelect].forEach(function (input) {
        input.disabled = inputsDisabled;
      });
      Object.keys(presetButtons).forEach(function (key) {
        var btn = presetButtons[key];
        var selected = key === scenarioKey;
        btn.setAttribute("aria-pressed", String(selected));
        btn.style.borderColor = selected ? "var(--accent)" : "var(--border)";
        btn.style.boxShadow = selected ? "0 0 0 1px var(--accent-soft)" : "none";
        btn.disabled = false;
      });
      var scenario = ATOMIC_SCENARIOS[scenarioKey] || ATOMIC_SCENARIOS.happy;
      presetDesc.textContent = scenario.description + (status !== "idle" ? " Press Reset or choose a preset to start again with changed terms." : "");

      var statusText;
      if (setupErrors.length > 0 && status === "idle" && !state.lastAction) {
        statusText = "Not ready: " + setupErrors[0];
      } else if (state.lastAction) {
        statusText = state.lastAction.title + ": " + state.lastAction.text;
      } else {
        statusText = "Ready. Press Start to let Alice lock Chain A. Editing the fields keeps the selected script.";
      }
      statusRegion.textContent = statusText;
      statusRegion.style.color = state.lastAction && state.lastAction.tone === "error" ? "var(--error)" : state.lastAction && state.lastAction.tone === "success" ? "var(--success)" : "var(--text)";
    }

    function render() {
      if (!state) return;
      renderTerms();
      renderLedgers();
      renderTimeline();
      renderNotes();
      renderControls();
    }

    applyScenario("happy");

    return {
      reset: resetFromInputs,
      getState: function () { return atomicClone(state); }
    };
  }

  var api = {
    initAtomicSwapLab: initAtomicSwapLab,
    atomicHashText: atomicHashText,
    atomicValidateTimelocks: atomicValidateTimelocks,
    atomicBuildConfig: atomicBuildConfig,
    atomicSetupErrors: atomicSetupErrors,
    atomicCreateState: atomicCreateState,
    atomicStartSwap: atomicStartSwap,
    atomicNextStep: atomicNextStep,
    atomicCurrentStepId: atomicCurrentStepId,
    ATOMIC_SCENARIOS: ATOMIC_SCENARIOS,
    ATOMIC_STEPS: ATOMIC_STEPS,
    ATOMIC_MIN_GAP: ATOMIC_MIN_GAP,
    ATOMIC_MIN_B_TIMELOCK: ATOMIC_MIN_B_TIMELOCK,
    ATOMIC_DELTAS: ATOMIC_DELTAS,
    ATOMIC_RISK_NOTE: ATOMIC_RISK_NOTE
  };

  if (root) {
    root.initAtomicSwapLab = initAtomicSwapLab;
    root.atomicHashText = api.atomicHashText;
    root.atomicValidateTimelocks = api.atomicValidateTimelocks;
    root.atomicBuildConfig = api.atomicBuildConfig;
    root.atomicSetupErrors = api.atomicSetupErrors;
    root.atomicCreateState = api.atomicCreateState;
    root.atomicStartSwap = api.atomicStartSwap;
    root.atomicNextStep = api.atomicNextStep;
    root.atomicCurrentStepId = api.atomicCurrentStepId;
    root.ATOMIC_SCENARIOS = ATOMIC_SCENARIOS;
    root.ATOMIC_STEPS = ATOMIC_STEPS;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
