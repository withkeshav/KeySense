# Changelog

## 1.4.0 - 2026-12-24

- Phase 4 offline signing slice: add EVM legacy and EIP-1559 signing with vendored
  ethers 5.8.0, strict request validation before ethers, EIP-7702 type 4 and
  unknown-field rejection, explicit chain ID and mainnet gate, sender and signing
  digest review, and post-sign sender recovery. Add a minimal Solana legacy
  system-transfer serializer and signer using vendored tweetnacl with strict
  Base58 validation, key and fee-payer consistency checks, and lamports bounds.
  Add Bitcoin, EVM and Solana chain switch inside the existing Offline signer tab,
  keep the top tab bar visible, fix the Phase 3 tab placement bug, add official
  external-library vectors and negative Node tests plus browser signing tests,
  update CSP-safe script tags, site manifest, docs and copy. This is the signing
  slice only; decoders, chain lessons, simulators, scam drills and network compose
  remain deferred.

- Phase 3 learning and lab reshape: group Seed to address presets as Bitcoin,
  EVM, Solana and Others, show the selected address beside the preset, close the
  optional path card by default, add the Solana 64-byte secret in Base58, and add
  a side-by-side MetaMask, Ledger Live and Solana path comparison. Rebuild Brain
  Wallet Lab around the phrase box, three sample phrases and action button, with
  the rest under More options. Hide the Vanity Lab private key behind a reveal
  button and add a difficulty chart. Split How it works into Walkthrough, Check
  yourself, Reference and Tools and glossary sections. Split Recovery into Missing
  word, Wrong path, Empty wallet and Path puzzle tabs and add recovery drills with
  in-memory setup and recovery scores. Add wallet course Correct or Not correct
  feedback, Try it buttons, lesson-ID progress ticks in localStorage and a Clear
  progress button, with privacy docs updated. Put the chain table before the
  address checker. Split Address and Signing Lab, Simulators and Transaction Lab
  into tabs, add the UTXO fee explainer, DEX summary numbers and Show the maths,
  add the Transaction Lab step bar, flow diagram and chain tabs, hide mainnet
  options until revealed, and keep CSP boundaries unchanged.

- Phase 2 navigation and shell: add the default Start here view (`#start`), the
  Start here / Learn / Try / Labs / Practise menu, a shared lab sidebar with
  creator line, page boundary badge and sun/moon theme icons, the seed bar on
  only the three seed views with a leave warning when a seed exists, a
  "Wallet looks empty?" diagnostic, an address-poisoning drill, and About and
  developer notes in a closed box.

- Phase 1 UI and copy repairs: fix the Key paths diagram labels and step 1 flow,
  restore the Brain Wallet warning and seed phrase wording, style both passphrase
  fields with show/hide controls, separate the Own randomness and Advanced path tools
  switches, hide an empty QR box, always use a Bitcoin path for the hardened
  comparison, mark course quiz answers and label the word finders as using the
  first 11 or 23 words. Add a browser guard that fails if any rendered view shows
  `[object Object]`.

## 1.3.0 - 2026-12-24

- Reorganize the repository root: move the separate lab pages into `labs/`
  (`labs/wallet-lab.html`, `labs/transactions.html`, `labs/simulators.html`) and
  the social-card images into `assets/`. Keep `index.html` at the root. Update the
  shared menu to use relative links from root and lab pages, and update asset
  stamping, packaging, dev preview, release checks, browser tests and docs for the
  nested layout. Each lab keeps its own CSP and network boundary. This release also
  packages the 1.2.0 lab suite and 1.2.1 audit fixes.

- Refresh README repository layout and the privacy, security and disclaimer wording
  for the provider-data boundary. Update deploy caching guidance, wiki pages and
  repository metadata for the cleaner public layout.

## 1.2.1 - 2026-12-24

- Strengthen the offline Wallet Lab review: show every input (txid:vout, address,
  value, type, sequence/RBF), version, locktime, RBF summary and output type, warn
  that request input values cannot be verified offline, and reject duplicate
  outpoints plus unsafe values or fields in `btcBuildTxFromRequest`.

- Make Transaction Lab clear all broadcast confirmation checkboxes on every review
  attempt, warn that mempool.space UTXO values and fee suggestions are provider
  claims, and remove the unused `blockstream.info` host from its `connect-src`
  allowlist. Keep its manual push-page links.

- Fix `base58Encode` for all-zero input so an n-byte zero input encodes to n `1`
  characters, including Solana all-zero signature display. Treat testnet WIF key
  material as compatible with signet signing requests in Wallet Lab.

- Harden release packaging local reference validation across single, double and
  unquoted attributes; update the nginx example to revalidate every HTML page; and
  add tests for the Base58 zero case, signet WIF signing, review fields,
  confirmation reset ordering, Solana zero signature display, uncaught browser
  errors and single-quoted unlisted release references.

- Update `audit/AUDIT.md`, README, RELEASE, SECURITY, PRIVACY, wiki and deploy
  documentation for the 1.2.0 lab pages and 1.2.1 fixes. Bump version to 1.2.1.

## 1.2.0 - 2026-12-24

- Add the offline **Wallet Lab** (`wallet-lab.html`): address format lab from WIF or
  hex key to Legacy, Nested SegWit, Native SegWit and Taproot on mainnet or testnet,
  plus a local Bitcoin signer that reviews a signing request and produces a signed raw
  transaction without network access. Add `src/btc-tx.js` with Bitcoin address, WIF,
  serialization, parsing and local signing helpers covered by public test-key and
  signature-recovery tests.

- Add the separate **Transaction Lab** (`transactions.html`): compose a Bitcoin
  signing request from public UTXO data, review and broadcast a signed Bitcoin raw
  transaction, review and broadcast a signed EVM raw transaction with chain ID match,
  and validate and broadcast a signed Solana transaction. It never accepts private
  keys or seed phrases, uses a strict allowlisted CSP, and requires explicit
  confirmation before broadcast.

- Add the offline **Protocol Lab** (`simulators.html`): live mock-chain sweep, send
  and replace-by-fee simulator with dummy UTXOs; live atomic swap simulator with
  hashlock and timelock rules; live DEX AMM simulator with approvals, slippage,
  deadlines, MEV/sandwich and fake-token scenarios. All use simulated data, no
  network and no real funds.

- Add the offline **Path Puzzle** card in Advanced practice with bounded range
  validation, vendored SHA-256 commitment, salt, corrected path format labelling and
  no reliance on `crypto.subtle`.

