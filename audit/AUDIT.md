# KeySense: notes for a security review

This document exists so a reviewer does not have to reverse engineer the intent of the codebase
before starting on the substance. It states what is in scope, what the tool is defending
against, where the dependencies came from, and what has already been checked.

KeySense is a static browser learning app: a single-page HD derivation workbench
(`index.html`) plus three separate lab pages. `labs/wallet-lab.html` shows address formats and
signs a local Bitcoin request offline; `labs/transactions.html` composes signing requests,
reviews signed transactions and can broadcast only after an explicit user action;
`labs/simulators.html` runs offline protocol simulations. The app turns a BIP39 mnemonic plus
a derivation path into addresses and keys for several chains, and it teaches how that
works. It does not store keys and does not create or manage wallets.

The offline pages make no network requests after load. Transaction Lab has a strict
allowlist of public RPC and fee hosts and contacts them only after a button click. The
hosted package differs only by allowing Cloudflare Web Analytics on `index.html` if
Cloudflare injects its beacon; that trust boundary is named below.

---

## 1. Scope

### In scope

| Path | What it is |
|---|---|
| `index.html` | Main UI, the CSP, and the main page copy |
| `labs/wallet-lab.html`, `labs/transactions.html`, `labs/simulators.html` | Separate lab pages and their CSPs |
| `src/*.js` (excluding `src/vendor/`) | All first-party logic: derivation, address encoding, entropy, UI, shared navigation, transaction helpers and lab simulators |
| `src/vendor/keysense-hashes.js` | Generated. In scope specifically for **build reproducibility**, see section 4 |
| `test/`, `tools/` | The verification harness, build, packaging and release scripts |

### Out of scope, beyond confirming provenance

`src/vendor/ethers-5.8.0.umd.min.js`, `src/vendor/tweetnacl-1.0.3-nacl-fast.min.js`,
`src/vendor/qrcode-1.5.1.min.js`, and the `@noble/hashes` source contained inside
`keysense-hashes.js`.

These are pinned, widely reviewed upstream artifacts. We are asking you to confirm that the
bytes we ship are the bytes upstream published (section 4 tells you how), not to review the
internals of ethers.

This boundary is stated explicitly so the report does not come back saying "we did not audit
ethers". That is correct and expected.

### Explicit non-goals of the software

- It never persists a key. `localStorage` holds the theme preference and the wallet course lesson-ID progress list only. No answer, score, seed or key is stored there. Address and Signing Lab keeps a key only in page memory until cleared or the page is left.
- It does not create or manage wallets, run a DEX, operate an atomic swap service or store funds. The offline Address and Signing Lab signs a local Bitcoin request; Transaction Lab only accepts and broadcasts already signed transactions; Simulators use dummy data.
- The offline pages (`index.html`, `labs/wallet-lab.html`, `labs/simulators.html`) make no network requests after load and ship `connect-src 'none'`. `labs/transactions.html` allows only its listed public RPC and fee hosts, only after a button click. The `--hosted` package adds Cloudflare Web Analytics allowances only to `index.html`; it injects no tracker itself and leaves the lab pages strict.

---

## 2. Threat model

### Assets

1. The mnemonic and optional BIP39 passphrase, typed or generated, held in DOM input values.
2. The 512-bit BIP39 seed, transiently in memory during derivation.
3. Derived private keys, WIF, and extended private keys, rendered into DOM text nodes and onto
   the printable paper wallet. Address and Signing Lab also handles a disposable WIF or hex key in page memory.
4. Signed raw transactions and public UTXO or fee data entered in Transaction Lab and Address and Signing Lab.
5. The clipboard, when the user copies any of the above.

### In scope adversaries

