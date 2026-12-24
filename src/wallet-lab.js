/* Offline Wallet Lab: address formats and local Bitcoin, EVM and Solana signing.
 * Every operation runs in this page. There are no network calls, no storage of
 * keys or signed transactions, and no wallet creation or account handling. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  function $(id) { return document.getElementById(id); }
  function setStatus(el, text, cls) {
    if (!el) return;
    el.className = 'status' + (cls ? ' ' + cls : '');
    el.textContent = text || '';
  }
  function addKv(host, label, value, mono) {
    var row = document.createElement('div');
    row.className = 'kv-row';
    var k = document.createElement('strong'); k.textContent = label;
    var v = document.createElement('code'); if (!mono) v.style.fontFamily = 'var(--font)'; v.textContent = value;
    row.appendChild(k); row.appendChild(v); host.appendChild(row);
    return row;
  }
  function copyButton(text, label) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-secondary'; b.textContent = label || 'Copy';
    b.addEventListener('click', function () {
      if (window.labCopyText) window.labCopyText(text, function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = label || 'Copy'; }, 1200); }, function () { b.textContent = 'Copy failed'; });
      else b.textContent = 'Copy failed';
    });
    return b;
  }

  function initAddressLab() {
    var input = $('walletKeyInput'), network = $('walletNetwork');
    var btn = $('walletFormatBtn'), clear = $('walletClearBtn'), sample = $('walletSampleBtn');
    var show = $('walletShowKey'), out = $('walletFormatOut'), note = $('walletFormatStatus');
    if (!input || !btn || !out) return;
    function syncMask() { input.type = show && show.checked ? 'text' : 'password'; }
    if (show) show.addEventListener('change', syncMask);
    syncMask();
    if (sample) sample.addEventListener('click', function () {
      input.value = '0000000000000000000000000000000000000000000000000000000000000001';
      if (network) network.value = 'mainnet';
      input.dispatchEvent(new Event('input'));
      setStatus(note, 'Loaded the public test key for private key 1. Never use this key for real funds.', 'warn');
    });
    function render() {
      out.textContent = '';
      try {
        var parsed = btcParsePrivateKeyInput(input.value);
        var net = parsed.network || (network ? network.value : 'mainnet');
        if (parsed.network && network && network.value !== parsed.network) {
          network.value = parsed.network;
          setStatus(note, 'The WIF version selects ' + parsed.network + '. Updated the network selector.', 'warn');
        } else {
          setStatus(note, parsed.inputKind === 'wif' ? 'WIF decoded locally. ' + (parsed.compressed ? 'Compressed key.' : 'Uncompressed key: only legacy is its direct address.') : '64-character hex key treated as a compressed key.', 'ok');
        }
        var labels = [
          { purpose: 44, label: 'Legacy (P2PKH)', type: 'p2pkh' },
          { purpose: 49, label: 'Nested SegWit (P2SH-P2WPKH)', type: 'p2sh-p2wpkh' },
          { purpose: 84, label: 'Native SegWit (P2WPKH)', type: 'p2wpkh' },
          { purpose: 86, label: 'Taproot (P2TR)', type: 'p2tr' }
        ];
        var list = document.createElement('div');
        list.className = 'kv';
        labels.forEach(function (item) {
          var address = '';
          var error = '';
          try { address = btcAddressFromKey(parsed.privateKeyHex, net, item.purpose, parsed.compressed); }
          catch (e) { error = e && e.message ? e.message : String(e); }
          var row = document.createElement('div');
          row.className = 'kv-row';
          var left = document.createElement('strong');
          left.textContent = item.label;
          var right = document.createElement('div');
          right.className = 'copy-line';
          if (address) {
            var code = document.createElement('code');
            code.className = 'mono';
            code.style.flex = '1 1 260px';
            code.style.wordBreak = 'break-all';
            code.textContent = address;
            right.appendChild(code);
            right.appendChild(copyButton(address));
          } else {
            var span = document.createElement('span');
            span.className = 'lab-note';
            span.textContent = error || 'Unavailable';
            right.appendChild(span);
          }
          row.appendChild(left); row.appendChild(right); list.appendChild(row);
        });
        out.appendChild(list);
        if (!parsed.compressed) {
          var p = document.createElement('p');
          p.className = 'hint';
          p.textContent = 'This WIF is uncompressed. Its legacy address uses the full uncompressed public key. SegWit and Taproot require a compressed key, so those rows are refused here.';
          out.appendChild(p);
        }
        addKv(out, 'Network', net === 'mainnet' ? 'Bitcoin mainnet' : 'Bitcoin testnet');
      } catch (err) {
        setStatus(note, err.message || String(err), 'bad');
      }
    }
    btn.addEventListener('click', render);
    if (clear) clear.addEventListener('click', function () { input.value = ''; out.textContent = ''; setStatus(note, '', ''); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); render(); } });
  }

  function initOfflineSigner() {
    var requestEl = $('signRequestInput'), keyEl = $('signKeyInput'), showKey = $('signShowKey');
    var reviewBtn = $('signReviewBtn'), signBtn = $('signSignBtn'), clearBtn = $('signClearBtn'), sampleBtn = $('signSampleBtn');
    var reviewOut = $('signReviewOut'), signOut = $('signSignOut'), status = $('signStatus'), copyHost = $('signCopyHost');
    if (!requestEl || !keyEl || !reviewBtn || !signBtn || !reviewOut || !signOut) return;
    var reviewed = null;
    function syncMask() { keyEl.type = showKey && showKey.checked ? 'text' : 'password'; }
    if (showKey) showKey.addEventListener('change', syncMask);
    syncMask();
    function clearSigned() {
      signOut.textContent = '';
      if (copyHost) copyHost.textContent = '';
      signBtn.disabled = true;
    }
    function setReviewed(req) {
      reviewed = req;
      signBtn.disabled = !reviewed;
      clearSigned();
    }
    if (sampleBtn) sampleBtn.addEventListener('click', function () {
      var sample = {
        version: 1,
        network: 'mainnet',
        rbf: true,
        locktime: 0,
        inputs: [{ txid: '1111111111111111111111111111111111111111111111111111111111111111', vout: 0, value: 150000, address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', type: 'p2wpkh' }],
        outputs: [{ address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', value: 145000 }]
      };
      requestEl.value = JSON.stringify(sample, null, 2);
      keyEl.value = '0000000000000000000000000000000000000000000000000000000000000001';
      setReviewed(null);
      setStatus(status, 'Loaded a sample request with the public test key for key 1. The input txid is fictional.', 'warn');
    });
    if (clearBtn) clearBtn.addEventListener('click', function () {
      requestEl.value = ''; keyEl.value = ''; reviewOut.textContent = ''; setReviewed(null); setStatus(status, '', '');
    });
    requestEl.addEventListener('input', function () { reviewOut.textContent = ''; setReviewed(null); });
    keyEl.addEventListener('input', function () { clearSigned(); setStatus(status, '', ''); });
    reviewBtn.addEventListener('click', function () {
      reviewOut.textContent = '';
      setReviewed(null);
      try {
        var req = JSON.parse(requestEl.value || '{}');
        if (!req || typeof req !== 'object') throw new Error('Signing request must be a JSON object.');
        var built = btcBuildTxFromRequest(req, {});
        // Validate addresses too through the builder's checks.
        var summary = document.createElement('div');
        summary.className = 'kv';
        addKv(summary, 'Network', req.network || 'mainnet', false);
        addKv(summary, 'Version', String(built.version), false);
        addKv(summary, 'Locktime', String(built.locktime), false);
        var rbfSignals = built.inputs.filter(function (inp) { return inp.sequence < 0xfffffffe; }).length;
        addKv(summary, 'RBF signal', rbfSignals ? 'yes on ' + rbfSignals + ' of ' + built.inputs.length + ' input(s)' : 'no', false);
        addKv(summary, 'Inputs', String(built.inputs.length), false);
        built.inputs.forEach(function (inp, idx) {
          var row = document.createElement('div'); row.className = 'kv-row';
          var k = document.createElement('strong'); k.textContent = 'Input ' + (idx + 1);
          var v = document.createElement('span'); v.className = 'mono'; v.style.wordBreak = 'break-all';
          var seq = '0x' + (inp.sequence >>> 0).toString(16).padStart(8, '0') + (inp.sequence < 0xfffffffe ? ' (RBF)' : '');
          v.textContent = inp.value + ' sats from ' + inp.address + ' (' + inp.type + '), ' + inp.txid + ':' + inp.vout + ', sequence ' + seq;
          row.appendChild(k); row.appendChild(v); summary.appendChild(row);
        });
        addKv(summary, 'Input total', built.totalIn + ' sats (' + btcFormatSats(built.totalIn) + ')', false);
        addKv(summary, 'Outputs', String(built.outputs.length), false);
        addKv(summary, 'Output total', built.totalOut + ' sats (' + btcFormatSats(built.totalOut) + ')', false);
        addKv(summary, 'Fee', built.fee + ' sats (' + btcFormatSats(built.fee) + ')', false);
        built.outputs.forEach(function (out, idx) {
          var row = document.createElement('div'); row.className = 'kv-row';
          var k = document.createElement('strong'); k.textContent = 'Output ' + (idx + 1);
          var v = document.createElement('span'); v.className = 'mono'; v.textContent = out.value + ' sats to ' + out.address + ' (' + out.type + ')';
          row.appendChild(k); row.appendChild(v); summary.appendChild(row);
        });
        reviewOut.appendChild(summary);
        var note = document.createElement('p'); note.className = 'hint'; note.textContent = 'Check every input, output, locktime, RBF signal and fee. Input values come from the request; this offline page cannot verify them on chain. Signing locally only signs these inputs and outputs; it does not broadcast.';
        reviewOut.appendChild(note);
        reviewed = req;
        signBtn.disabled = false;
        setStatus(status, 'Request reviewed. Enter the matching private key and sign locally.', 'ok');
      } catch (err) {
        setStatus(status, err.message || String(err), 'bad');
      }
    });
    signBtn.addEventListener('click', function () {
      clearSigned();
      try {
        if (!reviewed) throw new Error('Review the request first.');
        var parsed = btcParsePrivateKeyInput(keyEl.value);
        var compatibleNetwork = parsed.network && reviewed.network && (
          parsed.network === reviewed.network ||
          (parsed.network === 'testnet' && reviewed.network === 'signet')
        );
        if (parsed.network && reviewed.network && !compatibleNetwork) {
          throw new Error('The WIF network does not match the request network.');
        }
        if (parsed.network && !reviewed.network) reviewed.network = parsed.network;
        var signed = btcSignTransaction(reviewed, parsed.privateKeyHex, { compressed: parsed.compressed });
        signOut.textContent = signed.rawTx;
        if (copyHost) {
          copyHost.textContent = '';
          var txidRow = document.createElement('div'); txidRow.className = 'kv';
          addKv(txidRow, 'Transaction ID', signed.txid, true);
          addKv(txidRow, 'Fee', signed.fee + ' sats (' + btcFormatSats(signed.fee) + ')', false);
          copyHost.appendChild(txidRow);
          copyHost.appendChild(copyButton(signed.rawTx, 'Copy signed transaction'));
        }
        setStatus(status, 'Signed locally. Copy the raw transaction into the Transaction Lab review page. Nothing was sent to the network.', 'ok');
      } catch (err) {
        setStatus(status, err.message || String(err), 'bad');
      }
    });
  }

  function initSignerChainTabs() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-signer-chain]'));
    var panels = Array.prototype.slice.call(document.querySelectorAll('[data-signer-panel]'));
    if (!buttons.length || !panels.length) return;
    function show(name) {
      buttons.forEach(function (btn) {
        var on = btn.getAttribute('data-signer-chain') === name;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', String(on));
        btn.tabIndex = on ? 0 : -1;
      });
      panels.forEach(function (panel) { panel.hidden = panel.getAttribute('data-signer-panel') !== name; });
    }
    buttons.forEach(function (btn, index) {
      btn.addEventListener('click', function () { show(btn.getAttribute('data-signer-chain')); });
      btn.addEventListener('keydown', function (event) {
        var next;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % buttons.length;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + buttons.length - 1) % buttons.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = buttons.length - 1;
        if (next !== undefined) {
          event.preventDefault();
          show(buttons[next].getAttribute('data-signer-chain'));
          buttons[next].focus();
        }
      });
    });
    show('btc');
  }

  function addCopyValue(host, label, value) {
    var row = document.createElement('div');
    row.className = 'kv-row';
    var k = document.createElement('strong'); k.textContent = label;
    var wrap = document.createElement('div'); wrap.className = 'copy-line';
    var code = document.createElement('code'); code.className = 'mono'; code.style.wordBreak = 'break-all'; code.textContent = value;
    wrap.appendChild(code); wrap.appendChild(copyButton(value));
    row.appendChild(k); row.appendChild(wrap); host.appendChild(row);
  }

  function initEvmSigner() {
    var chainIdEl = $('evmChainId'), typeEl = $('evmTxType'), nonceEl = $('evmNonce');
    var toEl = $('evmTo'), valueEl = $('evmValue'), valueEthEl = $('evmValueEth');
    var gasLimitEl = $('evmGasLimit'), maxFeeEl = $('evmMaxFee'), priorityEl = $('evmPriorityFee');
    var gasPriceEl = $('evmGasPrice'), dataEl = $('evmData');
    var showMainnet = $('evmShowMainnet'), sepoliaBtn = $('evmSepoliaBtn'), mainnetBtn = $('evmMainnetBtn');
    var networkLabel = $('evmNetworkLabel'), type2Fields = $('evmType2Fields'), type0Fields = $('evmType0Fields');
    var keyEl = $('evmKeyInput'), showKey = $('evmShowKey'), publicKeyBtn = $('evmPublicKeyBtn');
    var sampleBtn = $('evmSampleBtn'), reviewBtn = $('evmReviewBtn'), signBtn = $('evmSignBtn'), clearBtn = $('evmClearBtn');
    var reviewOut = $('evmReviewOut'), signOut = $('evmSignOut'), status = $('evmStatus'), copyHost = $('evmCopyHost');
    if (!chainIdEl || !keyEl || !reviewBtn || !signBtn || !reviewOut || !signOut) return;
    var reviewed = null;
    var PUBLIC_EVM_KEY = '0x1ab42cc412b618bdea3a599e3c9bae199ebf030895b039e9db1e30dafb12b727';
    function syncMask() { keyEl.type = showKey && showKey.checked ? 'text' : 'password'; }
    if (showKey) showKey.addEventListener('change', syncMask);
    syncMask();
    function clearSigned() {
      signOut.value = '';
      if (copyHost) copyHost.textContent = '';
    }
    function invalidate() {
      reviewed = null;
      signBtn.disabled = true;
      reviewOut.textContent = '';
      clearSigned();
      setStatus(status, '', '');
    }
    function updateValuePreview() {
      if (!valueEthEl) return;
      var raw = valueEl ? valueEl.value.trim() : '';
      if (!raw) { valueEthEl.textContent = '1 ETH = 1,000,000,000,000,000,000 wei'; return; }
      if (!/^(0|[1-9][0-9]*)$/.test(raw)) { valueEthEl.textContent = 'Enter a whole number of wei. 1 ETH = 1,000,000,000,000,000,000 wei.'; return; }
      try {
        var wei = ethers.BigNumber.from(raw, 10);
        if (wei.gt(ethers.constants.MaxUint256)) throw new Error('too large');
        valueEthEl.textContent = raw + ' wei = ' + ethers.utils.formatEther(wei) + ' ETH';
      } catch (_) {
        valueEthEl.textContent = 'Value in wei is too large. 1 ETH = 1,000,000,000,000,000,000 wei.';
      }
    }
    function updateNetworkUi() {
      var unlocked = !!(showMainnet && showMainnet.checked);
      if (mainnetBtn) mainnetBtn.disabled = !unlocked;
      if (!networkLabel) return;
      var raw = String(chainIdEl.value == null ? '' : chainIdEl.value).trim();
      var id = Number(raw);
      if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(id)) {
        networkLabel.textContent = 'Enter a positive whole-number chain ID.';
      } else if (id === 1) {
        networkLabel.textContent = unlocked ? 'Ethereum mainnet (chain ID 1)' : 'Ethereum mainnet (chain ID 1). Locked: tick Show mainnet options to use it.';
      } else if (id === 11155111) {
        networkLabel.textContent = 'Sepolia testnet (chain ID 11155111)';
      } else {
        networkLabel.textContent = 'Custom chain ID ' + id + '. Testnet is recommended.';
      }
    }
    function updateTypeFields() {
      var isLegacy = typeEl && typeEl.value === '0';
      if (type2Fields) type2Fields.hidden = isLegacy;
      if (type0Fields) type0Fields.hidden = !isLegacy;
    }
    function readRequest() {
      var type = Number(typeEl.value);
      var req = {
        type: type,
        chainId: String(chainIdEl.value || '').trim(),
        nonce: String(nonceEl.value || '').trim(),
        to: String(toEl.value || '').trim(),
        value: String(valueEl.value || '').trim(),
        gasLimit: String(gasLimitEl.value || '').trim(),
        data: String(dataEl.value || '').trim()
      };
      if (type === 2) {
        req.maxFeePerGas = String(maxFeeEl.value || '').trim();
        req.maxPriorityFeePerGas = String(priorityEl.value || '').trim();
      } else {
        req.gasPrice = String(gasPriceEl.value || '').trim();
      }
      return req;
    }
    function syncAllUi() {
      updateTypeFields();
      updateNetworkUi();
      updateValuePreview();
    }
    [chainIdEl, nonceEl, toEl, valueEl, gasLimitEl, maxFeeEl, priorityEl, gasPriceEl, dataEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener('input', function () { invalidate(); syncAllUi(); });
      el.addEventListener('change', function () { invalidate(); syncAllUi(); });
    });
    if (typeEl) typeEl.addEventListener('change', function () { invalidate(); syncAllUi(); });
    if (showMainnet) showMainnet.addEventListener('change', function () { invalidate(); updateNetworkUi(); });
    if (sepoliaBtn) sepoliaBtn.addEventListener('click', function () { chainIdEl.value = '11155111'; invalidate(); syncAllUi(); });
    if (mainnetBtn) mainnetBtn.addEventListener('click', function () {
      if (mainnetBtn.disabled) return;
      chainIdEl.value = '1'; invalidate(); syncAllUi();
    });
    keyEl.addEventListener('input', function () { invalidate(); });
    keyEl.addEventListener('change', function () { invalidate(); });
    if (sampleBtn) sampleBtn.addEventListener('click', function () {
      typeEl.value = '2'; chainIdEl.value = '11155111'; nonceEl.value = '0';
      toEl.value = '0x000000000000000000000000000000000000dEaD';
      valueEl.value = '1000000000000000';
      gasLimitEl.value = '21000';
      maxFeeEl.value = '20000000000'; priorityEl.value = '1000000000';
      gasPriceEl.value = '15000000000'; dataEl.value = '0x';
      if (showMainnet) showMainnet.checked = false;
      invalidate(); syncAllUi();
      setStatus(status, 'Loaded a public Sepolia EIP-1559 sample request. Load the public test key to sign.', 'warn');
    });
    if (publicKeyBtn) publicKeyBtn.addEventListener('click', function () {
      keyEl.value = PUBLIC_EVM_KEY;
      invalidate();
      setStatus(status, 'Loaded the public test key from the public abandon test phrase. Never use it for real funds.', 'warn');
    });
    reviewBtn.addEventListener('click', function () {
      invalidate();
      try {
        var opts = { mainnetUnlocked: !!(showMainnet && showMainnet.checked) };
        var rawReq = readRequest();
        var keyInfo = evmSignerValidateKey(keyEl.value);
        var review = evmSignerReview(rawReq, keyEl.value, opts);
        var summary = document.createElement('div');
        summary.className = 'kv';
        addKv(summary, 'Network', networkLabel ? networkLabel.textContent : ('Chain ID ' + review.request.chainId), false);
        addKv(summary, 'Transaction type', review.request.type === 2 ? 'EIP-1559 (type 2)' : 'Legacy (type 0, EIP-155)', false);
        addKv(summary, 'Chain ID', String(review.request.chainId), false);
        addKv(summary, 'Nonce', review.request.nonce, false);
        addKv(summary, 'Recipient', review.request.to, true);
        addKv(summary, 'Value', review.request.value + ' wei (' + ethers.utils.formatEther(review.request.value) + ' ETH)', false);
        addKv(summary, 'Gas limit', review.request.gasLimit, false);
        if (review.request.type === 2) {
          addKv(summary, 'Max fee per gas', review.request.maxFeePerGas + ' wei (' + ethers.utils.formatUnits(review.request.maxFeePerGas, 'gwei') + ' gwei)', false);
          addKv(summary, 'Priority fee per gas', review.request.maxPriorityFeePerGas + ' wei (' + ethers.utils.formatUnits(review.request.maxPriorityFeePerGas, 'gwei') + ' gwei)', false);
        } else {
          addKv(summary, 'Gas price', review.request.gasPrice + ' wei (' + ethers.utils.formatUnits(review.request.gasPrice, 'gwei') + ' gwei)', false);
        }
        addKv(summary, 'Extra data', review.request.data === '0x' ? 'No extra data' : review.request.data, true);
        if (review.request.data !== '0x') {
          var dataWarn = document.createElement('p');
          dataWarn.className = 'hint';
          dataWarn.style.color = 'var(--warning)';
          dataWarn.textContent = 'This transaction carries extra data. It can call a contract or approve spending, and this page cannot check it.';
          summary.appendChild(dataWarn);
        }
        addKv(summary, 'Sender (from key)', review.address, true);
        addKv(summary, 'Signing digest (the bytes being signed)', review.digest, true);
        reviewOut.appendChild(summary);
        var note = document.createElement('p');
        note.className = 'hint';
        note.textContent = 'Check every field. 21000 covers a plain transfer only. This page does not estimate gas. Signing locally does not broadcast or check balances.';
        reviewOut.appendChild(note);
        reviewed = { raw: JSON.parse(JSON.stringify(rawReq)), request: review.request, privateKeyHex: keyInfo.privateKeyHex, address: review.address, digest: review.digest };
        signBtn.disabled = false;
        setStatus(status, 'Transaction reviewed. Check every field, then sign locally.', 'ok');
      } catch (err) {
        setStatus(status, err.message || String(err), 'bad');
      }
    });
    signBtn.addEventListener('click', async function () {
      clearSigned();
      try {
        if (!reviewed) throw new Error('Review the transaction first.');
        var opts = { mainnetUnlocked: !!(showMainnet && showMainnet.checked) };
        var rawNow = readRequest();
        var reviewNow = evmSignerReview(rawNow, keyEl.value, opts);
        if (JSON.stringify(rawNow) !== JSON.stringify(reviewed.raw) ||
            JSON.stringify(reviewNow.request) !== JSON.stringify(reviewed.request) ||
            reviewNow.address !== reviewed.address ||
            reviewNow.digest !== reviewed.digest ||
            evmSignerValidateKey(keyEl.value).privateKeyHex !== reviewed.privateKeyHex) {
          throw new Error('The request or key changed after review. Review it again.');
        }
        var signed = await evmSignerSign(rawNow, keyEl.value, opts);
        if (signed.digest !== reviewed.digest || signed.address !== reviewed.address) {
          throw new Error('The signed transaction does not match the reviewed request. Refusing output.');
        }
        signOut.value = signed.rawTx;
        if (copyHost) {
          copyHost.textContent = '';
          addCopyValue(copyHost, 'Transaction hash (after signing)', signed.hash);
          addCopyValue(copyHost, 'Signed sender', signed.address);
        }
        setStatus(status, 'Signed locally. Nothing was sent to the network. Clear your clipboard after pasting.', 'ok');
      } catch (err) {
        reviewed = null;
        signBtn.disabled = true;
        reviewOut.textContent = '';
        clearSigned();
        setStatus(status, err.message || String(err), 'bad');
      }
    });
    if (clearBtn) clearBtn.addEventListener('click', function () {
      keyEl.value = '';
      typeEl.value = '2'; chainIdEl.value = '11155111'; nonceEl.value = '0';
      toEl.value = ''; valueEl.value = ''; gasLimitEl.value = '21000';
      maxFeeEl.value = '20000000000'; priorityEl.value = '1000000000'; gasPriceEl.value = '15000000000'; dataEl.value = '0x';
      if (showMainnet) showMainnet.checked = false;
      if (showKey) showKey.checked = false;
      syncMask(); invalidate(); syncAllUi();
      setStatus(status, '', '');
    });
    syncAllUi();
  }

  function initSolanaSigner() {
    var keyEl = $('solKeyInput'), showKey = $('solShowKey'), publicKeyBtn = $('solPublicKeyBtn'), clearBtn = $('solClearBtn');
    var showMainnet = $('solShowMainnet'), networkEl = $('solNetwork'), blockhashEl = $('solBlockhash');
    var recipientEl = $('solRecipient'), lamportsEl = $('solLamports');
    var sampleBtn = $('solSampleBtn'), reviewBtn = $('solReviewBtn'), signBtn = $('solSignBtn');
    var feePayerEl = $('solFeePayer'), reviewOut = $('solReviewOut'), signOut = $('solSignOut');
    var signatureOut = $('solSignatureOut'), status = $('solStatus'), copyHost = $('solCopyHost');
    if (!keyEl || !blockhashEl || !recipientEl || !lamportsEl || !reviewBtn || !signBtn || !signOut || !reviewOut) return;
    var reviewed = null;
    var PUBLIC_SOL_KEY = '27npWoNE4HfmLeQo1TyWcW7NEA28qnsnDK7kcttDQEWrCWnro83HMJ97rMmpvYYZRwDAvG4KRuB7hTBacvwD7bgi';
    function syncMask() { keyEl.type = showKey && showKey.checked ? 'text' : 'password'; }
    if (showKey) showKey.addEventListener('change', syncMask);
    syncMask();
    function clearSigned() {
      signOut.value = '';
      if (signatureOut) signatureOut.value = '';
      if (copyHost) copyHost.textContent = '';
    }
    function invalidate() {
      reviewed = null;
      signBtn.disabled = true;
      reviewOut.textContent = '';
      clearSigned();
      setStatus(status, '', '');
    }
    function updateFeePayer() {
      if (!feePayerEl) return;
      var raw = String(keyEl.value || '').trim();
      if (!raw) { feePayerEl.textContent = 'Enter a key to derive the fee payer'; return; }
      try {
        var info = solanaDecodeSecretKey(raw);
        feePayerEl.textContent = info.feePayer;
      } catch (err) {
        feePayerEl.textContent = 'Invalid key: ' + (err.message || String(err));
      }
    }
    function syncMainnetOption() {
      if (!networkEl) return;
      var on = !!(showMainnet && showMainnet.checked);
      var opt = networkEl.querySelector('option[value="mainnet"]');
      if (opt) opt.disabled = !on;
      if (!on && networkEl.value === 'mainnet') networkEl.value = 'devnet';
    }
    function readRequest() {
      return {
        recentBlockhash: String(blockhashEl.value || '').trim(),
        recipient: String(recipientEl.value || '').trim(),
        lamports: String(lamportsEl.value || '').trim()
      };
    }
    [blockhashEl, recipientEl, lamportsEl].forEach(function (el) {
      el.addEventListener('input', invalidate);
      el.addEventListener('change', invalidate);
    });
    keyEl.addEventListener('input', function () { invalidate(); updateFeePayer(); });
    keyEl.addEventListener('change', function () { invalidate(); updateFeePayer(); });
    if (showMainnet) showMainnet.addEventListener('change', function () { invalidate(); syncMainnetOption(); });
    if (networkEl) networkEl.addEventListener('change', invalidate);
    if (sampleBtn) sampleBtn.addEventListener('click', function () {
      if (showMainnet) showMainnet.checked = false;
      syncMainnetOption(); if (networkEl) networkEl.value = 'devnet';
      blockhashEl.value = '3JF3sEqM796hk5WFqA6EtmEwJQ9quALszsfJyvXNQKy3';
      recipientEl.value = '2btLJAAb1S3x6hZYdVyAePjqtQYi2ZBSRGy4569RZu8h';
      lamportsEl.value = '123456789';
      keyEl.value = PUBLIC_SOL_KEY;
      invalidate(); updateFeePayer();
      setStatus(status, 'Loaded a public Solana system transfer sample. The blockhash is public test data; the output is for study and will usually fail to broadcast.', 'warn');
    });
    if (publicKeyBtn) publicKeyBtn.addEventListener('click', function () {
      keyEl.value = PUBLIC_SOL_KEY;
      invalidate(); updateFeePayer();
      setStatus(status, 'Loaded the public test key from the public abandon test phrase. Never use it for real funds.', 'warn');
    });
    reviewBtn.addEventListener('click', function () {
      invalidate();
      try {
        var request = readRequest();
        var prepared = solanaPrepareSystemTransfer(request, keyEl.value);
        var summary = document.createElement('div');
        summary.className = 'kv';
        var networkName = networkEl && networkEl.options[networkEl.selectedIndex] ? networkEl.options[networkEl.selectedIndex].text : 'Solana devnet';
        addKv(summary, 'Network label (display only)', networkName, false);
        addKv(summary, 'Fee payer (from key)', prepared.feePayer, true);
        addKv(summary, 'Recipient', prepared.recipient, true);
        addKv(summary, 'Lamports', String(prepared.lamports), false);
        addKv(summary, 'Recent blockhash', prepared.recentBlockhash, true);
        addKv(summary, 'Instruction', 'System transfer: ' + prepared.lamports + ' lamports to ' + prepared.recipient, false);
        addKv(summary, 'Message bytes (Base64)', prepared.messageBase64, true);
        addKv(summary, 'Message byte length', String(prepared.messageBytes.length), false);
        reviewOut.appendChild(summary);
        var note = document.createElement('p');
        note.className = 'hint';
        note.textContent = 'Check every field. This offline page cannot look up or check a fresh blockhash. The signed output is for study and will usually fail to broadcast unless the blockhash is fresh and broadcast is prompt. Signing locally does not broadcast.';
        reviewOut.appendChild(note);
        reviewed = { request: JSON.parse(JSON.stringify(request)), feePayer: prepared.feePayer, messageBase64: prepared.messageBase64 };
        signBtn.disabled = false;
        setStatus(status, 'Transfer reviewed. Check every field, then sign locally.', 'ok');
      } catch (err) {
        setStatus(status, err.message || String(err), 'bad');
      }
    });
    signBtn.addEventListener('click', function () {
      clearSigned();
      try {
        if (!reviewed) throw new Error('Review the transfer first.');
        var requestNow = readRequest();
        var preparedNow = solanaPrepareSystemTransfer(requestNow, keyEl.value);
        if (JSON.stringify(requestNow) !== JSON.stringify(reviewed.request) ||
            preparedNow.feePayer !== reviewed.feePayer ||
            preparedNow.messageBase64 !== reviewed.messageBase64) {
          throw new Error('The request or key changed after review. Review it again.');
        }
        var signed = solanaSignSystemTransfer(requestNow, keyEl.value);
        if (signed.messageBase64 !== reviewed.messageBase64 || signed.feePayer !== reviewed.feePayer) {
          throw new Error('The signed transaction does not match the reviewed request. Refusing output.');
        }
        signOut.value = signed.transactionBase64;
        if (signatureOut) signatureOut.value = signed.signatureBase58;
        if (copyHost) {
          copyHost.textContent = '';
          addCopyValue(copyHost, 'Signed transaction (Base64)', signed.transactionBase64);
          addCopyValue(copyHost, 'Signature (Base58)', signed.signatureBase58);
        }
        setStatus(status, 'Signed locally. Nothing was sent to the network. Clear your clipboard after pasting.', 'ok');
      } catch (err) {
        reviewed = null;
        signBtn.disabled = true;
        reviewOut.textContent = '';
        clearSigned();
        setStatus(status, err.message || String(err), 'bad');
      }
    });
    if (clearBtn) clearBtn.addEventListener('click', function () {
      keyEl.value = ''; blockhashEl.value = ''; recipientEl.value = ''; lamportsEl.value = '';
      if (showMainnet) showMainnet.checked = false;
      if (showKey) showKey.checked = false;
      syncMainnetOption(); if (networkEl) networkEl.value = 'devnet';
      syncMask(); invalidate(); updateFeePayer();
      setStatus(status, '', '');
    });
    syncMainnetOption(); updateFeePayer();
  }

  function init() { initAddressLab(); initOfflineSigner(); initEvmSigner(); initSolanaSigner(); initSignerChainTabs(); if (window.initKeySenseLabTabs) window.initKeySenseLabTabs('wallet', { defaultTab: 'formats', hashNames: { formats: 'addressFormatLab', signer: 'offlineSigner' } }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
