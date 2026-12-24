/* Offline Wallet Lab: address formats and local Bitcoin signing.
 * Every operation runs in this page. There are no fetch calls, no storage of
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

  function init() { initAddressLab(); initOfflineSigner(); if (window.initKeySenseLabTabs) window.initKeySenseLabTabs('wallet', { defaultTab: 'formats', hashNames: { formats: 'addressFormatLab', signer: 'offlineSigner' } }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