- Replace the separate page menus with one shared site shell and menu defined in
  `src/site-nav.js`. The main page and the Wallet Lab, Transaction Lab and Protocol
  Lab pages now show the same **Tools**, **Learning** and **Labs** groups, current
  item highlight, theme setting, mobile menu and skip link. Move **Vanity Lab** and
  **Brain Wallet Lab** into Labs with consistent Title Case names. Add hash deep
  links for in-page views (`index.html#vanity`, `index.html#brain` and others) so a
  lab page can open the matching tab on the main page. Add `test/nav.test.cjs` and
  browser checks for the shared menu, active states, deep links and mobile behavior.

- Update README, PRIVACY, SECURITY, DISCLAIMER, CONTRIBUTING, RELEASE and wiki
  sources, including a reorganized README and a new Labs wiki page, for the new
  offline and network-capable lab pages and shared navigation. Bump version to
  1.2.0.

## 1.1.0 - 2026-12-22

- Update social-card metadata to the hosted domain, refresh policy review dates, and
  record restore practice and local address decoding in the privacy and security
  summaries. Bump version to 1.1.0.

- Humanise language pass: vary lesson feedback and transfer prompts, move the
  privacy and recovery lessons before Advanced topics so stages do not go
  backwards, trim Step 1 and app hints, and clean stock words, filler and em-dash
  separators from docs. Standardize seed phrase, mnemonic and BIP39 seed terms.
  Readability stays within the recorded baseline.

- Support all nine offered BIP39 wordlists across Generate, validation, derivation,
  path recovery, dev batch, tree inspector and Learn widgets. Detect a pasted phrase's
  wordlist when the selector is left on another language, normalize NFC/NFKD word
  lookups, and add non-English node and browser checks.

- Fix path recovery scope and matching: 12 deduplicated wallet paths including
  Cosmos, aliases grouped into one result row, EVM and bech32 compared
  case-insensitively, Base58 chains compared exactly.

- Improve the tree inspector: purpose and coin metadata on nodes, Taproot purpose 86,
  chain-appropriate address labels and addresses, full xprv/xpub values with copy
  buttons and feedback, and a note that Ed25519 chain addresses use SLIP-0010.

- Entropy lab: Simulate 50 now produces 50 dice rolls so a 12-word phrase reaches
  its 128-bit gate. Add a saved-salt field for replaying a mixed-mode seed from the
  same rolls and 64-hex salt, with validation feedback.

- Add public-example restore practice in Advanced practice: a guided
  "Why does my restored wallet look empty?" comparison and a fingerprint plus
  first-address restore test. Add a local public-address decoder and in-app offline
  and trust checks with links to the existing verification badges. Add a first-run
  link to the Wallet course. All use public fixtures, make no network requests and
  save no progress.

- Fix Learn step 4 words-only scope: it now shows the key derived from the words
  with no passphrase, uses the loaded word count instead of hardcoded 12, drops
  "unfunded", and reuses the no-passphrase context explicitly so a passphrase
  open costs two seed expansions, not three (three only when the branch input is
  typed). Neutralize the related "same words" copy.

- Replace the six empty "Predict first" disclosures with visible card-styled
  prompt paragraphs, keeping exact wording and 12px spacing.

- Rename the sticky "Seed" bar to "Mnemonic" and update its empty placeholder
  so the glossary's BIP39 seed means the PBKDF2 output only.

- Correct entropy lab copy: rolls are mixed with browser randomness by default,
  Reproducible mode uses typed input alone, and the lab works offline without
  HTTPS. Remove the stale replace-RNG and machine-independence claims.

- Invalidate Home results on any seed, passphrase, path or dev setting edit;
  disable Copy and Print until a fresh result exists; reset result labels and
  clear dev batch, Tree and Advanced practice seed-derived outputs on edits.
  Add a derive generation token so an edit during an async derive or QR render
  cannot restore stale keys or controls. Copy shows a toast when the clipboard
  API is absent or fails. Add shared disabled button styling.

- Remove the false Brain Wallet "crypto.subtle needs HTTPS" guard. Brain wallet
  already uses ethers.utils.sha256 and works from file://. Add a browser smoke
  mode with crypto.subtle undefined and pin the default Solana brain-wallet
  fixture (0xbc5f... ETH and 7Tmm... Solana).

- Remove hosted InsightFlare analytics and the stats.withkeshav.com script/site ID.
  Delete the local analytics settings dependency. The hosted package now only adds
  Cloudflare Web Analytics CSP allowances (static.cloudflareinsights.com script,
  cloudflareinsights.com and same-origin /cdn-cgi/rum connections); it injects no
  tracker and needs no local config. Default downloads keep script-src 'self' and
  connect-src 'none'. Update privacy, security, release, wiki and audit docs to match.

- Fix non-canonical mnemonic handling: uppercase and extra-space mnemonics are
  canonicalized once and shared by secp256k1 and Ed25519 paths, so Solana, Sui and
  Aptos addresses match the canonical words instead of hashing raw typed spacing.
  Add a one-slot in-memory seed/root context reused by Home derive, Learn widgets,
  the chain grid, path recovery, the tree inspector and the brain wallet. Clear and
  every mnemonic or passphrase change invalidate it. Pin parity and passphrase vectors.

- Make Generate and page load fast: stop computing the hidden Learn tab on load and
  Generate, initialize Learn on first open, debounce input refreshes, skip work while
  Learn is hidden, add a render generation token so stale async grid writes are
  discarded, and move learnVerifyVectors behind Learn open. A Generate click now runs
  no PBKDF2; opening Learn runs one seed expansion instead of 19.

- Move local scripts to the document head with defer in index.html and test/self-test.html
  so downloads start with the HTML while order and DOMContentLoaded timing stay intact.
  Update drift guards to check order, defer and APP_FILES; restamp every asset.

- Security and deployment docs: add autocomplete/spellcheck off attributes to secret
  fields, add Permissions-Policy to every nginx sample location, note that HSTS belongs
  at the TLS terminator or Cloudflare, and cache content-hashed /src assets immutable
  while index.html stays no-cache. Add release-safety, derivation-parity, secret-field
  and docs-truth checks.

## 1.0.3 - 2026-11-06

- Add explicit hosted-only InsightFlare packaging; keep default downloads and test
  pages tracker-free. Document analytics storage and the additional remote-script
  trust dependency. Update hosted CSP and offline wording accordingly.

## 1.0.2 - 2026-11-06

- Group navigation into Tools and Learning. Keep Home first and selected by default;
  preserve all tools, lessons and calculations.
