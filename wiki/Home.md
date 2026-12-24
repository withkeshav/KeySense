# KeySense

Crypto key math is confusing, but KeySense makes it simple and understandable.

KeySense is a multi-chain HD derivation, vanity miner, and brain wallet entropy lab. It supports BIP39/32/44/49/84/86, extended keys, and path discovery, all in the browser. Separate lab pages add address formats, local transaction signing, broadcast review and protocol simulators. See `README.md`.

## Offline labs and one network page

Default downloads have no CDN or third-party requests. Every dependency is vendored into `src/vendor/` and served from the same origin. The main page, Address and Signing Lab, Simulators and Path Puzzle work offline and do not upload wallet inputs. Copying, printing or compromised equipment can expose them. The separate Transaction Lab is the only page that contacts public providers, and only when you click a button. See `README.md` and `SECURITY.md`.

## Menu

The same menu appears on the main page and on the three separate lab pages:
**Start here**, **Learn**, **Try**, **Labs** and **Practise**. It highlights the
current page or tab and uses the same collapsible menu on phones. Lab pages share
the brand, creator line, boundary badge and theme control. Addresses and Sign and
send are menu groupings only; offline and network pages stay separate.

**Start here**

- Guided path: the default `#start` view with three entry choices, a learning order, passphrase vs password note, and trust links
- About and verification: what the toolkit does, offline notes, and a closed For developers box

**Learn**

- Wallet course: twenty lessons and ten practical cases, Correct/Not correct feedback, Try it buttons, and lesson-ID progress ticks stored only in your browser with a Clear progress button
- Chain reference: derivation table first, then the local public-address decoder

**Try**

- Seed to address: grouped Bitcoin, EVM, Solana and Other presets, address beside the preset, closed optional path options, Solana Base58 secret key and a side-by-side MetaMask, Ledger Live and Solana path comparison
- How it works: six live derivation lessons with Back and Next, plus tabs for Check yourself, Reference, and Tools and glossary
- Wallet looks empty?: a local diagnostic and path-style table

**Labs**

- Addresses: Address and Signing Lab (Address formats and Offline signer tabs), Vanity Lab and Brain Wallet Lab
- Sign and send: Offline signer tab on the offline page, and the separate Transaction Lab with Build, Sign, Review, Send steps and Bitcoin, EVM, Solana tabs
- Simulators: Send and replace fee, Atomic swap, and DEX swap tabs, with a UTXO fee explainer and DEX summary numbers

**Practise**

- Recovery: Missing word, Wrong path, Empty wallet and Path puzzle tabs, plus recovery drills scored in memory only
- Scam drills: seed-phrase offers, address-poisoning check, fake token and drainer-signature notes

Vanity Lab and Brain Wallet Lab open as tabs on the main page. Address and Signing
Lab, Transaction Lab and Simulators open their own pages under `labs/` and keep the
same menu. The header **Offline capable** badge and the Seed to address **Offline
use and verification** link open the trust checks in About. The How it works tab
recomputes the official BIP test vectors in the browser. The wallet course stores
only lesson IDs in `localStorage` and offers a Clear progress button; no answers or
scores are saved. Practice seeds are never stored, and leaving with one warns first.

## Quick start

```bash
npm run dev
# or
python3 tools/devserver.py
```

Open `http://127.0.0.1:8731` in your browser while the server is running. Python 3.9 or newer is required. Keep the full folder together for offline `file://` use; an HTML attachment preview may not load its sibling assets. See the README Quick Start.

## Tests

```bash
npm test
```

Runs the full vector and lab simulator suite in Node against the same `src/*.js` files the browser loads. The current check count is printed by `npm test`. See `README.md`.

Other checks:

- `npm run test:browser` runs the headless Chrome suite, including the unified menu, active states, deep links, mobile navigation, lab interactions and CSP checks.
- `bash tools/build-crypto.sh --check` rebuilds the one generated vendor file and diffs it.
- `bash tools/verify-vendor.sh` re-checks vendored files against upstream hashes.

## License

KeySense License 1.0. Free to download and use, including commercially, unmodified. Modifying, rebranding, or redistributing a changed version requires the copyright holder's written permission. This is a source-available license, not an OSI open source license. See `README.md` and `LICENSE`.

## Disclaimer

For testing and educational purposes only. Not a custodian or wallet provider. Always verify with an independent tool before sending real funds. See `README.md` and `DISCLAIMER.md`.

## Privacy

The offline pages, including the shared menu, do not upload wallet inputs. Default downloads are tracker-free. `localStorage` holds only the theme preference and the wallet course lesson-ID progress list. The hosted site permits Cloudflare Web Analytics if Cloudflare injects its beacon, and hosting sees routine connection metadata. The Transaction Lab contacts allowlisted public providers only after a button click. UTXO values and fee suggestions are provider data, not independently verified chain facts. See `PRIVACY.md` and [Security](Security.md).

## Participate

Found an issue or idea. Open an issue at `https://github.com/withkeshav/KeySense/issues`. Never share seeds or private keys. See `CONTRIBUTING.md`.

## Research

The How it works walkthrough is built on published research, and the evidence briefs, curriculum, visual system reference and measurement kit live in `docs/learn-research/`. The reading level is checked by `npm run test:readability`. Nothing is measured on you. The reader session page has no network and stores nothing. See [Learn Research](Learn-Research.md) and `PRIVACY.md`.

## More pages

- [Learn Research](Learn-Research.md)
- [Labs](Labs.md)
- [Brain Wallet](Brain-Wallet.md)
- [Wallet course and How it works](Learn-Paths.md)
- [Verification](Verification.md)
- [Security](Security.md)

The optional `--hosted` package adds Cloudflare Web Analytics CSP allowances only to
`index.html`; it injects no tracker and needs no local settings file. Default downloads
stay tracker-free and keep `connect-src 'none'`. Cloudflare can measure visits only if
its zone injects the beacon. See `PRIVACY.md` and `SECURITY.md` for data use and
the remote-script trust boundary.
