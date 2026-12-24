/* Bitcoin transaction helpers for the KeySense learning labs.
 *
 * Pure functions only: address conversion, WIF decoding, transaction
 * serialization/parsing and local signing. No network, no storage and no DOM.
 * Uses the vendored ethers primitives and the shared crypto helpers. */

var BTC_NETWORKS = {
  mainnet: { name: "Bitcoin mainnet", p2pkh: 0x00, p2sh: 0x05, wif: 0x80, hrp: "bc" },
  testnet: { name: "Bitcoin testnet", p2pkh: 0x6f, p2sh: 0xc4, wif: 0xef, hrp: "tb" },
  signet: { name: "Bitcoin signet", p2pkh: 0x6f, p2sh: 0xc4, wif: 0xef, hrp: "tb" }
};

function btcNetwork(network) {
  var n = BTC_NETWORKS[network];
  if (!n) throw new Error("Unsupported Bitcoin network: " + network);
  return n;
}

function btcBytesToHex(bytes) {
  return toHex(bytes);
}

function btcHexToBytes(hex) {
  var h = String(hex == null ? "" : hex).trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]*$/.test(h) || h.length % 2 !== 0) throw new Error("Invalid hex string.");
  return ethers.utils.arrayify("0x" + h);
}

function btcBytesEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function btcConcat(parts) {
  var total = 0;
  for (var i = 0; i < parts.length; i++) total += parts[i].length;
  var out = new Uint8Array(total);
  var at = 0;
  for (var j = 0; j < parts.length; j++) {
    out.set(parts[j], at);
    at += parts[j].length;
  }
  return out;
}

function btcUint32LE(n) {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error("uint32 out of range.");
  return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
}

function btcUint64LE(n) {
  if (!Number.isInteger(n) || n < 0 || n > 9007199254740991) throw new Error("Amount out of range.");
  var value = BigInt(n);
  var out = new Uint8Array(8);
  for (var i = 0; i < 8; i++) {
    out[i] = Number(value & 255n);
    value >>= 8n;
  }
  return out;
}

function btcVarInt(n) {
  if (!Number.isInteger(n) || n < 0) throw new Error("Invalid integer for varint.");
  if (n < 0xfd) return new Uint8Array([n]);
  if (n <= 0xffff) return new Uint8Array([0xfd, n & 255, (n >>> 8) & 255]);
  if (n <= 0xffffffff) return new Uint8Array([
    0xfe, n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255
  ]);
  throw new Error("varint too large.");
}

function btcReadVarInt(bytes, state) {
  if (state.pos >= bytes.length) throw new Error("Truncated varint.");
  var first = bytes[state.pos++];
  if (first < 0xfd) return first;
  if (first === 0xfd) {
    if (state.pos + 2 > bytes.length) throw new Error("Truncated varint.");
    var v16 = bytes[state.pos] | (bytes[state.pos + 1] << 8);
    state.pos += 2;
    return v16;
  }
  if (first === 0xfe) {
    if (state.pos + 4 > bytes.length) throw new Error("Truncated varint.");
    var v32 = (bytes[state.pos] | (bytes[state.pos + 1] << 8) | (bytes[state.pos + 2] << 16) | (bytes[state.pos + 3] << 24)) >>> 0;
    state.pos += 4;
    return v32;
  }
  throw new Error("64-bit varint is not supported in transactions.");
}

function btcReadBytes(bytes, state, len) {
  if (state.pos + len > bytes.length) throw new Error("Truncated transaction data.");
  var out = bytes.subarray(state.pos, state.pos + len);
  state.pos += len;
  return out;
}

function btcReadUint32LE(bytes, state) {
  if (state.pos + 4 > bytes.length) throw new Error("Truncated transaction field.");
  var b = state.pos;
  state.pos += 4;
  return (bytes[b] | (bytes[b + 1] << 8) | (bytes[b + 2] << 16) | (bytes[b + 3] << 24)) >>> 0;
}

