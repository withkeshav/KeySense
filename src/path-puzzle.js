/* Path Puzzle: a local derivation-path teaching puzzle.
 * Generates a bounded practice path, a salt and a SHA-256 commitment using
 * the vendored hash helper. No network, no storage and no wallet secrets. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  function randomIndex(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > 2147483648) {
      throw new Error('Range must be a whole number between 0 and 2147483647.');
    }
    if (typeof secureRandomAvailable === 'function' && !secureRandomAvailable()) {
      throw new Error('This browser has no crypto.getRandomValues. Path puzzle generation is blocked.');
    }
    if (typeof requireSecureRandom === 'function') requireSecureRandom();
    var limit = Math.floor(4294967296 / maxExclusive) * maxExclusive;
    var u = new Uint32Array(1);
    do { crypto.getRandomValues(u); } while (u[0] >= limit);
    return u[0] % maxExclusive;
  }

  function parseRange(value) {
    var s = String(value == null ? '' : value).trim();
    if (!/^\d+$/.test(s)) throw new Error('Enter whole numbers from 0 to 2147483647.');
    var n = Number(s);
    if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647) throw new Error('Enter whole numbers from 0 to 2147483647.');
    return n + 1;
  }

  function pathPuzzleEstimate(p, k, a, i, c, speed) {
    var sizes = [p, k, a, i, c].map(function (n) { return BigInt(parseRange(n)); });
    var total = sizes[0] * sizes[1] * sizes[2] * sizes[3] * sizes[4];
    var rate = Number(String(speed == null ? '' : speed).trim());
    if (!isFinite(rate) || rate <= 0) throw new Error('Solver speed must be a positive number.');
    var seconds = Number(total) / (rate * 1e6);
    var hours = seconds / 3600;
    function duration(h) {
      if (h < 1) return (h * 60).toFixed(1) + ' minutes';
      if (h < 48) return h.toFixed(1) + ' hours';
      if (h < 8760) return (h / 24).toFixed(1) + ' days';
      return (h / 8760).toFixed(1) + ' years';
    }
    return {
      total: total,
      searchSpace: Number(total).toExponential(2),
      full: duration(hours),
      average: duration(hours / 2)
    };
  }

  function pathPuzzleHash(path, salt) {
    if (typeof ethers === 'undefined') throw new Error('ethers not loaded');
    return ethers.utils.sha256(ethers.utils.toUtf8Bytes(path + '|' + salt)).slice(2);
  }

  function describeFields(p, k, a, i, c) {
    var purpose = p - 1;
    var coin = k - 1;
    var account = a - 1;
    var change = c - 1;
    var index = i - 1;
    var path = "m/" + purpose + "'/" + coin + "'/" + account + "'/" + change + "/" + index;
    var purposeNote = purpose === 84 && coin === 0 ? 'Bitcoin NATIVE SEGWIT (BIP84 pattern).' :
      "Purpose " + purpose + ", coin " + coin + ". Do not label this a Bitcoin Native SegWit path unless it uses purpose 84 and coin 0.";
    return {
      path: path,
      fields: 'Purpose ' + purpose + ", Coin " + coin + ", Account " + account + ", Change " + change + ", Index " + index + '. ' + purposeNote
    };
  }

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  function initPathPuzzle(host) {
    if (!host) return;
    host.textContent = '';
    var intro = el('p', 'Enter whole numbers for the upper bounds. The page picks one path inside those ranges, shows the fields to type on Home, and hashes the path plus a salt as a puzzle commitment.', 'hint');
    host.appendChild(intro);
    var warn = el('p', 'Practice only. A derivation path is not a wallet password and never protects real funds by itself. A public test phrase plus a hidden path is a puzzle, not secure key storage.', 'lab-warning');
    host.appendChild(warn);

    var grid = el('div', null, 'row tight');
    var inputs = {};
    [
      ['p', 'Highest purpose', '999'],
      ['k', 'Highest coin type', '999'],
      ['a', 'Highest account', '999'],
      ['i', 'Highest index', '2499'],
      ['c', 'Highest change', '1'],
      ['s', 'Solver speed (million paths/s)', '300']
    ].forEach(function (spec) {
      var wrap = el('div');
      var label = el('label', spec[1]);
      label.setAttribute('for', 'pathPuzzle_' + spec[0]);
      var input = document.createElement('input');
      input.type = 'number';
      input.id = 'pathPuzzle_' + spec[0];
      input.min = spec[0] === 's' ? '1' : '0';
      input.max = spec[0] === 's' ? '' : '2147483647';
      input.value = spec[2];
      input.autocomplete = 'off';
      wrap.appendChild(label);
      wrap.appendChild(input);
      grid.appendChild(wrap);
      inputs[spec[0]] = input;
    });
    host.appendChild(grid);

    var estimate = el('p', null, 'status');
    estimate.setAttribute('role', 'status');
    host.appendChild(estimate);

    var actions = el('div', null, 'actions');
    var genBtn = el('button', 'Generate puzzle path', 'btn-primary');
    genBtn.type = 'button';
    var clearBtn = el('button', 'Clear', 'btn-secondary');
    clearBtn.type = 'button';
    actions.appendChild(genBtn);
    actions.appendChild(clearBtn);
    host.appendChild(actions);

    var out = el('div', null, 'kv');
    host.appendChild(out);

    var notes = el('p', 'Notes: the last word of a phrase checks the checksum. A path chooses a branch; it does not add randomness to the words. The salt is only part of this puzzle commitment.', 'hint');
    notes.style.marginTop = '10px';
    host.appendChild(notes);

    function clearOut() {
      out.textContent = '';
    }
    function addRow(label, value, mono) {
      var row = el('div', null, 'kv-row');
      row.appendChild(el('strong', label));
      row.appendChild(el('span', value, mono ? 'mono' : null));
      out.appendChild(row);
    }
    function addCopyRow(label, value, fileLabel) {
      var row = el('div', null, 'kv-row');
      row.appendChild(el('strong', label));
      var wrap = el('div', null, 'copy-line');
      var box = el('span', value, 'mono');
      box.style.flex = '1 1 200px';
      wrap.appendChild(box);
      var btn = el('button', 'Copy', 'btn-secondary');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        function ok() { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy'; }, 1200); }
        function fail() { btn.textContent = 'Copy failed'; }
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') { fail(); return; }
        try { navigator.clipboard.writeText(value).then(ok, fail); } catch (_) { fail(); }
      });
      wrap.appendChild(btn);
      row.appendChild(wrap);
      out.appendChild(row);
      return { row: row, box: box, btn: btn };
    }

    function updateEstimate() {
      try {
        var e = pathPuzzleEstimate(inputs.p.value, inputs.k.value, inputs.a.value, inputs.i.value, inputs.c.value, inputs.s.value);
        estimate.className = 'status';
        estimate.textContent = 'Search space: ' + e.searchSpace + ' paths. Full search: ' + e.full + '. Average: ' + e.average + '.';
      } catch (err) {
        estimate.className = 'status bad';
        estimate.textContent = err.message || String(err);
      }
    }
    ['p', 'k', 'a', 'i', 'c', 's'].forEach(function (key) { inputs[key].addEventListener('input', updateEstimate); });

    genBtn.addEventListener('click', function () {
      clearOut();
      try {
        var sizes = {};
        ['p', 'k', 'a', 'i', 'c'].forEach(function (key) { sizes[key] = parseRange(inputs[key].value); });
        pathPuzzleEstimate(inputs.p.value, inputs.k.value, inputs.a.value, inputs.i.value, inputs.c.value, inputs.s.value);
        var p = randomIndex(sizes.p), k = randomIndex(sizes.k), a = randomIndex(sizes.a), i = randomIndex(sizes.i), c = randomIndex(sizes.c);
        var desc = describeFields(p + 1, k + 1, a + 1, i + 1, c + 1);
        var saltBytes = new Uint8Array(32);
        crypto.getRandomValues(saltBytes);
        var salt = Array.prototype.map.call(saltBytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        var hash = pathPuzzleHash(desc.path, salt);
        addRow('Path', desc.path, true);
        addRow('Type into Home fields', desc.fields, false);
        addCopyRow('Salt (keep for the puzzle)', salt, 'salt');
        addCopyRow('Commitment SHA-256("path|salt")', hash, 'hash');
        estimate.className = 'status ok';
        estimate.textContent = 'Puzzle generated locally. Closing this page leaves no saved copy.';
      } catch (err) {
        estimate.className = 'status bad';
        estimate.textContent = err.message || String(err);
      }
    });
    clearBtn.addEventListener('click', function () {
      clearOut();
      updateEstimate();
    });
    updateEstimate();
  }

  window.pathPuzzleEstimate = pathPuzzleEstimate;
  window.pathPuzzleHash = pathPuzzleHash;
  window.initPathPuzzle = initPathPuzzle;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { initPathPuzzle(document.getElementById('pathPuzzleHost')); });
  } else {
    initPathPuzzle(document.getElementById('pathPuzzleHost'));
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseRange: parseRange, pathPuzzleEstimate: pathPuzzleEstimate, pathPuzzleHash: pathPuzzleHash, describeFields: describeFields };
  }
})();
