/* Restore practice scenarios. Public test phrase only. Every address comes
 * from the existing derivation functions; no new key math and no storage. */
var RESTORE_PUBLIC_PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
var RESTORE_BASELINE_PATH = "m/84'/0'/0'/0/0";

var RESTORE_SCENARIOS = {
  none: {
    label: "Nothing changed (restore the same settings)",
    path: RESTORE_BASELINE_PATH,
    purpose: 84,
    coinType: 0,
    passphrase: "",
    explain: "The same words, passphrase and path rebuild the same address and fingerprint. This is what a matched restore looks like."
  },
  passphrase: {
    label: "Passphrase: TREZOR",
    path: RESTORE_BASELINE_PATH,
    purpose: 84,
    coinType: 0,
    passphrase: "TREZOR",
    explain: "A passphrase changes the BIP39 seed. The words stay the same, but the fingerprint and every address change."
  },
  purpose44: {
    label: "Address type: Legacy (purpose 44)",
    path: "m/44'/0'/0'/0/0",
    purpose: 44,
    coinType: 0,
    passphrase: "",
    explain: "Purpose 44 selects Legacy Bitcoin addresses starting with 1. The seed and passphrase are unchanged, so the fingerprint stays the same."
  },
  purpose86: {
    label: "Address type: Taproot (purpose 86)",
    path: "m/86'/0'/0'/0/0",
    purpose: 86,
    coinType: 0,
    passphrase: "",
    explain: "Purpose 86 selects Taproot addresses starting with bc1p. The seed and passphrase are unchanged, so the fingerprint stays the same."
  },
  account1: {
    label: "Account: 1 instead of 0",
    path: "m/84'/0'/1'/0/0",
    purpose: 84,
    coinType: 0,
    passphrase: "",
    explain: "Account 1 is a separate branch. The master fingerprint stays the same, but the receiving addresses differ."
  },
  index1: {
    label: "Address index: 1 instead of 0",
    path: "m/84'/0'/0'/0/1",
    purpose: 84,
    coinType: 0,
    passphrase: "",
    explain: "Address index 1 is the next address in the same branch. The master fingerprint stays the same."
  },
  coinEth: {
    label: "Coin type: Ethereum (coin 60)",
    path: "m/44'/60'/0'/0/0",
    purpose: 44,
    coinType: 60,
    passphrase: "",
    explain: "Coin type 60 selects Ethereum instead of Bitcoin. The branch and addresses differ, and the address format changes to 0x..."
  },
  badword: {
    label: "Change the last word to abandon",
    path: RESTORE_BASELINE_PATH,
    purpose: 84,
    coinType: 0,
    passphrase: "",
    invalid: true,
    alteredPhrase: "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon",
    explain: "This changed phrase fails the BIP39 checksum, so a wallet will not restore an address from it. A few mistakes can still pass the checksum and open a different empty wallet."
  }
};

function restoreScenarioForChange(change) {
  return RESTORE_SCENARIOS[change] || RESTORE_SCENARIOS.none;
}

async function deriveRestoreScenario(change) {
  var cfg = restoreScenarioForChange(change);
  if (typeof ethers === "undefined") {
    return { ok: false, error: "ethers library not loaded", label: cfg.label, explain: cfg.explain, path: cfg.path };
  }
  var wl = getWordlist("en");
  var phrase = cfg.alteredPhrase || RESTORE_PUBLIC_PHRASE;
  if (cfg.invalid) {
    var stillValid = ethValidMnemonic(phrase, wl);
    return {
      ok: false,
      invalid: true,
      valid: stillValid,
      phrase: phrase,
      label: cfg.label,
      explain: cfg.explain,
      path: cfg.path,
      address: null,
      fingerprint: null
    };
  }
  try {
    var context = getDerivationContext(phrase, cfg.passphrase || "", wl);
    var node = context.root.derivePath(cfg.path);
    var res = await formatAddress(phrase, cfg.path, cfg.purpose, cfg.coinType, node.privateKey, cfg.passphrase || "", context);
    return {
      ok: true,
      phrase: phrase,
      label: cfg.label,
      explain: cfg.explain,
      address: res.address,
      addressLabel: res.addressLabel || "Address",
      path: cfg.path,
      purpose: cfg.purpose,
      coinType: cfg.coinType,
      passphrase: cfg.passphrase || "",
      fingerprint: context.root.fingerprint
    };
  } catch (e) {
    return {
      ok: false,
      error: e && e.message ? e.message : String(e),
      label: cfg.label,
      explain: cfg.explain,
      path: cfg.path
    };
  }
}

function ethValidMnemonic(phrase, wl) {
  try { return ethers.utils.isValidMnemonic(phrase, wl); } catch (e) { return false; }
}
