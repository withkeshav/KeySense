/* Local public-address decoder.
 *
 * Reads only the string you give it. No explorer, no balance lookup, no
 * network request. Checksum checks reuse the same Base58 and Bech32 constants
 * as src/crypto-utils.js. */
var ADDRESS_BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function addressBase58DecodeToBytes(str) {
  if (typeof str !== "string" || !str.length) return null;
  var n = BigInt(0);
  var base = BigInt(58);
  for (var i = 0; i < str.length; i++) {
    var v = ADDRESS_BASE58_ALPHABET.indexOf(str.charAt(i));
    if (v < 0) return null;
    n = n * base + BigInt(v);
  }
  var hex = n.toString(16);
  if (hex === "0") hex = "";
  if (hex.length % 2) hex = "0" + hex;
  var body = hex ? ethers.utils.arrayify("0x" + hex) : new Uint8Array(0);
  var leading = 0;
  while (leading < str.length && str.charAt(leading) === "1") leading++;
  var out = new Uint8Array(leading + body.length);
  out.set(body, leading);
  return out;
}

function addressBytesEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function decodeBase58Check(address) {
  var raw = addressBase58DecodeToBytes(String(address || "").trim());
  if (!raw) return { isBase58: false, valid: false, raw: null, reason: "Not Base58 characters" };
  if (raw.length < 5) return { isBase58: true, valid: false, raw: raw, reason: "Too short for Base58Check" };
  var payload = raw.subarray(0, raw.length - 4);
  var checksum = raw.subarray(raw.length - 4);
  var expected = doubleSha256Bytes(payload).subarray(0, 4);
  var valid = addressBytesEqual(checksum, expected);
  return {
    isBase58: true,
    valid: valid,
    raw: raw,
    payload: payload,
    payloadHex: "0x" + toHex(payload),
    version: payload.length ? payload[0] : null,
    reason: valid ? null : "Checksum does not match"
  };
}

function addressConvertBits(data, frombits, tobits, pad) {
  var acc = 0, bits = 0, ret = [], maxv = (1 << tobits) - 1;
  for (var i = 0; i < data.length; i++) {
    var v = data[i];
    if (v < 0 || (v >> frombits) !== 0) return { bytes: [], ok: false, reason: "Value out of range" };
    acc = (acc << frombits) | v;
    bits += frombits;
    while (bits >= tobits) {
      bits -= tobits;
      ret.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) ret.push((acc << (tobits - bits)) & maxv);
  } else if (bits >= frombits || ((acc << (tobits - bits)) & maxv)) {
    return { bytes: ret, ok: false, reason: "Invalid padding" };
  }
  return { bytes: ret, ok: true };
}

function decodeBech32Address(address) {
  var input = String(address || "").trim();
  if (!input) return { isBech32: false, valid: false, reason: "Empty" };
  var hasLower = /[a-z]/.test(input);
  var hasUpper = /[A-Z]/.test(input);
  var pos = input.toLowerCase().lastIndexOf("1");
  var looksLike = pos > 0 && pos + 7 <= input.length && /^[a-zA-Z0-9]+$/.test(input);
  if (!looksLike) return { isBech32: false, valid: false, reason: "Not a bech32 pattern" };
  if (hasLower && hasUpper) return { isBech32: true, valid: false, hrp: input.slice(0, pos).toLowerCase(), reason: "Mixed case is not allowed in bech32" };
  var low = input.toLowerCase();
  var hrp = low.slice(0, pos);
  var dataPart = low.slice(pos + 1);
  if (hrp.length < 1 || hrp.length > 83) return { isBech32: true, valid: false, hrp: hrp, reason: "Invalid HRP length" };
  for (var h = 0; h < hrp.length; h++) {
    var code = hrp.charCodeAt(h);
    if (code < 33 || code > 126) return { isBech32: true, valid: false, hrp: hrp, reason: "Invalid HRP character" };
  }
  var data = [];
  for (var i = 0; i < dataPart.length; i++) {
    var idx = BECH32_CHARS.indexOf(dataPart.charAt(i));
    if (idx < 0) return { isBech32: true, valid: false, hrp: hrp, reason: "Invalid bech32 character" };
    data.push(idx);
  }
  if (data.length < 6) return { isBech32: true, valid: false, hrp: hrp, reason: "Data part is too short" };
  var mod = bech32Polymod(bech32HrpExpand(hrp).concat(data));
  var encoding = mod === 1 ? "bech32" : (mod === BECH32M_CONST ? "bech32m" : null);
  if (!encoding) return { isBech32: true, valid: false, hrp: hrp, encoding: null, reason: "Bech32 checksum does not match" };
  var payload5 = data.slice(0, data.length - 6);
  return {
    isBech32: true,
    valid: true,
    hrp: hrp,
    encoding: encoding,
    data5: payload5,
    reason: null
  };
}

