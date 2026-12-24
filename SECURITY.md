# Security

The app processes wallet inputs locally and does not upload them. Copying, printing, external software or a compromised device can still expose them. See [PRIVACY.md](PRIVACY.md) and [DISCLAIMER.md](DISCLAIMER.md).

## Network activity

The app loads its own files. The main `index.html`, `labs/wallet-lab.html` and `labs/simulators.html` pages make no network requests and do not make background wallet-data requests. External source links open other sites. Hosting may produce its own security reports.

In the default tracker-free package, every library is vendored into `src/vendor/` and served from the same origin as the page, so nothing is fetched from a CDN or any other third party. The shared navigation in `src/site-nav.js` and the offline pages contain no `fetch`, no `XMLHttpRequest`, no `WebSocket`, no `sendBeacon`, and no analytics or telemetry of any kind. Once those pages have loaded you can disconnect the network entirely and everything in them still works, on every tab and every chain.

The offline pages ship a Content-Security-Policy that includes `connect-src 'none'`. This blocks connections through interfaces such as fetch and WebSocket, but does not block every form of navigation. It is not a guarantee against malicious scripts, browser extensions, a compromised host or a compromised device. See [MDN's connect-src reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src). Disconnecting the network prevents network transmission while disconnected; it does not make a compromised device safe.

### Transaction Lab

`labs/transactions.html` is the one network-capable page. Its Content-Security-Policy allows scripted connections only to `mempool.space`, `ethereum-rpc.publicnode.com`, `ethereum-sepolia-rpc.publicnode.com`, `api.mainnet-beta.solana.com` and `api.devnet.solana.com`. The page also contains ordinary links to blockstream.info push pages, which open by navigation rather than a scripted connection. It accepts no private key or seed phrase field. Signing happens only on the separate offline `labs/wallet-lab.html` page: Bitcoin, EVM and Solana signing all run locally there. A user can copy a Bitcoin signing request there and copy the signed raw transaction back. The EVM signer uses vendored ethers 5.8.0 and the Solana serializer uses vendored tweetnacl; no signing helper makes a network request. Requests to fetch UTXOs, fees or broadcast a transaction happen only after a button click and confirmation for broadcast.

UTXO values and fee suggestions from mempool.space are provider data, not independently verified chain facts. A provider can be wrong or malicious about values as well as acceptance. Confirm UTXO values and fees against an independent node or explorer before using real funds, and testnet first.

The signed raw transaction sent to a public RPC or explorer is public chain data. A public RPC can be slow, rate-limited, unavailable or untruthful about acceptance. Treat a timeout as unknown and check an explorer. Testnet first. Contract calldata is not decoded for EVM transactions and Solana instructions are not decoded in this version; review in your wallet as well. Address and Signing Lab derives addresses and signs with local code in `src/btc-tx.js`, `src/evm-signer.js` and `src/solana-tx.js`. Bitcoin helpers are covered by public test-key and signature-verification vectors; EVM and Solana helpers are checked against vectors generated outside the repository with ethers 5.8.0 and `@solana/web3.js` 1.98.4, plus negative malformed-input tests. The full signing suite has not yet had an independent external security audit.

The optional Brain Wallet custom path selects a locally derived address and is not sent by the app.

The shared navigation and the local address decoder, restore practice cards, Path Puzzle, Address and Signing Lab and Simulators also make no network requests; Address and Signing Lab uses a key only locally, and Simulators uses dummy data. Only the theme preference and wallet course lesson IDs are kept in localStorage. No seed, key, answer or score is stored there. Opening a page as a `file://` URL works for the offline pages, including Solana, Sui and Aptos. Transaction Lab can still load from `file://`, but public RPC CORS rules may block its broadcast requests; run it from the hosted origin or an HTTPS server if the browser refuses a request. There is no dynamic `import()` and nothing requires a secure context, so the offline tool set runs from a USB stick on a machine with no network stack. `npm test` checks the vectors; `npm run test:browser` checks the page in headless Chrome from both `file://` and a locally served release.

## Verifying the vendored libraries

The vendored copies were downloaded from the upstream sources below. To check that the files in this repository are unmodified, download the originals and compare hashes:

| File | Upstream | SHA-384 (base64) |
|---|---|---|
| `src/vendor/ethers-5.8.0.umd.min.js` | `https://cdn.jsdelivr.net/npm/ethers@5.8.0/dist/ethers.umd.min.js` | `KpyAXoFibPIUEi79EsnN1EtEWCCrOQ8MtGsa4IrVxeZo514PYarFXujnjyu0DzgC` |
| `src/vendor/qrcode-1.5.1.min.js` | `https://cdnjs.cloudflare.com/ajax/libs/qrcode/1.5.1/qrcode.min.js` | `kgapoJ184YmO0XnbSIH1J6dSp5rSYForqfjCgDat5yiSr8gjCnuTdRRCJXcVZ+pi` |
| `src/vendor/tweetnacl-1.0.3-nacl-fast.min.js` | `https://cdn.jsdelivr.net/npm/tweetnacl@1.0.3/nacl-fast.min.js` | `05+sicyRJQ56XpL4U9HJ8YbtSzFDvAg7apPKOGV6A0JsAJKFM68jp5oLnUjG5mEp` |

```bash
curl -sL <upstream-url> | openssl dgst -sha384 -binary | openssl base64 -A
```

Or run all three at once:

```bash
bash tools/verify-vendor.sh
```

**Do this before every release, not just once.** The script compares both the local files
and fresh upstream downloads with the pinned hashes. A failed download or either mismatch
fails verification. Matching hashes establish file identity, not freedom from vulnerabilities;
review upstream security advisories separately.

### The one generated file

`src/vendor/keysense-hashes.js` is the only file here that is built rather than copied. It contains `blake2b` (Sui addresses) and `sha3_256` (Aptos addresses) from `@noble/hashes`, the two primitives neither ethers nor tweetnacl provides and no browser exposes through Web Crypto. It is not minified, so it can be read directly.

Rather than one hash, it carries three pieces of evidence:

| Evidence | Value |
|---|---|
| npm tarball integrity, `@noble/hashes@1.5.0` | `sha512-1j6kQFb7QRru7eKN3ZDvRcP13rugwdxZqCjbiAVZfIJwgj2A65UmT4TgARXGlXgnRkORLTDTrO19ZErt7+QXgA==` |
| Builder | `esbuild@0.28.1`, flags pinned in `tools/build-crypto.sh` |
| SHA-384 of the committed artifact | `7wBU9/jeUkBL9/L1R7mP5gxK3Ofn3VDPv/PZNJ0dGdCY6bYP1rPEHcZ3JCL4ryNA` |

Verify it reproduces from those inputs, with no trust in whoever built it:

```bash
bash tools/build-crypto.sh --check
```

esbuild output is a pure function of (version, input bytes, flags): no timestamps, no randomness, no machine identifiers. The one thing that would change the bytes is running it from somewhere other than the repository root, because esbuild writes each input path into the output as a comment. The script copies the entry point into an isolated temporary build directory with the same relative layout. It checks the downloaded noble tarball against its pinned hash and leaves the checkout dependencies untouched.

If you would rather not run a build at all, `audit/reference/noble-hashes-1.5.0/` holds the seven upstream ESM files verbatim, with their MIT license. The page never loads them; they are there so the bundle can be read against its sources by eye.

`@noble/hashes` has zero dependencies, which is why this is 7 modules and not a tree.

## Where the randomness comes from

Seeds from the **Generate** button come from `crypto.getRandomValues`, by way of `ethers.utils.randomBytes`. That is not a plain software RNG. It is a thin browser wrapper over the operating system CSPRNG, which is seeded from hardware sources: on-die thermal-noise generators (`RDSEED` on x86), interrupt timing, and device driver events. The same source backs the vanity miner and the simulated dice in the entropy lab.

`Math.random` is not used anywhere that touches key material.

**A one-time runtime canary** checks, on every page load, that `crypto.getRandomValues` is not
silently returning degenerate output (identical draws, all-zero, or a single repeated byte)
before anything trusts it for key material. It cannot prove the source is strong, only catch the
specific way a broken or substituted one tends to fail. If it ever fails, a warning appears at the
top of the page. Random seed generation, vanity mining, simulated rolls and fresh browser
randomness for mixed entropy are blocked. Reproducible typed inputs and explicit-salt
replays do not use browser randomness and remain available for learning. This check cannot
prove a device safe or detect every weak source. See `src/secure-random.js`.

The **physical entropy lab** is there for people who would rather not depend on that. Type real dice rolls or coin flips and they are hashed into the entropy, together with 32 fresh CSPRNG bytes unless you tick reproducible mode. Mixing means the result is never weaker than the better of your dice and the browser: if any one input is unpredictable, the digest is unpredictable, even if an attacker chose all the others. The lab also refuses to mint a phrase claiming more bits than you actually supplied, which takes 50 dice rolls for 12 words and 100 for 24. The point of real dice is not that they are more random than a hardware RNG. They provide a source independent of the browser, but malware can read the rolls once you type them into the machine. The **Simulate** buttons in that panel draw from the browser CSPRNG, so they show the pipeline working rather than replacing it.

## Reporting a Vulnerability

If you find a security issue, please open an issue on GitHub rather than emailing; this is an educational tool and issues are tracked publicly.

## Address format evidence

Chain addresses are pinned in `test/vectors.js` to either a published BIP/SLIP, or to fixtures from the chain maintainers' own repositories (Sui SDK, Aptos TS SDK, CosmJS), each with a file path and commit hash in a comment. Run `npm test` to re-check the shipped code against those values. Rows tagged `crosstool-locked` or `no-official-vector` are regression locks only; see `audit/AUDIT.md` section 5 for what is still open (Tron in particular).

These derivation checks do not add runtime network dependencies. The hosted package has the separate Cloudflare Web Analytics CSP described below.

## For Testing and Educational Purposes Only

KeySense is intended for learning, experimentation, and educational use. Do not use it to generate wallets that hold significant value without independent verification. Always test derived addresses against known-good tools before relying on them.

If you want to use a local version, download it from [https://github.com/withkeshav/KeySense](https://github.com/withkeshav/KeySense).

## Dependency maintenance

Library hashes prove which bytes are present, not that those bytes have no bugs.
Review upstream advisories before each release and during the weekly vendor review:

| Runtime package | Version | Upstream security information |
|---|---|---|
| ethers | 5.8.0 | [Release notes](https://github.com/ethers-io/ethers.js/releases/tag/v5.8.0) |
| tweetnacl | 1.0.3 | [Security](https://github.com/dchest/tweetnacl-js/security) |
| qrcode | 1.5.1 | [Security](https://github.com/soldair/node-qrcode/security) |
| @noble/hashes | 1.5.0, blake2b and sha3 subset | [Security](https://github.com/paulmillr/noble-hashes/security) |

The ethers 5.8 release updates elliptic and ws. Its maintainer states that the cited
elliptic issues do not affect ethers; this app does not use WebSocket providers.
The upgrade is maintenance, not evidence that earlier KeySense seeds were compromised.
The four top-level package/version queries to OSV returned no advisories on 2026-11-06.
That result is time-bound and does not cover every bundled component or prove safety.
`npm audit` on the app's package.json does not inspect these committed browser bundles.

The optional build uses esbuild 0.28.1. Runtime library notices are retained in
`src/vendor/NOTICES.txt`. Never automatically replace a cryptographic library: review
its changes, update the hash, and rerun known-answer and browser checks first.

## Optional hosted CSP for Cloudflare Web Analytics

The `--hosted` package changes only the `index.html` Content-Security-Policy: it
permits scripts from static.cloudflareinsights.com and connections to
cloudflareinsights.com and the same-origin /cdn-cgi/rum endpoint. It does not inject
a tracker tag and uses no local analytics settings file. This mode exists so
Cloudflare Web Analytics can collect page-view measurements if Cloudflare proxies
the domain and injects its beacon. The separate lab pages keep their own strict CSP.
Default packages and test pages retain `script-src 'self'`, `connect-src 'none'`
and no tracker, and block an injected beacon.

If Cloudflare injects the beacon, remote JavaScript runs in the same document as
wallet inputs on the hosted index and can send measurements to Cloudflare. That is an
additional trust dependency, not a sandboxed widget. The separate lab pages keep
their own strict CSP; the hosted packager changes only `index.html`. Use a default
download offline when network isolation matters. See [PRIVACY.md](PRIVACY.md).