- Use a compact current-section menu on phones, with expandable grouped navigation;
  retain the visible sidebar on larger screens.

## 1.0.1 - 2026-11-06

- Open the existing key tools first, under Home; remove the separate Workbench label.
- Fix print grids for every supported word count. Bind printed data to a completed,
  unchanged derivation, include the resolved path and a passphrase-required note,
  and stop printing when the address QR code fails. Keep previews intact until
  the print dialog closes, then clear the print template.
- Correct stale offline-use guidance and add print regression checks.
- Correct privacy claims about network restrictions, log retention, copied data,
  PDFs and printer storage. Add an educational disclaimer without changing license terms.
- Refresh the published wiki using the configured Git identity.

## 1.0.0 - 2026-11-06

### Wallet education and interface

- Add ten fictional practice cases with hidden reasoning reviews, explicit
  assessment criteria and changed-case follow-ups. No funds, signing or real
  recovery are involved; reading an answer does not award mastery.

- Redesign the application layout around a wallet course, live Key paths,
  Workbench, chain reference and advanced tools, using an OpenDesign Cloud reference.
- Add twenty sourced wallet lessons with worked examples, limits, explained checks
  and independent reasoning tasks. Extend readability measurement to every lesson.
- Keep the existing experimental tools under Advanced practice and explain their
  limited searches. Preserve their calculations and all chain presets.
- Add keyboard navigation and explicit selection states to the app navigation.
  Visiting a key-path step no longer marks earlier steps as completed.
- Correct older claims that seed words alone are always a complete backup. Replace
  an unsourced incident account with an explicitly hypothetical random-source example.
- Publish the curriculum coverage map and broader reader-assessment rubric.
  No claim of measured learning effectiveness or expert certification is made.

### Local preview and public documentation

- Document the styled local preview at `http://127.0.0.1:8731`, its Python requirement,
  and how to stop it. Explain why a detached HTML file or attachment preview can lose
  styles and scripts even though the complete offline site works in a browser.
- Update Recovery Detective instructions and the six-step Learn Paths guide.
- Remove hosting-token permission details and references to unpublished internal notes
  from the current public documents. Keep research sources and test evidence public.

### Learning practice

- Improve Recovery Detective's answer readability, touch targets and keyboard focus
  indicators. Use the existing primary-button style for its two main actions.
- Added Recovery Detective to Learn Paths: match a public example address by choosing
  a wallet path, then explain the result. Hints, feedback and restart work offline.
- The exercise uses fixed public fixtures, never reads the active seed and stores no
  progress. Browser tests verify example addresses and exercise outcomes.

### Security and release verification

- Block random seed generation, vanity mining, simulated rolls and fresh mixed-entropy
  generation after a failed random-source check. Check both probe buffers and catch source
  errors. Keep deterministic educational replays unchanged.
- Update ethers from 5.7.2 to 5.8.0 with the upstream release hash and unchanged address fixtures.
- Verify both local and downloaded vendor bytes; reject failed downloads and tampering.
- Build the hash bundle in an isolated temporary directory and verify the downloaded source tarball.
- Package only approved public files, retain library notices, and restrict local preview access.
- Add release-boundary and Chrome tests, including broken random sources and hosted output.
  Pin CI actions, limit CI permissions, and check readability and contrast on every change.
- Remove workstation paths from current public documents and clarify security limits.
- Correct passphrase and dice safety explanations; score unsafe beliefs in the reader study.
  Human reader validation remains pending.

### Added, research in the open

- **Published research under [docs/learn-research](docs/learn-research).** The plan, a misconception inventory grounded in a 643 person peer reviewed survey (CHI 2025), a learning science brief with 18 primary sources and quoted evidence, a prior art teardown of 8 existing explainers, and the reader measurement kit. Every claim carries its source.
- **New readability gate, `tools/learn-readability.js`, wired as `npm run test:readability`.** It measures running prose per teaching segment, keeps tables and diagrams in a separate reported bucket so nothing is silently dropped, and ratchets against `tools/learn-readability-baseline.json`. It reports three distinct outcomes: fine, a regression, or that it could not measure at all. A gate that cannot measure never reports a pass.
- **New reader session page, `test/learn-comprehension.html`.** Runs from a local file, no network, stores nothing, and cannot report anything back.
- **New wiki page [wiki/Learn-Research.md](wiki/Learn-Research.md)** explaining the research in plain language, plus `wiki/_Sidebar.md` and `tools/publish-wiki.sh`, a CLI publisher that fails loudly instead of pretending to publish when the wiki does not exist yet. The wiki is now live at https://github.com/withkeshav/KeySense/wiki with 6 pages.

### Added, the visual system is built

- **New `src/learn-visuals.js`.** Six diagram primitives (box, arrow, branch, group, legend, trace), one chart primitive with a logarithmic option, and exactly three motion primitives (fadeValue, drawTrace, pulseOnce) on a fixed grammar of 120, 240 and 600 milliseconds with ease-out. No dependencies, and it works from `file://` with the network off.
- **Five colour roles with a second channel each**: secret, public, hashed, address and warn, distinguished by corner shape and dash pattern as well as colour, so a drawing survives greyscale, colour blindness and a black and white print. Tokens live in `src/styles.css` for both themes.
- **New `tools/viz-contrast.js`, run as `npm run test:viz`.** It reads the tokens out of the stylesheet and measures every role against the surface it sits on, then exits 0, 1 or 2 the way the other gates do. Measured: worst pairing is 5.02 to 1, against a 4.5 to 1 text target and 3 to 1 for shapes.
- **New sample sheet, `test/learn-visuals-sample.html`,** rendering every primitive once for review and screenshots. Not linked from the app. Motion runs only on a button press, never on first paint.
- **Loaded by `index.html` and `test/self-test.html` together.** The suite's drift guard fails when the two pages load different script sets, so a half-added module cannot ship.

### Fixed, a drawing ran off the edge of its own canvas, and the phone layout