function addressBech32Network(hrp) {
  if (hrp === "bc") return "Bitcoin mainnet";
  if (hrp === "tb") return "Bitcoin testnet";
  if (hrp === "bcrt") return "Bitcoin regtest";
  if (hrp === "ltc") return "Litecoin mainnet";
  if (hrp === "cosmos") return "Cosmos";
  return "Unknown HRP (" + hrp + ")";
}

function inspectAddress(input) {
  var raw = String(input == null ? "" : input).trim();
  if (!raw) {
    return { ok: false, title: "Enter a public address", summary: "Paste a public address to inspect its format and checksum.", rows: [], notes: [] };
  }
  if (raw.length > 200) {
    return { ok: false, title: "Input is too long", summary: "An address is much shorter than this. Check that you pasted only the address.", rows: [], notes: [] };
  }

  if (/^0x[0-9a-fA-F]{40}$/.test(raw)) {
    var hasLower = /[a-f]/.test(raw.slice(2));
    var hasUpper = /[A-F]/.test(raw.slice(2));
    var checksum = "not checked (all one case)";
    if (hasLower && hasUpper) {
      try {
        var checksummed = ethers.utils.getAddress(raw);
        checksum = raw.slice(2) === checksummed.slice(2) ? "valid (EIP-55 mixed-case checksum)" : "invalid mixed-case checksum";
      } catch (e) {
        checksum = "invalid mixed-case checksum";
      }
    }
    var evmOk = checksum.indexOf("invalid") === -1;
    return {
      ok: evmOk,
      title: evmOk ? "EVM hex address" : "EVM address with a checksum problem",
      summary: evmOk ? "This is a 20-byte EVM address on Ethereum-compatible chains." : "The text has 20 bytes, but the mixed-case EIP-55 checksum does not match.",
      rows: [
        { label: "Format", value: "0x + 20 bytes hex" },
        { label: "Network", value: "EVM chains (Ethereum and compatible networks)" },
        { label: "Address type", value: "Account address" },
        { label: "Prefix", value: "0x" },
        { label: "Checksum", value: checksum }
      ],
      notes: [
        "The same address text can be used on several EVM networks. The network is chosen when you send or receive, not by the address.",
        "An all-upper or all-lower address is accepted as the same 20 bytes; mixed-case letters carry the EIP-55 checksum.",
        "This page does not look up balances, owners or transactions."
      ]
    };
  }
  if (/^0x/i.test(raw)) {
    return { ok: false, title: "Not a complete EVM address", summary: "An EVM address is 0x followed by 40 hex characters.", rows: [], notes: [] };
  }

  var bech = decodeBech32Address(raw);
  if (bech.isBech32 && bech.valid) {
    var net = addressBech32Network(bech.hrp);
    var rows = [
      { label: "Format", value: "Bech32 (" + bech.encoding + ")" },
      { label: "Network", value: net },
      { label: "Prefix / HRP", value: bech.hrp },
      { label: "Checksum", value: "valid (" + bech.encoding + ")" }
    ];
    var notes = [];
    var type = "Bech32 address";
    var ok = true;
    var summary = "The Bech32 checksum is valid for the " + bech.hrp + " prefix.";
    var witnessHrps = { bc: true, tb: true, bcrt: true, ltc: true };
    if (witnessHrps[bech.hrp]) {
      if (!bech.data5.length) {
        ok = false;
        type = "Witness address with no version";
      } else {
        var version = bech.data5[0];
        var conv = addressConvertBits(bech.data5.slice(1), 5, 8, false);
        if (!conv.ok) {
          ok = false;
          type = "Invalid witness program";
          notes.push("The witness data does not decode cleanly to bytes.");
        } else {
          var programLen = conv.bytes.length;
          if (version === 0 && programLen === 20) type = "P2WPKH (Native SegWit)";
          else if (version === 0 && programLen === 32) type = "P2WSH (Native SegWit script)";
          else if (version === 1 && programLen === 32) type = "P2TR (Taproot)";
          else type = "SegWit witness version " + version + " (" + programLen + "-byte program)";
          var expectedEncoding = version === 0 ? "bech32" : "bech32m";
          if (bech.encoding !== expectedEncoding) {
            ok = false;
            notes.push("Witness version " + version + " should use " + expectedEncoding + ", not " + bech.encoding + ".");
          }
          rows.push({ label: "Address type", value: type });
          rows.push({ label: "Witness version", value: String(version) });
          rows.push({ label: "Program length", value: programLen + " bytes" });
          summary = ok
            ? "This is a " + type + " address on " + net + "."
            : "The checksum is valid, but the witness version and encoding do not match the standard.";
        }
      }
    } else if (bech.hrp === "cosmos") {
      var cosmosConv = addressConvertBits(bech.data5, 5, 8, false);
      if (!cosmosConv.ok) {
        ok = false;
        type = "Invalid payload padding";
        notes.push("The Bech32 data does not decode cleanly to bytes.");
      } else {
        type = "Cosmos account address (" + cosmosConv.bytes.length + " bytes)";
        rows.push({ label: "Address type", value: type });
        rows.push({ label: "Payload length", value: cosmosConv.bytes.length + " bytes" });
        summary = "Valid cosmos-prefixed Bech32 address.";
        if (cosmosConv.bytes.length !== 20) notes.push("Standard Cosmos account addresses carry 20 bytes; this one has " + cosmosConv.bytes.length + ".");
      }
    } else {
      var otherConv = addressConvertBits(bech.data5, 5, 8, false);
      if (otherConv.ok) {
        rows.push({ label: "Address type", value: "Bech32 payload (" + otherConv.bytes.length + " bytes)" });
      }
      notes.push("This tool does not map the " + bech.hrp + " prefix to a chain name.");
    }
    notes.push("This page does not look up balances, owners or transactions.");
    return { ok: ok, title: type, summary: summary, rows: rows, notes: notes };
  }
  if (bech.isBech32 && !bech.valid && /^(bc|tb|bcrt|ltc|cosmos)1/i.test(raw)) {
    return {
      ok: false,
      title: bech.reason === "Bech32 checksum does not match" ? "Bech32 checksum does not match" : "Bech32 address problem",
      summary: bech.reason === "Bech32 checksum does not match"
        ? "The characters have a Bech32 shape, but the checksum fails. A typo or damaged address is likely."
        : bech.reason,
      rows: [{ label: "Format", value: "Bech32-like" }, { label: "Prefix / HRP", value: bech.hrp || "unknown" }, { label: "Checksum", value: bech.reason === "Bech32 checksum does not match" ? "invalid" : "not checked" }],
      notes: bech.reason === "Mixed case is not allowed in bech32" ? ["Bech32 addresses must be all lower case or all upper case, not mixed."] : []
    };
  }

  var b58 = decodeBase58Check(raw);
  if (b58.isBase58) {
    if (!b58.valid) {
      if (b58.raw && b58.raw.length === 32) {
        return {
          ok: true,
          title: "Solana address",
          summary: "Base58 of a 32-byte Ed25519 public key. Solana addresses have no checksum.",
          rows: [
            { label: "Format", value: "Base58, no checksum" },
            { label: "Network", value: "Solana" },
            { label: "Address type", value: "Ed25519 public key (32 bytes)" },
            { label: "Prefix", value: "None fixed" },
            { label: "Checksum", value: "none (Solana addresses do not include a checksum)" }
          ],
          notes: [
            "A changed character can still decode to a different 32-byte value, so copy Solana addresses carefully.",
            "This page does not look up balances, owners or transactions."
          ]
        };
      }
      return {
        ok: false,
        title: "Base58 checksum does not match",
        summary: "The characters decode as Base58Check, but the checksum fails. A typo or damaged address is likely.",
        rows: [
          { label: "Format", value: "Base58Check-like" },
          { label: "Checksum", value: "invalid" }
        ],
        notes: []
      };
    }
    var version = b58.version;
    var payload = b58.payload || new Uint8Array(0);
    var baseRows = [];
    var baseNotes = ["This page does not look up balances, owners or transactions."];
    var title = "Base58Check address";
    var summary = "The Base58Check checksum is valid.";
    var network = "Unknown version byte";
    var type = "Base58Check payload";
    var prefix = "version 0x" + (version == null ? "??" : version.toString(16).padStart(2, "0"));
    var known = true;
    if (version === 0x00 && payload.length === 21) {
      title = "Bitcoin Legacy address (P2PKH)";
      network = "Bitcoin mainnet";
      type = "P2PKH (Legacy)";
      prefix = "1";
    } else if (version === 0x05 && payload.length === 21) {
      title = "Bitcoin P2SH address";
      network = "Bitcoin mainnet";
      type = "P2SH (wrapped SegWit or multisig)";
      prefix = "3";
      baseNotes.push("A 3-prefix shows a P2SH address. It does not distinguish wrapped SegWit from multisig or another script.");
    } else if (version === 0x30 && payload.length === 21) {
      title = "Litecoin Legacy address (P2PKH)";
      network = "Litecoin mainnet";
      type = "P2PKH (Legacy)";
      prefix = "L";
    } else if (version === 0x32 && payload.length === 21) {
      title = "Litecoin P2SH address";
      network = "Litecoin mainnet";
      type = "P2SH";
      prefix = "M";
    } else if (version === 0x1e && payload.length === 21) {
      title = "Dogecoin Legacy address (P2PKH)";
      network = "Dogecoin mainnet";
      type = "P2PKH (Legacy)";
      prefix = "D";
    } else if (version === 0x16 && payload.length === 21) {
      title = "Dogecoin P2SH address";
      network = "Dogecoin mainnet";
      type = "P2SH";
      prefix = "A or 9";
    } else if (version === 0x41 && payload.length === 21) {
      title = "Tron account address";
      network = "Tron mainnet";
      type = "Account address (Base58Check)";
      prefix = "T";
      baseNotes.push("Tron uses secp256k1 like Ethereum, but shows the address as Base58Check starting with T.");
    } else if ((version === 0x80 || version === 0xb0 || version === 0x9e) && (payload.length === 33 || payload.length === 34)) {
      return {
        ok: false,
        title: "This looks like a WIF private key",
        summary: "That is a secret, not a public address. Do not share it. If it was a real key, treat it as exposed.",
        rows: [{ label: "Format", value: "Base58Check (private-key length)" }, { label: "Payload length", value: payload.length + " bytes" }],
        notes: ["This page never uploads inputs, but deleting the text still cannot undo a copy you shared elsewhere."]
      };
    } else {
      known = false;
      network = "Unknown version byte";
      type = "Base58Check payload (" + payload.length + " bytes)";
      baseNotes.push("This tool does not map version byte 0x" + (version == null ? "??" : version.toString(16).padStart(2, "0")) + " to a chain.");
    }
    baseRows = [
      { label: "Format", value: "Base58Check" },
      { label: "Network", value: network },
      { label: "Address type", value: type },
      { label: "Prefix", value: prefix },
      { label: "Checksum", value: "valid (double SHA-256, 4 bytes)" }
    ];
    return { ok: true, title: title, summary: known ? summary : "The Base58Check checksum is valid, but the version byte is not mapped here.", rows: baseRows, notes: baseNotes };
  }

  if (bech.isBech32 && !bech.valid) {
    return {
      ok: false,
      title: bech.reason === "Bech32 checksum does not match" ? "Bech32 checksum does not match" : "Bech32 address problem",
      summary: bech.reason === "Bech32 checksum does not match"
        ? "The characters have a Bech32 shape, but the checksum fails. A typo or damaged address is likely."
        : bech.reason,
      rows: [{ label: "Format", value: "Bech32-like" }, { label: "Prefix / HRP", value: bech.hrp || "unknown" }],
      notes: ["This tool maps the bc, tb, bcrt, ltc and cosmos prefixes to networks."]
    };
  }

  return {
    ok: false,
    title: "Not a recognised public address",
    summary: "This does not match the EVM, Bech32, Base58Check or Solana formats this page knows.",
    rows: [],
    notes: ["Check that you pasted only the public address and no extra text."]
  };
}
