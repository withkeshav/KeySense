/* One canonical derivation context per mnemonic and passphrase.
 *
 * Why this exists: BIP39 seed expansion is the slow part of every derivation
 * (PBKDF2, 2048 rounds). The Home Derive flow, the Learn walkthrough widgets,
 * the chain grid, path recovery, the tree inspector and the brain wallet all
 * need the same seed and root for the same words. Recomputing it in each
 * panel made one Generate click run 19 PBKDF2 expansions while the Learn tab
 * was hidden. This module computes that seed and root once and lets every
 * caller share the result.
 *
 * Canonicalization matches ethers' HDNode.fromMnemonic exactly: mnemonic
 * validation and normalization go through mnemonicToEntropy followed by
 * entropyToMnemonic with the same wordlist. That matters because ethers
 * accepts uppercase words and repeated spaces and canonicalizes them, while a
 * raw mnemonicToSeed call hashes the typed text. Using the canonical phrase
 * here makes the secp256k1 and Ed25519 paths agree for the same words.
 *
 * The cache holds key material in page memory only, never in storage. It is a
 * single slot keyed by canonical mnemonic, passphrase and wordlist identity.
 * Every mnemonic or passphrase change and Seed Clear invalidates it. */

var KEY_SENSE_DERIVATION_CACHE = null;

function canonicalizeMnemonic(mnemonic, wordlist) {
  if (typeof ethers === "undefined" || !ethers.utils) {
    throw new Error("ethers library is not loaded. Cannot canonicalize mnemonic.");
  }
  var entropy = ethers.utils.mnemonicToEntropy(mnemonic, wordlist || undefined);
  return ethers.utils.entropyToMnemonic(entropy, wordlist || undefined);
}

function deriveContext(mnemonic, passphrase, wordlist) {
  passphrase = passphrase || "";
  var wl = wordlist || null;
  var canonical = canonicalizeMnemonic(mnemonic, wl || undefined);
  if (KEY_SENSE_DERIVATION_CACHE &&
      KEY_SENSE_DERIVATION_CACHE.canonicalMnemonic === canonical &&
      KEY_SENSE_DERIVATION_CACHE.passphrase === passphrase &&
      KEY_SENSE_DERIVATION_CACHE.wordlist === wl) {
    return KEY_SENSE_DERIVATION_CACHE;
  }
  var seedHex = ethers.utils.mnemonicToSeed(canonical, passphrase);
  var seedBytes = ethers.utils.arrayify(seedHex);
  if (seedBytes.length !== 64) throw new Error("BIP39 seed must be 64 bytes.");
  var root = ethers.utils.HDNode.fromSeed(seedBytes);
  var context = Object.freeze({
    canonicalMnemonic: canonical,
    passphrase: passphrase,
    wordlist: wl,
    seed: seedBytes,
    seedHex: ethers.utils.hexlify(seedBytes),
    root: root
  });
  KEY_SENSE_DERIVATION_CACHE = context;
  return context;
}

function getDerivationContext(mnemonic, passphrase, wordlist) {
  return deriveContext(mnemonic, passphrase, wordlist);
}

function contextMatchesMnemonic(context, mnemonic, passphrase, wordlist) {
  if (!context || typeof context !== "object") return false;
  if (!(context.seed instanceof Uint8Array) || context.seed.length !== 64) return false;
  if (context.passphrase !== (passphrase || "")) return false;
  if (wordlist && context.wordlist !== wordlist) return false;
  try {
    return canonicalizeMnemonic(mnemonic, context.wordlist || undefined) === context.canonicalMnemonic;
  } catch (_) {
    return false;
  }
}

/* Use a supplied context only when it belongs to these exact inputs. A stale
 * or mismatched context is a caller bug and fails loudly instead of silently
 * producing a plausible address for the wrong seed. */
function resolveDerivationContext(mnemonic, passphrase, context, wordlist) {
  if (context) {
    if (!contextMatchesMnemonic(context, mnemonic, passphrase, wordlist)) {
      throw new Error("Derivation context does not match this mnemonic and passphrase.");
    }
    return context;
  }
  return getDerivationContext(mnemonic, passphrase, wordlist);
}

function clearDerivationContext() {
  KEY_SENSE_DERIVATION_CACHE = null;
}