- **The words-to-bits drawing needed 792 pixels in a 760 pixel canvas**, so its fourth box rendered 32 pixels past the right edge and was clipped. Measured in the browser: box 4 at x=624 width=168 ends at 792, and the canvas is 760. Every other drawing fits (nearest is 10 pixels of margin), so this was the only one, and only a reader looking at the right hand end could see it.
- **The cause was a hardcoded width sitting beside hardcoded boxes.** New `V.flow()` primitive derives the canvas from the row it is given, so the two cannot disagree, and step 1 now takes its size back from the row.
- **New geometry gate in the suite, 9 checks.** It calls the real drawing builders in node with a stubbed DOM and measures the boxes they produce against the viewBox they were handed. A drawing that produces no canvas is a failure, never a skip. Proven by putting the bug back: `NOT OK wordsToBits ... content ends at 792 by 70 (OVERFLOWS by 32, so it is clipped)`.
- **The randomness chart read as broken** because its rows were hardcoded 2^30, 2^103, 2^13 with the reader's own row spliced in third, so the bars went long, long, longest, then abruptly short. Rows are now sorted weakest first, which makes it a staircase and puts the reader's own bar last and longest.
- **The page scrolled 116 pixels sideways on a phone.** Measured at a 390 pixel viewport: the comparison rows used inline grid columns whose value column is a nowrap sentence (`256 bits · beyond any meaningful number`), 311 pixels wide on its own. The grid moved to `.entropy-compare-grid` in the stylesheet, which stacks to one column below 560 pixels.
- **The drawings were unreadable on a phone.** Measured: scaled to a 390 pixel screen, the words-to-bits labels rendered at 5.1 pixels and the chart's at 5.8. Below 720 pixels the host now scrolls sideways at the drawing's own width (`--viz-natural`) and a one line hint appears; above it the hint is hidden and the whole drawing is visible as before.
- **The gate also checks that `--viz-natural` equals the canvas width**, so a drawing redrawn wider cannot leave a phone scrolling to the wrong size.

### Fixed, a deploy could serve old code beside a new page

- **The origin sent no cache headers at all**, so the CDN applied its default, which caches `.js` and `.css` but never `.html`. Measured: `/src/learn-visuals.js` came back `cf-cache-status: HIT, age 418` serving the previous version's bytes while `/index.html` was always fresh, so the page ran old code against new markup and a deploy looked live when it was not.
- **Two fixes, belt and braces.** `tools/stamp-assets.js` gives every local script and stylesheet a `?v=<content hash>` stamp, so a changed asset has a new URL and no cached copy of the old one is reachable; the suite runs the same checker and fails with the exact reference when a stamp is forgotten. And nginx now sends a policy instead of nothing: `no-cache` (revalidate) for `index.html` and the app's own js and css, `immutable` for the vendored libraries whose filenames carry their version, five minutes for docs. Proven by editing an asset without re-stamping: the suite reports `STALE ... ./src/styles.css ?v=7400a4ec to ?v=98eec4bb` and goes green again once restamped.
- **Asset URLs change when file content changes.** Verify that the hosting cache respects query strings and the configured cache headers.
- **An example nginx config is versioned with the code** at `docs/deploy/nginx-keysense.conf`, with the deploy and rollback procedure in `docs/deploy/README.md`.

### Changed, the walkthrough rewritten for ESL readers and drawn

- **Every segment now opens with a predict question** and ends with retrieval, per the evidence in `docs/learn-research/LEARNING-SCIENCE.md`. The predict items carry no answer: the answer belongs at the bottom of the segment, and an earlier draft that put it in the summary was both a spoiler and word bloat.
- **Seven drawings, built from the reader's own values** through `src/learn-visuals.js`: words to bits with the checksum marked, the randomness chart with the reader's own phrase on the scale, the 512 bit seed splitting in two, the path as a ladder with the current path lit, one parent branching hardened against normal, the two key to address pipelines, and the four Bitcoin formats. Each carries a caption that says whether the values are the reader's own or illustrative.
- **A mixed practice section** with twelve items across all six segments and two teach-back boxes with model answers. Static markup, no new script, so it works offline and prints.
- **Measured, from `npm run test:readability`:** every segment is below the grade 8 target, and no sentence anywhere is longer than 29 words. Segment 2 went from 6.88 to 4.38 with its longest sentence down from 43 words to 22. Segment 6 reads 5.50 against 7.60.
- **The 43 word sentence was an artefact of measurement, not writing.** It was the ASCII pipeline diagram being read as one sentence. Replacing the art with a drawn diagram removed it, and the art itself is kept verbatim behind a "Go deeper" disclosure.
- **The gate now fails hard on two ESL conditions**: any prose sentence over 30 words, and more than 20 percent of sentences over the 25 word guideline. Both were added once the content already held them, so the suite is never left red waiting for work that is already planned.
- **Fixed a measurement bug that hid where the words lived:** the gate attributed everything after the last segment marker to that segment, so the reference appendix, the self-verification card and the new practice section were all counted inside segment 6, which is why it read as 963 words. The panel's shared remainder is now measured as its own block. Segment 6 is 242 words and the appendix reads 7.94.
- **The baseline was re-recorded, with the reason on the record.** `--write-baseline` now refuses to run without `--reason`, appends what moved to a log kept inside the baseline file, and prints that log on every run. The FK target and the sentence ceiling stay hard, so a re-record can accept more words but cannot accept harder prose.

### Fixed, the diagrams painted nothing

- **`var()` is not valid in an SVG presentation attribute.** Every fill and stroke in the first build of the visual system was set as an attribute, so the browser dropped each one and the diagrams rendered as unstyled black shapes. Text measured `rgb(0, 0, 0)` on a dark page. Caught by looking at rendered pixels, not by the suite: all 206 structural assertions passed while nothing on screen was painted. Colours now go through CSS (`element.style.fill`), verified in a browser as `secret stroke rgb(251, 191, 36)`, `warn fill url(#vizHatch-warn)`, `arrow stroke rgb(96, 165, 250)`, and the suite gained a walker test that fails if a var() ever appears in an attribute again.
- **The sample sheet linked no stylesheet**, so the token file it depends on was never loaded. The five colour roles now live in `src/viz-tokens.css`, which `index.html`, `test/self-test.html` and the sample sheet all link, and the drift guard compares stylesheets as well as scripts. Proven by breaking it: removing the link from the self-test page fails the suite with `stylesheets missing from self-test: src/viz-tokens.css`.

### Added, research decisions and the visual system plan

- **The benchmark is fixed and written down: grade 8, for readers working in English as a second language.** The deep material stays verbatim and only moves behind disclosures. The printable worksheet is deferred and tracked in the roadmap rather than dropped. All recorded in `docs/learn-research/PLAN.md`.
- **New plan, `docs/learn-research/VISUAL-SYSTEM.md`,** for the graphics layer: five semantic colour roles each with a non-colour equivalent, six diagram primitives, one chart primitive, and exactly three motion primitives with a fixed duration and easing grammar. Motion is limited to showing a value change, never runs on first paint, and switches off entirely for reduced motion. Decoration is excluded, because decorative graphics were measured to raise liking and not recall.

