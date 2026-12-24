/* Transaction Lab: compose Bitcoin signing requests, review signed raw
 * transactions and broadcast only after an explicit user action. Never
 * accepts private keys or seed phrases. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  var BTC_API = {
    mainnet: 'https://mempool.space/api',
    testnet: 'https://mempool.space/testnet/api',
    signet: 'https://mempool.space/signet/api'
  };
  var BTC_LINKS = {
    mainnet: { mempool: 'https://mempool.space/tx/push', blockstream: 'https://blockstream.info/tx/push', tx: 'https://mempool.space/tx/' },
    testnet: { mempool: 'https://mempool.space/testnet/tx/push', blockstream: 'https://blockstream.info/testnet/tx/push', tx: 'https://mempool.space/testnet/tx/' },
    signet: { mempool: 'https://mempool.space/signet/tx/push', blockstream: null, tx: 'https://mempool.space/signet/tx/' }
  };
  var EVM_NETWORKS = {
    sepolia: { label: 'Ethereum Sepolia', chainId: 11155111, rpc: 'https://ethereum-sepolia-rpc.publicnode.com', explorer: 'https://sepolia.etherscan.io/tx/', push: 'https://sepolia.etherscan.io/pushTx' },
    ethereum: { label: 'Ethereum mainnet', chainId: 1, rpc: 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io/tx/', push: 'https://etherscan.io/pushTx' }
  };
  var SOL_NETWORKS = {
    devnet: { label: 'Solana devnet', rpc: 'https://api.devnet.solana.com', explorer: 'https://solscan.io/tx/', cluster: '?cluster=devnet' },
    mainnet: { label: 'Solana mainnet-beta', rpc: 'https://api.mainnet-beta.solana.com', explorer: 'https://solscan.io/tx/', cluster: '' }
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function setStatus(id, text, cls) {
    var n = typeof id === 'string' ? $(id) : id;
    if (!n) return;
    n.className = 'status' + (cls ? ' ' + cls : '');
    n.textContent = text || '';
  }
  function addKv(host, label, value, mono) {
    var row = el('div', null, 'kv-row');
    var k = el('strong', label);
    var v = el('span', mono ? 'mono' : null);
    v.textContent = value;
    if (mono) v.style.wordBreak = 'break-all';
    row.appendChild(k); row.appendChild(v); host.appendChild(row);
    return row;
  }
  function addActionLink(host, href, label) {
    var a = el('a', label, 'btn-secondary');
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.style.display = 'inline-flex'; a.style.alignItems = 'center'; a.style.textDecoration = 'none';
    host.appendChild(a);
  }
  function copyTextButton(host, getText, label) {
    var b = el('button', label || 'Copy', 'btn-secondary');
    b.type = 'button';
    b.addEventListener('click', function () {
      if (!window.labCopyText) { b.textContent = 'Copy failed'; return; }
      window.labCopyText(getText(), function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = label || 'Copy'; }, 1200); }, function () { b.textContent = 'Copy failed'; });
    });
    host.appendChild(b);
    return b;
  }
  function parseSats(value, label) {
    var s = String(value == null ? '' : value).trim();
    if (!/^\d+$/.test(s)) throw new Error((label || 'Amount') + ' must be a whole number of satoshis.');
    var n = Number(s);
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error((label || 'Amount') + ' must be a positive whole number of satoshis.');
    return n;
  }
  function formatUsdLike(value) { return String(value); }

  /* ---------------- Bitcoin compose ---------------- */
  var btcState = { network: 'testnet', utxos: [], request: null, review: null, info: null };

  function btcBase() { return BTC_API[btcState.network] || BTC_API.testnet; }
  function btcLinks() { return BTC_LINKS[btcState.network] || BTC_LINKS.testnet; }

  function renderBtcUtxos() {
    var host = $('txBtcUtxoList');
    if (!host) return;
    host.textContent = '';
    if (!btcState.utxos.length) {
      var p = el('p', 'No UTXOs loaded. Click Fetch UTXOs and fee for the selected address.', 'hint');
      host.appendChild(p);
      return;
    }
    var title = el('p', 'Select the UTXOs to spend:', 'hint');
    title.style.marginTop = '10px';
    host.appendChild(title);
    btcState.utxos.forEach(function (u, idx) {
      var row = el('label', null, 'kv-row');
      row.style.display = 'flex';
      row.style.alignItems = 'flex-start';
      row.style.gap = '8px';
      row.style.fontWeight = '400';
      row.style.marginTop = '6px';
      row.style.cursor = 'pointer';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.setAttribute('data-utxo-index', String(idx));
      cb.style.marginTop = '3px';
      cb.addEventListener('change', updateBtcEstimate);
      row.appendChild(cb);
      var text = el('span', u.value + ' sats · ' + (u.confirmed ? 'confirmed' : 'unconfirmed') + ' · ' + u.txid.slice(0, 16) + '…:' + u.vout, 'mono');
      text.style.fontFamily = 'var(--mono)';
      text.style.fontSize = '12px';
      row.appendChild(text);
      host.appendChild(row);
    });
  }

  function selectedBtcUtxos() {
    var out = [];
    var boxes = document.querySelectorAll('#txBtcUtxoList input[data-utxo-index]');
    boxes.forEach(function (cb) {
      if (cb.checked) {
        var idx = parseInt(cb.getAttribute('data-utxo-index'), 10);
        if (btcState.utxos[idx]) out.push(btcState.utxos[idx]);
      }
    });
    return out;
  }

  function btcComposeInputs() {
    var from = ($('txBtcFrom') && $('txBtcFrom').value.trim()) || '';
    var info = btcAddressInfo(from, btcState.network);
    var inputType;
    if (info.type === 'p2pkh') inputType = 'p2pkh';
    else if (info.type === 'p2sh') inputType = 'p2sh-p2wpkh';
    else if (info.type === 'p2wpkh') inputType = 'p2wpkh';
    else throw new Error('This address type (' + info.type + ') is not supported in the v1 local signer. Use P2PKH, P2SH-P2WPKH or P2WPKH, or broadcast an externally signed transaction.');
    return { info: info, inputType: inputType, address: from };
  }

  function computeBtcPlan() {
    var from = ($('txBtcFrom') && $('txBtcFrom').value.trim()) || '';
    if (!from) throw new Error('Enter the public from address.');
    var composeInfo = btcComposeInputs();
    var selected = selectedBtcUtxos();
    if (!selected.length) throw new Error('Fetch UTXOs and select at least one.');
    var totalIn = selected.reduce(function (sum, u) { return sum + u.value; }, 0);
    var feeRate = Number(($('txBtcFeeRate') && $('txBtcFeeRate').value) || '0');
    if (!isFinite(feeRate) || feeRate <= 0) throw new Error('Fee rate must be a positive number.');
    var mode = $('txBtcMode') ? $('txBtcMode').value : 'sweep';
    var dest = ($('txBtcDest') && $('txBtcDest').value.trim()) || '';
    if (!dest) throw new Error('Enter a destination address.');
    var destInfo = btcAddressInfo(dest, btcState.network);
    if (destInfo.type === 'p2wsh') {
      // P2WSH is a valid output type; estimation handles it as witness output.
    }
    var inputs = selected.map(function (u) {
      return { txid: u.txid, vout: u.vout, value: u.value, address: from, type: composeInfo.inputType };
    });
    var outputs = [];
    var vsize;
    var fee;
    var change = 0;
    if (mode === 'sweep') {
      vsize = btcEstimateVsize(inputs, [dest]);
      fee = Math.ceil(vsize * feeRate);
      var sweepValue = totalIn - fee;
      if (sweepValue <= 0) throw new Error('The selected UTXOs do not cover the estimated fee.');
      outputs.push({ address: dest, value: sweepValue });
    } else {
      var amount = parseSats($('txBtcAmount') ? $('txBtcAmount').value : '', 'Amount');
      var vsizeTwo = btcEstimateVsize(inputs, [dest, from]);
      var feeTwo = Math.ceil(vsizeTwo * feeRate);
      change = totalIn - amount - feeTwo;
      if (change < 0) throw new Error('Not enough selected UTXOs for the amount plus the estimated fee. Need ' + (amount + feeTwo) + ' sats, have ' + totalIn + ' sats.');
      if (change < 546) {
        // Dust change would be uneconomic to spend. Add it to the fee and use one output.
        vsize = btcEstimateVsize(inputs, [dest]);
        fee = totalIn - amount;
        change = 0;
        if (fee <= 0) throw new Error('Amount must be less than the selected inputs.');
        outputs.push({ address: dest, value: amount });
      } else {
        vsize = vsizeTwo;
        fee = feeTwo;
        outputs.push({ address: dest, value: amount });
        outputs.push({ address: from, value: change });
      }
    }
    return {
      network: btcState.network,
      rbf: !!($('txBtcRbf') && $('txBtcRbf').checked),
      locktime: 0,
      inputs: inputs,
      outputs: outputs,
      fee: fee,
      feeRate: feeRate,
      vsize: vsize,
      totalIn: totalIn,
      change: change,
      inputType: composeInfo.inputType,
      addressType: composeInfo.info.type
    };
  }

  function updateBtcEstimate() {
    var note = $('txBtcFeeNote');
    if (!note) return;
    var mode = $('txBtcMode') ? $('txBtcMode').value : 'sweep';
    var amountEl = $('txBtcAmount');
    if (amountEl) amountEl.disabled = mode === 'sweep';
    try {
      var plan = computeBtcPlan();
      note.textContent = 'Estimated ' + plan.vsize + ' vB at ' + plan.feeRate + ' sat/vB. Estimated fee: ' + plan.fee + ' sats. ' +
        (plan.change ? 'Change returning to the from address: ' + plan.change + ' sats.' : (mode === 'sweep' ? 'Sweep output: ' + plan.outputs[0].value + ' sats.' : 'No change output; leftover beyond the amount is added to the fee.'));
    } catch (err) {
      note.textContent = 'Estimate: ' + (err.message || String(err));
    }
  }

  async function fetchJson(url) {
    var res = await fetch(url, { method: 'GET', headers: { 'Accept': 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' from ' + url);
    return res.json();
  }

  function wireBitcoinCompose() {
    var netSel = $('txBtcNetwork');
    var fromEl = $('txBtcFrom');
    if (!netSel || !fromEl) return;
    netSel.value = btcState.network;
    function reset() {
      btcState.utxos = [];
      btcState.request = null;
      btcState.info = null;
      renderBtcUtxos();
      var reqOut = $('txBtcRequestOut'); if (reqOut) reqOut.value = '';
      var copyReq = $('txBtcCopyRequestBtn'); if (copyReq) copyReq.disabled = true;
      var out = $('txBtcComposeOut'); if (out) out.textContent = '';
      var status = $('txBtcComposeStatus'); if (status) setStatus(status, '', '');
      updateBtcEstimate();
    }
    netSel.addEventListener('change', function () {
      btcState.network = netSel.value;
      reset();
      setStatus('txBtcFetchStatus', 'Network changed to ' + btcState.network + '. Fetch UTXOs for this address on the selected network.', 'warn');
    });
    fromEl.addEventListener('input', function () {
      btcState.utxos = [];
      btcState.request = null;
      renderBtcUtxos();
      var copyReq = $('txBtcCopyRequestBtn'); if (copyReq) copyReq.disabled = true;
    });
    if ($('txBtcExampleBtn')) $('txBtcExampleBtn').addEventListener('click', function () {
      btcState.network = 'mainnet';
      netSel.value = 'mainnet';
      fromEl.value = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
      reset();
      setStatus('txBtcFetchStatus', 'Loaded the public BIP84 example address. It is a test vector, not a promise that spendable UTXOs exist. Use testnet for practice.', 'warn');
    });
    if ($('txBtcFetchBtn')) $('txBtcFetchBtn').addEventListener('click', async function () {
      var btn = $('txBtcFetchBtn');
      btn.disabled = true;
      setStatus('txBtcFetchStatus', 'Fetching UTXOs and suggested fee rate from mempool.space...', '');
      try {
        var addr = fromEl.value.trim();
        if (!addr) throw new Error('Enter a public address first.');
        var info = btcAddressInfo(addr, btcState.network);
        btcState.info = info;
        if (info.type === 'p2tr' || info.type === 'p2wsh') {
          setStatus('txBtcFetchStatus', 'Address type ' + info.type + ' is not supported by the v1 local signer. You can still use the broadcast section for an externally signed transaction.', 'warn');
        }
        var data = await fetchJson(btcBase() + '/address/' + encodeURIComponent(addr) + '/utxo');
        if (!Array.isArray(data)) throw new Error('Unexpected UTXO response.');
        btcState.utxos = data.filter(function (u) {
          return u && typeof u.txid === 'string' && /^[0-9a-fA-F]{64}$/.test(u.txid) && Number.isInteger(u.vout) && Number.isInteger(u.value) && u.value > 0;
        }).map(function (u) { return { txid: u.txid.toLowerCase(), vout: u.vout, value: u.value, confirmed: !!(u.status && u.status.confirmed) }; });
        renderBtcUtxos();
        var feeNote = '';
        try {
          var fees = await fetchJson(btcBase() + '/v1/fees/recommended');
          var suggested = Number(fees && (fees.halfHourFee || fees.fastestFee || fees.economyFee || 5));
          if (isFinite(suggested) && suggested > 0 && $('txBtcFeeRate')) {
            $('txBtcFeeRate').value = String(Math.max(1, Math.ceil(suggested)));
            feeNote = ' Suggested fee rate: ' + Math.ceil(suggested) + ' sat/vB (half-hour estimate).';
          }
        } catch (feeErr) { feeNote = ' Fee suggestion failed: ' + (feeErr.message || feeErr) + '. You can enter a fee rate manually.'; }
        setStatus('txBtcFetchStatus', 'Loaded ' + btcState.utxos.length + ' UTXO(s).' + feeNote, btcState.utxos.length ? 'ok' : 'warn');
        updateBtcEstimate();
      } catch (err) {
        setStatus('txBtcFetchStatus', err.message || String(err), 'bad');
      } finally { btn.disabled = false; }
    });
    ['txBtcMode', 'txBtcAmount', 'txBtcFeeRate', 'txBtcDest', 'txBtcRbf'].forEach(function (id) {
      var n = $(id);
      if (n) { n.addEventListener('input', updateBtcEstimate); n.addEventListener('change', updateBtcEstimate); }
    });
    if ($('txBtcBuildBtn')) $('txBtcBuildBtn').addEventListener('click', function () {
      var out = $('txBtcComposeOut'); if (!out) return;
      out.textContent = '';
      try {
        var plan = computeBtcPlan();
        var req = {
          version: 1,
          network: plan.network,
          rbf: plan.rbf,
          locktime: 0,
          inputs: plan.inputs,
          outputs: plan.outputs
        };
        btcState.request = req;
        var reqOut = $('txBtcRequestOut'); reqOut.value = JSON.stringify(req, null, 2);
        var copyBtn = $('txBtcCopyRequestBtn'); if (copyBtn) copyBtn.disabled = false;
        addKv(out, 'Network', plan.network, false);
        addKv(out, 'Inputs', String(plan.inputs.length) + ' (' + plan.inputType + ')', false);
        addKv(out, 'Outputs', String(plan.outputs.length), false);
        addKv(out, 'Fee', plan.fee + ' sats at ' + plan.feeRate + ' sat/vB (estimated ' + plan.vsize + ' vB)', false);
        addKv(out, 'Change', plan.change ? plan.change + ' sats' : 'none', false);
        addKv(out, 'RBF signal', plan.rbf ? 'yes (0xfffffffd)' : 'no (0xffffffff)', false);
        plan.outputs.forEach(function (o, i) {
          addKv(out, 'Output ' + (i + 1), o.value + ' sats to ' + o.address, true);
        });
        var note = el('p', plan.inputType === 'p2sh-p2wpkh' ? 'P2SH is treated as a single-key wrapped SegWit address. The offline signer will refuse it if the key does not derive that exact P2SH address. Multisig and other scripts are not supported in v1.' : 'Copy this request into the offline Wallet Lab. The request has no private key and no signature.', 'hint');
        out.appendChild(note);
        out.appendChild(el('p', 'UTXO values and fee suggestions came from mempool.space. Treat them as provider claims: verify them in an independent node or explorer before using real funds. The offline signer cannot verify input values.', 'hint'));
        setStatus('txBtcComposeStatus', 'Signing request built. Review it, then copy it to Wallet Lab to sign.', 'ok');
      } catch (err) {
        setStatus('txBtcComposeStatus', err.message || String(err), 'bad');
      }
    });
    if ($('txBtcCopyRequestBtn')) $('txBtcCopyRequestBtn').addEventListener('click', function () {
      var req = $('txBtcRequestOut');
      var btn = $('txBtcCopyRequestBtn');
      if (!req || !req.value) return;
      if (window.labCopyText) window.labCopyText(req.value, function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy request JSON'; }, 1200); }, function () { btn.textContent = 'Copy failed'; });
    });
    updateBtcEstimate();
  }

  /* ---------------- Bitcoin broadcast ---------------- */
  function resetBtcBroadcast() {
    btcState.review = null;
    var out = $('txBtcReviewOut'); if (out) out.textContent = '';
    var links = $('txBtcPushLinks'); if (links) links.textContent = '';
    var rawCopy = $('txBtcCopyRawBtn'); if (rawCopy) rawCopy.disabled = true;
    var broadcastBtn = $('txBtcBroadcastBtn'); if (broadcastBtn) broadcastBtn.disabled = true;
    var bstatus = $('txBtcBroadcastStatus'); if (bstatus) setStatus(bstatus, '', '');
    var bout = $('txBtcBroadcastOut'); if (bout) bout.textContent = '';
    var confirm = $('txBtcConfirm'); if (confirm) confirm.checked = false;
  }
  function wireBitcoinBroadcast() {
    var netSel = $('txBtcBroadcastNetwork');
    var rawEl = $('txBtcRawInput');
    if (!netSel || !rawEl) return;
    function linksFor(network) {
      var links = $('txBtcPushLinks');
      if (!links) return;
      links.textContent = '';
      var l = BTC_LINKS[network] || BTC_LINKS.testnet;
      addActionLink(links, l.mempool, 'Open mempool.space push page');
      if (l.blockstream) addActionLink(links, l.blockstream, 'Open blockstream.info push page');
    }
    netSel.addEventListener('change', function () { resetBtcBroadcast(); linksFor(netSel.value); });
    rawEl.addEventListener('input', resetBtcBroadcast);
    if ($('txBtcReviewBtn')) $('txBtcReviewBtn').addEventListener('click', function () {
      resetBtcBroadcast();
      var out = $('txBtcReviewOut'); if (!out) return;
      try {
        var raw = rawEl.value.trim();
        if (!raw) throw new Error('Paste a signed raw Bitcoin transaction first.');
        var network = netSel.value;
        var parsed = btcParseRawTx(raw);
        btcState.review = { network: network, raw: raw, parsed: parsed };
        var rowsHost = el('div', null, 'kv');
        addKv(rowsHost, 'Selected network', network + ' (raw transactions do not include a network label)', false);
        addKv(rowsHost, 'Transaction ID', parsed.txid, true);
        addKv(rowsHost, 'Version', String(parsed.version), false);
        addKv(rowsHost, 'SegWit witness', parsed.segwit ? 'yes' : 'no', false);
        addKv(rowsHost, 'Inputs', String(parsed.inputs.length), false);
        addKv(rowsHost, 'Outputs', String(parsed.outputs.length), false);
        var totalOut = 0;
        parsed.outputs.forEach(function (o) { totalOut += o.value; });
        addKv(rowsHost, 'Total output', totalOut + ' sats (' + btcFormatSats(totalOut) + ')', false);
        addKv(rowsHost, 'Size', parsed.size + ' bytes; approximate virtual size ' + parsed.vsize + ' vB', false);
        var target = el('div', null, 'kv');
        parsed.outputs.forEach(function (o, idx) {
          var addr = btcScriptPubKeyToAddress('0x' + btcBytesToHex(o.scriptPubKey), network) || btcScriptPubKeyToAddress(btcBytesToHex(o.scriptPubKey), network);
          addKv(target, 'Output ' + (idx + 1), o.value + ' sats to ' + (addr || 'unrecognised script: ' + btcBytesToHex(o.scriptPubKey)), true);
        });
        out.appendChild(rowsHost);
        out.appendChild(el('p', 'Outputs', 'hint'));
        out.appendChild(target);
        var note = el('p', 'Fee cannot be verified from a raw transaction alone. Check the transaction in the offline signer and wallet before broadcasting. This page does not guarantee that the inputs exist or that the transaction will confirm.', 'hint');
        out.appendChild(note);
        linksFor(network);
        $('txBtcCopyRawBtn').disabled = false;
        setStatus('txBtcReviewStatus', 'Decoded locally. Confirm the details and network before choosing a broadcast method.', 'ok');
        updateBtcBroadcastButton();
      } catch (err) {
        setStatus('txBtcReviewStatus', err.message || String(err), 'bad');
      }
    });
    function updateBtcBroadcastButton() {
      var btn = $('txBtcBroadcastBtn');
      var confirm = $('txBtcConfirm');
      if (btn) btn.disabled = !(btcState.review && confirm && confirm.checked);
    }
    if ($('txBtcConfirm')) $('txBtcConfirm').addEventListener('change', updateBtcBroadcastButton);
    if ($('txBtcCopyRawBtn')) $('txBtcCopyRawBtn').addEventListener('click', function () {
      if (!rawEl.value.trim() || !window.labCopyText) return;
      var b = $('txBtcCopyRawBtn');
      window.labCopyText(rawEl.value.trim(), function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy raw transaction'; }, 1200); }, function () { b.textContent = 'Copy failed'; });
    });
    if ($('txBtcBroadcastBtn')) $('txBtcBroadcastBtn').addEventListener('click', async function () {
      var review = btcState.review;
      if (!review) { setStatus('txBtcBroadcastStatus', 'Decode and confirm a transaction first.', 'bad'); return; }
      var btn = $('txBtcBroadcastBtn');
      btn.disabled = true;
      setStatus('txBtcBroadcastStatus', 'Sending raw transaction to mempool.space...', '');
      try {
        var res = await fetch(BTC_API[review.network] + '/tx', { method: 'POST', headers: { 'Content-Type': 'text/plain', 'Accept': 'text/plain' }, body: review.raw });
        var text = (await res.text()).trim();
        if (!res.ok) throw new Error('Broadcast failed: HTTP ' + res.status + ' ' + (text || ''));
        if (!/^[0-9a-fA-F]{64}$/.test(text)) throw new Error('Unexpected broadcast response: ' + (text || 'empty'));
        var out = $('txBtcBroadcastOut'); if (out) {
          out.textContent = '';
          var d = el('div', null, 'kv');
          addKv(d, 'Returned transaction ID', text, true);
          if (text.toLowerCase() !== review.parsed.txid.toLowerCase()) addKv(d, 'Note', 'Returned txid differs from the decoded txid. Check this in an explorer before assuming success.', true);
          out.appendChild(d);
          var l = BTC_LINKS[review.network];
          if (l && l.tx) addActionLink(out, l.tx + text, 'Open transaction in mempool.space');
        }
        setStatus('txBtcBroadcastStatus', 'Broadcast request accepted. A txid is not confirmation, and it can still be replaced or dropped from mempools.', 'ok');
      } catch (err) {
        setStatus('txBtcBroadcastStatus', (err.message || String(err)) + ' Treat a timeout as unknown: check an explorer before trying again.', 'bad');
      } finally { btn.disabled = !(btcState.review && $('txBtcConfirm') && $('txBtcConfirm').checked); }
    });
    linksFor(netSel.value);
  }

  /* ---------------- EVM broadcast ---------------- */
  var evmState = { review: null };
  function resetEvm() {
    evmState.review = null;
    var out = $('txEvmReviewOut'); if (out) out.textContent = '';
    var links = $('txEvmPushLinks'); if (links) links.textContent = '';
    if ($('txEvmCopyRawBtn')) $('txEvmCopyRawBtn').disabled = true;
    if ($('txEvmBroadcastBtn')) $('txEvmBroadcastBtn').disabled = true;
    if ($('txEvmConfirm')) $('txEvmConfirm').checked = false;
    setStatus('txEvmReviewStatus', '', '');
    var bout = $('txEvmBroadcastOut'); if (bout) bout.textContent = '';
    setStatus('txEvmBroadcastStatus', '', '');
  }
  function wireEvm() {
    var netSel = $('txEvmNetwork');
    var rawEl = $('txEvmRawInput');
    if (!netSel || !rawEl) return;
    function updateEvmButton() {
      var btn = $('txEvmBroadcastBtn');
      if (btn) btn.disabled = !(evmState.review && $('txEvmConfirm') && $('txEvmConfirm').checked);
    }
    netSel.addEventListener('change', resetEvm);
    rawEl.addEventListener('input', resetEvm);
    if ($('txEvmConfirm')) $('txEvmConfirm').addEventListener('change', updateEvmButton);
    if ($('txEvmCopyRawBtn')) $('txEvmCopyRawBtn').addEventListener('click', function () {
      var raw = rawEl.value.trim(); if (!raw || !window.labCopyText) return;
      var b = $('txEvmCopyRawBtn');
      window.labCopyText(raw, function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy raw transaction'; }, 1200); }, function () { b.textContent = 'Copy failed'; });
    });
    if ($('txEvmReviewBtn')) $('txEvmReviewBtn').addEventListener('click', function () {
      resetEvm();
      var out = $('txEvmReviewOut'); if (!out) return;
      try {
        var raw = rawEl.value.trim();
        if (!raw) throw new Error('Paste a signed EVM raw transaction first.');
        var cfg = EVM_NETWORKS[netSel.value];
        var tx = ethers.utils.parseTransaction(raw);
        if (!tx) throw new Error('Could not decode the EVM transaction.');
        if (!tx.r || !tx.s) throw new Error('This transaction is not signed. Sign it in your wallet first.');
        if (Number(tx.chainId) !== cfg.chainId) throw new Error('Chain ID mismatch. The transaction is for chain ' + tx.chainId + ', but the selected network is ' + cfg.chainId + ' (' + cfg.label + ').');
        evmState.review = { network: netSel.value, raw: raw, tx: tx };
        var host = el('div', null, 'kv');
        addKv(host, 'Network', cfg.label + ' (chain ' + cfg.chainId + ')', false);
        addKv(host, 'From (recovered)', tx.from || 'unknown', true);
        addKv(host, 'To', tx.to || '(contract creation)', true);
        addKv(host, 'Value', ethers.utils.formatEther(tx.value) + ' ETH', false);
        addKv(host, 'Nonce', String(tx.nonce), false);
        addKv(host, 'Gas limit', tx.gasLimit ? tx.gasLimit.toString() : 'unknown', false);
        if (tx.maxFeePerGas) addKv(host, 'Max fee per gas', ethers.utils.formatUnits(tx.maxFeePerGas, 'gwei') + ' gwei', false);
        if (tx.maxPriorityFeePerGas) addKv(host, 'Max priority fee', ethers.utils.formatUnits(tx.maxPriorityFeePerGas, 'gwei') + ' gwei', false);
        if (tx.gasPrice) addKv(host, 'Gas price', ethers.utils.formatUnits(tx.gasPrice, 'gwei') + ' gwei', false);
        addKv(host, 'Transaction type', String(tx.type == null ? 'legacy' : tx.type), false);
        var data = tx.data || '0x';
        addKv(host, 'Calldata', data === '0x' ? 'empty' : ((data.length - 2) / 2) + ' bytes, selector ' + data.slice(0, 10), true);
        out.appendChild(host);
        var warn = el('p', 'Calldata is shown only as a selector and byte count. This page does not decode contract calls, token approvals or internal transfers. Check the request in your wallet and contract documentation before broadcasting.', 'hint');
        out.appendChild(warn);
        var links = $('txEvmPushLinks'); links.textContent = '';
        addActionLink(links, cfg.push, 'Open Etherscan push page');
        $('txEvmCopyRawBtn').disabled = false;
        setStatus('txEvmReviewStatus', 'Decoded and chain ID matched. Confirm the details before broadcasting.', 'ok');
        updateEvmButton();
      } catch (err) {
        setStatus('txEvmReviewStatus', err.message || String(err), 'bad');
      }
    });
    if ($('txEvmBroadcastBtn')) $('txEvmBroadcastBtn').addEventListener('click', async function () {
      var review = evmState.review;
      if (!review) { setStatus('txEvmBroadcastStatus', 'Decode and confirm a transaction first.', 'bad'); return; }
      var cfg = EVM_NETWORKS[review.network];
      var btn = $('txEvmBroadcastBtn'); btn.disabled = true;
      setStatus('txEvmBroadcastStatus', 'Sending raw transaction to ' + cfg.label + ' public RPC...', '');
      try {
        var res = await fetch(cfg.rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_sendRawTransaction', params: [review.raw] }) });
        var body = await res.json().catch(function () { return null; });
        if (!res.ok) throw new Error('RPC HTTP ' + res.status + (body && body.error ? ': ' + (body.error.message || JSON.stringify(body.error)) : ''));
        if (!body || body.error) throw new Error('RPC error: ' + (body && body.error ? (body.error.message || JSON.stringify(body.error)) : 'empty response'));
        if (typeof body.result !== 'string') throw new Error('Unexpected RPC response.');
        var out = $('txEvmBroadcastOut'); out.textContent = '';
        var host = el('div', null, 'kv');
        addKv(host, 'Transaction hash', body.result, true);
        out.appendChild(host);
        addActionLink(out, cfg.explorer + body.result, 'Open transaction in explorer');
        setStatus('txEvmBroadcastStatus', 'Broadcast request accepted. A hash is not confirmation and the transaction can still fail or be dropped.', 'ok');
      } catch (err) {
        setStatus('txEvmBroadcastStatus', (err.message || String(err)) + ' Treat a timeout as unknown. Check an explorer before trying again.', 'bad');
      } finally { btn.disabled = !(evmState.review && $('txEvmConfirm') && $('txEvmConfirm').checked); }
    });
  }

  /* ---------------- Solana broadcast ---------------- */
  var solState = { review: null };
  function decodeBase64ToBytes(input) {
    var clean = String(input || '').replace(/\s+/g, '');
    if (!clean) throw new Error('Paste a signed Solana transaction in base64.');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4 !== 0) throw new Error('Transaction is not valid base64.');
    var bin;
    try { bin = atob(clean); } catch (_) { throw new Error('Transaction base64 could not be decoded.'); }
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes: bytes, clean: clean };
  }
  function readShortVec(bytes, pos) {
    var value = 0, shift = 0, b;
    do {
      if (pos >= bytes.length) throw new Error('Truncated signature count.');
      b = bytes[pos++]; value |= (b & 0x7f) << shift; shift += 7;
      if (shift > 14) throw new Error('Signature count is too large.');
    } while (b & 0x80);
    return { value: value, pos: pos };
  }
  function resetSol() {
    solState.review = null;
    if ($('txSolReviewOut')) $('txSolReviewOut').textContent = '';
    if ($('txSolCopyRawBtn')) $('txSolCopyRawBtn').disabled = true;
    if ($('txSolBroadcastBtn')) $('txSolBroadcastBtn').disabled = true;
    if ($('txSolConfirm')) $('txSolConfirm').checked = false;
    setStatus('txSolReviewStatus', '', '');
    if ($('txSolBroadcastOut')) $('txSolBroadcastOut').textContent = '';
    setStatus('txSolBroadcastStatus', '', '');
  }
  function wireSolana() {
    var netSel = $('txSolNetwork'), rawEl = $('txSolRawInput');
    if (!netSel || !rawEl) return;
    function updateSolButton() {
      var b = $('txSolBroadcastBtn');
      if (b) b.disabled = !(solState.review && $('txSolConfirm') && $('txSolConfirm').checked);
    }
    netSel.addEventListener('change', resetSol);
    rawEl.addEventListener('input', resetSol);
    if ($('txSolConfirm')) $('txSolConfirm').addEventListener('change', updateSolButton);
    if ($('txSolCopyRawBtn')) $('txSolCopyRawBtn').addEventListener('click', function () {
      var raw = rawEl.value.trim(); if (!raw || !window.labCopyText) return;
      var b = $('txSolCopyRawBtn');
      window.labCopyText(raw, function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy transaction'; }, 1200); }, function () { b.textContent = 'Copy failed'; });
    });
    if ($('txSolReviewBtn')) $('txSolReviewBtn').addEventListener('click', function () {
      resetSol();
      var out = $('txSolReviewOut'); if (!out) return;
      try {
        var decoded = decodeBase64ToBytes(rawEl.value);
        var bytes = decoded.bytes;
        if (bytes.length < 66) throw new Error('Transaction is too short to contain a signature and message.');
        var count = readShortVec(bytes, 0);
        if (count.value < 1 || count.value > 16) throw new Error('Unsupported signature count: ' + count.value);
        if (count.pos + count.value * 64 > bytes.length) throw new Error('Transaction is truncated before all signatures.');
        var firstSig = bytes.slice(count.pos, count.pos + 64);
        var sigText = base58Encode(firstSig);
        var cfg = SOL_NETWORKS[netSel.value];
        solState.review = { network: netSel.value, raw: decoded.clean, signature: sigText };
        var host = el('div', null, 'kv');
        addKv(host, 'Network', cfg.label, false);
        addKv(host, 'Encoded size', bytes.length + ' bytes', false);
        addKv(host, 'Signatures', String(count.value), false);
        addKv(host, 'First signature (base58)', sigText, true);
        addKv(host, 'Message body', (bytes.length - count.pos - count.value * 64) + ' bytes (not decoded here)', false);
        out.appendChild(host);
        out.appendChild(el('p', 'This page validates the encoding only. It does not decode Solana instructions, accounts, fees or blockhash. Review the transaction in your wallet before signing. A Solana transaction also expires when its recent blockhash falls out of range, so broadcast promptly after signing.', 'hint'));
        $('txSolCopyRawBtn').disabled = false;
        setStatus('txSolReviewStatus', 'Encoding validated. Review the transaction in your wallet before broadcasting.', 'ok');
        updateSolButton();
      } catch (err) {
        setStatus('txSolReviewStatus', err.message || String(err), 'bad');
      }
    });
    if ($('txSolBroadcastBtn')) $('txSolBroadcastBtn').addEventListener('click', async function () {
      var review = solState.review;
      if (!review) { setStatus('txSolBroadcastStatus', 'Validate and confirm a transaction first.', 'bad'); return; }
      var cfg = SOL_NETWORKS[review.network];
      var btn = $('txSolBroadcastBtn'); btn.disabled = true;
      setStatus('txSolBroadcastStatus', 'Sending signed transaction to ' + cfg.label + ' public RPC...', '');
      try {
        var res = await fetch(cfg.rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [review.raw, { encoding: 'base64', preflightCommitment: 'confirmed' }] }) });
        var body = await res.json().catch(function () { return null; });
        if (!res.ok) throw new Error('RPC HTTP ' + res.status + (body && body.error ? ': ' + (body.error.message || JSON.stringify(body.error)) : ''));
        if (!body || body.error) throw new Error('RPC error: ' + (body && body.error ? (body.error.message || JSON.stringify(body.error)) : 'empty response'));
        if (typeof body.result !== 'string') throw new Error('Unexpected RPC response.');
        var out = $('txSolBroadcastOut'); out.textContent = '';
        var host = el('div', null, 'kv');
        addKv(host, 'Returned signature', body.result, true);
        out.appendChild(host);
        addActionLink(out, cfg.explorer + body.result + cfg.cluster, 'Open transaction in Solscan');
        setStatus('txSolBroadcastStatus', 'Broadcast request accepted. A signature is not confirmation; check an explorer for status.', 'ok');
      } catch (err) {
        setStatus('txSolBroadcastStatus', (err.message || String(err)) + ' Treat a timeout as unknown. A local file or a CORS restriction can also block the public RPC from this page. Check an explorer before trying again.', 'bad');
      } finally { btn.disabled = !(solState.review && $('txSolConfirm') && $('txSolConfirm').checked); }
    });
  }

  function init() {
    wireBitcoinCompose();
    wireBitcoinBroadcast();
    wireEvm();
    wireSolana();
    if (window.initKeySenseLabTabs) window.initKeySenseLabTabs('txchain', { defaultTab: 'btc', hashNames: { btc: 'btc', evm: 'evm', sol: 'sol' } });
    var showMainnet = $('txShowMainnet');
    function syncMainnetOptions() {
      var on = !!(showMainnet && showMainnet.checked);
      var options = document.querySelectorAll('option[data-mainnet]');
      Array.prototype.forEach.call(options, function (option) { option.disabled = !on; });
      if (!on) {
        ['txBtcNetwork', 'txBtcBroadcastNetwork', 'txEvmNetwork', 'txSolNetwork'].forEach(function (id) {
          var select = $(id);
          if (select && select.value === 'mainnet' || select && select.value === 'ethereum') {
            var testOption = Array.prototype.find.call(select.options, function (option) { return !option.disabled; });
            if (testOption) select.value = testOption.value;
          }
        });
      }
    }
    if (showMainnet) showMainnet.addEventListener('change', syncMainnetOptions);
    // Mainnet options stay disabled until the checkbox is ticked. Programmatic
    // test setup can still assign a value; user interaction cannot select them yet.
    document.querySelectorAll('option[data-mainnet]').forEach(function (option) { option.disabled = true; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.KeySenseTxLab = {
    computeBtcPlan: computeBtcPlan,
    decodeBase64ToBytes: decodeBase64ToBytes,
    readShortVec: readShortVec
  };
})();
