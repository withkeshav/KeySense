# KeySense

[![License: KeySense License 1.0](https://img.shields.io/badge/License-KeySense%201.0-blue.svg)](LICENSE)

> Crypto key math is confusing, but KeySense makes it simple and understandable.

Learn how crypto wallets work through twenty lessons, ten practical cases, live key-path tools and separate transaction labs. Explore multi-chain key derivation, vanity search, brain wallet risks, sweeps, replace-by-fee, atomic swaps and DEX mechanics in your browser. The offline pages load all code locally and do not transmit wallet inputs. The separate Transaction Lab contacts public providers only when you click a button. External source links open other websites.

Created by [Keshav Maheshwari](https://www.withkeshav.com)

## Menu and what is inside

The same menu appears on the main page and on the three separate lab pages. Every page groups the app into **Start here**, **Learn**, **Try**, **Labs** and **Practise**, highlights the current page or tab, and collapses into the same mobile menu on small screens. The menu is defined once in `src/site-nav.js` and rendered on every page, so its groups, item order, active state and hash links stay in sync. The lab sidebar shares the brand, creator line, page boundary badge and theme control. Addresses and Sign and send are menu groupings only; offline and network pages are never merged.

### Start here

- **Guided path** - The default view when there is no hash (`#start`). Three choices cover "I am new", "I want to try a tool" and "I am checking something", plus a short learning order, a passphrase-versus-password note, and trust and verification links.
- **About and verification** - What the toolkit does and does not do, offline use and trust checks, and a closed "For developers" stack note.

### Learn

- **Wallet course** - Twenty lessons from custody and keys to fees, permissions, backups, hardware signing, multisig, smart accounts and cross-chain risks. Worked examples, explained checks and official sources connect concepts to practice. Each check marks the right answer and shows Correct or Not correct. Completion ticks are stored in browser localStorage as lesson IDs only, with a Clear progress button. Each lesson has a Try it button that opens the matching tool.
- **Chain reference** - The derivation table comes first, followed by a local public-address decoder (format, prefix, network and checksum, with no balance or explorer lookup). Toolkit, offline and trust notes live in About.

### Try

- **Seed to address** - Multi-chain HD derivation: Ethereum, Bitcoin (Legacy, SegWit, Native SegWit, Taproot), Solana, Tron, Litecoin, Dogecoin, Cosmos, Sui and Aptos. Presets are grouped as Bitcoin, EVM (one button with a network list), Solana and Others. The selected address appears beside the presets, Step 3 path options are closed by default, Solana shows its 64-byte secret key in Base58, and a side-by-side table compares MetaMask, Ledger Live and Solana path styles. The language selector covers all nine offered BIP39 wordlists: English, Czech, Spanish, French, Italian, Japanese, Korean, Chinese Simplified and Chinese Traditional.
  - **Entropy Lab** (inside Seed to address, Own randomness): Generate seeds from dice rolls or coin flips. Rolls are mixed with browser randomness by default, Reproducible mode uses typed input alone, Simulate 50 rolls reaches the 12-word gate, and a saved-salt field replays a mixed seed from the same rolls and salt.
  - **Paper output** (inside Seed to address): Print example key data. The printer and its stored jobs are part of the exposure risk; printing does not create an air gap.
- **How it works** - The live six-step derivation walkthrough with Back and Next, plus its own tabs for Check yourself, Reference, and Tools and glossary. Those tabs hold the mixed practice, Recovery Detective, live verification badges, derivation reference, glossary, FAQ, wordlist explorer and tree inspector. The page recomputes the official BIP test vectors in the browser.
- **Wallet looks empty?** - A local diagnostic for common empty-wallet causes, a path-style comparison table, and links to recovery practice.
- **Vanity Lab** and **Brain Wallet Lab** open as tabs on the main page. Vanity Lab hides the private key behind a reveal button and shows a difficulty chart; Brain Wallet Lab shows the phrase box, three sample phrases and the action button first, with other options in a closed More options box.

### Labs

- **Addresses** grouping: **Address and Signing Lab** is an offline page with two tabs: Address formats and Offline signer. Load sample is the first button in each tab. The Offline signer has a Bitcoin, EVM and Solana switch: Bitcoin pastes a Transaction Lab request, while EVM and Solana use typed forms. The EVM signer signs legacy and EIP-1559 transactions locally with vendored ethers 5.8.0, rejects EIP-7702 delegation (type 4) and unknown fields, and keeps mainnet locked behind an extra click. The Solana signer builds one legacy system transfer with a minimal local serializer and signs with vendored tweetnacl. All three produce signed output without network access. **Vanity Lab** and **Brain Wallet Lab** complete the grouping.
- **Sign and send** grouping: **Offline signer** links to the offline signer tab of Address and Signing Lab, and **Transaction Lab** is the separate network page. Offline Bitcoin, EVM and Solana signing is available in Address and Signing Lab; network compose for EVM and Solana is deferred. Transaction Lab has a Build, Sign, Review, Send step bar and Bitcoin, EVM and Solana tabs. It composes a Bitcoin signing request from public UTXOs, reviews and broadcasts signed Bitcoin, EVM and Solana transactions, never accepts a private key or seed phrase, and keeps mainnet options off until you tick Show mainnet options.
- **Simulators** (formerly Protocol Lab) - Offline live simulators using dummy data in three tabs: Send and replace fee, Atomic swap, and DEX swap. A short UTXO and fee explainer appears before the sweep simulator. DEX starts with you pay, you get and minimum received, with the rest under Show the maths.

### Practise

- **Recovery** - Four tabs: Missing word, Wrong path, Empty wallet and Path puzzle. They hold typo suggestions, missing-word candidates, comparison against twelve listed wallet paths, the restore-mismatch guide, restore comparison, recovery drills with separate setup and recovery scores held only in memory, and Path Puzzle.
- **Scam drills** - Seed-phrase offer scenarios, an address-poisoning lookalike check, a fake-token note and a drainer-signature note. The address check compares text locally and makes no network request.

The lab pages share the same menu, sidebar shell and theme setting as the main page. Vanity Lab and Brain Wallet Lab open as tabs on the main page; Address and Signing Lab, Transaction Lab and Simulators open their own pages under `labs/`. A link from a lab page to an in-page tab opens that tab directly. Practice seeds are never stored; leaving the main page with a practice seed warns first.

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

**Address and Signing Lab**, **Simulators** and **Path Puzzle** are offline too. The
**Transaction Lab** is the only network page: it fetches UTXOs and fee estimates from
mempool.space and sends a signed transaction only when you click a broadcast button
and confirm. It never receives a private key. Use testnet first.

To try Recovery Detective, open **How it works**, then the **Check yourself** tab. It
uses fixed public examples, never reads the active seed, and saves no progress.

For restore practice, open **Recovery**, then **Empty wallet**. The restore-mismatch
guide, test-restore comparison and recovery drills use the public test phrase or fixed
scenarios, never read the active seed and store no scores. The header **Offline capable**
badge and the Seed to address **Offline use and verification** link open the in-app
offline and trust checks in **About and verification**.

## Tests and CI

```bash
npm test
```

Runs the full vector and lab suite in Node against the same `src/*.js` files the browser loads: official BIP/SLIP and maintainer fixtures, all nine BIP39 wordlists, plus explicitly labelled cross-tool regression examples, the entropy lab, the brain wallet including custom path vectors, the address decoder, restore practice, the RNG fail-closed suite, a vendor pin guard, and the atomic swap, DEX, Bitcoin transaction and mock-chain labs. `test/node-harness.js` runs the main suite, `test/lab-sim.test.cjs` runs the swap and DEX lab logic, `test/tx-labs.test.cjs` runs the Bitcoin transaction and mock-chain checks, `test/signing-labs.test.cjs` runs the offline EVM and Solana signing vectors plus negative validation checks, and `test/nav.test.cjs` checks the shared menu groups, labels and deep-link mapping.

`npm run test:browser` runs the headless Chrome suite, including the unified menu, active states, tab deep links, mobile navigation, lab interactions, CSP checks and offline and network page boundaries. GitHub Actions runs it on Node 22 and 24 for pushes to main/master and pull requests, and re-verifies the vendored supply chain on a weekly schedule. See [RELEASE.md](RELEASE.md) for the release checklist.

## Privacy

The offline pages, including the shared menu, do not upload wallet inputs. Default downloads are tracker-free. `localStorage` holds the theme preference and the wallet course lesson-ID progress list only; Clear progress removes that list. The offline signers keep keys and signed output in page memory until you clear or leave the page. The hosted index may receive Cloudflare Web Analytics if Cloudflare proxies the domain and injects its beacon; it adds no tracker tag of its own. Hosting processes request metadata. The Transaction Lab contacts mempool.space, a public EVM RPC, a public Solana RPC or external explorer links only after you click a button, so those providers see the address or signed transaction you submit. UTXO values and fee suggestions are provider data, not independently verified chain facts. Clipboard tools, printing and compromised devices can expose inputs. See [PRIVACY.md](PRIVACY.md) for the full policy, including offline use.

## Research

The How it works tab is built on published research, and the research is done in the open. The misconception inventory, learning science brief with its primary sources, prior art teardown, curriculum, visual system reference and reader measurement kit all live in [docs/learn-research](docs/learn-research), and the plain language summary is on the wiki at [wiki/Learn-Research.md](wiki/Learn-Research.md).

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