function btcReadUint64LE(bytes, state) {
  if (state.pos + 8 > bytes.length) throw new Error("Truncated output amount.");
  var v = 0n;
  for (var i = 7; i >= 0; i--) v = (v << 8n) | BigInt(bytes[state.pos + i]);
  state.pos += 8;
  var n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error("Amount exceeds safe integer range.");
  return n;
}

function btcReverseHex(hex) {
  return btcBytesToHex(btcHexToBytes(hex).reverse());
}

function btcDoubleSha256(bytes) {
  return doubleSha256Bytes(bytes);
}

function btcDecodeWif(wif) {
  var raw = addressBase58DecodeToBytes(String(wif || "").trim());
  if (!raw || raw.length < 5) throw new Error("Not a valid WIF private key.");
  var payload = raw.subarray(0, raw.length - 4);
  var checksum = raw.subarray(raw.length - 4);
  var expected = btcDoubleSha256(payload).subarray(0, 4);
  if (!btcBytesEqual(checksum, expected)) throw new Error("WIF checksum does not match.");
  var version = payload[0];
  var network = version === 0x80 ? "mainnet" : (version === 0xef ? "testnet" : null);
  if (!network) throw new Error("Unsupported WIF version byte 0x" + version.toString(16));
  var compressed;
  var keyBytes;
  if (payload.length === 34 && payload[33] === 0x01) {
    compressed = true;
    keyBytes = payload.subarray(1, 33);
  } else if (payload.length === 33) {
    compressed = false;
    keyBytes = payload.subarray(1, 33);
  } else {
    throw new Error("WIF payload length is not a supported Bitcoin private key.");
  }
  var keyHex = "0x" + btcBytesToHex(keyBytes);
  new ethers.utils.SigningKey(keyHex);
  return { network: network, compressed: compressed, privateKeyHex: keyHex, wifVersion: version };
}

function btcParsePrivateKeyInput(text) {
  var raw = String(text || "").trim();
  if (!raw) throw new Error("Enter a WIF private key or 64-character hex key.");
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    var hex = "0x" + raw.toLowerCase();
    new ethers.utils.SigningKey(hex);
    return { network: null, compressed: true, privateKeyHex: hex, inputKind: "hex" };
  }
  if (/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    var hex2 = raw.toLowerCase();
    new ethers.utils.SigningKey(hex2);
    return { network: null, compressed: true, privateKeyHex: hex2, inputKind: "hex" };
  }
  var wif = btcDecodeWif(raw);
  wif.inputKind = "wif";
  return wif;
}

function btcKeyMaterial(privateKeyHex, compressed) {
  var sk = new ethers.utils.SigningKey(privateKeyHex);
  return {
    signingKey: sk,
    compressedPublicKey: sk.compressedPublicKey,
    uncompressedPublicKey: sk.publicKey
  };
}

function btcAddressFromKey(privateKeyHex, network, purpose, compressed) {
  var net = btcNetwork(network);
  var km = btcKeyMaterial(privateKeyHex, compressed);
  var useCompressed = compressed !== false;
  if (purpose === 44) {
    return utxoP2PKH(useCompressed ? km.compressedPublicKey : km.uncompressedPublicKey, net.p2pkh);
  }
  if (!useCompressed) throw new Error("A compressed key is required for SegWit and Taproot addresses.");
  if (purpose === 49) return utxoP2SHP2WPKH(km.compressedPublicKey, net.p2sh);
  if (purpose === 84) return utxoP2WPKH(km.compressedPublicKey, net.hrp);
  if (purpose === 86) return utxoP2TR(privateKeyHex, net.hrp);
  throw new Error("Unsupported address purpose: " + purpose);
}

function btcAddressFormats(privateKeyHex, network, compressed) {
  return [
    { purpose: 44, label: "Legacy (P2PKH)", type: "p2pkh", address: btcAddressFromKey(privateKeyHex, network, 44, compressed) },
    { purpose: 49, label: "Nested SegWit (P2SH-P2WPKH)", type: "p2sh-p2wpkh", address: btcAddressFromKey(privateKeyHex, network, 49, compressed) },
    { purpose: 84, label: "Native SegWit (P2WPKH)", type: "p2wpkh", address: btcAddressFromKey(privateKeyHex, network, 84, compressed) },
    { purpose: 86, label: "Taproot (P2TR)", type: "p2tr", address: btcAddressFromKey(privateKeyHex, network, 86, compressed) }
  ];
}