### Changed, Learn walkthrough is now six segments

- **Split the address segment in two.** Segment 5 was 955 prose words plus 596 non-prose, close to half the walkthrough in one click. It is now segment 5, "From Private Key to Address" (116 prose words), and segment 6, "One Key, Many Addresses" (963 words, the format and cross-chain material). Segmentation is the largest design effect in the learning research at 1.36.
- **Each half opens with a predict item** about the thing it teaches, and segment 5 closes by asking where the two routes part company.
- **Cut a repeat in the reference appendix** where the address_index explanation restated what segment 3 already teaches.

### Changed, Learn step 1, the seed phrase

- **Rewrote the segment around the three misconceptions the research measured**: the password model, the belief that a lost phrase can be reset, and the belief that coins live in the app or the device. They are now asked before any explanation, as predict-before-reveal items, with the source cited.
- **Reading grade fell from 8.53 to 5.85** and the longest sentence from 53 words to 31. Target is 8.0 or below.
- **Entropy is now defined at first use** in a small definition box, instead of being used 22 times on the assumption the reader already knows it.
- **Deeper material moved behind disclosures**: where the randomness comes from and why dice matter, and why inventing your own word list is worse rather than merely riskier.
- **Two questions added to the retrieval quiz**, one on where the wallet really is, and one on whether a phrase can be reset.
- **Prose volume in the segment rose 5.4 percent**, from 1024 to 1079 words, because the misconception material is new. The gate flagged the first attempt as a 12 percent rise, so the section was tightened twice rather than accepted as it stood.

### Changed, Learn tab

- **Removed a duplicated hardened vs normal comparison table** from the Learn reference appendix. The same table is taught in step 4; the appendix repeated it verbatim. This is the coherence principle applied, and the first change of the rebuild.

### Added, privacy and participation

- **New `PRIVACY.md`.** The app collects nothing, no analytics, no cookies, theme only in `localStorage`. Hosting still sees routine server traces. Offline and `file://` use documented.
- **New `CONTRIBUTING.md`.** Issues welcome at `https://github.com/withkeshav/KeySense/issues`. Never share seeds or keys. Source-available rules kept: propose via issues first.
- **Footer links in `index.html`.** Privacy, Security, Report an issue, plus testing only disclaimer.

### Added, brain custom path

- **Optional custom path override in the Brain Wallet tab.** Type a path into `brainCustomPath` to derive one extra address for comparison. The 5 fixed paths are always derived unchanged. `brainSyncPathBtn` fills the input from the account and index fields. `deriveBrainCustomAddress` in `src/brain-wallet-service.js` resolves the path, infers purpose and coin type, and auto-hardens Ed25519 paths for SLIP-0010 with a note when the resolved path differs. Empty input means no override. Locked by 2 frozen vectors.

### Added, learning batch 1

- **Interactive path builder in Learn step 3.** Sliders `learnPathAccount` and `learnPathIndex` preview a Bitcoin path across account 0 to 9 and index 0 to 9. Read only preview that never changes the Derive tab.
- **Guided empty-wallet buttons in Learn step 3.** `learnTryLegacyBtn` and `learnTryNativeBtn` load the Legacy and Native SegWit paths into the Derive tab using the same presets as the guide rows.
- **5 new quizzes across steps 1 to 5**, one per step, with answer-first reveal.

### Security, hardening round

- **An RNG fail-closed test suite in CI's `npm test` (now 189 vectors, was 139).** The Coldcard lesson restated as executable checks: `secure-random.js` and the entropy lab are loaded in fresh vm contexts with `crypto` present, absent, missing `getRandomValues`, or stubbed to return all-zero, identical, or single-repeated-byte output. Every degradation must fail loudly (throw or trip the canary with the right reason) rather than hand back key material; mixed mode must refuse without `crypto` while deterministic mode (the documented escape hatch) must keep working. A Math.random tripwire counts calls across the entire suite and fails on any (measured: 0). A vendor pin guard reads `tools/build-crypto.sh`'s pinned `@noble/hashes` and `esbuild` versions and checks the committed `src/vendor/keysense-hashes.js` banner still names exactly those versions, so a hand-edit or wrong-version rebuild cannot pass silently.
- **GitHub Actions CI** (`.github/workflows/ci.yml`). Pushes and PRs run `npm test` on Node 20 and 22. A weekly cron job re-runs `tools/verify-vendor.sh` (pinned upstream SHA-384 re-check of the copied vendors) and `tools/build-crypto.sh --check` (byte-for-byte reproduction of the built hashes file) plus the suite: visibility is not verification, only running the check on a schedule is.
- **`RELEASE.md`**, a release checklist covering the full suite, both vendor scripts, a browser smoke test, the self-test drift guard, tagging, and the post-release cron confirmation.

### Added, learning round 3 (teaching material)

- **An interactive bit-flip explorer in Learn step 1.** The seed's entropy as a clickable grid of 12 words x 11 bits, with the checksum bits visually distinct. Click an entropy bit and a completely different, still-valid phrase is re-derived live through the same public `ethers.utils.entropyToMnemonic` call the rest of the tool uses (watch which words move); click a checksum bit and the phrase becomes real words that fail validation. Reset and Break-the-checksum buttons included. Operates on a scratch copy; the loaded seed is never touched.
- **Per-step retrieval quizzes (steps 1-5), threat-model scenario cards ("What is the real offer?"), and an FAQ**, all as click-to-reveal blocks. Retrieval practice (answer before revealing) is the best-evidenced study technique there is; the scenarios drill the one trick every seed-phrase scam uses.
- **A "When defences actually help" section in step 1**, drawing the honest boundaries from the Coldcard incident: own entropy protects at creation only, a passphrase selects a different wallet rather than repairing a weak seed, updates cannot fix an already-created seed, two-tool verification catches bugs before they cost you, and failing closed beats failing quietly.
- **A live self-verification card.** The page recomputes the official BIP39 PBKDF2 seed, BIP32 master key and chain code, BIP44 EVM address, and BIP84 native segwit address of the standard `abandon...about` vector in your browser and shows PASS/FAIL per row. Any FAIL means the page copy is broken or tampered with.
- **A wordlist explorer**: searchable 2048-word list that also verifies, live on every query, that no two words share their first four letters.
- **A plain-language glossary** of the twelve terms this page leans on hardest.

### Added, UI

