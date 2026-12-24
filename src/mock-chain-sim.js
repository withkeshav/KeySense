/* Mock UTXO chain and mempool for live transaction teaching.
 * Pure state transitions only. All txids and addresses are simulated; no
 * network, keys, signatures or real funds are involved. */
(function (root) {
  'use strict';

  function cloneUtxos(list) {
    return list.map(function (u) { return { id: u.id, label: u.label, value: u.value, spent: !!u.spent }; });
  }

  function createMockChain() {
    return {
      height: 840000,
      seq: 0,
      utxos: [
        { id: 'u1', label: 'SIM payout 1', value: 120000, spent: false },
        { id: 'u2', label: 'SIM payout 2', value: 65000, spent: false },
        { id: 'u3', label: 'SIM payout 3', value: 20000, spent: false }
      ],
      mempool: [],
      confirmed: [],
      replaced: [],
      nextBlockTx: [],
      history: []
    };
  }

  function mockEstimateVsize(inputCount, outputCount) {
    // A deliberately simple teaching estimate, not a consensus size.
    return 11 + inputCount * 68 + outputCount * 31;
  }

  function mockBuildTx(state, params) {
    params = params || {};
    var selectedIds = (params.selectedIds || []).slice();
    var utxos = state.utxos.filter(function (u) { return selectedIds.indexOf(u.id) !== -1 && !u.spent; });
    if (!utxos.length) throw new Error('Select at least one unspent mock UTXO.');
    if (!params.replacementOf) {
      var pendingIds = {};
      state.mempool.forEach(function (pending) {
        pending.inputs.forEach(function (inp) { pendingIds[inp.id] = true; });
      });
      var conflict = utxos.filter(function (u) { return pendingIds[u.id]; });
      if (conflict.length) throw new Error('A selected UTXO is already spent by a pending mock transaction. Wait for a block or replace that pending transaction.');
    }
    var totalIn = utxos.reduce(function (s, u) { return s + u.value; }, 0);
    var feeRate = Number(params.feeRate);
    if (!isFinite(feeRate) || feeRate <= 0) throw new Error('Fee rate must be a positive number.');
    var mode = params.mode === 'send' ? 'send' : 'sweep';
    var destination = String(params.destination || 'SIM-DEST').trim() || 'SIM-DEST';
    var fee, vsize, outputs, change = 0;
    if (mode === 'sweep') {
      vsize = mockEstimateVsize(utxos.length, 1);
      fee = Math.ceil(vsize * feeRate);
      var value = totalIn - fee;
      if (value <= 0) throw new Error('Not enough mock value to cover the fee.');
      outputs = [{ address: destination, value: value, label: 'Sweep output' }];
    } else {
      var amount = Number(params.amount);
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Send amount must be a positive whole number of sats.');
      var twoOut = mockEstimateVsize(utxos.length, 2);
      var fee2 = Math.ceil(twoOut * feeRate);
      change = totalIn - amount - fee2;
      if (change < 0) throw new Error('Mock UTXOs do not cover amount plus fee.');
      if (change < 546) {
        vsize = mockEstimateVsize(utxos.length, 1);
        fee = totalIn - amount;
        change = 0;
        outputs = [{ address: destination, value: amount, label: 'Payment output' }, { address: 'SIM-CHANGE', value: 0, label: 'No change (dust added to fee)', hidden: true }];
        outputs = outputs.filter(function (o) { return !o.hidden; });
      } else {
        vsize = twoOut;
        fee = fee2;
        outputs = [
          { address: destination, value: amount, label: 'Payment output' },
          { address: 'SIM-YOUR-WALLET', value: change, label: 'Change output' }
        ];
      }
    }
    if (params.replacementOf) {
      var original = state.mempool.filter(function (t) { return t.id === params.replacementOf; })[0];
      if (!original) throw new Error('The original transaction is not pending in the mock mempool.');
      if (!state.fullRbf && !original.rbf) throw new Error('The original does not signal replaceability and this mock mempool is not full-RBF.');
      if (fee <= original.fee) throw new Error('Replacement fee must be higher than the original absolute fee.');
      if (feeRate <= original.feeRate) throw new Error('Replacement fee rate must be higher than the original fee rate.');
    }
    state.seq += 1;
    var tx = {
      id: 'SIMTX' + String(state.seq).padStart(3, '0'),
      mode: mode,
      inputs: utxos.map(function (u) { return { id: u.id, label: u.label, value: u.value }; }),
      outputs: outputs,
      totalIn: totalIn,
      fee: fee,
      feeRate: feeRate,
      vsize: vsize,
      rbf: !!params.rbf,
      replacementOf: params.replacementOf || null,
      status: 'draft',
      createdHeight: state.height
    };
    if (params.replacementOf) tx.id = 'SIMTX' + String(state.seq).padStart(3, '0') + 'R';
    return tx;
  }

  function mockBroadcast(state, tx, params) {
    params = params || {};
    if (tx.replacementOf) {
      var idx = -1;
      for (var i = 0; i < state.mempool.length; i++) if (state.mempool[i].id === tx.replacementOf) idx = i;
      if (idx === -1) throw new Error('Original transaction is not in the mempool.');
      var orig = state.mempool[idx];
      orig.status = 'replaced';
      state.replaced.push(orig);
      state.mempool.splice(idx, 1);
    }
    tx.status = 'pending';
    tx.broadcastHeight = state.height;
    state.mempool.push(tx);
    state.history.push({ height: state.height, text: (tx.replacementOf ? 'Replacement ' : 'Broadcast ') + tx.id + ' entered the mock mempool.' });
    return tx;
  }

  function mockMineBlock(state) {
    if (!state.mempool.length) {
      state.height += 1;
      state.history.push({ height: state.height, text: 'Empty block mined. Mempool was empty.' });
      return null;
    }
    var best = 0;
    for (var i = 1; i < state.mempool.length; i++) {
      if (state.mempool[i].feeRate > state.mempool[best].feeRate) best = i;
    }
    var tx = state.mempool.splice(best, 1)[0];
    state.height += 1;
    tx.status = 'confirmed';
    tx.blockHeight = state.height;
    tx.confirmations = 1;
    tx.inputs.forEach(function (inp) {
      state.utxos.forEach(function (u) { if (u.id === inp.id) u.spent = true; });
    });
    state.confirmed.unshift(tx);
    state.history.push({ height: state.height, text: 'Block mined with ' + tx.id + '. Fee rate ' + tx.feeRate + ' sat/vB selected first.' });
    return tx;
  }

  function mockMineReject(state) {
    state.height += 1;
    state.history.push({ height: state.height, text: 'Empty block mined. Pending transactions stay in the mempool.' });
  }

  var api = {
    createMockChain: createMockChain,
    mockBuildTx: mockBuildTx,
    mockBroadcast: mockBroadcast,
    mockMineBlock: mockMineBlock,
    mockMineReject: mockMineReject,
    mockEstimateVsize: mockEstimateVsize,
    cloneUtxos: cloneUtxos
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KeySenseMockChain = api;
})(typeof window !== 'undefined' ? window : globalThis);
