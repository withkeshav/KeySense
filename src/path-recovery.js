var WALLET_PATHS = [
  { name: "MetaMask", aliases: ["Trust Wallet (ETH)", "Ledger Live (ETH)", "Ledger Live (account)"], path: "m/44'/60'/0'/0/0", purpose: 44, coinType: 60 },
  { name: "MetaMask (account 1)", aliases: [], path: "m/44'/60'/1'/0/0", purpose: 44, coinType: 60 },
  { name: "Ledger Legacy (ETH)", aliases: [], path: "m/44'/60'/0'/0", purpose: 44, coinType: 60 },
  { name: "Bitcoin Legacy (BIP44)", aliases: [], path: "m/44'/0'/0'/0/0", purpose: 44, coinType: 0 },
  { name: "Bitcoin Wrapped SegWit (BIP49)", aliases: [], path: "m/49'/0'/0'/0/0", purpose: 49, coinType: 0 },
  { name: "Bitcoin Native SegWit (BIP84)", aliases: [], path: "m/84'/0'/0'/0/0", purpose: 84, coinType: 0 },
  { name: "Bitcoin Taproot (BIP86)", aliases: [], path: "m/86'/0'/0'/0/0", purpose: 86, coinType: 0 },
  { name: "Solana (Phantom)", aliases: ["Solana (Solflare)"], path: "m/44'/501'/0'/0'", purpose: 44, coinType: 501 },
  { name: "Tron (TronLink)", aliases: [], path: "m/44'/195'/0'/0/0", purpose: 44, coinType: 195 },
  { name: "Litecoin Legacy", aliases: [], path: "m/44'/2'/0'/0/0", purpose: 44, coinType: 2 },
  { name: "Dogecoin Legacy", aliases: [], path: "m/44'/3'/0'/0/0", purpose: 44, coinType: 3 },
  { name: "Cosmos (Keplr)", aliases: [], path: "m/44'/118'/0'/0/0", purpose: 44, coinType: 118 }
];

/* EVM hex and bech32 addresses are case-insensitive for comparison. Base58
 * addresses (Tron, Solana, legacy Bitcoin, Litecoin, Dogecoin) are not. */
function pathAddressComparisonIsCaseInsensitive(entry) {
  if (!entry) return false;
  if (entry.coinType === 60 || entry.coinType === 118) return true;
  if ((entry.coinType === 0 || entry.coinType === 2) && (entry.purpose === 84 || entry.purpose === 86)) return true;
  return false;
}

function normalizeTargetAddress(addr, entry) {
  if (!addr) return "";
  var trimmed = String(addr).trim();
  return pathAddressComparisonIsCaseInsensitive(entry) ? trimmed.toLowerCase() : trimmed;
}

async function scanPathsForAddress(mnemonic, passphrase, targetAddress, context, wordlist) {
  if (typeof ethers === "undefined" || !ethers || !ethers.utils) {
    throw new Error("ethers library is not loaded. Cannot scan derivation paths.");
  }
  var wl = (context && context.wordlist) || wordlist || null;
  if (!wl) {
    var detected = findValidMnemonicWordlist(mnemonic, "en");
    if (detected) wl = detected.wordlist;
  }
  if (!mnemonic || !ethers.utils.isValidMnemonic(mnemonic, wl || undefined)) {
    throw new Error("Enter a valid BIP39 seed phrase");
  }
  if (!targetAddress || !String(targetAddress).trim()) {
    throw new Error("Enter a target address to search for");
  }

  var matches = [];
  var errors = [];
  var rootContext = null;
  var rootContextError = null;
  try {
    rootContext = resolveDerivationContext(mnemonic, passphrase || "", context, wl || undefined);
  } catch (e) {
    rootContextError = e;
  }

  for (var i = 0; i < WALLET_PATHS.length; i++) {
    var entry = WALLET_PATHS[i];
    var path = entry.path;
    var purpose = entry.purpose;
    var coinType = entry.coinType;
    try {
      if (!rootContext) throw rootContextError;
      var derived = rootContext.root.derivePath(path);
      var secpPk = derived.privateKey;
      var result = await formatAddress(mnemonic, path, purpose, coinType, secpPk, passphrase || "", rootContext);
      var derivedAddr = normalizeTargetAddress(result && result.address ? result.address : "", entry);
      var wantedAddr = normalizeTargetAddress(targetAddress, entry);
      if (derivedAddr && derivedAddr === wantedAddr) {
        var names = [entry.name].concat(entry.aliases || []);
        matches.push({
          name: entry.name,
          names: names,
          path: path,
          address: result.address,
          purpose: purpose,
          coinType: coinType
        });
      }
    } catch (e) {
      errors.push({
        name: entry.name,
        path: path,
        error: (e && e.message) ? e.message : String(e)
      });
    }
  }

  return {
    matches: matches,
    errors: errors,
    scanned: WALLET_PATHS.length,
    target: targetAddress
  };
}

function matchesToHtml(scanResult) {
  if (!scanResult) return "";
  var matches = scanResult.matches || [];
  var errors = scanResult.errors || [];
  var html = "";

  if (matches.length === 0) {
    html += '<div style="color:var(--text-muted);padding:8px 0;">'
      + 'No matching path found. Check that your target address is correct and derived from this seed.'
      + '</div>';
  } else {
    for (var i = 0; i < matches.length; i++) {
      var m = matches[i];
      var names = m.names && m.names.length ? m.names : [m.name];
      html += '<div style="color:var(--success);padding:6px 0;border-bottom:1px solid var(--border);">'
        + '<strong>' + names.map(escapeHtml).join(" / ") + '</strong> '
        + '<span style="color:var(--text-muted);">' + escapeHtml(m.path) + '</span><br>'
        + '<span style="font-family:monospace;">' + escapeHtml(m.address) + '</span>'
        + '</div>';
    }
  }

  if (errors.length > 0) {
    html += '<div style="color:var(--text-muted);padding-top:10px;font-size:0.9em;">'
      + 'Some paths could not be checked:'
      + '</div>';
    for (var j = 0; j < errors.length; j++) {
      var er = errors[j];
      html += '<div style="color:var(--text-muted);padding:4px 0;font-size:0.85em;">'
        + '<strong>' + escapeHtml(er.name) + '</strong> '
        + '<span>' + escapeHtml(er.path) + '</span> '
        + '<span style="opacity:0.8;">' + escapeHtml(er.error) + '</span>'
        + '</div>';
    }
  }

  return html;
}

/* escapeHtml lives in src/html-escape.js, which loads before this file. */