- **Seed bar Hide/Show and Clear buttons.** Hide masks the phrase (`-webkit-text-security`, blur fallback) so it cannot be read over your shoulder; Clear empties the seed and resets every panel that showed derived data: the Derive results, the HD tree (which displays xprvs), and the Experiments outputs. Previously the seed was always displayed in plain text.
- **An inline "Never type a real seed here" disclaimer** next to the mnemonic input.
- **The 12th/24th word-finder buttons are now built as DOM nodes**, matching the typo fixer's pattern, so no path in that panel concatenates strings into `innerHTML`.

### Governance

- Protected-area changes require evidence and explicit approval, the discipline this project already followed for its Sui and Taproot fixes. See `CONTRIBUTING.md`.

### Added, learning round 2

- **The entropy lab shows exactly what got hashed together**, not just the salt. Mixed mode now lists every tagged part (dice, coins, browser CSPRNG salt) that fed the SHA-256 pool, so "mixed mode" is something you can read rather than take on faith.
- **An attacker-speed slider on the entropy comparison panel**, 1 billion to 1 quadrillion guesses/sec. Move it and watch every row recompute live: 128 bits stays absurd at any realistic speed, while the weak rows only need a patient attacker, not a fast one.
- **A live passphrase-branching demo in step 1.** Same 12 words, type any passphrase, and two completely unrelated addresses compute side by side. Directly answers the most common real "why is my wallet empty" cause, a forgotten 25th word.
- **A "one seed, nine chains" grid in step 5.** The same account 0 / index 0, derived into every chain this tool supports, side by side, reusing the exact same `formatAddress` pipeline the Derive tab uses.
- **An access-scope exercise in step 4: what can someone actually do with...** four toggles, 12 words alone / 12 words + passphrase / xpub only / xpub + one leaked child private key, each computed live from your own seed. The last one recovers a real parent private key on screen from public data plus one child key, using the standard BIP32 CKD-priv inversion, `parent_priv = (child_priv - HMAC_SHA512(chaincode, serP(parent_pub) || index)[0:32]) mod n`, then confirms live that the recovered key matches the actual parent. This is the concrete version of "why hardened derivation matters" that step 4 already taught in prose.
- **A "why a restored wallet can look empty" demo in step 3.** Same seed, same Bitcoin account, Legacy vs Native SegWit default paths, two different addresses computed side by side.
- 12 new pure functions covering all of the above, tested: `npm test` is now 139 vectors (was 127). The BIP32 recovery formula is locked against a computed value, not just its own internal self-check, so a future change to it cannot silently start "recovering" the wrong key while still reporting success.

### Fixed

- **The paper wallet print produced a broken, mostly-blank layout.** The print CSS hid the rest of the page with `visibility: hidden`, which removes paint but not layout, so the app's full header/tabs/cards still reserved their normal height on the printed page and pushed the actual paper wallet content off it. Rebuilt to hide every other direct child of `<body>` with `display: none` instead, added an explicit `@page { size: A4 }`, and it is now a clean single page. Also added a KeySense-branded header, a real hyperlinked "Created by Keshav Maheshwari" credit (clickable in a PDF export, confirmed via a real headless print-to-PDF render, not just visually), and fixed the seed word grid to build DOM nodes instead of an HTML string, matching this project's standard defense even though BIP39 words are never attacker-controlled in practice.

### Added, learning

- **The 5-step Learn Paths walkthrough now computes live values from your own seed**, not just prose. Step 1 shows the real entropy hex and every word's 11-bit index, with the checksum bits picked out visually on the last word. Step 2 shows the actual 512-bit PBKDF2 seed and its HMAC-SHA512 split into master private key and chain code. Step 3 resolves your current path segment by segment. Step 4 derives the same index both hardened and normal, side by side, so "one apostrophe, two unrelated keys" is something you see rather than read. Step 5 decomposes the private-key-to-address pipeline for Ethereum and Bitcoin Native SegWit down to the intermediate hash values. Falls back to the standard `abandon...about` test vector whenever no valid seed is loaded, which doubles as a self-check since that vector is independently published.
- **Step 1 has an interactive checksum demo.** Edit the last word of your seed and watch the checksum pass or fail live, with the actual count of which of the 2048 candidate words would have worked (128 of them for a 12-word phrase, exactly 1 in 16, which is the checksum's real job stated as a number instead of a sentence).
- **A real-world case study.** Step 1 now cites the July 2026 Coldcard hardware wallet incident, where a firmware build flag was checked for whether it existed rather than what it was set to, silently routing seed generation to a poorly-seeded software RNG and collapsing 128 bits of entropy down to as little as 40, with completely normal-looking output, for five years. Framed honestly: this tool's own randomness is checked for the equivalent failure (see Security below), not claimed immune from every possible version of it.
- **A new "What this toolkit does not do" card** on the Blockchain Guide tab. It computes; it does not sign, broadcast, or hold funds. Stated plainly so the tool is not mistaken for more than it is, precisely because it is convincing at the part it does do.

### Security

- **A runtime entropy canary.** On every page load, a one-time check confirms `crypto.getRandomValues` returns two different, non-degenerate results before anything trusts it for key material. This cannot prove the source is strong, only catch the way a broken or silently substituted one tends to fail: still callable, still "random-looking" as an API, but constant or repeating output. Directly motivated by the Coldcard incident above, where nobody checked the RNG's actual output for five years. If it ever fails, a warning appears at the top of the page and nothing should be generated until it is understood. See `src/secure-random.js`.
- **`AUDIT.md`'s threat model now separately names a malicious extension patching `window.crypto` before the page's own scripts run**, distinct from the DOM-access framing already there. This variant needs no DOM read access at all and is the closest realistic analog to the Coldcard failure; the entropy canary above is a partial mitigation for it, not a complete one.
- **`tools/verify-vendor.sh`** re-checks the three copied (non-generated) vendored files against their pinned upstream SHA-384 hashes on demand. `SECURITY.md` now says plainly to run this before every release, not just once: a hash checked once is only proof for that moment, and "the code is open source" is not the same as "someone re-checked it," which is exactly the gap that let the Coldcard bug hide for five years.

### Fixed

- **The Learn tab's live values silently never updated after clicking Generate.** `setMnemonic()` (the single choke point every seed-setting path already goes through) could not call the new renderer by name: the renderer is declared inside a different function scope (the page's `DOMContentLoaded` handler) than `setMnemonic` itself, and `typeof` on an out-of-scope identifier quietly returns `"undefined"` instead of throwing, so a naive guard masked the bug instead of surfacing it. Fixed with a hook variable assigned once the renderer exists, the same shape of fix as the original sticky-seed-bar bug this project already fixed once. Caught in browser verification before shipping, not after.
- **The Blockchain Guide's social preview image (`og-image.svg`) was never rendering on Facebook, LinkedIn, Slack, or X.** Those platforms do not rasterize SVG for link previews, so `og:image` pointing at one shows no thumbnail at all, silently. Rendered to a proper `og-image.png` (1200x630) and added a matching `twitter:image`; the SVG stays as the editable source. The image itself is refreshed to light background to match the tool's own light theme, and the chain list now names all 9 supported chains instead of the 6 it launched with. `twitter:*` tags corrected to use `name=` rather than `property=` per the actual card spec, and `og:image:width/height/type/alt` and `og:site_name` added so crawlers do not need to fetch the image first to lay out the card.