function btcScriptP2PKH(hash20Hex) {
  return btcHexToBytes("76a914" + hash20Hex + "88ac");
}

function btcScriptP2SH(hash20Hex) {
  return btcHexToBytes("a914" + hash20Hex + "87");
}

function btcScriptP2WPKH(hash20Hex) {
  return btcHexToBytes("0014" + hash20Hex);
}

function btcScriptP2TR(programHex) {
  return btcHexToBytes("5120" + programHex);
}

function btcAddressInfo(address, expectedNetwork) {
  var raw = String(address || "").trim();
  if (!raw) throw new Error("Empty address.");
  if (expectedNetwork) btcNetwork(expectedNetwork);
  var netHint = expectedNetwork || null;
  var bech = decodeBech32Address(raw);
  if (bech && bech.valid) {
    if (!bech.data5 || !bech.data5.length) throw new Error("Bech32 address has no witness data.");
    var version = bech.data5[0];
    var conv = addressConvertBits(bech.data5.slice(1), 5, 8, false);
    if (!conv.ok) throw new Error("Bech32 witness program padding is invalid.");
    var programHex = btcBytesToHex(conv.bytes);
    var net = bech.hrp === "bc" ? "mainnet" : (bech.hrp === "tb" ? "testnet" : null);
    if (!net) throw new Error("Unsupported Bitcoin Bech32 prefix: " + bech.hrp);
    if (netHint && net !== netHint && !(net === "testnet" && expectedNetwork === "signet")) {
      throw new Error("Address network does not match the selected network.");
    }
    var scriptHex;
    var type;
    if (version === 0 && conv.bytes.length === 20) {
      if (bech.encoding !== "bech32") throw new Error("Witness version 0 must use bech32.");
      type = "p2wpkh";
      scriptHex = "0014" + programHex;
    } else if (version === 0 && conv.bytes.length === 32) {
      if (bech.encoding !== "bech32") throw new Error("Witness version 0 must use bech32.");
      type = "p2wsh";
      scriptHex = "0020" + programHex;
    } else if (version === 1 && conv.bytes.length === 32) {
      if (bech.encoding !== "bech32m") throw new Error("Witness version 1 must use bech32m.");
      type = "p2tr";
      scriptHex = "5120" + programHex;
    } else {
      throw new Error("Unsupported Bitcoin witness version or program length.");
    }
    return { address: raw, network: net, type: type, scriptPubKeyHex: scriptHex, programHex: programHex, witnessVersion: version, encoding: bech.encoding };
  }
  var b58 = decodeBase58Check(raw);
  if (!b58.isBase58 || !b58.valid) throw new Error("Not a valid Bitcoin address.");
  if (b58.payload.length !== 21) throw new Error("Unsupported Base58Check Bitcoin address length.");
  var versionByte = b58.payload[0];
  var hashHex = b58.payloadHex.slice(4);
  var network = null;
  var scriptHex2;
  var type2;
  if (versionByte === 0x00) { network = "mainnet"; type2 = "p2pkh"; scriptHex2 = "76a914" + hashHex + "88ac"; }
  else if (versionByte === 0x05) { network = "mainnet"; type2 = "p2sh"; scriptHex2 = "a914" + hashHex + "87"; }
  else if (versionByte === 0x6f) { network = "testnet"; type2 = "p2pkh"; scriptHex2 = "76a914" + hashHex + "88ac"; }
  else if (versionByte === 0xc4) { network = "testnet"; type2 = "p2sh"; scriptHex2 = "a914" + hashHex + "87"; }
  else throw new Error("Unsupported Bitcoin address version byte.");
  if (netHint && network !== netHint && !(network === "testnet" && expectedNetwork === "signet")) {
    throw new Error("Address network does not match the selected network.");
  }
  return { address: raw, network: network, type: type2, scriptPubKeyHex: scriptHex2, hashHex: hashHex, versionByte: versionByte, encoding: "base58check" };
}

