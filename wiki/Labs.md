# Labs

The **Labs** group is part of the same Start here, Learn, Try, Labs and Practise
menu that appears on the main page and on the separate lab pages under `labs/`.
Vanity Lab and Brain Wallet Lab are tabs on the main page. Address and Signing Lab,
Transaction Lab and Simulators are separate pages with the same sidebar, menu,
theme setting and mobile collapse. Addresses and Sign and send are menu groupings
only. Menu links to in-page tabs open the matching tab directly.

## Offline and network boundary

Address and Signing Lab, Simulators and the Path Puzzle card work offline and keep
`connect-src 'none'`. Transaction Lab is the only network page. Its
Content-Security-Policy allows only the listed public RPC and explorer hosts,
and it contacts them only after you click a button. It never accepts a private
key or seed phrase. Signing happens on the separate offline Address and Signing Lab page.
See `SECURITY.md` and `PRIVACY.md`.

## Vanity Lab

Offline EVM address-prefix experiments. Finding a short prefix is a search for
a pattern, not a security improvement. The private key stays hidden until you
click Reveal private key. Use disposable examples only. The lab runs locally on
the main page.

## Brain Wallet Lab

Shows why chosen passphrases fail. A passphrase is hashed with SHA-256 into a
24-word BIP39 mnemonic and then derived along fixed paths. Three sample phrases
are offered first, with passphrase, account, index and custom path under More
options. Brain wallets are always unsafe for real
money; the lab is an explanation of risk, not a wallet creation
recommendation. See [Brain Wallet](Brain-Wallet.md).

## Address and Signing Lab

Two offline tabs on its own page:

- **Address formats**: enter a WIF or 64-character hex key, choose mainnet
  or testnet, and see Legacy (P2PKH), Nested SegWit (P2SH-P2WPKH), Native SegWit
  (P2WPKH) and Taproot (P2TR) addresses. Use the public test key or a disposable
  key only.
- **Offline signer**: switch between Bitcoin, EVM and Solana. Bitcoin pastes a
  signing request JSON from Transaction Lab, reviews every input, output, locktime,
  RBF signal and fee, then signs locally. EVM is a typed form for legacy and
  EIP-1559 transactions using vendored ethers 5.8.0; it rejects EIP-7702 delegation
  (type 4), unknown fields and mainnet until Show mainnet options is ticked. Solana
  builds one legacy system transfer with a minimal local serializer and signs with
  vendored tweetnacl. Solana output is for study and will usually fail to broadcast
  unless the blockhash is fresh. The signed output stays in page memory until you
  copy it or clear the page. Nothing is sent by Address and Signing Lab.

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
request into the offline Address and Signing Lab, sign there, then copy the signed raw
transaction back for review. Offline EVM and Solana signing is available in Address
and Signing Lab; network compose for EVM and Solana is deferred. Broadcast buttons stay disabled until you review
the transaction and then confirm the destination, amounts, network and fee
risk. Each new review clears the confirmation. A broadcast cannot be recalled.
Testnet first.

## Simulators

Offline live simulations using dummy data in three tabs. Nothing touches a network,
a real wallet or real funds:

- **Send and replace fee**: a short inputs, outputs, change and fee explainer,
  then sweep, send and replace-by-fee on a mock chain with dummy UTXOs, fee-rate
  selection and RBF policy.
- **Atomic swap** with hashlock, timelocks and both claim and refund paths.
- **DEX swap** with approvals, slippage, deadlines, MEV sandwich scenarios and
  fake-token risk. It starts with you pay, you get and minimum received; the rest
  is under Show the maths.

The rules are simplified for teaching. Real protocols have more edge cases, and
these simulators do not execute a swap or operate an exchange.

## Limits

None of the labs creates or manages a wallet, holds funds, checks live balances
or guarantees a transaction is safe. Public RPCs and explorers can fail, rate
limit or report acceptance that is not final confirmation. Check a transaction
in a wallet and an independent explorer before treating it as settled. See
`DISCLAIMER.md` and `PRIVACY.md`.
