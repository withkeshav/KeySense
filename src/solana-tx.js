/* Minimal offline Solana legacy transaction serializer and signer.
 * Scope: one SystemProgram transfer for one signer, no network, no storage,
 * no new dependency. Uses the existing Base58 encoder and vendored tweetnacl.
 * Every public helper is pure and testable in Node. */

var SOLANA_SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
var SOLANA_BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
var SOLANA_BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function solanaBytesEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function solanaHexToBytes(hex) {
  var clean = String(hex || "").replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2 !== 0) return null;
  var out = new Uint8Array(clean.length / 2);
  for (var i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/* Strict Base58 decoding. Unlike address-decoder's Base58Check path, this
 * returns raw bytes and leaves exact-length checks to the caller. */
function solanaStrictBase58Decode(str) {
  if (typeof str !== "string" || !str.length) return null;
  if (str.length > 128) return null;
  if (/\s|[0OIl]/.test(str)) return null;
  var n = BigInt(0);
  var base = BigInt(58);
  for (var i = 0; i < str.length; i++) {
    var v = SOLANA_BASE58_ALPHABET.indexOf(str.charAt(i));
    if (v < 0) return null;
    n = n * base + BigInt(v);
  }
  var hex = n.toString(16);
  if (hex === "0") hex = "";
  if (hex.length % 2) hex = "0" + hex;
  var body = hex ? solanaHexToBytes(hex) : new Uint8Array(0);
  if (!body) return null;
  var leading = 0;
  while (leading < str.length && str.charAt(leading) === "1") leading++;
  var out = new Uint8Array(leading + body.length);
  out.set(body, leading);
  return out;
}

function solanaDecodeExact32(value, label) {
  var decoded = solanaStrictBase58Decode(value);
  if (!decoded || decoded.length !== 32) {
    throw new Error((label || "Public key") + " must be a Base58 string that decodes to exactly 32 bytes.");
  }
  return decoded;
}

function solanaBytesToBase64(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i];
    var b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    var b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += SOLANA_BASE64_ALPHABET.charAt(b0 >> 2);
    out += SOLANA_BASE64_ALPHABET.charAt(((b0 & 3) << 4) | (b1 >> 4));
    out += i + 1 < bytes.length ? SOLANA_BASE64_ALPHABET.charAt(((b1 & 15) << 2) | (b2 >> 6)) : "=";
    out += i + 2 < bytes.length ? SOLANA_BASE64_ALPHABET.charAt(b2 & 63) : "=";
  }
  return out;
}

function solanaConcatBytes(parts) {
  var total = 0;
  for (var i = 0; i < parts.length; i++) total += parts[i].length;
  var out = new Uint8Array(total);
  var at = 0;
  for (var j = 0; j < parts.length; j++) { out.set(parts[j], at); at += parts[j].length; }
  return out;
}

function solanaShortVec(n) {
  if (!Number.isInteger(n) || n < 0 || n >= 128) {
    throw new Error("Unsupported Solana shortvec length in the minimal serializer.");
  }
  return new Uint8Array([n]);
}

function solanaUint64LE(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("Lamports must be a safe non-negative integer.");
  var low = n % 4294967296;
  var high = Math.floor(n / 4294967296);
  var out = new Uint8Array(8);
  for (var i = 0; i < 4; i++) { out[i] = low % 256; low = Math.floor(low / 256); }
  for (var j = 0; j < 4; j++) { out[4 + j] = high % 256; high = Math.floor(high / 256); }
  return out;
}

function solanaParseLamports(value) {
  var raw;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error("Lamports must be a whole number greater than zero and no more than 9007199254740991.");
    }
    raw = String(value);
  } else if (typeof value === "string") {
    raw = value;
  } else {
    throw new Error("Lamports must be a whole number greater than zero and no more than 9007199254740991.");
  }
  if (!/^(0|[1-9][0-9]*)$/.test(raw)) {
    throw new Error("Lamports must be a whole number greater than zero and no more than 9007199254740991.");
  }
  var n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new Error("Lamports must be a whole number greater than zero and no more than 9007199254740991.");
  }
  return n;
}

function solanaDecodeSecretKey(input) {
  var naclGlobal = (typeof globalThis !== "undefined" && globalThis.nacl) ||
    (typeof window !== "undefined" && window.nacl) || null;
  if (!naclGlobal || !naclGlobal.sign || typeof naclGlobal.sign.keyPair.fromSeed !== "function") {
    throw new Error("TweetNaCl is not loaded, so Solana signing cannot run.");
  }
  var raw = String(input == null ? "" : input).trim();
  if (!raw) throw new Error("Enter a 32-byte seed hex key or a 64-byte secret key in Base58.");
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(raw)) {
    var seed = solanaHexToBytes(raw);
    if (!seed || seed.length !== 32) throw new Error("Seed hex must be 32 bytes.");
    var seedPair = naclGlobal.sign.keyPair.fromSeed(seed);
    return {
      secretKey: seedPair.secretKey,
      publicKey: seedPair.publicKey,
      feePayer: base58Encode(seedPair.publicKey),
      inputKind: "32-byte seed hex"
    };
  }
  var decoded = solanaStrictBase58Decode(raw);
  if (!decoded) {
    throw new Error("Secret key must be 64 bytes in Base58 or 32-byte seed hex. Check the characters and try again.");
  }
  if (decoded.length === 64) {
    var firstSeed = decoded.slice(0, 32);
    var expected = naclGlobal.sign.keyPair.fromSeed(firstSeed);
    if (!solanaBytesEqual(decoded.slice(32, 64), expected.publicKey)) {
      throw new Error("The 64-byte secret key's public half does not match its seed. Refusing to sign.");
    }
    return {
      secretKey: decoded,
      publicKey: expected.publicKey,
      feePayer: base58Encode(expected.publicKey),
      inputKind: "64-byte secret Base58"
    };
  }
  if (decoded.length === 32) {
    throw new Error("A Base58 key that decodes to 32 bytes is ambiguous here. Use 32-byte seed hex or the 64-byte secret key in Base58.");
  }
  throw new Error("Secret key must decode to 64 bytes, or be given as 32-byte seed hex.");
}