function btcScriptPubKeyToAddress(scriptHex, network) {
  var s = String(scriptHex || "").toLowerCase();
  var net = network ? btcNetwork(network) : null;
  if (/^76a914[0-9a-f]{40}88ac$/.test(s)) {
    if (!net || net.p2pkh == null) return null;
    var payload = new Uint8Array(21);
    payload[0] = net.p2pkh;
    payload.set(btcHexToBytes(s.slice(6, 46)), 1);
    return base58CheckFull(payload);
  }
  if (/^a914[0-9a-f]{40}87$/.test(s)) {
    if (!net) return null;
    var payload2 = new Uint8Array(21);
    payload2[0] = net.p2sh;
    payload2.set(btcHexToBytes(s.slice(4, 44)), 1);
    return base58CheckFull(payload2);
  }
  if (/^0014[0-9a-f]{40}$/.test(s)) {
    if (!net) return null;
    var h = Array.from(btcHexToBytes(s.slice(4)));
    return bech32Encode(net.hrp, [0].concat(convertbits(h, 8, 5, true)), false);
  }
  if (/^0020[0-9a-f]{64}$/.test(s)) {
    if (!net) return null;
    var h32 = Array.from(btcHexToBytes(s.slice(4)));
    return bech32Encode(net.hrp, [0].concat(convertbits(h32, 8, 5, true)), false);
  }
  if (/^5120[0-9a-f]{64}$/.test(s)) {
    if (!net) return null;
    var p = Array.from(btcHexToBytes(s.slice(4)));
    return bech32Encode(net.hrp, [1].concat(convertbits(p, 8, 5, true)), true);
  }
  return null;
}

function btcPushData(data) {
  var bytes = data instanceof Uint8Array ? data : btcHexToBytes(data);
  if (bytes.length <= 75) return btcConcat([new Uint8Array([bytes.length]), bytes]);
  if (bytes.length <= 255) return btcConcat([new Uint8Array([0x4c, bytes.length]), bytes]);
  throw new Error("Push data is too large for this helper.");
}

function btcSerializeInputOutpoint(input) {
  return btcConcat([btcHexToBytes(input.txid).reverse(), btcUint32LE(input.vout)]);
}

function btcSerializeOutputs(outputs) {
  var parts = [btcVarInt(outputs.length)];
  for (var i = 0; i < outputs.length; i++) {
    var o = outputs[i];
    parts.push(btcUint64LE(o.value));
    parts.push(btcVarInt(o.scriptPubKey.length));
    parts.push(o.scriptPubKey);
  }
  return btcConcat(parts);
}

function btcSerializeTx(tx, includeWitness) {
  var hasWitness = false;
  for (var w = 0; w < tx.inputs.length; w++) {
    if (tx.inputs[w].witness && tx.inputs[w].witness.length) hasWitness = true;
  }
  var parts = [btcUint32LE(tx.version || 2)];
  if (includeWitness && hasWitness) parts.push(new Uint8Array([0, 1]));
  parts.push(btcVarInt(tx.inputs.length));
  for (var i = 0; i < tx.inputs.length; i++) {
    var input = tx.inputs[i];
    var scriptSig = input.scriptSig || new Uint8Array(0);
    parts.push(btcSerializeInputOutpoint(input));
    parts.push(btcVarInt(scriptSig.length));
    parts.push(scriptSig);
    parts.push(btcUint32LE(input.sequence == null ? 0xffffffff : input.sequence));
  }
  parts.push(btcSerializeOutputs(tx.outputs));
  if (includeWitness && hasWitness) {
    for (var j = 0; j < tx.inputs.length; j++) {
      var wit = tx.inputs[j].witness || [];
      parts.push(btcVarInt(wit.length));
      for (var k = 0; k < wit.length; k++) {
        var item = wit[k] instanceof Uint8Array ? wit[k] : btcHexToBytes(wit[k]);
        parts.push(btcVarInt(item.length));
        parts.push(item);
      }
    }
  }
  parts.push(btcUint32LE(tx.locktime || 0));
  return btcConcat(parts);
}