### Changed, evidence only (no address changed)

- **No derived address, key, or encoding changed.** This entry only strengthens how those values are proven. Official maintainer fixtures for Sui, Aptos, and Cosmos are pinned in `test/vectors.js` with repository path and commit hash. Litecoin and Dogecoin encoding constants are cited from each chain's `chainparams.cpp`. Aptos UI copy now notes the legacy vs SingleKey dual-scheme so a user with a SingleKey wallet is not left guessing. Vector source tags distinguish ground truth (`sui-sdk`, `aptos-sdk`, `cosmjs`, BIP/SLIP) from regression locks (`crosstool-locked`, `no-official-vector`). `npm test` is now 99 vectors (was 92). `audit/AUDIT.md` and `SECURITY.md` updated to match. Tron remains without a citable official mnemonic-to-address fixture. SDK depth sweep against `@mysten/sui@2.23.1`, `@aptos-labs/ts-sdk@7.2.0`, and `@solana/web3.js@1.98.4` reported zero mismatches over 1001 paths (run outside the repo; nothing committed from it).

### Fixed, wrong addresses

- **Sui addresses were wrong, and funds sent to them are unrecoverable.** The tool displayed the raw 32-byte Ed25519 public key where the address belongs. A Sui address is `BLAKE2b-256(0x00 || publicKey)`. Both values are 32 bytes and both render as a plausible `0x` string, so there was no visual tell, and the tool's own explanation text confidently described the wrong rule in three places. Anyone who sent SUI to an address this tool displayed sent it somewhere no private key can open. For the standard `abandon ... about` test mnemonic at `m/44'/784'/0'/0'/0'`, the tool showed `0x900b4d81...` where the correct address is `0x5e93a736...`.
- **Aptos never produced an address at all.** The code called `crypto.subtle.digest("SHA3-256", ...)`, but Web Crypto implements only SHA-1, SHA-256, SHA-384 and SHA-512. No browser has ever supported SHA3 there, so the call always threw and the tab only ever printed a fallback message. The formula itself was right. It now uses a vendored SHA3-256. Note SHA3-256 is not Keccak-256; they differ in padding, so ethers' `keccak256` cannot substitute.
- **Bitcoin Taproot returned a Legacy address.** Purpose 86 fell through to P2PKH with a caveat label, while the preset was named "Taproot" and the guide promised `bc1p...`. Real BIP86 is now implemented: `Q = P + int(TaggedHash("TapTweak", x(P)))G`, encoded as bech32m at witness version 1. Verified against all three published BIP86 test vectors. No funds were ever at risk here, since the legacy address was real and spendable, but it was not Taproot. Path recovery now matches `bc1p` addresses on that row instead of legacy ones.

### Added, learning

- **Entropy comparison.** A new panel in Learn step 1 puts every way of making a seed on one axis: 24 words, 12 words, 50 dice rolls, ten Diceware words, twenty rolls, four Diceware words, ten rolls, one roll, and "correct horse battery staple". Type a passphrase and it slots into the ranking. Each row carries a bit count and a plain-language search time.

  It is deliberately a comparison and never a score. There is no pass mark and no green zone, because any meter with one teaches that some passphrase is good enough, and none is. Character-space maths lets a long typed string score *above* the 128-bit baseline, so whenever that happens the panel says out loud that the number is a ceiling assuming uniformly random characters, not a measurement of something you invented and can remember.
- **The brain wallet strength meter is now that comparison**, two rows, your phrase against a generated seed. It previously turned green and said "Better" or "High bits*" for long input, on a page whose entire message is that brain wallets get emptied, and that asterisk pointed at a footnote that did not exist. Known phrases such as "correct horse battery staple" now read zero bits regardless of length, because they are a single dictionary entry to an attacker.
- **Blockchain guide rows are clickable.** Any of the 15 chain rows loads that preset into the Derive tab and derives it against your current seed, by mouse or by keyboard. The table stops being something you read and becomes something you run.
- **Guide explains the "why", not just the "what":** why every EVM chain shares coin type 60 and what that means for sending on the wrong network, why Bitcoin varies *purpose* rather than coin type and why that is the usual reason restored coins look missing, why Ed25519 chains cannot offer a watch-only xpub, and what an xpub actually leaks on its own versus combined with one unhardened child key.

### Added

- **A test suite, with no dependencies.** `npm test` runs 76 vectors against the shipped `src/*.js` in Node; `test/self-test.html` runs the identical suite in the browser under the same CSP the app uses. Covers BIP39/32/44/49/84, all three BIP86 vectors, both SLIP-0010 ed25519 vectors in full, every chain's address format, WIF and xpub, the entropy gate boundaries, and negative cases. A drift guard fails the run if the test page stops loading the same scripts as `index.html`.
- **Reproducible build for the one generated file.** `bash tools/build-crypto.sh --check` rebuilds `src/vendor/keysense-hashes.js` from pinned inputs and diffs it, so nobody has to trust whoever built it. Upstream ESM sources are also committed unbuilt under `audit/reference/` for reading by eye.

### Changed

- **Removed `ed25519-hd-key` and its 10 transitive Node shim packages** (~292 KB of Buffer and stream polyfill). SLIP-0010 is now ~40 lines in `src/slip10-ed25519.js` on top of `ethers.utils.computeHmac("sha512", ...)`, which ethers already shipped. Proven byte identical to the old library across 1500 paths before the swap, and verified against both published SLIP-0010 vectors.
- **The whole tool now works from `file://`.** Removing that library removed the last dynamic `import()`, and the entropy lab and brain wallet no longer need `crypto.subtle`. Solana, Sui and Aptos work offline for the first time. Open `index.html` from a USB stick on an air-gapped machine and every tab works.
- **The entropy lab now mixes the browser CSPRNG into the pool by default.** Previously dice *replaced* the CSPRNG, so the seed was capped by the dice alone: a biased die or an edited sequence weakened the result with nothing to fall back on. Mixing means the seed is never weaker than the better of the two sources. A **Reproducible mode** checkbox keeps the old behaviour for the teaching case, and mixed mode displays the 32-byte salt so a seed can still be rebuilt from (rolls + salt).
- **The entropy lab now refuses to mint a phrase claiming more bits than you supplied.** One dice roll previously produced a valid 24-word phrase backed by 2.58 bits. It now requires 50 rolls or 128 flips for 12 words, 100 or 256 for 24, matching the project's original spec. A **Demo mode** checkbox deliberately bypasses this so the lesson is still available.

### Fixed, other

- The sticky seed bar no longer goes stale. Eight code paths assigned `mnemonic.value` directly and only one refreshed the bar; the worst case left the previous seed on screen after a failed generation, which is exactly the value a user would copy. All eight now go through one `setMnemonic()` helper.
- `escapeHtml` moved to `src/html-escape.js`. It had been declared in two files, and the weaker copy (which did not escape apostrophes) was silently winning on load order.

### Security

- **The entropy lab's roll buttons used `Math.random`.** "Roll dice", "Flip coin", and "Auto-roll 50" wrote their output straight into the fields that get hashed into the seed, so a seed made with those buttons was backed by a non-cryptographic PRNG whose internal state is recoverable from its own output. They now use `crypto.getRandomValues` with rejection sampling, in a new `src/secure-random.js`. Naive `byte % 6` would have favoured faces 1 to 4 by about 2.4%, so the sampler discards bytes at or above 252.
- **Removed all CDN dependencies.** ethers, qrcode, tweetnacl, and ed25519-hd-key are now vendored in `src/vendor/` and served from the same origin. Previously they loaded unpinned and without Subresource Integrity, and since `ethers.utils.randomBytes` is the sole CSPRNG for the Generate button and the vanity miner, a tampered CDN response could have backdoored every generated key with nothing on screen looking wrong. Note the `ed25519-hd-key` `+esm` build pulled in 10 further modules at runtime, so this was 11 unverified files, not 1.
- **Added a Content-Security-Policy.** `connect-src 'none'` in particular: the app makes no network calls of its own, so injected script has no way to send a seed anywhere. `script-src` needs no `'unsafe-inline'` or `'unsafe-eval'`.
- **Fixed a cross-site scripting hole in the mnemonic typo checker.** An out-of-wordlist word was interpolated into `innerHTML`. That panel deliberately runs on *invalid* mnemonics, so the `isValidMnemonic` check that guards every other path did not apply. Pasting a crafted phrase and clicking "Check for typos" executed script on a page holding the plaintext seed. The suggestion list is now built from DOM nodes.
- Same treatment for the extended-key panel, the batch derivation table, the word-finder errors, and the tree inspector errors, all of which interpolated custom paths or library error messages that quote their offending input.
- **Fixed a duplicate global `escapeHtml`.** It was declared in both `path-recovery.js` and `tree-inspector.js`. These are classic scripts sharing one scope, and tree-inspector loads second, so its weaker version (which did not escape apostrophes) silently replaced the stronger one for both files.

### Changed

- Entropy lab roll buttons renamed to "Simulate a roll", "Simulate a flip", and "Simulate 50", with a note explaining that they draw from the browser CSPRNG and that typing real throws is the path that does not depend on the machine.
- Rewrote the "No software RNG" claims, which were the opposite of what the code did. The new wording explains that the browser CSPRNG is a wrapper over the OS hardware entropy pool, and that the value of physical dice is independence from your computer rather than more randomness.
- The "100% Offline" badge and the README are now accurate: no third-party requests, and the page works with the network off.
- Removed the claim about a "Download button saves the full page for offline or air-gapped use". No such button existed.
- Corrected the `file://` note. The entropy lab and brain wallet do work from `file://`. Only Solana, Sui, and Aptos need a server, because ES module loading is blocked from a `null` origin.
- `SECURITY.md` now documents network activity, how to verify the vendored libraries against upstream hashes, and where the randomness comes from.

### Removed

- Dead `diceToBytes` and `coinToBytes` from `src/entropy-generator.js`. They had no callers, and their 3-bit packing of a 6-sided die left the patterns `110` and `111` unreachable, discarding 0.415 bits per roll.

## 1.0.0 - 2026-07-30

### Added
- BIP86 Bitcoin Taproot preset (`m/86'/0'/0'/0/0`) with fallback address display
- `btc-taproot` dev mode override for custom path testing
- `CHANGELOG.md`
- Paper wallet print now includes the private key, WIF (Bitcoin-style chains), and public key, in addition to the address and seed words

### Changed
- **Renamed project** from "HD Wallet Derivation Playground" to **KeySense**
- Branding: new tagline, title, meta description, header, subtitle
- `package.json`: name → `keysense`, description, license → MIT, then replaced with a custom source-available license (see below)
- `README.md`: rewritten with VPS deployment instructions
- License changed from MIT to a custom **KeySense License 1.0**: free to download and use for any purpose including commercial, but modifying, rebranding, or redistributing a modified copy requires the copyright holder's written permission
- "Developer mode" toggle (Step 3, custom path) renamed to "Expert mode" for consistency with the Step 1 toggle
- Paper wallet print layout reordered: seed words on top, then address/path/keys, then branding and a fuller disclaimer at the bottom; added the `keysense.withkeshav.com` URL alongside the GitHub link

### Fixed
- file:// support: converted ES modules (`type=module` + `import`/`export`) to regular scripts loaded in dependency order
- `vanityInputLabel` naming conflict (DOM element vs global function)
- Removed dead `if (!inf)` block in batch derive loop
- SLIP-0010 error message now accurately explains hardening requirement
- Brain wallet Solana derivation: 15s timeout guard to prevent indefinite hang
- Sticky seed bar CSS was accidentally nested inside a `max-width: 480px` media query, so it rendered unstyled on desktop; fixed and set to wrap and show the full mnemonic at any word count, with sticky behavior disabled on mobile
- Paper wallet print silently dropped the private key even though it was passed in; it now actually renders
- "Learn Paths" link to the Physical entropy lab did not enable Expert mode, so the panel it tried to open was invisible
- A few hint texts pointed users to "Path recovery" on the Derive tab; it actually lives on the Experiments tab

### Notes
- BIP86 Taproot shows P2PKH (Legacy) address as fallback - full schnorr key tweak needs an ECC library
- Solana and Brain Wallet tabs require HTTPS (graceful error on file://)
