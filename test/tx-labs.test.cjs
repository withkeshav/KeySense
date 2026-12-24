/* Pure tests for the Bitcoin transaction helpers and mock-chain simulator.
 * No network, no real funds, public test keys only. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { ethers } = require("../src/vendor/ethers-5.8.0.umd.min.js");
const root = path.join(__dirname, "..");

const ctx = {
  ethers,
  console,
  TextEncoder,
  TextDecoder,
  crypto: globalThis.crypto,
  atob: globalThis.atob,
  btoa: globalThis.btoa,
  Uint8Array, Uint32Array, BigInt, Number, Array, String, Object, JSON, Math, Date, Error, RegExp, parseInt, parseFloat, isNaN, isFinite
};
ctx.globalThis = ctx;
ctx.window = ctx;
vm.createContext(ctx);
for (const f of [
  "src/constants.js", "src/html-escape.js", "src/secure-random.js", "src/crypto-utils.js",
  "src/address-decoder.js", "src/btc-tx.js", "src/mock-chain-sim.js"
]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
}

const results = vm.runInContext(`(function () {
  var out = [];
  function test(name, fn) { try { fn(); out.push({ name: name, pass: true }); } catch (e) { out.push({ name: name, pass: false, error: String(e && e.stack || e) }); } }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg || "value") + " expected " + b + " got " + a); }
  function ok(v, msg) { if (!v) throw new Error(msg || "expected truthy"); }
  function throws(fn, re) { var threw = false; var msg = ""; try { fn(); } catch (e) { threw = true; msg = String(e && e.message || e); } if (!threw) throw new Error("expected throw"); if (re && !re.test(msg)) throw new Error("wrong error: " + msg); }
  function intTo32(bytes) { var b = Array.from(bytes); while (b.length > 1 && b[0] === 0) b.shift(); while (b.length < 32) b.unshift(0); return "0x" + toHex(new Uint8Array(b)); }
  function parseDer(bytes) {
    var pos = 0; if (bytes[pos++] !== 0x30) throw new Error("DER sequence"); var len = bytes[pos++]; if (len > 0x80) throw new Error("DER long");
    if (bytes[pos++] !== 2) throw new Error("DER r"); var rlen = bytes[pos++]; var r = bytes.slice(pos, pos + rlen); pos += rlen;
    if (bytes[pos++] !== 2) throw new Error("DER s"); var slen = bytes[pos++]; var s = bytes.slice(pos, pos + slen);
    return { r: intTo32(r), s: intTo32(s), hashType: bytes[bytes.length - 1] };
  }
  function verifySig(digest, sigBytes, pubHex) {
    var d = parseDer(sigBytes);
    for (var rec = 0; rec < 2; rec++) {
      try {
        var compact = ethers.utils.hexConcat([d.r, d.s, "0x" + (27 + rec).toString(16)]);
        var recPub = ethers.utils.computePublicKey(ethers.utils.recoverPublicKey("0x" + toHex(digest), compact), true);
        if (recPub.toLowerCase() === pubHex.toLowerCase()) return true;
      } catch (_) {}
    }
    return false;
  }
  function scriptSigPush(script, offset) {
    var n = script[offset]; return { data: script.slice(offset + 1, offset + 1 + n), next: offset + 1 + n };
  }

  test("WIF decoding for key 1 compressed and uncompressed", function () {
    var c = btcDecodeWif("KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn");
    eq(c.privateKeyHex, "0x" + "00".repeat(31) + "01", "compressed key");
    eq(c.compressed, true, "compressed flag");
    eq(c.network, "mainnet", "network");
    var u = btcDecodeWif("5HpHagT65TZzG1PH3CSu63k8DbpvD8s5ip4nEB3kEsreAnchuDf");
    eq(u.privateKeyHex, c.privateKeyHex, "same scalar");
    eq(u.compressed, false, "uncompressed flag");
    throws(function () { btcDecodeWif("KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWm"); }, /checksum/i);
  });

  test("key 1 mainnet and testnet address formats", function () {
    var hex = "0x" + "00".repeat(31) + "01";
    var main = btcAddressFormats(hex, "mainnet", true).map(function (x) { return x.address; });
    eq(main[0], "1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH", "legacy");
    eq(main[1], "3JvL6Ymt8MVWiCNHC7oWU6nLeHNJKLZGLN", "nested");
    eq(main[2], "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", "native");
    eq(main[3], "bc1pmfr3p9j00pfxjh0zmgp99y8zftmd3s5pmedqhyptwy6lm87hf5sspknck9", "taproot");
    var test = btcAddressFormats(hex, "testnet", true).map(function (x) { return x.address; });
    eq(test[0], "mrCDrCybB6J1vRfbwM5hemdJz73FwDBC8r", "testnet legacy");
    eq(test[1], "2NAUYAHhujozruyzpsFRP63mbrdaU5wnEpN", "testnet nested");
    eq(test[2], "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "testnet native");
    eq(test[3], "tb1pmfr3p9j00pfxjh0zmgp99y8zftmd3s5pmedqhyptwy6lm87hf5ssk79hv2", "testnet taproot");
  });

  test("address info parses types, network and scripts", function () {
    var a = btcAddressInfo("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", "mainnet");
    eq(a.type, "p2wpkh", "native type");
    eq(a.network, "mainnet", "network");
    eq(a.scriptPubKeyHex, "0014751e76e8199196d454941c45d1b3a323f1433bd6", "script");
    eq(btcAddressInfo("1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH", "mainnet").type, "p2pkh", "legacy type");
    eq(btcAddressInfo("3JvL6Ymt8MVWiCNHC7oWU6nLeHNJKLZGLN", "mainnet").type, "p2sh", "p2sh type");
    eq(btcAddressInfo("bc1pmfr3p9j00pfxjh0zmgp99y8zftmd3s5pmedqhyptwy6lm87hf5sspknck9", "mainnet").type, "p2tr", "taproot type");
    throws(function () { btcAddressInfo("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "mainnet"); }, /network/i);
  });

  test("sign p2wpkh, p2pkh and p2sh-p2wpkh and verify signatures", function () {
    var hex = "0x" + "00".repeat(31) + "01";
    var pub = ethers.utils.computePublicKey(hex, true);
    var hash160Hex = toHex(ethers.utils.arrayify(ethers.utils.ripemd160(ethers.utils.sha256(pub))));
    var scriptCode = btcHexToBytes("1976a914" + hash160Hex + "88ac");
    var formats = btcAddressFormats(hex, "mainnet", true);
    var cases = [
      { type: "p2wpkh", address: formats[2].address },
      { type: "p2pkh", address: formats[0].address },
      { type: "p2sh-p2wpkh", address: formats[1].address }
    ];
    cases.forEach(function (c, i) {
      var req = { network: "mainnet", inputs: [{ txid: String(i + 1).repeat(2).padEnd(64, String(i + 1)), vout: 0, value: 100000, address: c.address, type: c.type }], outputs: [{ address: "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", value: 90000 }] };
      var signed = btcSignTransaction(req, hex, { compressed: true });
      var parsed = btcParseRawTx(signed.rawTx);
      eq(parsed.txid, signed.txid, "txid roundtrip");
      eq(parsed.outputs[0].value, 90000, "output value");
      eq(btcScriptPubKeyToAddress(toHex(parsed.outputs[0].scriptPubKey), "mainnet"), "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", "output address");
      eq(signed.fee, 10000, "fee");
      if (c.type === "p2pkh") {
        var ss = parsed.inputs[0].scriptSig;
        var s1 = scriptSigPush(ss, 0); var s2 = scriptSigPush(ss, s1.next);
        var info = btcAddressInfo(c.address, "mainnet");
        var d = btcSighashLegacy(parsed, 0, btcScriptP2PKH(info.hashHex), 1);
        ok(verifySig(d, s1.data, "0x" + toHex(s2.data)), "legacy sig");
      } else {
        var witness = parsed.inputs[0].witness;
        eq(witness.length, 2, "witness items");
        var d2 = btcSighashBip143(parsed, 0, scriptCode, 100000, 1);
        ok(verifySig(d2, witness[0], pub), "segwit sig " + c.type);
        if (c.type === "p2sh-p2wpkh") eq(toHex(parsed.inputs[0].scriptSig), "160014" + hash160Hex, "redeem script");
      }
    });
    var badReq = { network: "mainnet", inputs: [{ txid: "11".repeat(32), vout: 0, value: 100000, address: formats[2].address, type: "p2wpkh" }], outputs: [{ address: formats[0].address, value: 90000 }] };
    throws(function () { btcSignTransaction(badReq, "0x" + "22".repeat(32), { compressed: true }); }, /does not match/i);
  });

  test("transaction inputs must cover outputs and parses reject junk", function () {
    throws(function () { btcParseRawTx("not-hex"); }, /hex/i);
    throws(function () { btcParseRawTx("00"); }, /short/i);
    var hex = "0x" + "00".repeat(31) + "01";
    var addr = btcAddressFormats(hex, "mainnet", true)[2].address;
    throws(function () {
      btcBuildTxFromRequest({ network: "mainnet", inputs: [{ txid: "11".repeat(32), vout: 0, value: 5000, address: addr, type: "p2wpkh" }], outputs: [{ address: addr, value: 5000 }] });
    }, /positive fee/i);
    var built = btcBuildTxFromRequest({ network: "mainnet", inputs: [{ txid: "11".repeat(32), vout: 0, value: 5000, address: addr, type: "p2wpkh" }], outputs: [{ address: addr, value: 4000 }] });
    eq(built.fee, 1000, "fee from input minus output");
  });

  test("mock chain sweep, send with change, dust handling and conflicts", function () {
    var c = KeySenseMockChain.createMockChain();
    c.fullRbf = true;
    var sweep = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1", "u2"], mode: "sweep", destination: "SIM-DEST", feeRate: 2, rbf: true });
    eq(sweep.mode, "sweep", "mode");
    eq(sweep.outputs.length, 1, "one sweep output");
    eq(sweep.fee, Math.ceil(sweep.vsize * 2), "sweep fee");
    ok(sweep.outputs[0].value + sweep.fee === 185000, "sweep value sums");
    var send = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1"], mode: "send", amount: 50000, destination: "SIM-DEST", feeRate: 3, rbf: true });
    eq(send.outputs.length, 2, "send has change");
    ok(send.outputs[1].value > 0, "change positive");
    ok(send.outputs[1].value + 50000 + send.fee === 120000, "send sums");
    var dust = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u3"], mode: "send", amount: 19000, destination: "SIM-DEST", feeRate: 5, rbf: false });
    eq(dust.outputs.length, 1, "dust change adds to fee");
    KeySenseMockChain.mockBroadcast(c, sweep, {});
    eq(c.mempool.length, 1, "broadcast to mempool");
    throws(function () { KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1"], mode: "sweep", feeRate: 2, destination: "SIM-X", rbf: true }); }, /already spent by a pending/i);
    var blockTx = KeySenseMockChain.mockMineBlock(c);
    eq(blockTx.id, sweep.id, "mined pending tx");
    eq(c.confirmed.length, 1, "confirmed list");
    ok(c.utxos.filter(function (u) { return u.id === "u1"; })[0].spent, "u1 spent after mine");
  });

  test("mock chain RBF policy, higher fee requirement and block selection", function () {
    var c = KeySenseMockChain.createMockChain();
    c.fullRbf = false;
    var orig = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1"], mode: "send", amount: 50000, destination: "SIM-DEST", feeRate: 2, rbf: false });
    KeySenseMockChain.mockBroadcast(c, orig, {});
    throws(function () { KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1"], mode: "send", amount: 50000, destination: "SIM-DEST", feeRate: 5, rbf: true, replacementOf: orig.id }); }, /does not signal|full-RBF/i);
    c.fullRbf = true;
    throws(function () { KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1"], mode: "send", amount: 50000, destination: "SIM-DEST", feeRate: 2, rbf: true, replacementOf: orig.id }); }, /higher/i);
    var repl = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u1"], mode: "send", amount: 50000, destination: "SIM-DEST", feeRate: 5, rbf: true, replacementOf: orig.id });
    KeySenseMockChain.mockBroadcast(c, repl, {});
    eq(c.mempool.length, 1, "replacement replaces original");
    eq(c.replaced.length, 1, "original recorded replaced");
    ok(repl.fee > orig.fee && repl.feeRate > orig.feeRate, "higher fee and rate");
  });

  test("mock block selects the highest fee-rate transaction", function () {
    var c = KeySenseMockChain.createMockChain();
    c.fullRbf = true;
    var a = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u2"], mode: "sweep", feeRate: 1, destination: "SIM-A" });
    var b = KeySenseMockChain.mockBuildTx(c, { selectedIds: ["u3"], mode: "sweep", feeRate: 10, destination: "SIM-B" });
    KeySenseMockChain.mockBroadcast(c, a, {});
    KeySenseMockChain.mockBroadcast(c, b, {});
    var mined = KeySenseMockChain.mockMineBlock(c);
    eq(mined.id, b.id, "highest fee-rate selected");
    eq(c.mempool.length, 1, "other stays pending");
  });

  test("base58 encoding handles all-zero input and leading zeros", function () {
    eq(base58Encode(new Uint8Array([])), "", "empty input");
    eq(base58Encode(new Uint8Array([0])), "1", "one zero byte");
    eq(base58Encode(new Uint8Array([0, 0])), "11", "two zero bytes");
    eq(base58Encode(new Uint8Array([0, 1])), "12", "leading zero then one");
    eq(base58Encode(new Uint8Array(32)), "1".repeat(32), "32 zero bytes");
  });

  test("signet requests accept testnet WIF key material", function () {
    var hex = "0x" + "00".repeat(31) + "01";
    var addr = btcAddressFromKey(hex, "testnet", 84, true);
    var wif = btcDecodeWif("cMahea7zqjxrtgAbB7LSGbcQUr1uX1ojuat9jZodMN87JcbXMTcA");
    eq(wif.network, "testnet", "testnet WIF network");
    eq(wif.privateKeyHex, hex, "testnet WIF key");
    var req = { network: "signet", inputs: [{ txid: "11".repeat(32), vout: 0, value: 100000, address: addr, type: "p2wpkh" }], outputs: [{ address: addr, value: 90000 }] };
    var signed = btcSignTransaction(req, wif.privateKeyHex, { compressed: wif.compressed });
    ok(signed.rawTx.length > 200, "signet transaction signed");
    eq(btcParseRawTx(signed.rawTx).txid, signed.txid, "signet txid roundtrip");
  });

  test("signing requests reject duplicate inputs and unsafe fields", function () {
    var hex = "0x" + "00".repeat(31) + "01";
    var addr = btcAddressFormats(hex, "mainnet", true)[2].address;
    var input = { txid: "11".repeat(32), vout: 0, value: 5000, address: addr, type: "p2wpkh" };
    throws(function () {
      btcBuildTxFromRequest({ network: "mainnet", inputs: [input, JSON.parse(JSON.stringify(input))], outputs: [{ address: addr, value: 4000 }] });
    }, /duplicate/i);
    throws(function () {
      btcBuildTxFromRequest({ network: "mainnet", inputs: [input], outputs: [{ address: addr, value: 4000 }], locktime: -1 });
    }, /locktime/i);
    throws(function () {
      btcBuildTxFromRequest({ network: "mainnet", inputs: [input], outputs: [{ address: addr, value: 4000 }], version: 4294967296 });
    }, /version/i);
    throws(function () {
      btcBuildTxFromRequest({ network: "mainnet", inputs: [Object.assign({}, input, { vout: 4294967296 })], outputs: [{ address: addr, value: 4000 }] });
    }, /vout/i);
  });

  return out;
})()`, ctx);

let failed = 0;
for (const r of results) {
  if (r.pass) console.log("ok - " + r.name);
  else { failed++; console.error("not ok - " + r.name + "\n  " + r.error); }
}
console.log("tx-labs tests passed: " + (results.length - failed) + ", failed: " + failed);
process.exit(failed ? 1 : 0);