function btcTxIdFromTx(tx) {
  return btcBytesToHex(btcDoubleSha256(btcSerializeTx(tx, false)).reverse());
}

function btcSighashLegacy(tx, inputIndex, scriptCode, sighashType) {
  var clone = {
    version: tx.version || 2,
    locktime: tx.locktime || 0,
    inputs: tx.inputs.map(function (input, i) {
      return {
        txid: input.txid,
        vout: input.vout,
        sequence: input.sequence == null ? 0xffffffff : input.sequence,
        scriptSig: i === inputIndex ? scriptCode : new Uint8Array(0),
        witness: []
      };
    }),
    outputs: tx.outputs.map(function (o) { return { value: o.value, scriptPubKey: o.scriptPubKey }; })
  };
  var preimage = btcConcat([btcSerializeTx(clone, false), btcUint32LE(sighashType || 1)]);
  return btcDoubleSha256(preimage);
}

function btcSighashBip143(tx, inputIndex, scriptCode, value, sighashType) {
  var i;
  var outpoints = [];
  var sequences = [];
  for (i = 0; i < tx.inputs.length; i++) {
    outpoints.push(btcSerializeInputOutpoint(tx.inputs[i]));
    sequences.push(btcUint32LE(tx.inputs[i].sequence == null ? 0xffffffff : tx.inputs[i].sequence));
  }
  var hashPrevouts = btcDoubleSha256(btcConcat(outpoints));
  var hashSequence = btcDoubleSha256(btcConcat(sequences));
  var hashOutputs = btcDoubleSha256(btcSerializeOutputs(tx.outputs));
  var input = tx.inputs[inputIndex];
  var preimage = btcConcat([
    btcUint32LE(tx.version || 2),
    hashPrevouts,
    hashSequence,
    btcSerializeInputOutpoint(input),
    btcVarInt(scriptCode.length), scriptCode,
    btcUint64LE(value),
    btcUint32LE(input.sequence == null ? 0xffffffff : input.sequence),
    hashOutputs,
    btcUint32LE(tx.locktime || 0),
    btcUint32LE(sighashType || 1)
  ]);
  return btcDoubleSha256(preimage);
}

function btcDerEncodeSignature(rHex, sHex) {
  function intBytes(hex) {
    var b = btcHexToBytes(hex);
    var i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    b = b.slice(i);
    if (b[0] & 0x80) {
      var withZero = new Uint8Array(b.length + 1);
      withZero[0] = 0;
      withZero.set(b, 1);
      b = withZero;
    }
    return btcConcat([new Uint8Array([0x02, b.length]), b]);
  }
  var body = btcConcat([intBytes(rHex), intBytes(sHex)]);
  return btcConcat([new Uint8Array([0x30, body.length]), body]);
}

function btcNormalizeSignature(signature) {
  var n = BigInt(SECP256K1_N);
  var s = BigInt(signature.s);
  if (s > n / 2n) {
    s = n - s;
    var sHex = "0x" + s.toString(16).padStart(64, "0");
    return { r: signature.r, s: sHex };
  }
  return { r: signature.r, s: signature.s };
}

function btcSignatureDerWithHashType(privateKeyHex, digest, sighashType) {
  var sk = new ethers.utils.SigningKey(privateKeyHex);
  var sig = sk.signDigest("0x" + btcBytesToHex(digest));
  var norm = btcNormalizeSignature(sig);
  return btcConcat([btcDerEncodeSignature(norm.r, norm.s), new Uint8Array([sighashType || 1])]);
}