| Adversary | Mitigation to check |
|---|---|
| A malicious or compromised web host serving modified JS | Every dependency is same-origin and hash-published (section 4). There is no CDN, so there is no third party who can change the code without changing what the host serves. This does not defend against the host itself, which is stated plainly in section 5. |
| Supply chain attack on a dependency | Exact version pins, npm tarball integrity hash for the one built file, SHA-384 for each copied file. |
| DOM XSS through mnemonic, passphrase, or custom path input | CSP `script-src 'self'` with no `'unsafe-inline'` and no `'unsafe-eval'`. Sinks that take user input build DOM nodes rather than HTML strings. `escapeHtml` in `src/html-escape.js` for the remaining string-built HTML. |
| Exfiltration after any script execution | In the offline pages, `connect-src 'none'` makes scripted outbound connections impossible. `labs/transactions.html` limits scripted connections to the listed public RPC and fee hosts; it accepts no private key. The hosted package allows Cloudflare Web Analytics origins on `index.html` so a Cloudflare-injected beacon can run; remote code in that page has access to wallet inputs and is an accepted trust dependency, documented in PRIVACY.md and SECURITY.md. |
| A malicious or inaccurate public provider | Transaction Lab warns that UTXO values, fee suggestions and acceptance are provider claims; the user reviews before signing and broadcasting. This is an inherent trust boundary, not fully solved by the page. |
| Weak or predictable entropy | `crypto.getRandomValues` only. `Math.random` appears nowhere near key material. Rejection sampling for the simulated dice, so no modulo bias. The entropy lab refuses to mint a phrase claiming more bits than the input supplied. A one-time runtime canary (`src/secure-random.js`) checks that `crypto.getRandomValues` is not returning degenerate output before anything trusts it. |
| A malicious browser extension patching `window.crypto.getRandomValues` before this page's own scripts run | Distinct from the DOM-access threat below: this needs no DOM read access at all, only to run first and silently substitute a weak or deterministic generator behind the same-looking API. This is the closest real analog to the July 2026 Coldcard firmware entropy failure, a silent substitution producing normal-looking output. The runtime canary above is a partial mitigation: it would catch an obviously degenerate substitute (constant or repeating output) but cannot prove a subtly weakened one is strong. Not fully mitigated, named here rather than left out. |
| A user talked into pasting a hostile "seed phrase" | The mnemonic typo checker deliberately runs on *invalid* input, so it is the one place a mnemonic reaches the DOM without validation. It builds nodes, never markup. This was a live XSS before 2026-08-04 and is worth re-checking. |

### Explicitly out of scope

Stated rather than left implied, because a reader should know where the line is:

- Malware, keyloggers, or a compromised OS on the user's machine.
- A malicious extension's **content script reading the DOM** after the page has rendered. It
  already has everything on screen; nothing in this app can defend against that. The narrower
  case of an extension **patching `window.crypto` before load** is different enough to get its
  own line in the adversaries table above, since it needs no DOM access and has a partial
  mitigation.
- Screen capture, camera over the shoulder, or a photographed paper wallet.
- Printer firmware, print spool residue, and anything downstream of `window.print()`.
- The trustworthiness of the host serving the page. See section 5.

---

## 3. Where to start

1. `npm test`: vectors against the shipped files (count is printed at the end of the run). Green on arrival.
2. `test/self-test.html`: the same suite in a browser, under the same CSP as the app.
3. `bash tools/build-crypto.sh --check`: proves the one generated file matches its pinned inputs.
4. `src/address-service.js`: chain dispatch and every address format.
5. `src/crypto-utils.js`: Base58Check, Bech32/Bech32m, hash160, WIF, and the BIP86 tweak.
6. `src/slip10-ed25519.js`: Ed25519 hierarchical derivation, about 40 lines.
7. `src/entropy-generator.js`: the entropy pool, the mixing, and the minimum gate.
8. `audit/reference/`: noble sources unbuilt, for reading against the bundle.
9. `test/vectors.js`: every official-source vector carries a repository path and pinned commit.
10. Lab and menu code: `src/site-nav.js`, `src/btc-tx.js`, `src/wallet-lab.js`, `src/tx-lab.js`,
    `src/mock-chain-sim.js`, `src/tx-sim-lab.js`, `src/atomic-swap-lab.js` and `src/dex-swap-lab.js`.

---

## 4. Dependency provenance

Four libraries, three copied verbatim and one built. `SECURITY.md` carries the SHA-384 of each
copied file and the full evidence chain for the built one. To verify a copied file:

```bash
curl -sL <upstream-url> | openssl dgst -sha384 -binary | openssl base64 -A
```

For `src/vendor/keysense-hashes.js`, which is the only generated file:

```bash
bash tools/build-crypto.sh --check
```

That reinstalls `@noble/hashes@1.5.0`, verifies its npm tarball integrity against a pinned
hash, rebuilds with a pinned `esbuild@0.28.1`, and diffs against the committed copy. esbuild
output is a pure function of (version, input bytes, flags), with no timestamps or randomness.
The one input that changes the bytes is the working directory, because esbuild writes each
source path into the output as a comment; the script enforces running from the repository root.

The bundle is deliberately **not minified**, and `audit/reference/noble-hashes-1.5.0/` holds the
seven upstream ESM files verbatim so the bundle can be read against its sources without running
a build or trusting esbuild at all.

`@noble/hashes` has zero dependencies. SLIP-0010, secp256k1 and BIP86 need no library beyond
ethers, so the tree really is this small.

---

## 5. Known limitations worth challenging

Listed here rather than left for you to find, so review time goes on things we have not already
thought about.

- **Serving the page is a trusted role.** Same-origin vendoring removes third parties, but a
  compromised host can still serve modified JS. Nothing running inside the page can fix that.
  The mitigations available to a user are to run it from `file://` off a local clone, or to
  diff what the server sends against the repository. The tool is built so both are practical:
  there is no build step to run, and every chain works offline.
- **A BIP39 passphrase is weakly protected on its own.** BIP39 uses PBKDF2 with 2048 rounds.
  Against a 128-bit mnemonic that is irrelevant. If the words leak and the passphrase is all
  that remains, 2048 rounds is close to no work factor. The UI does not currently say this.
- **The brain wallet is intentionally insecure.** A single unsalted, unstretched SHA-256 of a
  chosen phrase. It exists to demonstrate why brain wallets get emptied and is fenced with
  warnings. Please confirm the warnings are adequate rather than reporting the design as a bug.
- **Passphrase strength numbers are upper bounds.** The comparison widget shows character-space
  size, which a long invented phrase can push above the 128-bit baseline. That is flagged in the
  UI as a ceiling rather than a measurement, and the flag is covered by tests, but the framing
  is a judgement call and worth a second opinion.
- **Sui and Aptos address formats were wrong until 2026-08-05.** Both are now pinned to official
  SDK fixtures in `test/vectors.js` (`source: "sui-sdk"` and `source: "aptos-sdk"`, with
  repository, file path, and commit hash in the comments). Sui cases are double-sourced: the
  Mysten TypeScript SDK and the Rust `keytool` CLI. Aptos asserts seed, public key, and address
  together against `aptos-labs/aptos-ts-sdk` `tests/unit/helper.ts`.
- **Aptos has two addresses for one key.** The SDK default is legacy Ed25519
  (`SHA3-256(pubkey || 0x00)`), which this tool shows. A SingleKey / unified account from the
  same seed uses scheme byte `0x02` and a different address. Same private key controls both.
  Nothing is wrong with the derivation; the UI now states that both types exist so a mismatch
  with a SingleKey wallet is explained rather than silent.
- **Tron has no citable official mnemonic-to-address fixture** found in java-tron or Tron
  developer docs at the time of this note. The `tron-0` vector is tagged
  `no-official-vector` and is a regression lock only. Encoding is
  `base58check(0x41 || keccak256(uncompressed_pubkey[1:])[-20:])`.
- **`purpose` 86 on altcoins.** Litecoin Taproot is derived by the same code path as Bitcoin.
  The BIP86 vectors cover Bitcoin only. Litecoin and Dogecoin address-encoding constants are
  cited from each project's `chainparams.cpp` (see comments in `test/vectors.js`); the
  mnemonic-to-address rows themselves remain regression locks, not published fixtures.

---

## 6. What has already been verified

So that effort is not duplicated.

