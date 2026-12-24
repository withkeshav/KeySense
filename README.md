# KeySense

[![License: KeySense License 1.0](https://img.shields.io/badge/License-KeySense%201.0-blue.svg)](LICENSE)

> Crypto key math is confusing, but KeySense makes it simple and understandable.

Learn how crypto wallets work through twenty lessons, ten practical cases, live key-path tools and separate transaction labs. Explore multi-chain key derivation, vanity search, brain wallet risks, sweeps, replace-by-fee, atomic swaps and DEX mechanics in your browser. The offline pages load all code locally and do not transmit wallet inputs. The separate Transaction Lab contacts public providers only when you click a button. External source links open other websites.

Created by [Keshav Maheshwari](https://www.withkeshav.com)

## Menu and what is inside

The same menu appears on the main page and on the three separate lab pages. Every page groups the app into **Tools**, **Learning** and **Labs**, highlights the current page or tab, and collapses into the same mobile menu on small screens. The menu is defined once in `src/site-nav.js` and rendered on every page, so its groups, item order, active state and hash links stay in sync.

### Tools

- **Home** - Multi-chain HD derivation: Ethereum, Bitcoin (Legacy, SegWit, Native SegWit, Taproot), Solana, Tron, Litecoin, Dogecoin, Cosmos, Sui and Aptos. The language selector covers all nine offered BIP39 wordlists: English, Czech, Spanish, French, Italian, Japanese, Korean, Chinese Simplified and Chinese Traditional.
  - **Entropy Lab** (inside Home, Expert mode): Generate seeds from dice rolls or coin flips. Rolls are mixed with browser randomness by default, Reproducible mode uses typed input alone, Simulate 50 rolls reaches the 12-word gate, and a saved-salt field replays a mixed seed from the same rolls and salt.
  - **Paper output** (inside Home): Print example key data. The printer and its stored jobs are part of the exposure risk; printing does not create an air gap.
- **Key paths** - The live six-step derivation walkthrough, with interactive builder, quizzes, verify badges, chain-aware tree inspector, and Recovery Detective: a public-example address-matching exercise. The page recomputes the official BIP test vectors in the browser.
- **Advanced practice** - Typo suggestions, missing-word candidates, comparison against twelve listed wallet paths, and public-example restore practice: a restore-mismatch guide and a restore comparison. No match is not proof of no funds or wrong words.
  - **Path Puzzle**: An offline card that picks a bounded derivation path plus salt and shows a SHA-256 commitment. Practice only; a path is not a wallet password.

### Learning

- **Wallet course** - Twenty lessons from custody and keys to fees, permissions, backups, hardware signing, multisig, smart accounts and cross-chain risks. Worked examples, explained checks and official sources connect concepts to practice. Ten paper-based practice cases ask for a decision, evidence and limits before revealing a model answer. Changed cases test whether the reasoning transfers. These are learning exercises, not a certificate or a real-wallet recovery service.
- **Blockchain guide** - Address format reference across chains, a local public-address decoder (format, prefix, network and checksum, with no balance or explorer lookup), and the offline use and trust checks card.

### Labs

- **Vanity Lab** - Offline EVM address-prefix experiments. A pattern is not protection; use disposable examples.
- **Brain Wallet Lab** - SHA-256 passphrase to BIP39 mnemonic to deterministic wallet, with an optional custom path override. It exists to show why chosen phrases are unsafe.
- **Wallet Lab** - Offline address format lab from WIF or hex key to Legacy, Nested SegWit, Native SegWit and Taproot on mainnet or testnet, plus a local signer that reviews a signing request and produces a signed raw Bitcoin transaction without network access.
- **Transaction Lab** - Separate online-action page. Compose a Bitcoin signing request from public UTXOs, review and broadcast a signed Bitcoin transaction, review and broadcast a signed EVM transaction with chain ID check, or validate and broadcast a signed Solana transaction. It never accepts a private key or seed phrase and broadcasts only after explicit confirmation.
- **Protocol Lab** - Offline live simulators using dummy data: sweep, send and replace-by-fee on a mock chain, atomic swap with hashlock and timelock, and a DEX AMM with approvals, slippage, deadlines, MEV and fake-token risks.

The lab pages share the same menu and theme setting as the main page. Vanity Lab and Brain Wallet Lab open as tabs on the main page; Wallet Lab, Transaction Lab and Protocol Lab open their own pages under `labs/`. A link from a lab page to an in-page tab opens that tab directly.

## Repository layout and separate lab pages

- `index.html` is the main workbench at the repository root.
- `labs/` holds the three separate lab documents: `labs/wallet-lab.html`, `labs/transactions.html` and `labs/simulators.html`.
- `src/` holds shared code and styles, `test/` holds the test suites, `tools/` holds build and release scripts, `assets/` holds public images, and `docs/`, `audit/` and `wiki/` hold documentation.

The lab pages are separate HTML documents on purpose, not one merged page. A Content Security Policy applies to one document at a time. `labs/transactions.html` is the only page with a network allowlist; `index.html`, `labs/wallet-lab.html` and `labs/simulators.html` keep `connect-src 'none'`. Merging the labs into `index.html` would force the network permission onto the offline signer and simulator pages. They still behave as one site because `src/site-nav.js` renders the same Tools, Learning and Labs menu, and `src/styles.css`, `src/layout.css` and `src/labs.css` share one design system. Every lab page is directly linkable and works from `file://`.

## Quick Start (Local)

```bash
npm run dev
# or
python3 tools/devserver.py
```

Requires Python 3.9 or newer. Run the command from the project folder, leave that terminal
running, and open [the local preview](http://127.0.0.1:8731) in a browser. The preview
serves only approved app and test files and is reachable only from this machine.
Press Ctrl+C in the terminal to stop it.

For offline use, keep the complete project folder together and open `index.html` in a
normal browser. Every chain works from `file://`. An editor or chat attachment preview
may show only the HTML and block sibling CSS or scripts; use the local preview above
if the page looks unstyled. Opening a detached copy of `index.html` is not enough.

The **Wallet Lab**, **Protocol Lab** and **Path Puzzle** are offline too. The
**Transaction Lab** is the only network page: it fetches UTXOs and fee estimates from
mempool.space and sends a signed transaction only when you click a broadcast button
and confirm. It never receives a private key. Use testnet first.

To try Recovery Detective, open **Key paths** and scroll below the mixed practice
questions. It uses fixed public examples, never reads the active seed, and saves no progress.

For restore practice, open **Advanced practice**. The restore-mismatch guide and
test-restore comparison use the public test phrase, never read the active seed and
save no progress. The header **Offline capable** badge and the Home **Offline use and
verification** link open the in-app offline and trust checks in **Blockchain guide**.

## Tests and CI

```bash
npm test
```

Runs the full vector and lab suite in Node against the same `src/*.js` files the browser loads: official BIP/SLIP and maintainer fixtures, all nine BIP39 wordlists, plus explicitly labelled cross-tool regression examples, the entropy lab, the brain wallet including custom path vectors, the address decoder, restore practice, the RNG fail-closed suite, a vendor pin guard, and the atomic swap, DEX, Bitcoin transaction and mock-chain labs. `test/node-harness.js` runs the main suite, `test/lab-sim.test.cjs` runs the swap and DEX lab logic, `test/tx-labs.test.cjs` runs the Bitcoin transaction and mock-chain checks, and `test/nav.test.cjs` checks the shared menu groups, labels and deep-link mapping.

`npm run test:browser` runs the headless Chrome suite, including the unified menu, active states, tab deep links, mobile navigation, lab interactions, CSP checks and offline and network page boundaries. GitHub Actions runs it on Node 22 and 24 for pushes to main/master and pull requests, and re-verifies the vendored supply chain on a weekly schedule. See [RELEASE.md](RELEASE.md) for the release checklist.

## Privacy

The offline pages, including the shared menu, do not upload wallet inputs. Default downloads are tracker-free and store only the theme preference in `localStorage`. The hosted index may receive Cloudflare Web Analytics if Cloudflare proxies the domain and injects its beacon; it adds no tracker tag of its own. Hosting processes request metadata. The Transaction Lab contacts mempool.space, a public EVM RPC, a public Solana RPC or external explorer links only after you click a button, so those providers see the address or signed transaction you submit. UTXO values and fee suggestions are provider data, not independently verified chain facts. Clipboard tools, printing and compromised devices can expose inputs. See [PRIVACY.md](PRIVACY.md) for the full policy, including offline use.

## Research

The Key paths tab is built on published research, and the research is done in the open. The misconception inventory, learning science brief with its primary sources, prior art teardown, curriculum, visual system reference and reader measurement kit all live in [docs/learn-research](docs/learn-research), and the plain language summary is on the wiki at [wiki/Learn-Research.md](wiki/Learn-Research.md).

Reading level is checked by a gate you can run yourself:

```bash
npm run test:readability
```

It measures running prose per teaching segment against a recorded baseline, keeps tables and diagrams in a separate reported bucket, and says plainly when it cannot measure rather than reporting a pass. Nothing in this research is measured on you: the reader session page runs offline and stores nothing. See [PRIVACY.md](PRIVACY.md) and the wiki at [github.com/withkeshav/KeySense/wiki](https://github.com/withkeshav/KeySense/wiki).

Future learning tools are proposed in [wallet feature research](docs/learn-research/WALLET-FEATURE-RESEARCH.md). They are not implemented.

## Contributing

Issues and ideas are welcome at [https://github.com/withkeshav/KeySense/issues](https://github.com/withkeshav/KeySense/issues). Never paste seeds or private keys in an issue. This is source-available, so propose changes via issues first. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## Deploy on a VPS

Use a separate public directory containing only reviewed runtime files. Do not serve the
repository checkout or copy it wholesale: Git metadata, ignored files and private notes
can otherwise become downloadable. `.gitignore` controls Git, not web access.

See [docs/deploy/README.md](docs/deploy/README.md) for the deployment checklist.
Use HTTPS for a hosted copy. For local offline learning, open `index.html` directly.

## Tech Stack

Zero framework, zero build step. Pure HTML, CSS, and vanilla JavaScript.

**Local cryptographic libraries.** Every cryptographic dependency is vendored into `src/vendor/` and served from the same origin as the page. The default package loads no remote scripts. The hosted package adds CSP allowances for Cloudflare Web Analytics, which remains a remote-code trust dependency if Cloudflare injects its beacon; use a tracker-free download offline for local experiments. Serving libraries locally also means the page works with the network switched off, and that you can diff what a server sends you against this repository.

- [ethers.js](https://github.com/ethers-io/ethers.js) 5.8.0 - BIP39 mnemonic, BIP32 HD derivation, EVM addresses
- [tweetnacl](https://github.com/dchest/tweetnacl-js) 1.0.3 - Ed25519 key pairs (Solana, Sui, Aptos)
- [qrcode](https://github.com/soldair/node-qrcode) 1.5.1 - QR code rendering for address display
- [@noble/hashes](https://github.com/paulmillr/noble-hashes) 1.5.0 - `blake2b` (Sui addresses) and `sha3_256` (Aptos addresses), the only two primitives neither ethers nor tweetnacl provides and no browser exposes through Web Crypto

SLIP-0010 Ed25519 derivation (Solana, Sui, Aptos) is implemented directly in `src/slip10-ed25519.js` on top of `ethers.utils.computeHmac("sha512", ...)`. It previously used `ed25519-hd-key`, whose module graph pulled in 10 Node shim packages carrying a Buffer polyfill purely to reach an HMAC ethers already had. Removing it also removed the last dynamic `import()`, which is what stopped those three chains working from `file://`.

### The one build step

Everything ships as plain files except `src/vendor/keysense-hashes.js`, which is generated. There is no build step to run, serve, or deploy this; there is one optional reproducible step to regenerate that single file:

```bash
bash tools/build-crypto.sh --check
```

That rebuilds it from pinned inputs and diffs against the committed copy, so anyone can confirm the artifact matches its sources without trusting whoever built it.

See [SECURITY.md](SECURITY.md) for the upstream URLs and SHA-384 hashes, so you can verify the vendored copies yourself.

### Deploy note

`frame-ancestors` cannot be set from a `<meta>` tag, so the in-page CSP does not cover clickjacking. Add a header at the web server too:

```nginx
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "no-referrer" always;
```

## License

Free to download and use, including commercially, unmodified. Modifying, rebranding, or redistributing a changed version requires the copyright holder's written permission. This is a source-available license, not an OSI open source license. See [LICENSE](LICENSE) for the full terms.

---

**Disclaimer:** For testing and educational purposes only. Read [the full disclaimer](DISCLAIMER.md), including print risks and limits of results. If you want to use a local version, download it from [https://github.com/withkeshav/KeySense](https://github.com/withkeshav/KeySense).

---

Made and maintained by <a href="https://www.withkeshav.com" target="_blank" rel="noopener">Keshav Maheshwari</a>.

### Hosted packaging

Default: `npm run package:site -- /tmp/keysense-offline` produces a tracker-free
public package. The offline pages keep `script-src 'self'` and `connect-src 'none'`;
`labs/transactions.html` has its own narrow allowlist for the public RPC and fee hosts it
uses on user action. For
keysense.withkeshav.com only, use `npm run package:site -- /tmp/keysense-hosted --hosted`.
That mode adds only the Cloudflare Web Analytics CSP allowances to `index.html`, needs no local
settings file, and injects no script tag. Cloudflare can collect visit data only
if its zone injects the beacon. It does not modify the source page or add tracking
to tests or internal tools. Do not distribute the hosted package as the offline
download. See [PRIVACY.md](PRIVACY.md) for the additional trust and data use.