function btcKeyAddressForType(privateKeyHex, network, type, compressed) {
  if (type === "p2pkh") return btcAddressFromKey(privateKeyHex, network, 44, compressed);
  if (type === "p2sh-p2wpkh") return btcAddressFromKey(privateKeyHex, network, 49, compressed);
  if (type === "p2wpkh") return btcAddressFromKey(privateKeyHex, network, 84, compressed);
  if (type === "p2tr") return btcAddressFromKey(privateKeyHex, network, 86, compressed);
  throw new Error("Unsupported input address type: " + type);
}

function btcBuildTxFromRequest(request, options) {
  options = options || {};
  var net = btcNetwork(request.network || "mainnet");
  if (!request.inputs || !request.inputs.length) throw new Error("Signing request has no inputs.");
  if (!request.outputs || !request.outputs.length) throw new Error("Signing request has no outputs.");
  var version = request.version == null ? 2 : request.version;
  if (!Number.isInteger(version) || version < 0 || version > 0xffffffff) throw new Error("Transaction version must be a whole uint32.");
  var locktime = request.locktime == null ? 0 : request.locktime;
  if (!Number.isInteger(locktime) || locktime < 0 || locktime > 0xffffffff) throw new Error("Locktime must be a whole uint32.");
  var totalIn = 0;
  var seenOutpoints = {};
  var inputs = request.inputs.map(function (inp) {
    if (!/^[0-9a-fA-F]{64}$/.test(String(inp.txid || ""))) throw new Error("Input txid must be 64 hex characters.");
    if (!Number.isInteger(inp.vout) || inp.vout < 0 || inp.vout > 0xffffffff) throw new Error("Input vout must be a uint32.");
    if (!Number.isSafeInteger(inp.value) || inp.value <= 0) throw new Error("Input value must be a positive safe integer in satoshis.");
    if (inp.sequence != null && (!Number.isInteger(inp.sequence) || inp.sequence < 0 || inp.sequence > 0xffffffff)) throw new Error("Input sequence must be a uint32.");
    if (["p2pkh", "p2sh-p2wpkh", "p2wpkh"].indexOf(inp.type) === -1) throw new Error("Unsupported input type in this version: " + inp.type);
    var info = btcAddressInfo(inp.address, request.network || "mainnet");
    if (info.type === "p2sh" && inp.type === "p2sh-p2wpkh") {
      if (net.p2sh == null) throw new Error("Missing P2SH parameters.");
    } else if (inp.type === "p2pkh" && info.type !== "p2pkh") {
      throw new Error("Input address type does not match p2pkh.");
    } else if (inp.type === "p2wpkh" && info.type !== "p2wpkh") {
      throw new Error("Input address type does not match p2wpkh.");
    }
    var txid = String(inp.txid).toLowerCase();
    var outpoint = txid + ":" + inp.vout;
    if (seenOutpoints[outpoint]) throw new Error("Signing request contains duplicate input outpoint " + outpoint + ".");
    seenOutpoints[outpoint] = true;
    totalIn += inp.value;
    if (!Number.isSafeInteger(totalIn)) throw new Error("Total input value is too large.");
    return {
      txid: txid,
      vout: inp.vout,
      sequence: inp.sequence == null ? (request.rbf ? 0xfffffffd : 0xffffffff) : inp.sequence,
      scriptSig: new Uint8Array(0),
      witness: [],
      value: inp.value,
      address: inp.address,
      type: inp.type
    };
  });
  var totalOut = 0;
  var outputs = request.outputs.map(function (out) {
    if (!Number.isSafeInteger(out.value) || out.value <= 0) throw new Error("Output value must be a positive safe integer in satoshis.");
    var info = btcAddressInfo(out.address, request.network || "mainnet");
    totalOut += out.value;
    if (!Number.isSafeInteger(totalOut)) throw new Error("Total output value is too large.");
    return { value: out.value, scriptPubKey: btcHexToBytes(info.scriptPubKeyHex), address: out.address, type: info.type };
  });
  if (totalOut >= totalIn) throw new Error("Outputs must leave a positive fee. Inputs: " + totalIn + " sats, outputs: " + totalOut + " sats.");
  return {
    version: version,
    locktime: locktime,
    inputs: inputs,
    outputs: outputs,
    totalIn: totalIn,
    totalOut: totalOut,
    fee: totalIn - totalOut
  };
}