function solanaBuildSystemTransferMessage(feePayerBytes, recipientBytes, blockhashBytes, lamports) {
  var systemProgram = new Uint8Array(32); /* 111... encodes 32 zero bytes */
  var keys = solanaConcatBytes([feePayerBytes, recipientBytes, systemProgram]);
  var header = new Uint8Array([1, 0, 1]);
  return solanaConcatBytes([
    header,
    solanaShortVec(3),
    keys,
    blockhashBytes,
    solanaShortVec(1),
    new Uint8Array([2]),             /* program id index 2 */
    solanaShortVec(2),               /* account index count */
    new Uint8Array([0, 1]),          /* fee payer, recipient */
    solanaShortVec(12),              /* instruction data length */
    new Uint8Array([2, 0, 0, 0]),    /* SystemInstruction::Transfer = 2 (u32 LE) */
    solanaUint64LE(lamports)
  ]);
}

function solanaPrepareSystemTransfer(request, secretInput) {
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw new Error("Solana request must be an object.");
  }
  var allowed = ["recentBlockhash", "recipient", "lamports", "feePayer"];
  Object.keys(request).forEach(function (key) {
    if (allowed.indexOf(key) === -1) throw new Error("Unsupported Solana request field: " + key + ".");
  });
  var keyInfo = solanaDecodeSecretKey(secretInput);
  if (request.feePayer !== undefined) {
    var suppliedPayer = solanaDecodeExact32(request.feePayer, "Fee payer public key");
    if (!solanaBytesEqual(suppliedPayer, keyInfo.publicKey)) {
      throw new Error("Fee payer does not match the signing key. Refusing to sign.");
    }
  }
  if (typeof request.recentBlockhash !== "string" || !request.recentBlockhash.length) {
    throw new Error("Enter a recent blockhash in Base58.");
  }
  var blockhashBytes = solanaDecodeExact32(request.recentBlockhash, "Recent blockhash");
  if (typeof request.recipient !== "string" || !request.recipient.length) {
    throw new Error("Enter a recipient public key in Base58.");
  }
  var recipientBytes = solanaDecodeExact32(request.recipient, "Recipient public key");
  if (solanaBytesEqual(keyInfo.publicKey, recipientBytes)) {
    throw new Error("This practice page uses two different accounts: recipient must be different from the fee payer.");
  }
  var lamports = solanaParseLamports(request.lamports);
  var messageBytes = solanaBuildSystemTransferMessage(keyInfo.publicKey, recipientBytes, blockhashBytes, lamports);
  return {
    feePayer: keyInfo.feePayer,
    recipient: request.recipient,
    recentBlockhash: request.recentBlockhash,
    lamports: lamports,
    messageBytes: messageBytes,
    messageBase64: solanaBytesToBase64(messageBytes),
    publicKeyBytes: keyInfo.publicKey
  };
}

function solanaSignSystemTransfer(request, secretInput) {
  var prepared = solanaPrepareSystemTransfer(request, secretInput);
  var keyInfo = solanaDecodeSecretKey(secretInput);
  var naclGlobal = globalThis.nacl || (typeof window !== "undefined" ? window.nacl : null);
  if (!naclGlobal || !naclGlobal.sign || typeof naclGlobal.sign.detached !== "function") {
    throw new Error("TweetNaCl is not loaded, so Solana signing cannot run.");
  }
  var signature = naclGlobal.sign.detached(prepared.messageBytes, keyInfo.secretKey);
  if (typeof naclGlobal.sign.detached.verify === "function" &&
      !naclGlobal.sign.detached.verify(prepared.messageBytes, signature, prepared.publicKeyBytes)) {
    throw new Error("Solana signature verification failed.");
  }
  var wire = solanaConcatBytes([new Uint8Array([1]), signature, prepared.messageBytes]);
  return {
    feePayer: prepared.feePayer,
    recipient: prepared.recipient,
    recentBlockhash: prepared.recentBlockhash,
    lamports: prepared.lamports,
    messageBase64: prepared.messageBase64,
    signatureBase58: base58Encode(signature),
    transactionBase64: solanaBytesToBase64(wire)
  };
}
