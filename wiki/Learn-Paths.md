# Wallet learning and How it works

Start in **Wallet course** for twenty lessons covering custody, keys, transactions,
fees, approvals, backups, hardware signing, multisig, smart accounts, privacy and
cross-chain risks. Search the course by topic. Each lesson includes an example,
limits, an explained knowledge check, an independent reasoning task and source links.
Course answers are not saved. Completion ticks store lesson IDs in browser localStorage only, with a Clear progress button. Opening a page does not mark it mastered.

Use **How it works** for the live derivation walkthrough below. **Seed to address**
contains the key tools and the nine BIP39 wordlists. **Recovery** contains tabs for
Missing word, Wrong path, Empty wallet and Path puzzle, plus the restore-mismatch
guide, test-restore comparison and recovery drills. These tools accept disposable
examples only; they are not a full recovery service.

In the menu, **Wallet course** and **Chain reference** are under Learn. **Seed to
address**, **How it works** and **Wallet looks empty?** are under Try. **Labs**
holds the Addresses and Sign and send groupings plus Simulators; **Practise**
holds Recovery and Scam drills. See [Labs](Labs.md).

See the [curriculum map](../docs/learn-research/CURRICULUM.md) for coverage,
tool connections and the advanced topics that still require specialist study.

## The live key-path walkthrough

A six-step walkthrough from seed to address. Each step builds on the previous one.

1. Seed (BIP39 phrase, entropy plus checksum)
2. Master Key (BIP32, HMAC-SHA512 split)
3. Path (BIP44 layout, purpose through index)
4. Hardened (hardened vs normal derivation)
5. Address (private key to chain address)
6. Formats (address formats and chain comparisons)

## Live boxes: your seed, not just prose

Each step computes live values from the loaded seed and falls back to the standard `abandon...about` test vector when no valid seed is loaded.

- Step 1: entropy hex, each word's 11-bit index, checksum bits picked out on the last word.
- Step 2: 512-bit PBKDF2 seed, master private key, chain code.
- Step 3: current Seed to address path resolved segment by segment.
- Step 4: same index derived hardened and normal, side by side.
- Step 5: private-key-to-address pipeline for Ethereum and Bitcoin Native SegWit with intermediate hashes.

## Bit explorer

The seed's entropy as a clickable grid of 12 words by 11 bits, with checksum bits visually distinct. Click an entropy bit and a new valid phrase is re-derived live; click a checksum bit and the phrase becomes real words that fail validation. Reset and Break-the-checksum buttons included. Operates on a scratch copy; the loaded seed is never touched.

## Checksum demo

Edit the last word of the seed and watch the checksum pass or fail live, with the count of which of the 2048 candidate words would have worked.

## Path builder sliders

`learnPathAccount` and `learnPathIndex` are a read only preview. Moving them never changes Seed to address. They show how the account and index segments reshape a Bitcoin path.

## Empty wallet task buttons

`learnTryLegacyBtn` loads `m/44'/0'/0'/0/0` and `learnTryNativeBtn` loads `m/84'/0'/0'/0/0` into Seed to address using the same presets as Step 2 there. Same seed, same account, Legacy vs Native SegWit defaults, two different addresses.

## Quizzes

Each step ends with a click-to-reveal retrieval quiz to be answered before opening. The reference section also includes security scenarios and frequently asked questions.

## Verify badges

The page recomputes the official BIP39 PBKDF2 seed, BIP32 master key and chain code, BIP44 EVM address, and BIP84 native segwit address of the standard `abandon...about` vector in the browser and shows PASS/FAIL per row. Any FAIL means the page copy is broken or tampered with.

## Glossary

Twelve plain-language terms: entropy, checksum, mnemonic (also called the seed phrase), BIP39 seed, master key / chain code, xprv / xpub, hardened, derivation path, purpose / coin type, WIF, Bech32 / HRP, secp256k1 / Ed25519.

## Recovery Detective

Below the mixed practice questions, try matching an old Bitcoin address record.
Choose a format, compare the address, then explain why it changed. The example
keeps the words, passphrase, network, account and address index fixed. The format
choices use different standard wallet paths, so the key changes too.

This exercise uses public test words only. It does not read the seed in Seed to
address, accept private input, check balances or save progress. Never fund its example
addresses. Hints and corrected answers are labelled as completion with help.

## Restore practice in Recovery

The restore-mismatch guide changes one setting at a time for the public test
phrase: passphrase, Bitcoin purpose, account, address index, coin type or a
changed last word. It shows the address for each branch and why a restored
wallet can look empty.

The test-restore comparison records the master fingerprint and first address for
the public example, changes one setting, then compares the restored result. It
teaches the difference between an identity check and spend control. Both use only
public fixtures, check no balances and save no progress.

The same Recovery view holds the Path Puzzle tab, which picks a bounded
path plus salt and displays a SHA-256 commitment. It is practice only and does not
turn a path into a wallet password.
