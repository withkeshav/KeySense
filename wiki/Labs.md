# Labs

The **Labs** group is part of the same Tools, Learning and Labs menu that
appears on the main page and on the separate lab pages under `labs/`. Vanity Lab
and Brain Wallet Lab are tabs on the main page. Wallet Lab, Transaction Lab and
Protocol Lab are separate pages with the same menu, theme setting and mobile
collapse. Menu links to in-page tabs open the matching tab directly.

## Offline and network boundary

Wallet Lab, Protocol Lab and the Path Puzzle card work offline and keep
`connect-src 'none'`. Transaction Lab is the only network page. Its
Content-Security-Policy allows only the listed public RPC and explorer hosts,
and it contacts them only after you click a button. It never accepts a private
key or seed phrase. Signing happens on the separate offline Wallet Lab page.
See `SECURITY.md` and `PRIVACY.md`.

## Vanity Lab

Offline EVM address-prefix experiments. Finding a short prefix is a search for
a pattern, not a security improvement. Use disposable examples only. The lab
runs locally on the main page.

## Brain Wallet Lab

Shows why chosen passphrases fail. A passphrase is hashed with SHA-256 into a
24-word BIP39 mnemonic and then derived along fixed paths, with an optional
custom path override for comparison. Brain wallets are always unsafe for real
money; the lab is an explanation of risk, not a wallet creation
recommendation. See [Brain Wallet](Brain-Wallet.md).

## Wallet Lab

Two offline lessons on its own page:

- **Address Format Lab**: enter a WIF or 64-character hex key, choose mainnet
  or testnet, and see Legacy (P2PKH), Nested SegWit (P2SH-P2WPKH), Native SegWit
  (P2WPKH) and Taproot (P2TR) addresses. Use the public test key or a disposable
  key only.
- **Offline Signer**: paste a signing request JSON from Transaction Lab, review
  every input, output, locktime, RBF signal and fee, then sign locally. Input
  values in the request cannot be verified offline, so confirm them against a node
  or explorer before using real funds. The signed raw transaction stays in the page
  until you copy it back to Transaction Lab. Nothing is sent by Wallet Lab.

## Transaction Lab

The one network-capable page. It can compose a Bitcoin signing request from
public UTXO data, review and broadcast a signed Bitcoin raw transaction, review
and broadcast a signed EVM raw transaction with a chain ID check, and validate
and broadcast a signed Solana transaction. It does not decode EVM contract
calldata or Solana instructions in this version.

UTXO values and fee suggestions come from the selected public provider and are
not independently verified. Confirm them in a node or explorer before using
real funds.

No private key or seed phrase belongs on this page. Copy the Bitcoin signing
request into the offline Wallet Lab, sign there, then copy the signed raw
transaction back for review. Broadcast buttons stay disabled until you review
the transaction and then confirm the destination, amounts, network and fee
risk. Each new review clears the confirmation. A broadcast cannot be recalled.
Testnet first.

## Protocol Lab

Offline live simulations using dummy data. Nothing touches a network, a real
wallet or real funds:

- **Sweep, send and replace-by-fee** on a mock chain with dummy UTXOs, fee-rate
  selection and RBF policy.
- **Atomic swap** with hashlock, timelocks and both claim and refund paths.
- **DEX swap** with approvals, slippage, deadlines, MEV sandwich scenarios and
  fake-token risk.

The rules are simplified for teaching. Real protocols have more edge cases, and
these simulators do not execute a swap or operate an exchange.

## Limits

None of the labs creates or manages a wallet, holds funds, checks live balances
or guarantees a transaction is safe. Public RPCs and explorers can fail, rate
limit or report acceptance that is not final confirmation. Check a transaction
in a wallet and an independent explorer before treating it as settled. See
`DISCLAIMER.md` and `PRIVACY.md`.
