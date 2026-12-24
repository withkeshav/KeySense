/* Live mock-chain simulator for sweep, send, fees and replace-by-fee.
 * Every UTXO and transaction is simulated in this page. No keys, network,
 * storage or real broadcast are involved. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  function initTxSimLab(host) {
    if (!host) return;
    var api = window.KeySenseMockChain;
    if (!api) { host.textContent = 'Simulator script not loaded.'; return; }
    var state = api.createMockChain();
    state.fullRbf = true;
    var draft = null;
    host.textContent = '';
    host.appendChild(el('p', 'A local mock chain with fake UTXOs, a mock mempool and mock blocks. Try a sweep, a send with change, then replace a pending transaction with a higher fee. No value is real and no wallet is created.', 'hint'));
    var notice = el('p', 'Simulation only: these UTXOs and txids are invented. Real transactions need valid signatures and are handled on the separate offline and Transaction Lab pages.');
    notice.className = 'lab-note';
    notice.style.marginTop = '8px';
    host.appendChild(notice);

    var controls = el('div', null, 'split');
    var left = el('div', null, 'panel'); left.appendChild(el('h3', 'Mock wallet and payment', null));
    var utxoHost = el('div'); left.appendChild(utxoHost);
    var row1 = el('div', null, 'row tight');
    var modeWrap = el('div'); var modeLabel = el('label', 'Mode'); modeLabel.setAttribute('for', 'simMode');
    var modeSel = document.createElement('select'); modeSel.id = 'simMode';
    [['sweep', 'Sweep all selected UTXOs'], ['send', 'Send an amount with change']].forEach(function (o) { var opt = el('option', o[1]); opt.value = o[0]; modeSel.appendChild(opt); });
    modeWrap.appendChild(modeLabel); modeWrap.appendChild(modeSel);
    var amountWrap = el('div'); var amountLabel = el('label', 'Amount to send (sats)', null); amountLabel.setAttribute('for', 'simAmount');
    var amountInput = document.createElement('input'); amountInput.id = 'simAmount'; amountInput.type = 'number'; amountInput.min = '1'; amountInput.value = '90000';
    amountWrap.appendChild(amountLabel); amountWrap.appendChild(amountInput);
    row1.appendChild(modeWrap); row1.appendChild(amountWrap); left.appendChild(row1);
    var destLabel = el('label', 'Destination label (mock)'); destLabel.setAttribute('for', 'simDest');
    var destInput = document.createElement('input'); destInput.id = 'simDest'; destInput.type = 'text'; destInput.value = 'SIM-RECIPIENT';
    left.appendChild(destLabel); left.appendChild(destInput);
    var row2 = el('div', null, 'row tight');
    var rateWrap = el('div'); var rateLabel = el('label', 'Fee rate (sat/vB)', null); rateLabel.setAttribute('for', 'simFeeRate');
    var rateInput = document.createElement('input'); rateInput.id = 'simFeeRate'; rateInput.type = 'number'; rateInput.min = '1'; rateInput.step = '0.1'; rateInput.value = '5';
    rateWrap.appendChild(rateLabel); rateWrap.appendChild(rateInput);
    var rbfWrap = el('div'); rbfWrap.style.alignSelf = 'flex-end';
    rbfWrap.innerHTML = '';
    var rbfLabel = el('label', 'Signal RBF (sequence 0xfffffffd)', null); rbfLabel.setAttribute('for', 'simRbf');
    rbfLabel.style.display = 'flex'; rbfLabel.style.gap = '8px'; rbfLabel.style.alignItems = 'flex-start';
    var rbfCheck = document.createElement('input'); rbfCheck.id = 'simRbf'; rbfCheck.type = 'checkbox'; rbfCheck.checked = true;
    rbfLabel.appendChild(rbfCheck); rbfWrap.appendChild(rbfLabel);
    row2.appendChild(rateWrap); row2.appendChild(rbfWrap); left.appendChild(row2);
    var fullWrap = el('label', 'Mock mempool accepts full-RBF (modern Bitcoin Core default)', null);
    fullWrap.setAttribute('for', 'simFullRbf'); fullWrap.style.display = 'flex'; fullWrap.style.gap = '8px'; fullWrap.style.alignItems = 'flex-start'; fullWrap.style.fontWeight = '400';
    var fullCheck = document.createElement('input'); fullCheck.id = 'simFullRbf'; fullCheck.type = 'checkbox'; fullCheck.checked = true;
    fullWrap.insertBefore(fullCheck, fullWrap.firstChild); left.appendChild(fullWrap);
    var actions = el('div', null, 'actions');
    var buildBtn = el('button', 'Build mock transaction', 'btn-primary'); buildBtn.type = 'button';
    var broadcastBtn = el('button', 'Broadcast to mock mempool', 'btn-secondary'); broadcastBtn.type = 'button'; broadcastBtn.disabled = true;
    var mineBtn = el('button', 'Mine mock block', 'btn-secondary'); mineBtn.type = 'button';
    var resetBtn = el('button', 'Reset simulation', 'btn-secondary'); resetBtn.type = 'button';
    [buildBtn, broadcastBtn, mineBtn, resetBtn].forEach(function (b) { actions.appendChild(b); });
    left.appendChild(actions);
    var status = el('p', null, 'status'); status.setAttribute('role', 'status'); left.appendChild(status);
    controls.appendChild(left);

    var right = el('div', null, 'panel'); right.appendChild(el('h3', 'Mock chain state', null));
    var summary = el('div', null, 'metric-grid'); right.appendChild(summary);
    var buildOut = el('div'); right.appendChild(buildOut);
    var mempoolHost = el('div'); right.appendChild(mempoolHost);
    var confirmedHost = el('div'); right.appendChild(confirmedHost);
    var logHost = el('div'); right.appendChild(logHost);
    controls.appendChild(right);
    host.appendChild(controls);
    var notes = el('div', null, 'panel'); notes.style.marginTop = '16px'; notes.appendChild(el('h3', 'Notes', null)); var noteText = el('p', null, 'hint'); notes.appendChild(noteText); host.appendChild(notes);

    function el(tag, text, cls) { var n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }
    function setStatus(text, cls) { status.className = 'status' + (cls ? ' ' + cls : ''); status.textContent = text || ''; }
    function renderUtxos() {
      utxoHost.textContent = '';
      var title = el('p', 'Available mock UTXOs (select inputs):', 'hint'); utxoHost.appendChild(title);
      state.utxos.forEach(function (u) {
        var label = el('label', null, 'kv-row');
        label.style.display = 'flex'; label.style.gap = '8px'; label.style.alignItems = 'flex-start'; label.style.fontWeight = '400'; label.style.marginTop = '6px';
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = u.id; cb.checked = !u.spent; cb.disabled = u.spent;
        cb.addEventListener('change', function () { buildBtn.disabled = false; });
        label.appendChild(cb);
        var text = el('span', u.id + ' · ' + u.label + ' · ' + u.value + ' sats' + (u.spent ? ' (spent)' : ''), 'mono'); text.style.fontSize = '12px';
        label.appendChild(text); utxoHost.appendChild(label);
      });
    }
    function selectedIds() {
      return Array.prototype.slice.call(utxoHost.querySelectorAll('input[type="checkbox"]:checked')).map(function (c) { return c.value; });
    }
    function readParams() {
      var mode = modeSel.value;
      return {
        selectedIds: selectedIds(),
        mode: mode,
        amount: Number(amountInput.value),
        destination: destInput.value.trim() || 'SIM-RECIPIENT',
        feeRate: Number(rateInput.value),
        rbf: rbfCheck.checked,
        replacementOf: null
      };
    }
    function renderSummary() {
      summary.textContent = '';
      function metric(label, value) {
        var box = el('div', null, 'metric'); box.appendChild(el('div', label, 'metric-label')); box.appendChild(el('div', value, 'metric-value')); summary.appendChild(box);
      }
      metric('Block height', String(state.height));
      metric('Unspent UTXOs', String(state.utxos.filter(function (u) { return !u.spent; }).length));
      metric('Mempool', String(state.mempool.length));
      metric('Confirmed', String(state.confirmed.length));
    }
    function renderTx(tx, hostEl, actionsAllowed) {
      var box = el('div', null, 'panel'); box.style.marginTop = '10px'; box.style.background = 'var(--surface)';
      var head = el('div', null, 'sim-label'); head.style.fontWeight = '700'; head.textContent = tx.id + ' · ' + tx.mode + ' · ' + tx.fee + ' sats fee · ' + tx.feeRate + ' sat/vB · ' + tx.vsize + ' vB';
      box.appendChild(head);
      var lines = [];
      lines.push('Inputs: ' + tx.inputs.map(function (i) { return i.id + ' (' + i.value + ')'; }).join(', '));
      lines.push('Outputs: ' + tx.outputs.map(function (o) { return o.value + ' to ' + o.address; }).join('; '));
      lines.push('RBF signal: ' + (tx.rbf ? 'yes (sequence 0xfffffffd)' : 'no (sequence 0xffffffff)') + (tx.replacementOf ? ' · replaces ' + tx.replacementOf : '') + ' · status: ' + tx.status);
      var p = el('p', lines.join('\n'), 'hint'); p.style.whiteSpace = 'pre-wrap'; p.style.marginTop = '6px'; box.appendChild(p);
      if (actionsAllowed) {
        var replaceBtn = el('button', 'Replace with higher fee (use current fee rate)', 'btn-secondary'); replaceBtn.type = 'button';
        replaceBtn.disabled = tx.status !== 'pending';
        replaceBtn.addEventListener('click', function () { replaceTx(tx); });
        box.appendChild(replaceBtn);
      }
      hostEl.appendChild(box);
    }
    function renderLists() {
      mempoolHost.textContent = ''; confirmedHost.textContent = ''; logHost.textContent = '';
      mempoolHost.appendChild(el('p', 'Mock mempool (waiting for a block):', 'hint'));
      if (!state.mempool.length) mempoolHost.appendChild(el('p', 'Empty.', 'lab-note'));
      state.mempool.forEach(function (tx) { renderTx(tx, mempoolHost, true); });
      confirmedHost.appendChild(el('p', 'Confirmed mock blocks:', 'hint')); confirmedHost.style.marginTop = '10px';
      if (!state.confirmed.length) confirmedHost.appendChild(el('p', 'None yet.', 'lab-note'));
      state.confirmed.slice(0, 4).forEach(function (tx) { renderTx(tx, confirmedHost, false); });
      logHost.appendChild(el('p', 'Activity notes:', 'hint')); logHost.style.marginTop = '10px';
      state.history.slice(-5).reverse().forEach(function (h) { logHost.appendChild(el('p', 'Height ' + h.height + ': ' + h.text, 'lab-note')); });
      renderSummary();
    }
    function updateMode() { amountInput.disabled = modeSel.value === 'sweep'; }
    function buildDraft() {
      try {
        var tx = api.mockBuildTx(state, readParams());
        draft = tx;
        buildOut.textContent = '';
        buildOut.appendChild(el('p', 'Draft transaction (not in mempool yet):', 'hint'));
        renderTx(tx, buildOut, false);
        broadcastBtn.disabled = false;
        setStatus('Mock transaction built. Review inputs, outputs and fee, then broadcast it to the mock mempool.', 'ok');
        noteText.textContent = 'Fee = estimated virtual size × fee rate. A sweep uses the leftover after fee as one output; a send pays the amount and returns change above the dust threshold. All values are simulated.';
      } catch (err) { draft = null; broadcastBtn.disabled = true; setStatus(err.message || String(err), 'bad'); }
    }
    function replaceTx(original) {
      try {
        var sweep = original.mode === 'sweep';
        var params = {
          selectedIds: original.inputs.map(function (i) { return i.id; }),
          mode: original.mode,
          amount: sweep ? 0 : original.outputs[0].value,
          destination: original.outputs[0].address,
          feeRate: Number(rateInput.value),
          rbf: true,
          replacementOf: original.id
        };
        var tx = api.mockBuildTx(state, params);
        api.mockBroadcast(state, tx, {});
        draft = null; buildOut.textContent = ''; broadcastBtn.disabled = true;
        renderUtxos(); renderLists();
        setStatus('Replacement ' + tx.id + ' entered the mock mempool at ' + tx.feeRate + ' sat/vB. Original ' + original.id + ' is marked replaced. This is a replacement policy simulation, not a guarantee on the real network.', 'ok');
        noteText.textContent = 'RBF teaches replacement policy: the original must signal replaceability unless the mock mempool allows full-RBF, and the replacement must pay both a higher absolute fee and a higher fee rate. A confirmed transaction cannot be replaced.';
      } catch (err) { setStatus(err.message || String(err), 'bad'); }
    }
    buildBtn.addEventListener('click', buildDraft);
    broadcastBtn.addEventListener('click', function () {
      if (!draft) return;
      try { api.mockBroadcast(state, draft, {}); draft = null; broadcastBtn.disabled = true; buildOut.textContent = ''; renderUtxos(); renderLists(); setStatus('Mock transaction entered the mempool. It is not confirmed until a mock block mines it.', 'ok'); noteText.textContent = 'Broadcasting only puts the transaction in the mock mempool. Miners select by fee rate; a higher fee rate can confirm sooner. RBF can replace a pending transaction, but a confirmed transaction is final in this simulation.'; }
      catch (err) { setStatus(err.message || String(err), 'bad'); }
    });
    mineBtn.addEventListener('click', function () {
      var tx = api.mockMineBlock(state);
      renderUtxos(); renderLists();
      setStatus(tx ? 'Mock block mined with ' + tx.id + ' (fee rate ' + tx.feeRate + ' sat/vB).' : 'Empty mock block mined; pending transactions stay in the mempool.', tx ? 'ok' : '');
    });
    resetBtn.addEventListener('click', function () { state = api.createMockChain(); state.fullRbf = fullCheck.checked; draft = null; buildOut.textContent = ''; broadcastBtn.disabled = true; modeSel.value = 'sweep'; amountInput.value = '90000'; destInput.value = 'SIM-RECIPIENT'; rateInput.value = '5'; rbfCheck.checked = true; fullCheck.checked = true; updateMode(); renderUtxos(); renderLists(); setStatus('Simulation reset. UTXOs are available again.', ''); noteText.textContent = 'All data is mock data. Build a transaction to start.'; });
    fullCheck.addEventListener('change', function () { state.fullRbf = fullCheck.checked; });
    modeSel.addEventListener('change', updateMode);
    updateMode(); renderUtxos(); renderLists(); buildDraft();
  }
  window.initTxSimLab = initTxSimLab;
})();
