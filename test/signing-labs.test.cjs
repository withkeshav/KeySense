/* Pure tests for offline EVM and Solana signing helpers.
 * Vectors were generated outside the repo with official libraries:
 * ethers 5.8.0, @solana/web3.js 1.98.4, ed25519-hd-key 1.3.0, bip39 3.1.0.
 * No network, no real funds, public examples only. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.join(__dirname, "..");
const { ethers } = require("../src/vendor/ethers-5.8.0.umd.min.js");
const nacl = require("../src/vendor/tweetnacl-1.0.3-nacl-fast.min.js");

const ctx = {
  ethers, nacl, console, BigInt, Uint8Array, Uint32Array, Number, Array, String, Object, JSON, Math, Date, Error, RegExp, parseInt, parseFloat, isNaN, isFinite
};
ctx.globalThis = ctx;
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ["src/crypto-utils.js", "src/solana-tx.js", "src/evm-signer.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
}

const EVM_KEY = "0x1ab42cc412b618bdea3a599e3c9bae199ebf030895b039e9db1e30dafb12b727";
const EVM_ADDRESS = "0x9858EfFD232B4033E47d90003D41EC34EcaEda94";
const SEPOLIA = {
  request: {
    type: 2, chainId: "11155111", nonce: "0",
    to: "0x000000000000000000000000000000000000dEaD",
    value: "1000000000000000", gasLimit: "21000",
    maxFeePerGas: "20000000000", maxPriorityFeePerGas: "1000000000", data: "0x"
  },
  rawTx: "0x02f87583aa36a780843b9aca008504a817c80082520894000000000000000000000000000000000000dead87038d7ea4c6800080c001a05f7b2e71c6123e18eeadaa064bb1507b6f33eaf8121619441ccd2174a90d7928a01a07ecf2702d72d36e0211253a6ae52d591730fda2a78ffbffd9ea4d6edbb9a7",
  hash: "0x05cbf8a10a55ec04789d88c65814b4b87503fa14ce4e0f2e04544536b36eb03e",
  digest: "0x7a492d4833224c0a7cea8b705caecf76c55334955851fe9988e9b03b2554f26f"
};
const LEGACY = {
  request: {
    type: 0, chainId: "1", nonce: "3", to: EVM_ADDRESS, value: "0",
    gasLimit: "21000", gasPrice: "15000000000", data: "0x"
  },
  rawTx: "0xf8640385037e11d600825208949858effd232b4033e47d90003d41ec34ecaeda94808025a04e4c45f5ae026feb2f18baca39a181c1df8074df04e5e23af617c133acdf1c01a062ca532ff8ae2159becc3872e77a34f7d73b161d6868f7803f618c20619d873e",
  hash: "0x394b8ec6ffa1b49d73395c6348c9e0b83abca28a0570828d977470faca5aecdf",
  digest: "0x0f9578c33eb7a4a799cd242dc480b22c48b7dda3ef22287b1d0981b8d6b93411"
};
const EIP155 = {
  key: "0x" + "46".repeat(32),
  request: {
    type: 0, chainId: "1", nonce: "9", to: "0x3535353535353535353535353535353535353535",
    value: "1000000000000000000", gasLimit: "21000", gasPrice: "20000000000", data: "0x"
  },
  rawTx: "0xf86c098504a817c800825208943535353535353535353535353535353535353535880de0b6b3a76400008025a028ef61340bd939bc2195fe537567866003e1a15d3c71ff63e1590620aa636276a067cbe9d8997f761aecb703304b3800ccf555c9f3dc64214b297fb1966a3b6d83",
  hash: "0x33469b22e9f636356c4160a87eb19df52b7412e8eac32a4a55ffe88ea8350788",
  digest: "0xdaf5a779ae972f972197303d7b574746c7ef83eadac0f2791ad23db92e4c8e53",
  from: "0x9d8A62f656a8d1615C1294fd71e9CFb3E4855A4F"
};
const SOL_MAIN = {
  secretKeyBase58: "27npWoNE4HfmLeQo1TyWcW7NEA28qnsnDK7kcttDQEWrCWnro83HMJ97rMmpvYYZRwDAvG4KRuB7hTBacvwD7bgi",
  request: {
    recentBlockhash: "3JF3sEqM796hk5WFqA6EtmEwJQ9quALszsfJyvXNQKy3",
    recipient: "2btLJAAb1S3x6hZYdVyAePjqtQYi2ZBSRGy4569RZu8h",
    lamports: "123456789"
  },
  feePayer: "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk",
  messageBase64: "AQABA/A2J2JGp1ud4zSe1CsV4jL2UY/CD1/NTx1k6B+b0lj3F8t5+ytBIPKx7GXkGY1uCLKOgT/rAeSkAIObheGAgM4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiAQICAAEMAgAAABXNWwcAAAAA",
  signatureBase58: "2eRobxfVCSsirqiLY41bn49WpNVs5hqai4LmtxRMHwk7gMaC35mpWcy1U7DoEi5rTG9n5XxM8RfdTq9ar4a3gbr9",
  transactionBase64: "AVJLDdgXziFLc+qJX4+JedLThWVyFyC25yoMoeAbXKMzNRUO7k5f4M/GIfe9wuJCLz3IWVr5wZ2SRGHKOp4NIAIBAAED8DYnYkanW53jNJ7UKxXiMvZRj8IPX81PHWToH5vSWPcXy3n7K0Eg8rHsZeQZjW4Iso6BP+sB5KQAg5uF4YCAzgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIBAgIAAQwCAAAAFc1bBwAAAAA="
};
const SOL_ASYM = {
  request: {
    recentBlockhash: "kgERWXbLfq6MHcWLd86a5dpmSvM86QhQrQjL2gGPbnD",
    recipient: "2btLJAAb1S3x6hZYdVyAePjqtQYi2ZBSRGy4569RZu8h",
    lamports: 4418424085
  },
  messageBase64: "AQABA/A2J2JGp1ud4zSe1CsV4jL2UY/CD1/NTx1k6B+b0lj3F8t5+ytBIPKx7GXkGY1uCLKOgT/rAeSkAIObheGAgM4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAswVXqfxOkOM1h9osfsETZbgKXK7xQ5XoOozfIXPGGGAQICAAEMAgAAABXNWwcBAAAA",
  signatureBase58: "AdjxMAyXy4CmvDXYhgYgFTQtBojUmEhi9tPCnXJJaovyMxoz161TjDDZxyrMKUkEa2YiyfVpHq7vwJzWUgqCbTA",
  transactionBase64: "AQhOujbX7+AQQLf5oXeRdWkqa2jCWRTTTVZIaErjG8nwSE/jdFepp3FCoGASbfzHFGgB0BYyWUFCd9hyA50dLw0BAAED8DYnYkanW53jNJ7UKxXiMvZRj8IPX81PHWToH5vSWPcXy3n7K0Eg8rHsZeQZjW4Iso6BP+sB5KQAg5uF4YCAzgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACzBVep/E6Q4zWH2ix+wRNluApcrvFDleg6jN8hc8YYYBAgIAAQwCAAAAFc1bBwEAAAA="
};

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }
function rejects(fn, re) { assert.throws(fn, re); }
async function rejectsAsync(fn, re) { await assert.rejects(fn, re); }
function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

test("EVM Sepolia type 2 vector matches official ethers output", async () => {
  const review = ctx.evmSignerReview(SEPOLIA.request, EVM_KEY);
  assert.equal(review.address, EVM_ADDRESS);
  assert.equal(review.digest, SEPOLIA.digest);
  const signed = await ctx.evmSignerSign(SEPOLIA.request, EVM_KEY);
  assert.equal(signed.rawTx, SEPOLIA.rawTx);
  assert.equal(signed.hash, SEPOLIA.hash);
  assert.equal(signed.digest, SEPOLIA.digest);
  assert.equal(signed.address, EVM_ADDRESS);
});
test("EVM legacy mainnet vector is locked until mainnet is unlocked", async () => {
  rejects(() => ctx.evmSignerReview(LEGACY.request, EVM_KEY), /locked/i);
  const review = ctx.evmSignerReview(LEGACY.request, EVM_KEY, { mainnetUnlocked: true });
  assert.equal(review.digest, LEGACY.digest);
  const signed = await ctx.evmSignerSign(LEGACY.request, EVM_KEY, { mainnetUnlocked: true });
  assert.equal(signed.rawTx, LEGACY.rawTx);
  assert.equal(signed.hash, LEGACY.hash);
});
test("EVM canonical EIP-155 vector matches digest and raw transaction", async () => {
  const review = ctx.evmSignerReview(EIP155.request, EIP155.key, { mainnetUnlocked: true });
  assert.equal(review.digest, EIP155.digest);
  assert.equal(review.address, EIP155.from);
  const signed = await ctx.evmSignerSign(EIP155.request, EIP155.key, { mainnetUnlocked: true });
  assert.equal(signed.rawTx, EIP155.rawTx);
  assert.equal(signed.hash, EIP155.hash);
  assert.equal(ethers.utils.parseTransaction(signed.rawTx).from, EIP155.from);
});
test("EVM rejects authorizationList, type 4, type 1/3, accessList and unknown fields", () => {
  const t4 = clone(SEPOLIA.request); t4.type = 4; t4.authorizationList = [];
  rejects(() => ctx.evmSignerReview(t4, EVM_KEY), /EIP-7702|type 4/i);
  const listed = clone(SEPOLIA.request); listed.authorizationList = [];
  rejects(() => ctx.evmSignerReview(listed, EVM_KEY), /EIP-7702|type 4/i);
  const access = clone(SEPOLIA.request); access.accessList = [];
  rejects(() => ctx.evmSignerReview(access, EVM_KEY), /Access lists/i);
  const t1 = clone(SEPOLIA.request); t1.type = 1;
  rejects(() => ctx.evmSignerReview(t1, EVM_KEY), /legacy|EIP-1559/i);
  const t3 = clone(SEPOLIA.request); t3.type = 3;
  rejects(() => ctx.evmSignerReview(t3, EVM_KEY), /legacy|EIP-1559/i);
  const extra = clone(SEPOLIA.request); extra.extraField = "ignored-by-ethers";
  rejects(() => ctx.evmSignerReview(extra, EVM_KEY), /Unsupported transaction field/);
});
test("EVM requires explicit valid chain ID and blocks mismatches", () => {
  const missing = clone(SEPOLIA.request); delete missing.chainId;
  rejects(() => ctx.evmSignerReview(missing, EVM_KEY), /Chain ID/);
  for (const bad of ["0", "-1", "1.5", " 1", "01", "1e3", 0, -1]) {
    const req = clone(SEPOLIA.request); req.chainId = bad;
    rejects(() => ctx.evmSignerReview(req, EVM_KEY), /Chain ID/);
  }
  const huge = clone(SEPOLIA.request); huge.chainId = "115792089237316195423570985008687907853269984665640564039457584007913129639936";
  rejects(() => ctx.evmSignerReview(huge, EVM_KEY), /too large/);
  rejects(() => ctx.evmSignerReview(SEPOLIA.request, EVM_KEY, { expectedChainId: 1 }), /does not match/i);
});
test("EVM validates fee fields and numeric parsing", () => {
  const legacyExtra = clone(SEPOLIA.request); legacyExtra.type = 0; legacyExtra.gasPrice = "1";
  rejects(() => ctx.evmSignerReview(legacyExtra, EVM_KEY), /Legacy transactions use gasPrice/i);
  const t2GasPrice = clone(SEPOLIA.request); t2GasPrice.gasPrice = "1";
  rejects(() => ctx.evmSignerReview(t2GasPrice, EVM_KEY), /not gasPrice/i);
  const missingFee = clone(SEPOLIA.request); delete missingFee.maxFeePerGas;
  rejects(() => ctx.evmSignerReview(missingFee, EVM_KEY), /require maxFeePerGas/i);
  const inverted = clone(SEPOLIA.request); inverted.maxPriorityFeePerGas = "20000000001";
  rejects(() => ctx.evmSignerReview(inverted, EVM_KEY), /Priority fee/i);
  for (const [field, bad, label] of [["nonce", "-1", "Nonce"], ["value", "1.0", "Value in wei"], ["gasLimit", "0", "Gas limit"], ["maxFeePerGas", "1e3", "Max fee"], ["maxPriorityFeePerGas", " 1", "Priority fee"]]) {
    const req = clone(SEPOLIA.request); req[field] = bad;
    rejects(() => ctx.evmSignerReview(req, EVM_KEY), new RegExp(label, "i"));
  }
});
test("EVM validates recipient and data", () => {
  for (const to of ["", "0x1234", "not-an-address"]) {
    const req = clone(SEPOLIA.request); req.to = to;
    rejects(() => ctx.evmSignerReview(req, EVM_KEY), /Recipient/i);
  }
  for (const data of ["0x1", "0xzz", "00", "0X00"]) {
    const req = clone(SEPOLIA.request); req.data = data;
    rejects(() => ctx.evmSignerReview(req, EVM_KEY), /Data must be/i);
  }
  const nonEmpty = clone(SEPOLIA.request); nonEmpty.data = "0xdeadbeef";
  assert.equal(ctx.evmSignerReview(nonEmpty, EVM_KEY).request.data, "0xdeadbeef");
});
test("EVM rejects WIF and invalid EVM keys", () => {
  rejects(() => ctx.evmSignerValidateKey("KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn"), /WIF key is a Bitcoin format/i);
  rejects(() => ctx.evmSignerValidateKey("0x1234"), /64 hex/i);
  rejects(() => ctx.evmSignerValidateKey("0x" + "00".repeat(32)), /valid secp256k1/i);
  const key = ctx.evmSignerValidateKey(EVM_KEY);
  assert.equal(key.address, EVM_ADDRESS);
});

test("Solana main system transfer vector matches official web3.js output", () => {
  const prepared = ctx.solanaPrepareSystemTransfer(SOL_MAIN.request, SOL_MAIN.secretKeyBase58);
  assert.equal(prepared.feePayer, SOL_MAIN.feePayer);
  assert.equal(prepared.messageBase64, SOL_MAIN.messageBase64);
  assert.equal(prepared.messageBytes.length, 150);
  const signed = ctx.solanaSignSystemTransfer(SOL_MAIN.request, SOL_MAIN.secretKeyBase58);
  assert.equal(signed.feePayer, SOL_MAIN.feePayer);
  assert.equal(signed.messageBase64, SOL_MAIN.messageBase64);
  assert.equal(signed.signatureBase58, SOL_MAIN.signatureBase58);
  assert.equal(signed.transactionBase64, SOL_MAIN.transactionBase64);
  const wire = Buffer.from(signed.transactionBase64, "base64");
  assert.equal(wire.length, 215);
  assert.equal(wire[0], 1);
  assert.equal(wire.subarray(65).toString("base64"), SOL_MAIN.messageBase64);
});
test("Solana asymmetric blockhash and high-lamport vector catches byte order bugs", () => {
  const signed = ctx.solanaSignSystemTransfer(SOL_ASYM.request, SOL_MAIN.secretKeyBase58);
  assert.equal(signed.messageBase64, SOL_ASYM.messageBase64);
  assert.equal(signed.signatureBase58, SOL_ASYM.signatureBase58);
  assert.equal(signed.transactionBase64, SOL_ASYM.transactionBase64);
  const wire = Buffer.from(signed.transactionBase64, "base64");
  const message = Buffer.from(signed.messageBase64, "base64");
  assert.equal(wire.length, 215);
  assert.equal(wire[0], 1);
  assert.equal(wire.subarray(65).equals(message), true);
});
test("Solana accepts 32-byte seed hex and produces the same vector", () => {
  const seedHex = "37df573b3ac4ad5b522e064e25b63ea16bcbe79d449e81a0268d1047948bb445";
  const prepared = ctx.solanaPrepareSystemTransfer(SOL_MAIN.request, seedHex);
  assert.equal(prepared.feePayer, SOL_MAIN.feePayer);
  const signed = ctx.solanaSignSystemTransfer(SOL_MAIN.request, seedHex);
  assert.equal(signed.transactionBase64, SOL_MAIN.transactionBase64);
});
test("Solana rejects key and fee-payer mismatches", () => {
  const wrongPayer = clone(SOL_MAIN.request); wrongPayer.feePayer = SOL_MAIN.request.recipient;
  rejects(() => ctx.solanaPrepareSystemTransfer(wrongPayer, SOL_MAIN.secretKeyBase58), /Fee payer does not match/i);
  const seed = ctx.solanaStrictBase58Decode(SOL_MAIN.secretKeyBase58).slice(0, 32);
  const kp = nacl.sign.keyPair.fromSeed(seed);
  const bad = new Uint8Array(64); bad.set(seed, 0); bad.set(kp.publicKey, 32); bad[63] ^= 1;
  const badBase58 = ctx.base58Encode(bad);
  rejects(() => ctx.solanaDecodeSecretKey(badBase58), /public half does not match/i);
  const duplicate = clone(SOL_MAIN.request); duplicate.recipient = SOL_MAIN.feePayer;
  rejects(() => ctx.solanaPrepareSystemTransfer(duplicate, SOL_MAIN.secretKeyBase58), /must be different/i);
});
test("Solana rejects malformed Base58 keys and blockhash", () => {
  const invalidChars = ["0".repeat(44), "O".repeat(44), "I".repeat(44), "l".repeat(44), " " + SOL_MAIN.request.recentBlockhash, SOL_MAIN.request.recentBlockhash + " ", ""];
  for (const blockhash of invalidChars) {
    const req = clone(SOL_MAIN.request); req.recentBlockhash = blockhash;
    rejects(() => ctx.solanaPrepareSystemTransfer(req, SOL_MAIN.secretKeyBase58), /blockhash/i);
  }
  const short = ctx.base58Encode(new Uint8Array(31));
  const long = ctx.base58Encode(new Uint8Array(33));
  for (const bad of [short, long]) {
    const req = clone(SOL_MAIN.request); req.recentBlockhash = bad;
    rejects(() => ctx.solanaPrepareSystemTransfer(req, SOL_MAIN.secretKeyBase58), /exactly 32 bytes/i);
    const req2 = clone(SOL_MAIN.request); req2.recipient = bad;
    rejects(() => ctx.solanaPrepareSystemTransfer(req2, SOL_MAIN.secretKeyBase58), /exactly 32 bytes/i);
  }
  const req = clone(SOL_MAIN.request); delete req.recentBlockhash;
  rejects(() => ctx.solanaPrepareSystemTransfer(req, SOL_MAIN.secretKeyBase58), /blockhash/i);
});
test("Solana rejects invalid lamports and request fields", () => {
  for (const bad of [0, "0", -1, "-1", "1.5", " 1", "1 ", "1e3", "9007199254740992", Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, "abc"]) {
    const req = clone(SOL_MAIN.request); req.lamports = bad;
    rejects(() => ctx.solanaPrepareSystemTransfer(req, SOL_MAIN.secretKeyBase58), /Lamports/i);
  }
  const extra = clone(SOL_MAIN.request); extra.instructions = [];
  rejects(() => ctx.solanaPrepareSystemTransfer(extra, SOL_MAIN.secretKeyBase58), /Unsupported Solana request field/i);
  const versioned = clone(SOL_MAIN.request); versioned.version = "v0";
  rejects(() => ctx.solanaPrepareSystemTransfer(versioned, SOL_MAIN.secretKeyBase58), /Unsupported Solana request field/i);
});
test("Solana signature verifies with tweetnacl and invalid key inputs fail", () => {
  const signed = ctx.solanaSignSystemTransfer(SOL_MAIN.request, SOL_MAIN.secretKeyBase58);
  const message = Buffer.from(signed.messageBase64, "base64");
  const signature = ctx.solanaStrictBase58Decode(signed.signatureBase58);
  if (!signature || signature.length !== 64) throw new Error("signature missing");
  const keyInfo = ctx.solanaDecodeSecretKey(SOL_MAIN.secretKeyBase58);
  assert.equal(nacl.sign.detached.verify(message, signature, keyInfo.publicKey), true);
  rejects(() => ctx.solanaDecodeSecretKey(""), /Enter a 32-byte seed/i);
  rejects(() => ctx.solanaDecodeSecretKey("1234567890"), /Secret key must/i);
  rejects(() => ctx.solanaDecodeSecretKey(ctx.base58Encode(new Uint8Array(32))), /ambiguous/i);
});

test("signing modules have no network, storage or logging calls", () => {
  for (const f of ["src/evm-signer.js", "src/solana-tx.js", "src/btc-tx.js", "src/wallet-lab.js"]) {
    const src = fs.readFileSync(path.join(root, f), "utf8");
    assert.strictEqual(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)\b/.test(src), false, f + " has a forbidden network/storage reference");
    assert.strictEqual(/\bconsole\.(log|warn|error|debug)\b/.test(src), false, f + " has a logging call");
  }
});

(async () => {
  let passed = 0;
  for (const item of tests) {
    await item.fn();
    passed++;
  }
  console.log("signing-labs tests passed: " + passed);
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