function btcSignTransaction(request, privateKeyHex, options) {
  options = options || {};
  var built = btcBuildTxFromRequest(request, options);
  var net = btcNetwork(request.network || "mainnet");
  var compressed = options.compressed !== false;
  var keyInfo = btcKeyMaterial(privateKeyHex, compressed);
  var pubComp = btcKeyMaterial(privateKeyHex, true).compressedPublicKey;
  var pubUse = compressed ? pubComp : keyInfo.uncompressedPublicKey;
  var tx = { version: built.version, locktime: built.locktime, inputs: built.inputs, outputs: built.outputs };
  for (var i = 0; i < tx.inputs.length; i++) {
    var input = tx.inputs[i];
    var expectedAddress = btcKeyAddressForType(privateKeyHex, request.network || "mainnet", input.type, compressed);
    if (expectedAddress !== input.address) throw new Error("Private key does not match input " + (i + 1) + " address.");
    if (input.type === "p2pkh") {
      var p2pkhInfo = btcAddressInfo(input.address, request.network || "mainnet");
      var scriptCode = btcScriptP2PKH(p2pkhInfo.hashHex);
      var digestLegacy = btcSighashLegacy(tx, i, scriptCode, 1);
      var sigLegacy = btcSignatureDerWithHashType(privateKeyHex, digestLegacy, 1);
      input.scriptSig = btcConcat([btcPushData(sigLegacy), btcPushData(pubUse)]);
      input.witness = [];
    } else {
      if (!compressed) throw new Error("A compressed key is required for SegWit inputs.");
      var hash160Hex = toHex(ethers.utils.arrayify(ethers.utils.ripemd160(ethers.utils.sha256(pubComp))));
      var scriptCodeSegwit = btcHexToBytes("1976a914" + hash160Hex + "88ac");
      var digestSegwit = btcSighashBip143(tx, i, scriptCodeSegwit, input.value, 1);
      var sigSegwit = btcSignatureDerWithHashType(privateKeyHex, digestSegwit, 1);
      if (input.type === "p2sh-p2wpkh") {
        var redeem = btcHexToBytes("0014" + hash160Hex);
        input.scriptSig = btcPushData(redeem);
      } else {
        input.scriptSig = new Uint8Array(0);
      }
      input.witness = [sigSegwit, btcHexToBytes(pubComp)];
    }
  }
  var rawBytes = btcSerializeTx(tx, true);
  var rawHex = btcBytesToHex(rawBytes);
  var baseBytes = btcSerializeTx(tx, false).length;
  var txid = btcTxIdFromTx(tx);
  return {
    rawTx: rawHex,
    txid: txid,
    fee: built.fee,
    vsize: Math.ceil((baseBytes * 3 + rawBytes.length) / 4),
    totalIn: built.totalIn,
    totalOut: built.totalOut,
    inputs: tx.inputs.length,
    outputs: tx.outputs.map(function (o) { return { address: o.address, value: o.value }; })
  };
}