- **Official maintainer vectors are pinned in the suite.** Someone who does not trust us can open
  `test/vectors.js`, follow the URL and commit hash to the chain maintainers' repository, and run
  `npm test`. Sources currently pinned:
  - Sui: `MystenLabs/ts-sdks` `packages/sui/test/unit/cryptography/ed25519-keypair.test.ts`
    at `013ea22520d668ec8259c8c4535f3b344b82ce66` (Rust keytool cross-check at
    `edd2cd31e0b05d336b1b03b6e79a67d8dd00d06b`).
  - Aptos: `aptos-labs/aptos-ts-sdk` `tests/unit/helper.ts` at
    `9451281f85f828cf7fa8562a07b4099fcd15965b` (legacy Ed25519 default; seed + pubkey + address).
  - Cosmos: `cosmos/cosmjs` `packages/proto-signing/src/directsecp256k1hdwallet.spec.ts` at
    `fcaa08011c343b350b7fc260e6681924a5f66f62`.
  - Litecoin / Dogecoin encoding constants: each project's `src/chainparams.cpp` (commits cited
    in `test/vectors.js`).
- **Published spec vectors pass:** BIP39, BIP32, BIP44/49/84, all three BIP86 vectors, and both
  SLIP-0010 ed25519 vectors at every level.
- **The SLIP-0010 replacement was diffed against the library it replaced** across 1500 paths
  (5 mnemonics x 2 passphrases x 3 coin types x 50 indices) before that library was deleted.
  Zero mismatches.
- **SDK differential sweep (depth, not only index 0).** Run once outside the repository in
  `/tmp` with `npm install --ignore-scripts`, loading the same shipped `src/*.js` the Node harness
  loads. Two test mnemonics only (`abandon...about` and BIP39 `legal winner...`). Sandbox deleted
  after. Nothing added to this repo's `package.json`. Result: **zero mismatches**.

  | Chain | Package | Resolved version | Paths compared | Result |
  |---|---|---|---|---|
  | Sui | `@mysten/sui` | 2.23.1 | 400 (accounts 0-4, change 0-1, indices 0-19, x2 mnemonics) | match |
  | Aptos | `@aptos-labs/ts-sdk` | 7.2.0 | 400 (same grid, legacy Ed25519 default) | match |
  | Solana | `@solana/web3.js` + `ed25519-hd-key` | 1.98.4 / 2.0.0 | 200 (`m/44'/501'/account'/index'`, accounts 0-4, indices 0-19, x2) | match |
  | SLIP-0010 deep | `ed25519-hd-key` | 2.0.0 | 1 (`m/0'/1'/2'/2'/1000000000'`, seed bytes) | match |

  Total 1001 comparisons. If a future re-run finds a mismatch, treat it as a correctness bug in
  this tool until proven otherwise.
- **The CSP is enforced, not merely present.** Verified by attempting a blocked cross-origin
  `fetch` and an inline `<script>` injection, both refused.
- **Zero off-origin requests in the offline pages**, confirmed through
  `performance.getEntriesByType("resource")`. Transaction Lab contacts only its allowlisted
  public hosts and only after a user button click. The hosted package permits only the
  Cloudflare Web Analytics origins listed in its generated `index.html` CSP.
- **`file://` works for every offline tab, lab page and chain**, confirmed in headless Chrome
  with no CSP or CORS errors. Transaction Lab also loads from `file://`, but public RPC CORS
  rules may block its broadcast requests.
- **The simulated dice are unbiased.** 360,000 draws, six independent runs, chi-square 5.21,
  7.45, 2.91, 7.51, 9.13 and 6.84 against a 0.05 critical value of 11.07 at five degrees of
  freedom. Rejection sampling discards bytes at or above 252, since 256 is not a multiple of 6.

This project is pure HTML and JavaScript at runtime. There is no second-language reference
implementation to load or ship. Audit evidence lives in comments, this document, and the
vector suite, not in a parallel Python (or other) codebase.

---

## 7. Reporting

Please open issues on GitHub. This is an educational tool and issues are tracked publicly.

If you find something that could cause loss of funds, say so in the title. The Sui bug in
section 5 is the standard this project wants to be measured against: an address that looked
entirely plausible, was documented as correct in three places, and was wrong.
