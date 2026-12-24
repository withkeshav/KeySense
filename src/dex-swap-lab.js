/* KeySense mock AMM and DEX teaching simulator.
 * Classic script. No modules, no network, no storage, no real tokens.
 * Pure state helpers are exposed for Node tests and for the browser UI. */
(function (root) {
  "use strict";

  var DEX_INITIAL_BLOCK = 100;
  var DEX_DEFAULT_FEE_PCT = 0.3;
  var DEX_EPSILON = 1e-9;
  var DEX_UID = 0;

  var DEX_SCENARIOS = {
    normal: {
      label: "Normal swap",
      tag: "Deep pool, 25 SIM-A swap",
      description: "A small swap in a deep pool. Approve SIM-A first, then submit the swap and mine the next block.",
      config: {
        reserveA: 10000,
        reserveB: 10000,
        amountIn: 25,
        feePct: DEX_DEFAULT_FEE_PCT,
        slippagePct: 1.0,
        deadlineBlocks: 20,
        userBalanceA: 100,
        userBalanceB: 0,
        approvalMode: "exact",
        initialAllowance: "none",
        tokenTrust: "verified",
        sandwichFrontRunA: 0
      }
    },
    lowLiquidity: {
      label: "Low liquidity / high impact",
      tag: "500 / 500 pool, 20% slippage",
      description: "A shallow pool of 500 SIM-A and 500 SIM-B. A 100 SIM-A trade moves the price a lot. Slippage is set wide at 20 percent, so the swap can confirm at a much worse price.",
      config: {
        reserveA: 500,
        reserveB: 500,
        amountIn: 100,
        feePct: DEX_DEFAULT_FEE_PCT,
        slippagePct: 20,
        deadlineBlocks: 20,
        userBalanceA: 200,
        userBalanceB: 0,
        approvalMode: "exact",
        initialAllowance: "none",
        tokenTrust: "verified",
        sandwichFrontRunA: 0
      }
    },
    slippageTooLow: {
      label: "Slippage too low",
      tag: "0.1% tolerance, high impact",
      description: "Slippage is set to 0.1 percent. Price impact is about 1.28 percent, above the limit, so the mock router reverts before moving funds.",
      config: {
        reserveA: 10000,
        reserveB: 10000,
        amountIn: 100,
        feePct: DEX_DEFAULT_FEE_PCT,
        slippagePct: 0.1,
        deadlineBlocks: 20,
        userBalanceA: 200,
        userBalanceB: 0,
        approvalMode: "exact",
        initialAllowance: "none",
        tokenTrust: "verified",
        sandwichFrontRunA: 0
      }
    },
    expiredDeadline: {
      label: "Expired deadline",
      tag: "Deadline at current block",
      description: "The deadline is block 100, the current block. Any swap mined after that reverts, even with enough balance and approval.",
      config: {
        reserveA: 10000,
        reserveB: 10000,
        amountIn: 25,
        feePct: DEX_DEFAULT_FEE_PCT,
        slippagePct: 1.0,
        deadlineBlocks: 0,
        userBalanceA: 100,
        userBalanceB: 0,
        approvalMode: "exact",
        initialAllowance: "none",
        tokenTrust: "verified",
        sandwichFrontRunA: 0
      }
    },
    sandwich: {
      label: "Sandwich attack (MEV)",
      tag: "500 SIM-A front-run, 10% slippage",
      description: "A mock attacker sees your pending swap. They front-run with 500 SIM-A, you confirm at a worse price because slippage is 10 percent, then they back-run for profit. Lower slippage and run again to see a revert instead.",
      config: {
        reserveA: 10000,
        reserveB: 10000,
        amountIn: 100,
        feePct: DEX_DEFAULT_FEE_PCT,
        slippagePct: 10,
        deadlineBlocks: 20,
        userBalanceA: 200,
        userBalanceB: 0,
        approvalMode: "exact",
        initialAllowance: "none",
        tokenTrust: "verified",
        sandwichFrontRunA: 500
      }
    },
    fakeToken: {
      label: "Fake token + unlimited approval",
      tag: "Unverified copy, infinite allowance",
      description: "The token is marked as an unverified copy and an unlimited approval is already active. The lab stops the swap and explains why the approval is still dangerous and still active.",
      config: {
        reserveA: 10000,
        reserveB: 10000,
        amountIn: 25,
        feePct: DEX_DEFAULT_FEE_PCT,
        slippagePct: 1.0,
        deadlineBlocks: 20,
        userBalanceA: 100,
        userBalanceB: 0,
        approvalMode: "infinite",
        initialAllowance: "infinite",
        tokenTrust: "unverified",
        sandwichFrontRunA: 0
      }
    }
  };

  function dexClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function dexNum(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }

  function dexNormalizeConfig(raw) {
    raw = raw || {};
    return {
      scenarioKey: raw.scenarioKey || "normal",
      reserveA: Math.max(0, dexNum(raw.reserveA, 10000)),
      reserveB: Math.max(0, dexNum(raw.reserveB, 10000)),
      amountIn: Math.max(0, dexNum(raw.amountIn, 25)),
      feePct: Math.max(0, dexNum(raw.feePct, DEX_DEFAULT_FEE_PCT)),
      slippagePct: Math.max(0, dexNum(raw.slippagePct, 1)),
      deadlineBlocks: Math.max(0, Math.floor(dexNum(raw.deadlineBlocks, 20))),
      userBalanceA: Math.max(0, dexNum(raw.userBalanceA, 100)),
      userBalanceB: Math.max(0, dexNum(raw.userBalanceB, 0)),
      approvalMode: raw.approvalMode === "infinite" ? "infinite" : "exact",
      initialAllowance: raw.initialAllowance === "infinite" ? "infinite" : raw.initialAllowance === "exact" ? "exact" : "none",
      initialAllowanceAmount: raw.initialAllowanceAmount === undefined || raw.initialAllowanceAmount === null ? null : dexNum(raw.initialAllowanceAmount, null),
      tokenTrust: raw.tokenTrust === "unverified" ? "unverified" : "verified",
      sandwichFrontRunA: Math.max(0, dexNum(raw.sandwichFrontRunA, 0))
    };
  }

  function dexComputeQuote(params) {
    params = params || {};
    var reserveIn = Number(params.reserveIn);
    var reserveOut = Number(params.reserveOut);
    var amountIn = Number(params.amountIn);
    var feePct = Number(params.feePct);
    var slippagePct = Number(params.slippagePct);
    if (!isFinite(reserveIn) || !isFinite(reserveOut) || reserveIn <= 0 || reserveOut <= 0) {
      return { ok: false, error: "Pool reserves must be greater than zero." };
    }
    if (!isFinite(amountIn) || amountIn <= 0) {
      return { ok: false, error: "Enter an amount greater than zero." };
    }
    if (!isFinite(feePct) || feePct < 0 || feePct >= 100) {
      return { ok: false, error: "Fee must be 0 or more and less than 100 percent." };
    }
    if (!isFinite(slippagePct) || slippagePct < 0 || slippagePct > 100) {
      return { ok: false, error: "Slippage must be between 0 and 100 percent." };
    }
    var feeRate = feePct / 100;
    var effectiveIn = amountIn * (1 - feeRate);
    var amountOut = (effectiveIn * reserveOut) / (reserveIn + effectiveIn);
    var spotPrice = reserveOut / reserveIn;
    var executionPrice = amountOut / amountIn;
    var priceImpactPct = spotPrice > 0 ? Math.max(0, (1 - (executionPrice / spotPrice)) * 100) : 0;
    var minReceived = amountOut * (1 - (slippagePct / 100));
    var poolSharePct = (amountIn / reserveIn) * 100;
    var newReserveIn = reserveIn + amountIn;
    var newReserveOut = reserveOut - amountOut;
    return {
      ok: true,
      reserveIn: reserveIn,
      reserveOut: reserveOut,
      amountIn: amountIn,
      feePct: feePct,
      feeRate: feeRate,
      feeAmountIn: amountIn * feeRate,
      effectiveIn: effectiveIn,
      amountOut: amountOut,
      spotPrice: spotPrice,
      executionPrice: executionPrice,
      priceImpactPct: priceImpactPct,
      slippagePct: slippagePct,
      minReceived: minReceived,
      poolSharePct: poolSharePct,
      newReserveIn: newReserveIn,
      newReserveOut: newReserveOut,
      kBefore: reserveIn * reserveOut,
      kAfter: newReserveIn * newReserveOut,
      newSpotPrice: newReserveOut / newReserveIn
    };
  }

  function dexAllowanceCovers(allowance, amount) {
    if (!allowance) return false;
    if (allowance.type === "infinite") return true;
    if (allowance.type !== "exact") return false;
    var have = Number(allowance.amount);
    var need = Number(amount);
    return isFinite(have) && isFinite(need) && have + 1e-9 >= need;
  }

  function dexInitialAllowance(config) {
    if (config.initialAllowance === "infinite") return { type: "infinite", amount: null };
    if (config.initialAllowance === "exact") {
      var exact = config.initialAllowanceAmount !== null ? config.initialAllowanceAmount : config.amountIn;
      if (exact > 0) return { type: "exact", amount: exact };
    }
    return { type: "none", amount: 0 };
  }

  function dexCreateState(rawConfig) {
    var config = dexNormalizeConfig(rawConfig);
    var allowance = dexInitialAllowance(config);
    return {
      status: "idle",
      mockBlock: DEX_INITIAL_BLOCK,
      startBlock: DEX_INITIAL_BLOCK,
      deadlineBlock: DEX_INITIAL_BLOCK + config.deadlineBlocks,
      config: config,
      reserves: { a: config.reserveA, b: config.reserveB },
      balances: { userA: config.userBalanceA, userB: config.userBalanceB },
      allowance: allowance,
      pending: null,
      outcome: null,
      sandwich: null,
      lastAction: null
    };
  }

  function dexUpdateConfig(state, patch) {
    if (!state) return state;
    var s = dexClone(state);
    if (s.status !== "idle") return s;
    patch = patch || {};
    ["amountIn", "feePct", "slippagePct"].forEach(function (key) {
      if (patch[key] !== undefined) {
        var n = Number(patch[key]);
        if (isFinite(n) && n >= 0) s.config[key] = n;
      }
    });
    if (patch.deadlineBlocks !== undefined) {
      var d = Number(patch.deadlineBlocks);
      if (isFinite(d) && d >= 0) {
        var nextDeadlineBlocks = Math.floor(d);
        if (nextDeadlineBlocks !== s.config.deadlineBlocks) {
          s.config.deadlineBlocks = nextDeadlineBlocks;
          s.deadlineBlock = s.mockBlock + s.config.deadlineBlocks;
        }
      }
    }
    if (patch.approvalMode === "exact" || patch.approvalMode === "infinite") {
      s.config.approvalMode = patch.approvalMode;
    }
    return s;
  }

  function dexApprove(state, mode) {
    if (!state) return state;
    var s = dexClone(state);
    if (s.status !== "idle") return s;
    var amount = Number(s.config.amountIn);
    if (!isFinite(amount) || amount <= 0) {
      s.lastAction = { tone: "error", title: "Cannot approve", text: "Enter an amount greater than zero first." };
      return s;
    }
    var pick = mode === "infinite" ? "infinite" : mode === "exact" ? "exact" : s.config.approvalMode;
    s.config.approvalMode = pick;
    if (pick === "infinite") {
      s.allowance = { type: "infinite", amount: null };
    } else {
      s.allowance = { type: "exact", amount: amount };
    }
    s.mockBlock += 1;
    s.outcome = null;
    s.pending = null;
    s.lastAction = pick === "infinite" ? {
      tone: "warning",
      kind: "approval",
      title: "Unlimited approval active",
      text: "The mock router can now move any amount of your SIM-A without asking again. This approval stays active until a revoke transaction sets it to zero."
    } : {
      tone: "info",
      kind: "approval",
      title: "Exact approval set",
      text: "The mock router may move up to " + dexFormatAmount(amount, 6) + " SIM-A. Approval does not swap tokens or change pool reserves."
    };
    return s;
  }

  function dexRevokeApproval(state) {
    if (!state) return state;
    var s = dexClone(state);
    if (s.status !== "idle") return s;
    if (s.allowance.type === "none") {
      s.lastAction = { tone: "info", kind: "revoke", title: "Nothing to revoke", text: "The mock allowance is already zero." };
      return s;
    }
    s.allowance = { type: "none", amount: 0 };
    s.mockBlock += 1;
    s.outcome = null;
    s.pending = null;
    s.lastAction = {
      tone: "info",
      kind: "revoke",
      title: "Mock approval revoked",
      text: "A separate revoke transaction set the allowance to zero. Disconnecting a wallet or closing a page would not do this."
    };
    return s;
  }

  function dexAdvanceTime(state, blocks) {
    if (!state) return state;
    var s = dexClone(state);
    if (s.status !== "idle") return s;
    var n = Math.floor(Number(blocks));
    if (!isFinite(n) || n < 1) return s;
    s.mockBlock += n;
    var passed = s.mockBlock >= s.deadlineBlock;
    s.lastAction = {
      tone: passed ? "warning" : "info",
      kind: "time",
      title: "Mock time advanced",
      text: "Mock block is now " + s.mockBlock + ". Deadline block is " + s.deadlineBlock + (passed ? ". A swap mined from now will revert as expired." : ".")
    };
    return s;
  }

  function dexSubmitSwap(state) {
    if (!state) return state;
    var s = dexClone(state);
    if (s.status !== "idle") return s;
    var q = dexComputeQuote({
      reserveIn: s.reserves.a,
      reserveOut: s.reserves.b,
      amountIn: s.config.amountIn,
      feePct: s.config.feePct,
      slippagePct: s.config.slippagePct
    });
    if (!q.ok) {
      s.lastAction = { tone: "error", title: "Cannot submit", text: q.error };
      return s;
    }
    s.pending = {
      submittedBlock: s.mockBlock,
      deadlineBlock: s.deadlineBlock,
      amountIn: s.config.amountIn,
      feePct: s.config.feePct,
      slippagePct: s.config.slippagePct,
      tokenTrust: s.config.tokenTrust,
      frontRunA: s.config.sandwichFrontRunA || 0,
      quote: q,
      minReceived: q.minReceived
    };
    s.status = "pending";
    s.outcome = null;
    s.sandwich = null;
    s.lastAction = {
      tone: "info",
      title: "Swap pending in mempool",
      text: "Submitted at block " + s.mockBlock + ". Waiting for the next block. Balances and pool reserves have not changed yet."
    };
    return s;
  }

  function dexSpendExactAllowance(state, amount) {
    if (state.allowance.type !== "exact") return;
    var left = state.allowance.amount - amount;
    if (left > 1e-9) state.allowance = { type: "exact", amount: left };
    else state.allowance = { type: "none", amount: 0 };
  }

  function dexSetRevert(state, pending, reason, tone, title, summary, explanation, extra) {
    state.status = "reverted";
    state.pending = null;
    state.outcome = {
      kind: "revert",
      reason: reason,
      tone: tone,
      title: title,
      summary: summary,
      explanation: explanation,
      block: state.mockBlock,
      quote: pending.quote,
      minReceived: pending.minReceived,
      sandwich: extra && extra.sandwich ? extra.sandwich : null
    };
    state.lastAction = { tone: tone, title: title, text: summary };
    return state;
  }

  function dexSetConfirm(state, pending, actualQuote, sandwich, tone, title, summary, explanation) {
    state.status = "confirmed";
    state.pending = null;
    state.outcome = {
      kind: "confirmed",
      reason: sandwich && sandwich.attacked ? "sandwich" : "confirmed",
      tone: tone,
      title: title,
      summary: summary,
      explanation: explanation,
      block: state.mockBlock,
      quote: pending.quote,
      actualQuote: actualQuote,
      minReceived: pending.minReceived,
      sandwich: sandwich || null
    };
    state.lastAction = { tone: tone, title: title, text: summary };
    return state;
  }

  function dexProfitText(value) {
    var abs = Math.abs(value);
    if (value < 0) return "a loss of " + dexFormatAmount(abs, 6) + " SIM-A";
    return "a profit of " + dexFormatAmount(value, 6) + " SIM-A";
  }

  function dexMinePending(state) {
    if (!state) return state;
    var s = dexClone(state);
    if (s.status !== "pending" || !s.pending) return s;
    var p = s.pending;
    s.mockBlock += 1;
    var mineBlock = s.mockBlock;

    if (mineBlock > p.deadlineBlock) {
      return dexSetRevert(
        s, p, "deadline_expired", "error", "Reverted: deadline expired",
        "Mined at block " + mineBlock + ", after deadline block " + p.deadlineBlock + ". Your balances and pool reserves are unchanged.",
        "A DEX router checks the deadline so a stale trade cannot execute much later. On a real chain, a reverted transaction would still cost gas."
      );
    }

    if (p.tokenTrust === "unverified") {
      var approvalNote = s.allowance.type === "infinite" ? " The unlimited approval is still active." : "";
      return dexSetRevert(
        s, p, "unverified_token", "warning", "Stopped: unverified token",
        "This token is marked as an unverified copy. The swap did not run and pool reserves did not change." + approvalNote,
        "A fake token can use the same name or symbol as a real one. Do not approve a token you have not checked. Unlimited approval to a bad token or spender can put approved assets at risk. Disconnecting does not revoke an approval; a separate revoke transaction is needed to set it to zero."
      );
    }

    if (!dexAllowanceCovers(s.allowance, p.amountIn)) {
      return dexSetRevert(
        s, p, "allowance_not_approved", "error", "Reverted: allowance not approved",
        "The mock router has no allowance to move your SIM-A. Your balances and pool reserves are unchanged.",
        "Approve SIM-A first. An ERC-20 style token rejects a transfer above the allowance. Approval is a separate transaction and does not swap your tokens. Unlimited approval stays active until revoked."
      );
    }

    if (s.balances.userA + 1e-9 < p.amountIn) {
      return dexSetRevert(
        s, p, "insufficient_balance", "error", "Reverted: insufficient balance",
        "Your wallet has " + dexFormatAmount(s.balances.userA, 6) + " SIM-A, less than the " + dexFormatAmount(p.amountIn, 6) + " SIM-A swap amount. Balances and reserves are unchanged.",
        "The token transfer cannot be made. Lower the amount or use a wallet with enough SIM-A. On a real chain, a reverted transaction would still cost gas."
      );
    }

    if (p.quote.priceImpactPct > p.slippagePct + DEX_EPSILON) {
      return dexSetRevert(
        s, p, "price_impact_above_tolerance", "error", "Reverted: price impact above slippage",
        "Price impact is " + dexFormatAmount(p.quote.priceImpactPct, 2) + "%, above your " + dexFormatAmount(p.slippagePct, 2) + "% slippage limit. The mock router reverted before moving funds.",
        "This lab treats your slippage tolerance as a cap on all-in price impact and as the minimum received limit. Raise tolerance only if you accept a worse price, or use a deeper pool. Higher slippage also makes sandwiching easier."
      );
    }

    var reserves = { a: s.reserves.a, b: s.reserves.b };
    var actualQuote = null;
    var frontOutB = 0;
    var sandwich = null;

    if (p.frontRunA > 0) {
      var frontQuote = dexComputeQuote({
        reserveIn: reserves.a,
        reserveOut: reserves.b,
        amountIn: p.frontRunA,
        feePct: p.feePct,
        slippagePct: 0
      });
      if (frontQuote.ok) {
        frontOutB = frontQuote.amountOut;
        reserves.a += p.frontRunA;
        reserves.b -= frontOutB;
        actualQuote = dexComputeQuote({
          reserveIn: reserves.a,
          reserveOut: reserves.b,
          amountIn: p.amountIn,
          feePct: p.feePct,
          slippagePct: p.slippagePct
        });
        if (!actualQuote.ok) {
          return dexSetRevert(s, p, "quote_failed", "error", "Reverted: quote failed", "The mock pool could not quote this swap.", "Adjust the amount or pool state and try again.");
        }
        if (actualQuote.amountOut + DEX_EPSILON < p.minReceived) {
          var backRevert = dexComputeQuote({
            reserveIn: reserves.b,
            reserveOut: reserves.a,
            amountIn: frontOutB,
            feePct: p.feePct,
            slippagePct: 0
          });
          var backOutRevert = backRevert.ok ? backRevert.amountOut : 0;
          var backProfitRevert = backOutRevert - p.frontRunA;
          reserves.b += frontOutB;
          reserves.a -= backOutRevert;
          sandwich = {
            attacked: true,
            victimConfirmed: false,
            frontRunInA: p.frontRunA,
            frontOutB: frontOutB,
            victimOutB: actualQuote.amountOut,
            minReceived: p.minReceived,
            backOutA: backOutRevert,
            attackerProfitA: backProfitRevert,
            victimLossB: 0
          };
          s.reserves = reserves;
          s.sandwich = sandwich;
          return dexSetRevert(
            s, p, "min_received_after_frontrun", "error", "Reverted: sandwich moved the price",
            "A front-run pushed your output to " + dexFormatAmount(actualQuote.amountOut, 6) + " SIM-B, below your minimum of " + dexFormatAmount(p.minReceived, 6) + " SIM-B. Your balances are unchanged.",
            "The attacker's front-run and back-run were separate trades, so the pool reserves moved even though your swap reverted. Your tight slippage blocked the bad fill, but on a real chain you would still pay gas. After fees, the mock attacker's back-run produced " + dexProfitText(backProfitRevert) + ".",
            { sandwich: sandwich }
          );
        }
        reserves.a += p.amountIn;
        reserves.b -= actualQuote.amountOut;
        var backQuote = dexComputeQuote({
          reserveIn: reserves.b,
          reserveOut: reserves.a,
          amountIn: frontOutB,
          feePct: p.feePct,
          slippagePct: 0
        });
        var backOutA = backQuote.ok ? backQuote.amountOut : 0;
        var attackerProfit = backOutA - p.frontRunA;
        reserves.b += frontOutB;
        reserves.a -= backOutA;
        sandwich = {
          attacked: true,
          victimConfirmed: true,
          frontRunInA: p.frontRunA,
          frontOutB: frontOutB,
          victimOutB: actualQuote.amountOut,
          minReceived: p.minReceived,
          backOutA: backOutA,
          attackerProfitA: attackerProfit,
          victimLossB: p.quote.amountOut - actualQuote.amountOut
        };
        s.sandwich = sandwich;
        s.reserves = reserves;
        s.balances.userA -= p.amountIn;
        s.balances.userB += actualQuote.amountOut;
        dexSpendExactAllowance(s, p.amountIn);
        var victimLoss = p.quote.amountOut - actualQuote.amountOut;
        var sandwichSummary = "You sold " + dexFormatAmount(p.amountIn, 6) + " SIM-A and received " + dexFormatAmount(actualQuote.amountOut, 6) + " SIM-B. The quote was " + dexFormatAmount(p.quote.amountOut, 6) + " SIM-B, so the sandwich cost you " + dexFormatAmount(victimLoss, 6) + " SIM-B.";
        var sandwichExplain = "A mock attacker front-ran you by swapping " + dexFormatAmount(p.frontRunA, 6) + " SIM-A for " + dexFormatAmount(frontOutB, 6) + " SIM-B, moving the pool price against you. Your swap still met your " + dexFormatAmount(p.slippagePct, 2) + "% slippage limit and confirmed. The attacker then back-ran by selling " + dexFormatAmount(frontOutB, 6) + " SIM-B for " + dexFormatAmount(backOutA, 6) + " SIM-A, for " + dexProfitText(attackerProfit) + ". Wider slippage allows worse fills. Tighter slippage may revert instead.";
        if (s.allowance.type === "infinite") sandwichExplain += " Your unlimited approval is still active.";
        return dexSetConfirm(s, p, actualQuote, sandwich, "warning", "Swap confirmed, sandwiched", sandwichSummary, sandwichExplain);
      }
    }

    actualQuote = dexComputeQuote({
      reserveIn: reserves.a,
      reserveOut: reserves.b,
      amountIn: p.amountIn,
      feePct: p.feePct,
      slippagePct: p.slippagePct
    });
    if (!actualQuote.ok) {
      return dexSetRevert(s, p, "quote_failed", "error", "Reverted: quote failed", "The mock pool could not quote this swap.", "Adjust the amount or pool state and try again.");
    }
    if (actualQuote.amountOut + DEX_EPSILON < p.minReceived) {
      return dexSetRevert(
        s, p, "min_received", "error", "Reverted: below minimum received",
        "The output " + dexFormatAmount(actualQuote.amountOut, 6) + " SIM-B is below your minimum of " + dexFormatAmount(p.minReceived, 6) + " SIM-B. Balances and reserves are unchanged.",
        "Your slippage limit blocked the trade. A quote is only a snapshot, and reserves can change before your transaction is mined."
      );
    }
    reserves.a += p.amountIn;
    reserves.b -= actualQuote.amountOut;
    s.reserves = reserves;
    s.balances.userA -= p.amountIn;
    s.balances.userB += actualQuote.amountOut;
    dexSpendExactAllowance(s, p.amountIn);

    var impact = p.quote.priceImpactPct;
    var highImpact = impact > 5;
    var tone = highImpact ? "warning" : "success";
    var title = highImpact ? "Swap confirmed with high price impact" : "Swap confirmed";
    var summary = "You sold " + dexFormatAmount(p.amountIn, 6) + " SIM-A and received " + dexFormatAmount(actualQuote.amountOut, 6) + " SIM-B. Minimum received was " + dexFormatAmount(p.minReceived, 6) + " SIM-B.";
    var explanation;
    if (highImpact) {
      explanation = "Price impact was " + dexFormatAmount(impact, 2) + "%, above the usual 5% warning level. Your slippage limit was " + dexFormatAmount(p.slippagePct, 2) + "%, so the mock router accepted it. A shallow pool gives a much worse average price. Splitting the trade or using deeper liquidity can reduce impact.";
    } else {
      explanation = "The constant product formula set your output. No other trade changed reserves first, so the output matched the quote at submission. A quote is still only a snapshot, not a guarantee.";
    }
    if (s.allowance.type === "infinite") explanation += " Your unlimited approval is still active. Disconnecting does not revoke it.";
    return dexSetConfirm(s, p, actualQuote, null, tone, title, summary, explanation);
  }

  function dexFormatAmount(value, decimals) {
    var n = Number(value);
    if (!isFinite(n)) return "-";
    return n.toFixed(decimals === undefined ? 6 : decimals);
  }

  function dexSignedAmount(value, decimals) {
    var n = Number(value);
    if (!isFinite(n)) return "-";
    return (n >= 0 ? "+" : "") + n.toFixed(decimals === undefined ? 6 : decimals);
  }

  /* DOM helpers */
  function dexEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function dexStyles(el, styles) {
    Object.keys(styles).forEach(function (key) {
      el.style[key] = styles[key];
    });
    return el;
  }

  function dexToneColors(tone) {
    if (tone === "success") return { border: "rgba(34, 197, 94, 0.35)", bg: "var(--success-bg)", color: "var(--success)" };
    if (tone === "warning") return { border: "rgba(234, 179, 8, 0.4)", bg: "var(--warning-bg)", color: "var(--warning)" };
    if (tone === "error") return { border: "rgba(239, 68, 68, 0.35)", bg: "var(--error-bg)", color: "var(--error)" };
    return { border: "var(--border-strong)", bg: "var(--code-bg)", color: "var(--accent)" };
  }

  function dexToneBox(tone, title, lines) {
    var pick = dexToneColors(tone);
    var box = dexEl("div");
    dexStyles(box, {
      marginTop: "12px",
      padding: "12px 14px",
      borderRadius: "var(--radius-sm)",
      border: "1px solid " + pick.border,
      background: pick.bg
    });
    var heading = dexEl("strong", null, title);
    dexStyles(heading, { color: pick.color, fontSize: "13px", display: "block" });
    box.appendChild(heading);
    (lines || []).forEach(function (line) {
      var p = dexEl("p", null, line);
      dexStyles(p, { color: "var(--text)", fontSize: "13px", lineHeight: "1.6", marginTop: "6px" });
      box.appendChild(p);
    });
    return box;
  }

  function dexMerge(base, extra) {
    var out = {};
    Object.keys(base || {}).forEach(function (key) { out[key] = base[key]; });
    Object.keys(extra || {}).forEach(function (key) { out[key] = extra[key]; });
    return out;
  }

  function initDexSwapLab(hostEl) {
    if (!hostEl || typeof document === "undefined") return null;
    var uid = "dex-lab-" + (++DEX_UID);
    var scenarioKey = "normal";
    var state = null;
    var playing = false;
    var timerId = null;

    hostEl.textContent = "";
    var shell = dexEl("div");
    dexStyles(shell, { display: "grid", gap: "16px", color: "var(--text)", minWidth: "0" });
    hostEl.appendChild(shell);

    var banner = dexEl("div", "warning-box");
    dexStyles(banner, { marginTop: "0" });
    var bannerTitle = dexEl("p", null, "SIMULATION ONLY");
    dexStyles(bannerTitle, { fontWeight: "700", color: "var(--warning)", marginBottom: "4px" });
    banner.appendChild(bannerTitle);
    banner.appendChild(dexEl("p", null, "Fictional tokens SIM-A and SIM-B, dummy pool reserves and dummy balances. No real DEX, no real wallet, no network requests and no stored data."));
    shell.appendChild(banner);

    /* Scenario presets */
    var presetCard = dexEl("section", "card");
    dexStyles(presetCard, { marginBottom: "0" });
    presetCard.appendChild(dexEl("h3", "card-title", "Scenario presets"));
    var presetGrid = dexEl("div", "preset-grid");
    dexStyles(presetGrid, { marginTop: "0" });
    var presetButtons = {};
    Object.keys(DEX_SCENARIOS).forEach(function (key) {
      var scenario = DEX_SCENARIOS[key];
      var btn = dexEl("button", "btn-preset");
      btn.type = "button";
      btn.setAttribute("aria-pressed", "false");
      btn.appendChild(dexEl("span", "preset-name", scenario.label));
      btn.appendChild(dexEl("span", "preset-path", scenario.tag));
      btn.addEventListener("click", function () { applyScenario(key); });
      presetButtons[key] = btn;
      presetGrid.appendChild(btn);
    });
    presetCard.appendChild(presetGrid);
    var presetDesc = dexEl("p", "hint", "");
    presetDesc.setAttribute("aria-live", "polite");
    presetCard.appendChild(presetDesc);
    shell.appendChild(presetCard);

    /* Setup card */
    var setupCard = dexEl("section", "card");
    dexStyles(setupCard, { marginBottom: "0" });
    setupCard.appendChild(dexEl("h3", "card-title", "Swap setup (simulation)"));
    var fieldsRow = dexEl("div", "row");
    function makeNumberField(labelText, id, hintText, min, max, step) {
      var wrap = dexEl("div");
      var label = dexEl("label", null, labelText);
      label.htmlFor = id;
      wrap.appendChild(label);
      var input = dexEl("input");
      input.type = "number";
      input.id = id;
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.inputMode = "decimal";
      wrap.appendChild(input);
      var hint = dexEl("span", "hint", hintText);
      dexStyles(hint, { fontSize: "11px", marginTop: "4px" });
      wrap.appendChild(hint);
      fieldsRow.appendChild(wrap);
      return input;
    }
    var amountInput = makeNumberField("Amount in (SIM-A)", uid + "-amount", "Exact input amount you want to sell.", 0.000001, 1000000000, "any");
    var feeInput = makeNumberField("Pool fee (%)", uid + "-fee", "Default is 0.3 percent. Fee stays in the pool.", 0, 20, "0.01");
    var slippageInput = makeNumberField("Slippage tolerance (%)", uid + "-slip", "Worst price you accept. Also caps price impact here.", 0, 50, "0.01");
    var deadlineInput = makeNumberField("Deadline (blocks from now)", uid + "-deadline", "Mock time is measured in blocks, not real minutes.", 0, 1000, "1");
    setupCard.appendChild(fieldsRow);
    var formError = dexEl("div", "error", "");
    dexStyles(formError, { display: "none" });
    formError.setAttribute("role", "alert");
    setupCard.appendChild(formError);
    var timeRow = dexEl("div");
    dexStyles(timeRow, { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", marginTop: "12px" });
    var timeText = dexEl("span", "hint", "");
    dexStyles(timeText, { marginTop: "0", color: "var(--text)" });
    var advanceBtn = dexEl("button", "btn-secondary", "Advance mock block +5");
    advanceBtn.type = "button";
    timeRow.appendChild(timeText);
    timeRow.appendChild(advanceBtn);
    setupCard.appendChild(timeRow);
    var timeHint = dexEl("p", "hint", "Mock block controls let you move simulated time forward. Deadline block is set from the mock block when you edit the deadline or reset.");
    dexStyles(timeHint, { fontSize: "12px" });
    setupCard.appendChild(timeHint);
    shell.appendChild(setupCard);

    /* Approval card */
    var approvalCard = dexEl("section", "card");
    dexStyles(approvalCard, { marginBottom: "0" });
    approvalCard.appendChild(dexEl("h3", "card-title", "Step 1: Token approval"));
    var whyApproval = dexEl("p", "hint", "Why this step: an ERC-20 style token will not let the pool router move SIM-A from your wallet until you give it an allowance. Approval is a separate transaction. It does not swap your tokens.");
    dexStyles(whyApproval, { marginTop: "0", color: "var(--text)" });
    approvalCard.appendChild(whyApproval);
    var unlimitedLabel = dexEl("label", null);
    dexStyles(unlimitedLabel, { display: "flex", alignItems: "center", gap: "8px", marginTop: "12px", marginBottom: "0", fontSize: "13px", color: "var(--text)", cursor: "pointer" });
    var unlimitedCheck = dexEl("input");
    unlimitedCheck.type = "checkbox";
    unlimitedCheck.id = uid + "-unlimited";
    unlimitedLabel.htmlFor = unlimitedCheck.id;
    unlimitedLabel.appendChild(unlimitedCheck);
    unlimitedLabel.appendChild(dexEl("span", null, "Use unlimited approval (infinite) for this demo"));
    approvalCard.appendChild(unlimitedLabel);
    var allowanceLabel = dexEl("div", "output-label", "Current mock allowance");
    dexStyles(allowanceLabel, { marginTop: "14px" });
    approvalCard.appendChild(allowanceLabel);
    var allowanceValue = dexEl("div", "output-value", "");
    dexStyles(allowanceValue, { marginTop: "0", fontSize: "12px", padding: "10px 12px" });
    approvalCard.appendChild(allowanceValue);
    var approvalButtons = dexEl("div", "action-buttons");
    var approveBtn = dexEl("button", "btn-primary", "Approve SIM-A");
    approveBtn.type = "button";
    var revokeBtn = dexEl("button", "btn-secondary", "Revoke approval");
    revokeBtn.type = "button";
    approvalButtons.appendChild(approveBtn);
    approvalButtons.appendChild(revokeBtn);
    approvalCard.appendChild(approvalButtons);
    var approvalWarnings = dexEl("div");
    approvalCard.appendChild(approvalWarnings);
    var disconnectHint = dexEl("p", "hint", "Disconnecting a wallet or closing this page does not revoke an approval. A separate revoke transaction is needed to set the allowance to zero.");
    dexStyles(disconnectHint, { fontSize: "12px" });
    approvalCard.appendChild(disconnectHint);
    shell.appendChild(approvalCard);

    /* Pool and quote card */
    var quoteCard = dexEl("section", "card");
    dexStyles(quoteCard, { marginBottom: "0" });
    quoteCard.appendChild(dexEl("h3", "card-title", "Mock pool and live quote"));
    var poolWrap = dexEl("div");
    quoteCard.appendChild(poolWrap);
    var quoteWrap = dexEl("div");
    dexStyles(quoteWrap, { marginTop: "12px" });
    quoteCard.appendChild(quoteWrap);
    var quoteHint = dexEl("p", "hint", "A quote is a snapshot of current reserves, not a guarantee. The final output can be lower if reserves change before your transaction is mined.");
    dexStyles(quoteHint, { fontSize: "12px" });
    quoteCard.appendChild(quoteHint);
    shell.appendChild(quoteCard);

    /* Transaction card */
    var txCard = dexEl("section", "card");
    dexStyles(txCard, { marginBottom: "0" });
    txCard.appendChild(dexEl("h3", "card-title", "Transaction simulation"));
    var txButtons = dexEl("div", "action-buttons");
    dexStyles(txButtons, { marginTop: "0" });
    var submitBtn = dexEl("button", "btn-primary", "Submit swap (pending)");
    submitBtn.type = "button";
    var mineBtn = dexEl("button", "btn-primary", "Mine next block");
    mineBtn.type = "button";
    var playBtn = dexEl("button", "btn-secondary", "Play");
    playBtn.type = "button";
    var pauseBtn = dexEl("button", "btn-secondary", "Pause");
    pauseBtn.type = "button";
    var resetBtn = dexEl("button", "btn-secondary", "Reset");
    resetBtn.type = "button";
    [submitBtn, mineBtn, playBtn, pauseBtn, resetBtn].forEach(function (btn) { txButtons.appendChild(btn); });
    txCard.appendChild(txButtons);
    var stagesWrap = dexEl("div");
    dexStyles(stagesWrap, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px", marginTop: "12px" });
    txCard.appendChild(stagesWrap);
    var statusRegion = dexEl("p", "hint", "");
    statusRegion.setAttribute("role", "status");
    statusRegion.setAttribute("aria-live", "polite");
    statusRegion.setAttribute("aria-atomic", "true");
    dexStyles(statusRegion, { color: "var(--text)", minHeight: "22px" });
    txCard.appendChild(statusRegion);
    shell.appendChild(txCard);

    /* Notes card */
    var notesCard = dexEl("section", "card");
    dexStyles(notesCard, { marginBottom: "0" });
    notesCard.appendChild(dexEl("h3", "card-title", "Notes and meaning"));
    var notesWrap = dexEl("div");
    notesCard.appendChild(notesWrap);
    var keyIdeas = dexEl("div");
    dexStyles(keyIdeas, { marginTop: "16px", paddingTop: "14px", borderTop: "1px solid var(--border)" });
    keyIdeas.appendChild(dexEl("h4", null, "Key ideas")).style.cssText = "font-size:13px;color:var(--text);margin-bottom:8px";
    function addIdea(title, paragraphs, formula) {
      var h = dexEl("h4", null, title);
      dexStyles(h, { fontSize: "12px", marginTop: "12px", color: "var(--accent)" });
      keyIdeas.appendChild(h);
      if (formula) {
        var code = dexEl("div", "output-value", formula);
        dexStyles(code, { marginTop: "0", fontSize: "12px", padding: "10px 12px", lineHeight: "1.5" });
        keyIdeas.appendChild(code);
      }
      paragraphs.forEach(function (text) {
        var p = dexEl("p", "hint", text);
        dexStyles(p, { marginTop: "6px", fontSize: "12px", lineHeight: "1.6" });
        keyIdeas.appendChild(p);
      });
    }
    addIdea("Constant product AMM", [
      "The pool keeps reserves of SIM-A and SIM-B. The product reserveIn * reserveOut stays roughly constant, and grows slightly because fees stay in the pool.",
      "The exact-input output formula is output = (amountIn * (1 - fee) * reserveOut) / (reserveIn + amountIn * (1 - fee)). A larger trade or a shallower pool moves the price more.",
      "Pool share used by the trade is amountIn divided by reserveIn. You are swapping with the pool, not providing liquidity in this lab."
    ], "output = (amountIn * (1 - fee) * reserveOut) / (reserveIn + amountIn * (1 - fee))");
    addIdea("Price impact vs slippage", [
      "Price impact compares your average execution price with the pool spot price before the trade. It grows with trade size and shrinks with deeper liquidity. Here it includes the pool fee.",
      "Slippage tolerance is the worst result you will accept. Minimum received = quoted output * (1 - slippage). In this lab the mock router also reverts when price impact is above slippage. Tight slippage can protect you from bad fills, but it makes reverts more likely."
    ]);
    addIdea("Deadline", [
      "The deadline is the last block when your swap may execute. If the transaction is mined after that block, the router reverts. This protects you from a stale trade waiting in a queue while prices change."
    ]);
    addIdea("Approvals", [
      "An ERC-20 style token needs an allowance before a router can move it. Exact approval limits the amount. Unlimited approval lets the spender move any amount without asking again.",
      "Disconnecting a wallet or closing a website does not revoke an approval. The allowance lives on the chain until you send a revoke transaction that sets it to zero. A fake token or malicious spender with unlimited approval can put approved assets at risk."
    ]);
    addIdea("MEV and sandwiching", [
      "A sandwich attacker sees your pending swap and front-runs it with a trade in the same direction. That pushes the price against you. If your slippage limit still lets the trade pass, the attacker back-runs to profit from the price gap.",
      "Wider slippage invites worse fills. Tighter slippage can make the swap revert instead, which protects you from the bad fill but still costs gas on a real chain."
    ]);
    addIdea("Why a quote is not a guarantee", [
      "A quote is a snapshot of the pool reserves at one moment. Your transaction waits in the mempool before it is mined. Any trade before yours can change the reserves, so the final output can be different or the swap can revert. Your minimum received and deadline are the limits that must be checked at execution."
    ]);
    notesCard.appendChild(keyIdeas);
    shell.appendChild(notesCard);

    function readForm() {
      var errors = [];
      var amountRaw = String(amountInput.value).trim();
      var feeRaw = String(feeInput.value).trim();
      var slipRaw = String(slippageInput.value).trim();
      var deadlineRaw = String(deadlineInput.value).trim();
      var amount = Number(amountRaw);
      var fee = Number(feeRaw);
      var slip = Number(slipRaw);
      var deadline = Number(deadlineRaw);
      if (amountRaw === "" || !isFinite(amount) || amount <= 0) {
        errors.push("Amount must be a number greater than zero.");
      }
      if (feeRaw === "" || !isFinite(fee) || fee < 0 || fee >= 100) {
        errors.push("Fee must be 0 or more and less than 100 percent.");
      }
      if (slipRaw === "" || !isFinite(slip) || slip < 0 || slip >= 100) {
        errors.push("Slippage must be 0 or more and less than 100 percent.");
      }
      if (deadlineRaw === "" || !isFinite(deadline) || deadline < 0 || Math.floor(deadline) !== deadline || deadline > 1000) {
        errors.push("Deadline must be a whole number of blocks, 0 or more.");
      }
      if (isFinite(amount) && amount > 1000000000) {
        errors.push("Amount is too large for this teaching simulator.");
      }
      return {
        valid: errors.length === 0,
        errors: errors,
        values: {
          amountIn: amount,
          feePct: fee,
          slippagePct: slip,
          deadlineBlocks: deadline,
          approvalMode: unlimitedCheck.checked ? "infinite" : "exact"
        }
      };
    }

    function stopPlayback() {
      playing = false;
      if (timerId !== null) {
        if (root && typeof root.clearTimeout === "function") root.clearTimeout(timerId);
        timerId = null;
      }
    }

    function setFormValues(cfg) {
      amountInput.value = String(cfg.amountIn);
      feeInput.value = String(cfg.feePct);
      slippageInput.value = String(cfg.slippagePct);
      deadlineInput.value = String(cfg.deadlineBlocks);
      unlimitedCheck.checked = cfg.approvalMode === "infinite";
    }

    function applyScenario(key) {
      stopPlayback();
      scenarioKey = DEX_SCENARIOS[key] ? key : "normal";
      var base = DEX_SCENARIOS[scenarioKey].config;
      setFormValues(base);
      state = dexCreateState(dexMerge(base, { scenarioKey: scenarioKey }));
      render();
    }

    function resetFromForm() {
      stopPlayback();
      var form = readForm();
      if (!form.valid) {
        applyScenario(scenarioKey);
        return;
      }
      var base = DEX_SCENARIOS[scenarioKey] || DEX_SCENARIOS.normal;
      var raw = dexMerge(base.config, form.values);
      raw.scenarioKey = scenarioKey;
      if (raw.approvalMode === "exact" && base.config.initialAllowance === "infinite") {
        raw.initialAllowance = "none";
        raw.initialAllowanceAmount = null;
      }
      state = dexCreateState(raw);
      render();
    }

    function onFormChange() {
      if (!state || state.status !== "idle") return;
      stopPlayback();
      var form = readForm();
      state = dexUpdateConfig(state, form.valid ? form.values : { approvalMode: form.values.approvalMode });
      render();
    }

    [amountInput, feeInput, slippageInput, deadlineInput].forEach(function (input) {
      input.addEventListener("input", onFormChange);
    });
    unlimitedCheck.addEventListener("change", onFormChange);

    advanceBtn.addEventListener("click", function () {
      if (!state || state.status !== "idle") return;
      stopPlayback();
      state = dexAdvanceTime(state, 5);
      render();
    });

    approveBtn.addEventListener("click", function () {
      if (!state || state.status !== "idle") return;
      var form = readForm();
      if (!form.valid) return;
      stopPlayback();
      state = dexUpdateConfig(state, form.values);
      state = dexApprove(state, form.values.approvalMode);
      render();
    });

    revokeBtn.addEventListener("click", function () {
      if (!state || state.status !== "idle") return;
      stopPlayback();
      state = dexRevokeApproval(state);
      render();
    });

    submitBtn.addEventListener("click", function () {
      if (!state || state.status !== "idle") return;
      var form = readForm();
      if (!form.valid) return;
      stopPlayback();
      state = dexUpdateConfig(state, form.values);
      state = dexSubmitSwap(state);
      render();
    });

    mineBtn.addEventListener("click", function () {
      if (!state || state.status !== "pending" || playing) return;
      stopPlayback();
      state = dexMinePending(state);
      render();
    });

    playBtn.addEventListener("click", function () {
      if (!state || state.status !== "pending" || playing) return;
      playing = true;
      render();
      timerId = root && typeof root.setTimeout === "function" ? root.setTimeout(function () {
        timerId = null;
        if (!playing) return;
        playing = false;
        state = dexMinePending(state);
        render();
      }, 1000) : null;
    });

    pauseBtn.addEventListener("click", function () {
      stopPlayback();
      render();
    });

    resetBtn.addEventListener("click", resetFromForm);

    function renderSetup(form) {
      formError.textContent = "";
      if (!form.valid) {
        formError.textContent = form.errors.join(" ");
        formError.style.display = "block";
      } else {
        formError.style.display = "none";
      }
      var lockInputs = state.status !== "idle";
      [amountInput, feeInput, slippageInput, deadlineInput, unlimitedCheck].forEach(function (input) {
        input.disabled = lockInputs;
      });
      advanceBtn.disabled = lockInputs;
      advanceBtn.setAttribute("aria-disabled", String(advanceBtn.disabled));
      var passed = state.mockBlock >= state.deadlineBlock;
      timeText.textContent = "Mock block: " + state.mockBlock + ". Deadline block: " + state.deadlineBlock + (passed ? " (reached or passed)." : ".");
      timeText.style.color = passed ? "var(--warning)" : "var(--text)";
    }

    function renderApproval(form) {
      var allowance = state.allowance;
      if (allowance.type === "infinite") {
        allowanceValue.textContent = "Unlimited SIM-A. The mock router can move any amount without asking again.";
        allowanceValue.style.color = "var(--warning)";
      } else if (allowance.type === "exact") {
        allowanceValue.textContent = dexFormatAmount(allowance.amount, 6) + " SIM-A (exact). The mock router may move up to this amount.";
        allowanceValue.style.color = "var(--text)";
      } else {
        allowanceValue.textContent = "None. The mock router cannot move SIM-A yet.";
        allowanceValue.style.color = "var(--text-muted)";
      }

      var mode = unlimitedCheck.checked ? "infinite" : "exact";
      var amount = form.valid ? form.values.amountIn : state.config.amountIn;
      var coveredExact = mode === "exact" && allowance.type === "exact" && allowance.amount + 1e-9 >= amount;
      if (allowance.type === "infinite") approveBtn.textContent = "Unlimited approval active";
      else if (coveredExact) approveBtn.textContent = "Approval covers this amount";
      else if (mode === "infinite") approveBtn.textContent = "Approve unlimited SIM-A";
      else approveBtn.textContent = form.valid ? "Approve " + dexFormatAmount(amount, 6) + " SIM-A" : "Approve SIM-A";
      var approveDisabled = state.status !== "idle" || !form.valid || allowance.type === "infinite" || coveredExact;
      approveBtn.disabled = approveDisabled;
      approveBtn.setAttribute("aria-disabled", String(approveDisabled));
      revokeBtn.disabled = state.status !== "idle" || allowance.type === "none";
      revokeBtn.setAttribute("aria-disabled", String(revokeBtn.disabled));

      approvalWarnings.textContent = "";
      if (state.config.tokenTrust === "unverified") {
        var tokenWarn = dexEl("div", "error");
        var tokenTitle = dexEl("p", null, "Unverified token copy: SIM-A");
        dexStyles(tokenTitle, { fontWeight: "700", color: "var(--error)", marginBottom: "4px" });
        tokenWarn.appendChild(tokenTitle);
        tokenWarn.appendChild(dexEl("p", null, "A fake token can use the same name or symbol as a real one. Check the asset before approving or signing. This lab marks the token as an unverified copy and stops the swap."));
        approvalWarnings.appendChild(tokenWarn);
      }
      if (state.config.approvalMode === "infinite" && allowance.type !== "infinite") {
        var pendingWarn = dexEl("div", "warning-box");
        var pendingTitle = dexEl("p", null, "Unlimited approval selected");
        dexStyles(pendingTitle, { fontWeight: "700", color: "var(--warning)", marginBottom: "4px" });
        pendingWarn.appendChild(pendingTitle);
        pendingWarn.appendChild(dexEl("p", null, "If you approve, the spender can move all of your SIM-A without asking again. You would need a separate revoke transaction to set the allowance back to zero."));
        approvalWarnings.appendChild(pendingWarn);
      }
      if (allowance.type === "infinite") {
        var activeWarn = dexEl("div", "warning-box");
        var activeTitle = dexEl("p", null, "Unlimited approval is active");
        dexStyles(activeTitle, { fontWeight: "700", color: "var(--warning)", marginBottom: "4px" });
        activeWarn.appendChild(activeTitle);
        activeWarn.appendChild(dexEl("p", null, "The spender can move your SIM-A at any time without another prompt. Disconnecting a wallet or closing this page does not revoke it. Use Revoke approval to see the extra transaction needed."));
        approvalWarnings.appendChild(activeWarn);
      }
    }

    function renderPool() {
      poolWrap.textContent = "";
      var tokenRow = dexEl("div");
      dexStyles(tokenRow, { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "10px" });
      tokenRow.appendChild(dexEl("strong", null, "Token check"));
      var tokenBadge = dexEl("span", "badge", state.config.tokenTrust === "unverified" ? "SIM-A unverified copy" : "SIM-A mock token");
      tokenBadge.style.color = state.config.tokenTrust === "unverified" ? "var(--error)" : "var(--success)";
      tokenRow.appendChild(tokenBadge);
      tokenRow.appendChild(dexEl("span", "badge", "SIM-B mock token"));
      poolWrap.appendChild(tokenRow);

      var grid = dexEl("div");
      dexStyles(grid, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "10px" });
      function statTile(label, value, tone) {
        var tile = dexEl("div");
        dexStyles(tile, { border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "10px 12px", background: "var(--code-bg)", minWidth: "0" });
        tile.appendChild(dexEl("div", "output-label", label)).style.marginBottom = "4px";
        var v = dexEl("div", null, value);
        dexStyles(v, { fontFamily: "var(--mono)", fontSize: "12px", color: tone || "var(--text)", wordBreak: "break-word" });
        tile.appendChild(v);
        return tile;
      }
      grid.appendChild(statTile("Pool reserve SIM-A", dexFormatAmount(state.reserves.a, 4)));
      grid.appendChild(statTile("Pool reserve SIM-B", dexFormatAmount(state.reserves.b, 4)));
      grid.appendChild(statTile("Your wallet SIM-A", dexFormatAmount(state.balances.userA, 4)));
      grid.appendChild(statTile("Your wallet SIM-B", dexFormatAmount(state.balances.userB, 4)));
      poolWrap.appendChild(grid);
      var k = state.reserves.a * state.reserves.b;
      var kLine = dexEl("p", "hint", "Constant product k = reserveIn * reserveOut = " + dexFormatAmount(k, 4) + ". Fees make k grow slightly after each swap.");
      dexStyles(kLine, { fontSize: "12px" });
      poolWrap.appendChild(kLine);
    }

    function quoteTile(label, value, color) {
      var tile = dexEl("div");
      dexStyles(tile, { border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "10px 12px", background: "var(--code-bg)", minWidth: "0" });
      var l = dexEl("div", "output-label", label);
      dexStyles(l, { marginBottom: "4px", fontSize: "11px" });
      tile.appendChild(l);
      var v = dexEl("div", null, value);
      dexStyles(v, { fontFamily: "var(--mono)", fontSize: "12px", color: color || "var(--text)", wordBreak: "break-word" });
      tile.appendChild(v);
      return tile;
    }

    function renderQuote(form) {
      quoteWrap.textContent = "";
      if (!form.valid) {
        var err = dexEl("div", "error", "Fix the setup fields to see a live quote.");
        err.style.marginTop = "0";
        quoteWrap.appendChild(err);
        return;
      }
      var q = dexComputeQuote({
        reserveIn: state.reserves.a,
        reserveOut: state.reserves.b,
        amountIn: state.config.amountIn,
        feePct: state.config.feePct,
        slippagePct: state.config.slippagePct
      });
      if (!q.ok) {
        var qerr = dexEl("div", "error", q.error);
        qerr.style.marginTop = "0";
        quoteWrap.appendChild(qerr);
        return;
      }
      var labelPrefix = state.status === "confirmed" || state.status === "reverted" ? "Next quote at current reserves: " : "Quote preview: ";
      var quoteTitle = dexEl("div", "output-label", labelPrefix + "sell " + dexFormatAmount(state.config.amountIn, 6) + " SIM-A for SIM-B");
      dexStyles(quoteTitle, { marginBottom: "8px" });
      quoteWrap.appendChild(quoteTitle);

      var impactColor = q.priceImpactPct > state.config.slippagePct + DEX_EPSILON ? "var(--error)" : q.priceImpactPct > 5 ? "var(--warning)" : "var(--text)";
      var primary = dexEl("div");
      dexStyles(primary, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" });
      primary.appendChild(quoteTile("You pay", dexFormatAmount(state.config.amountIn, 6) + " SIM-A"));
      primary.appendChild(quoteTile("You get (quoted)", dexFormatAmount(q.amountOut, 6) + " SIM-B"));
      primary.appendChild(quoteTile("Minimum received (slippage " + dexFormatAmount(state.config.slippagePct, 2) + "%)", dexFormatAmount(q.minReceived, 6) + " SIM-B"));
      quoteWrap.appendChild(primary);

      var maths = dexEl("details", "dex-maths");
      var summary = dexEl("summary", null, "Show the maths");
      maths.appendChild(summary);
      var tiles = dexEl("div");
      dexStyles(tiles, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px", marginTop: "10px" });
      tiles.appendChild(quoteTile("Spot price", dexFormatAmount(q.spotPrice, 6) + " SIM-B per SIM-A"));
      tiles.appendChild(quoteTile("Execution price", dexFormatAmount(q.executionPrice, 6) + " SIM-B per SIM-A"));
      tiles.appendChild(quoteTile("Price impact (vs spot, fee included)", dexFormatAmount(q.priceImpactPct, 2) + "%", impactColor));
      tiles.appendChild(quoteTile("Pool share used by trade", dexFormatAmount(q.poolSharePct, 3) + "% of SIM-A reserve"));
      tiles.appendChild(quoteTile("LP fee", dexFormatAmount(q.feePct, 2) + "% (" + dexFormatAmount(q.feeAmountIn, 6) + " SIM-A)"));
      tiles.appendChild(quoteTile("Pool price after this quote", dexFormatAmount(q.newSpotPrice, 6)));
      tiles.appendChild(quoteTile("Pool reserves after this quote", "A " + dexFormatAmount(q.newReserveIn, 4) + " / B " + dexFormatAmount(q.newReserveOut, 4)));
      maths.appendChild(tiles);
      var kLine = dexEl("p", "hint", "k before: " + dexFormatAmount(q.kBefore, 4) + ". k after: " + dexFormatAmount(q.kAfter, 4) + ". The product grows by the fee.");
      dexStyles(kLine, { fontSize: "12px" });
      maths.appendChild(kLine);
      quoteWrap.appendChild(maths);

      var warnings = [];
      if (state.config.tokenTrust === "unverified") {
        warnings.push({ tone: "error", text: "Unverified token. The mock router will stop this swap before moving funds." });
      }
      if (state.config.amountIn > state.balances.userA + DEX_EPSILON) {
        warnings.push({ tone: "error", text: "Insufficient SIM-A balance. The swap will revert when mined." });
      }
      if (!dexAllowanceCovers(state.allowance, state.config.amountIn)) {
        warnings.push({ tone: "warning", text: "Allowance not approved yet. Approve SIM-A first, or the swap will revert." });
      }
      if (q.priceImpactPct > state.config.slippagePct + DEX_EPSILON) {
        warnings.push({ tone: "error", text: "Price impact is above your slippage tolerance. The mock router will revert unless you raise tolerance or lower the amount." });
      } else if (q.priceImpactPct > 5) {
        warnings.push({ tone: "warning", text: "High price impact. Your average price is much worse than the pool spot price. You set a wide enough slippage limit to accept it." });
      }
      if ((state.status === "idle" || state.status === "pending") && state.mockBlock >= state.deadlineBlock) {
        warnings.push({ tone: "warning", text: "Deadline reached or passed at block " + state.deadlineBlock + ". A swap mined from now will revert as expired." });
      }
      if (state.config.sandwichFrontRunA > 0 && state.config.tokenTrust === "verified" && (state.status === "idle" || state.status === "pending")) {
        warnings.push({ tone: "warning", text: "This scenario has a mock attacker ready to front-run with " + dexFormatAmount(state.config.sandwichFrontRunA, 4) + " SIM-A if your swap can be mined within your slippage limit." });
      }
      warnings.forEach(function (w) {
        var box = dexEl("div", w.tone === "error" ? "error" : "warning-box");
        box.appendChild(dexEl("p", null, w.text));
        quoteWrap.appendChild(box);
      });
    }

    function renderStages() {
      stagesWrap.textContent = "";
      var allowance = state.allowance;
      var approvalText = allowance.type === "infinite" ? "Unlimited" : allowance.type === "exact" ? dexFormatAmount(allowance.amount, 4) + " SIM-A" : "Not approved";
      var approvalTone = allowance.type === "infinite" ? "warning" : allowance.type === "exact" ? "success" : "muted";
      var mempoolText = "Not submitted";
      var mempoolTone = "muted";
      var resultText = "Waiting";
      var resultTone = "muted";
      if (state.status === "pending" && state.pending) {
        mempoolText = "Pending at block " + state.pending.submittedBlock + ". Deadline block " + state.pending.deadlineBlock + ".";
        mempoolTone = "accent";
        resultText = "Waiting for next block";
        resultTone = "accent";
      } else if (state.status === "confirmed" && state.outcome) {
        mempoolText = "Mined at block " + state.outcome.block + ".";
        mempoolTone = "success";
        resultText = "Confirmed";
        resultTone = "success";
      } else if (state.status === "reverted" && state.outcome) {
        mempoolText = "Mined at block " + state.outcome.block + ".";
        mempoolTone = "error";
        resultText = "Reverted";
        resultTone = "error";
      }
      function stageBox(label, value, tone) {
        var colors = tone === "success" ? { border: "rgba(34, 197, 94, 0.4)", color: "var(--success)" } : tone === "error" ? { border: "rgba(239, 68, 68, 0.4)", color: "var(--error)" } : tone === "warning" ? { border: "rgba(234, 179, 8, 0.4)", color: "var(--warning)" } : tone === "accent" ? { border: "var(--accent)", color: "var(--accent)" } : { border: "var(--border)", color: "var(--text-muted)" };
        var box = dexEl("div");
        dexStyles(box, { border: "1px solid " + colors.border, borderRadius: "var(--radius-sm)", padding: "10px 12px", background: "var(--code-bg)", minWidth: "0" });
        box.appendChild(dexEl("div", "output-label", label)).style.marginBottom = "4px";
        var v = dexEl("div", null, value);
        dexStyles(v, { fontSize: "12px", color: colors.color, lineHeight: "1.5", wordBreak: "break-word" });
        box.appendChild(v);
        return box;
      }
      stagesWrap.appendChild(stageBox("Approval", approvalText, approvalTone));
      stagesWrap.appendChild(stageBox("Mempool", mempoolText, mempoolTone));
      stagesWrap.appendChild(stageBox("Result", resultText, resultTone));
    }

    function renderNotes() {
      notesWrap.textContent = "";
      if (state.outcome) {
        var o = state.outcome;
        var lines = [o.summary, o.explanation];
        if (o.quote) {
          lines.push("Quote output at submission: " + dexFormatAmount(o.quote.amountOut, 6) + " SIM-B. Minimum received: " + dexFormatAmount(o.minReceived, 6) + " SIM-B.");
        }
        if (o.sandwich && o.sandwich.attacked) {
          if (o.kind === "confirmed") {
            lines.push("Sandwich detail: front-run sold " + dexFormatAmount(o.sandwich.frontRunInA, 6) + " SIM-A for " + dexFormatAmount(o.sandwich.frontOutB, 6) + " SIM-B. Back-run sold that SIM-B for " + dexFormatAmount(o.sandwich.backOutA, 6) + " SIM-A. Attacker mock result: " + dexSignedAmount(o.sandwich.attackerProfitA, 6) + " SIM-A. Your loss vs quote: " + dexFormatAmount(o.sandwich.victimLossB, 6) + " SIM-B.");
          } else {
            lines.push("Sandwich detail: front-run moved your output to " + dexFormatAmount(o.sandwich.victimOutB, 6) + " SIM-B, below the minimum " + dexFormatAmount(o.sandwich.minReceived, 6) + " SIM-B. The attacker's back-run result after fees: " + dexSignedAmount(o.sandwich.attackerProfitA, 6) + " SIM-A. Pool reserves changed because the attacker's trades were separate transactions.");
          }
        }
        if (state.allowance.type === "infinite") {
          lines.push("Unlimited approval is still active. Disconnecting a wallet or closing the page does not revoke it; a separate revoke transaction is needed to set the allowance to zero.");
        }
        notesWrap.appendChild(dexToneBox(o.tone, "Outcome: " + o.title, lines));
      }

      var note;
      if (state.status === "pending") {
        note = {
          title: "Current step: pending in the mempool",
          text: "Your swap is not final. Other trades can be included before yours. Your minimum received and deadline are the limits that will be checked when the next block is mined."
        };
      } else if (state.status === "confirmed") {
        note = {
          title: "Current step: confirmed",
          text: "The swap changed your balances and the pool reserves. The quote from submission is history, not a promise. Check the outcome above and compare the actual output with the quote and minimum received."
        };
      } else if (state.status === "reverted") {
        note = {
          title: "Current step: reverted",
          text: "The swap did not move your funds. On a real chain, the gas fee would still be spent. Read the revert reason above and change the approval, balance, slippage or deadline before trying again."
        };
      } else if (state.lastAction && state.lastAction.kind === "approval") {
        note = {
          title: "Current step: token approval",
          text: "Approval only grants permission. It does not swap tokens or change reserves. Exact approval limits the amount. Unlimited approval stays active until a separate revoke transaction sets it to zero."
        };
      } else if (state.lastAction && state.lastAction.kind === "revoke") {
        note = {
          title: "Current step: approval revoked",
          text: "The mock allowance is back to zero. A real revocation is a transaction and costs gas. Disconnecting alone would not have changed the allowance."
        };
      } else if (state.lastAction && state.lastAction.kind === "time") {
        note = {
          title: "Current step: mock time changed",
          text: "Mock time moved forward without a real chain. If the mock block is at or past the deadline, the next swap will revert as expired. You can reset or edit the deadline to start again."
        };
      } else {
        note = {
          title: "Current step: ready to swap",
          text: "Set the amount, fee, slippage and deadline. Approve SIM-A, then submit the swap. A submitted swap waits in the mock mempool until you mine the next block. Then it either confirms or reverts."
        };
      }
      var h = dexEl("h4", null, note.title);
      dexStyles(h, { marginTop: "14px", fontSize: "13px", color: "var(--text)" });
      notesWrap.appendChild(h);
      var p = dexEl("p", "hint", note.text);
      dexStyles(p, { marginTop: "6px", fontSize: "13px", lineHeight: "1.6" });
      notesWrap.appendChild(p);
    }

    function renderControls(form) {
      var status = state.status;
      submitBtn.disabled = status !== "idle" || !form.valid;
      mineBtn.disabled = status !== "pending" || playing;
      playBtn.disabled = status !== "pending" || playing;
      pauseBtn.disabled = !playing;
      [submitBtn, mineBtn, playBtn, pauseBtn].forEach(function (btn) {
        btn.setAttribute("aria-disabled", String(btn.disabled));
      });
      Object.keys(presetButtons).forEach(function (key) {
        var btn = presetButtons[key];
        var selected = key === scenarioKey;
        btn.setAttribute("aria-pressed", String(selected));
        btn.style.borderColor = selected ? "var(--accent)" : "var(--border)";
        btn.style.boxShadow = selected ? "0 0 0 1px var(--accent-soft)" : "none";
        btn.disabled = false;
      });
      var scenario = DEX_SCENARIOS[scenarioKey] || DEX_SCENARIOS.normal;
      presetDesc.textContent = scenario.description + (status !== "idle" ? " Press Reset or choose a preset to start again with changed terms." : "");

      var statusText;
      if (!form.valid && status === "idle") {
        statusText = "Fix the setup fields before approving or submitting: " + form.errors[0];
      } else if (state.lastAction) {
        statusText = state.lastAction.title + ": " + state.lastAction.text;
      } else {
        statusText = "Ready. Approve SIM-A, then submit the swap to see it wait in the mempool.";
      }
      statusRegion.textContent = statusText;
      var tone = state.lastAction && state.lastAction.tone;
      statusRegion.style.color = tone === "error" ? "var(--error)" : tone === "success" ? "var(--success)" : tone === "warning" ? "var(--warning)" : "var(--text)";
    }

    function render() {
      if (!state) return;
      var form = readForm();
      renderSetup(form);
      renderApproval(form);
      renderPool();
      renderQuote(form);
      renderStages();
      renderNotes();
      renderControls(form);
    }

    applyScenario("normal");

    return {
      reset: resetFromForm,
      getState: function () { return dexClone(state); }
    };
  }

  var api = {
    initDexSwapLab: initDexSwapLab,
    dexComputeQuote: dexComputeQuote,
    dexAllowanceCovers: dexAllowanceCovers,
    dexCreateState: dexCreateState,
    dexUpdateConfig: dexUpdateConfig,
    dexApprove: dexApprove,
    dexRevokeApproval: dexRevokeApproval,
    dexAdvanceTime: dexAdvanceTime,
    dexSubmitSwap: dexSubmitSwap,
    dexMinePending: dexMinePending,
    DEX_SCENARIOS: DEX_SCENARIOS,
    DEX_INITIAL_BLOCK: DEX_INITIAL_BLOCK,
    DEX_DEFAULT_FEE_PCT: DEX_DEFAULT_FEE_PCT
  };

  if (root) {
    root.initDexSwapLab = initDexSwapLab;
    root.dexComputeQuote = api.dexComputeQuote;
    root.dexAllowanceCovers = api.dexAllowanceCovers;
    root.dexCreateState = api.dexCreateState;
    root.dexUpdateConfig = api.dexUpdateConfig;
    root.dexApprove = api.dexApprove;
    root.dexRevokeApproval = api.dexRevokeApproval;
    root.dexAdvanceTime = api.dexAdvanceTime;
    root.dexSubmitSwap = api.dexSubmitSwap;
    root.dexMinePending = api.dexMinePending;
    root.DEX_SCENARIOS = DEX_SCENARIOS;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