function btcParseRawTx(rawHex) {
  var bytes = btcHexToBytes(String(rawHex || "").trim());
  if (bytes.length < 10) throw new Error("Transaction data is too short.");
  var state = { pos: 0 };
  var version = btcReadUint32LE(bytes, state);
  var segwit = false;
  if (state.pos + 2 <= bytes.length && bytes[state.pos] === 0 && bytes[state.pos + 1] === 1) {
    segwit = true;
    state.pos += 2;
  }
  var inputCount = btcReadVarInt(bytes, state);
  if (inputCount === 0 || inputCount > 100000) throw new Error("Invalid input count.");
  var inputs = [];
  for (var i = 0; i < inputCount; i++) {
    var txidBytes = btcReadBytes(bytes, state, 32);
    var txid = btcBytesToHex(new Uint8Array(txidBytes).reverse());
    var vout = btcReadUint32LE(bytes, state);
    var scriptLen = btcReadVarInt(bytes, state);
    var scriptSig = btcReadBytes(bytes, state, scriptLen);
    var sequence = btcReadUint32LE(bytes, state);
    inputs.push({
      txid: txid,
      vout: vout,
      scriptSig: new Uint8Array(scriptSig),
      sequence: sequence,
      witness: []
    });
  }
  var outputCount = btcReadVarInt(bytes, state);
  if (outputCount === 0 || outputCount > 100000) throw new Error("Invalid output count.");
  var outputs = [];
  for (var j = 0; j < outputCount; j++) {
    var value = btcReadUint64LE(bytes, state);
    var outScriptLen = btcReadVarInt(bytes, state);
    var scriptPubKey = new Uint8Array(btcReadBytes(bytes, state, outScriptLen));
    outputs.push({ value: value, scriptPubKey: scriptPubKey });
  }
  if (segwit) {
    for (var k = 0; k < inputCount; k++) {
      var itemCount = btcReadVarInt(bytes, state);
      var witness = [];
      for (var n = 0; n < itemCount; n++) {
        var itemLen = btcReadVarInt(bytes, state);
        witness.push(new Uint8Array(btcReadBytes(bytes, state, itemLen)));
      }
      inputs[k].witness = witness;
    }
  }
  var locktime = btcReadUint32LE(bytes, state);
  if (state.pos !== bytes.length) throw new Error("Transaction has extra bytes after locktime.");
  var txForId = { version: version, locktime: locktime, inputs: inputs, outputs: outputs };
  var txid2 = btcTxIdFromTx(txForId);
  var baseLen = btcSerializeTx(txForId, false).length;
  var weight = baseLen * 3 + bytes.length;
  return {
    version: version,
    locktime: locktime,
    segwit: segwit,
    inputs: inputs,
    outputs: outputs,
    txid: txid2,
    rawHex: btcBytesToHex(bytes),
    size: bytes.length,
    vsize: Math.ceil(weight / 4)
  };
}

function btcEstimateVsize(inputs, outputs) {
  var total = 10;
  for (var i = 0; i < inputs.length; i++) {
    var t = inputs[i].type || inputs[i];
    if (t === "p2pkh") total += 148;
    else if (t === "p2sh-p2wpkh") total += 91;
    else if (t === "p2wpkh") total += 68;
    else if (t === "p2tr") total += 58;
    else throw new Error("Unknown input type for size estimate: " + t);
  }
  for (var j = 0; j < outputs.length; j++) {
    var out = outputs[j];
    var address = typeof out === "string" ? out : out.address;
    var info = btcAddressInfo(address);
    if (info.type === "p2pkh") total += 34;
    else if (info.type === "p2sh") total += 32;
    else if (info.type === "p2wpkh") total += 31;
    else if (info.type === "p2tr") total += 43;
    else if (info.type === "p2wsh") total += 43;
    else total += 44;
  }
  return total;
}

function btcFormatSats(sats) {
  if (!Number.isInteger(sats)) return String(sats);
  var sign = sats < 0 ? "-" : "";
  var v = Math.abs(sats);
  var whole = Math.floor(v / 100000000);
  var frac = String(v % 100000000).padStart(8, "0");
  return sign + whole + "." + frac + " BTC";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BTC_NETWORKS: BTC_NETWORKS,
    btcNetwork: btcNetwork,
    btcDecodeWif: btcDecodeWif,
    btcParsePrivateKeyInput: btcParsePrivateKeyInput,
    btcAddressFromKey: btcAddressFromKey,
    btcAddressFormats: btcAddressFormats,
    btcAddressInfo: btcAddressInfo,
    btcScriptPubKeyToAddress: btcScriptPubKeyToAddress,
    btcSerializeTx: btcSerializeTx,
    btcParseRawTx: btcParseRawTx,
    btcTxIdFromTx: btcTxIdFromTx,
    btcBuildTxFromRequest: btcBuildTxFromRequest,
    btcSignTransaction: btcSignTransaction,
    btcEstimateVsize: btcEstimateVsize,
    btcFormatSats: btcFormatSats
  };
}
