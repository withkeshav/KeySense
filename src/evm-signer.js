/* Pure offline EVM signing helpers. Uses the vendored ethers 5.8.0.
 * Only legacy (type 0) and EIP-1559 (type 2) transactions are accepted.
 * All validation happens before ethers sees the transaction, because ethers
 * silently ignores unsupported extra fields on signing. */

function evmSignerIsPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function evmSignerInvalidKeyMessage() {
  return "An EVM key is 32 bytes of hex. A WIF key is a Bitcoin format.";
}

function evmSignerValidateKey(input) {
  var raw = String(input == null ? "" : input).trim();
  if (!raw) throw new Error("Enter a 64-character hex EVM private key.");
  if (/^[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(raw)) {
    throw new Error(evmSignerInvalidKeyMessage());
  }
  if (!/^(0[xX])?[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error("A private key must be 64 hex characters, with an optional 0x prefix. Do not paste a seed phrase or WIF key.");
  }
  var hex = /^0[xX]/.test(raw) ? raw : "0x" + raw;
  try {
    var wallet = new ethers.Wallet(hex);
    return { privateKeyHex: wallet.privateKey, address: wallet.address };
  } catch (err) {
    throw new Error("This is not a valid secp256k1 private key.");
  }
}

function evmSignerParseUint(value, label, options) {
  options = options || {};
  var raw;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
      throw new Error(label + " must be a whole non-negative number.");
    }
    raw = String(value);
  } else if (typeof value === "string") {
    raw = value;
  } else {
    throw new Error(label + " must be a whole non-negative number.");
  }
  if (!/^(0|[1-9][0-9]*)$/.test(raw)) {
    throw new Error(label + " must be a whole non-negative number with no spaces, signs, decimals or exponent notation.");
  }
  var bn = ethers.BigNumber.from(raw, 10);
  if (bn.gt(ethers.constants.MaxUint256)) throw new Error(label + " is too large.");
  if (options.positive && bn.isZero()) throw new Error(label + " must be greater than zero.");
  if (options.maxSafe) {
    var safeMax = ethers.BigNumber.from(String(Number.MAX_SAFE_INTEGER));
    if (bn.gt(safeMax)) throw new Error(label + " is too large for this browser signer.");
  }
  return bn;
}

function evmSignerNormalizeRequest(raw, options) {
  options = options || {};
  if (!evmSignerIsPlainObject(raw)) throw new Error("EVM transaction request must be an object.");
  if (Object.prototype.hasOwnProperty.call(raw, "authorizationList")) {
    throw new Error("This page does not sign EIP-7702 delegation (type 4). That can hand control of an account to a contract.");
  }
  if (Object.prototype.hasOwnProperty.call(raw, "accessList")) {
    throw new Error("Access lists are not supported in this offline signer.");
  }
  var allowed = ["type", "chainId", "nonce", "to", "value", "gasLimit", "data", "gasPrice", "maxFeePerGas", "maxPriorityFeePerGas"];
  Object.keys(raw).forEach(function (key) {
    if (allowed.indexOf(key) === -1) throw new Error("Unsupported transaction field: " + key + ".");
  });
  var type = raw.type;
  if (type === "0" || type === "1" || type === "2" || type === "3" || type === "4") type = Number(type);
  if (type === 4) {
    throw new Error("This page does not sign EIP-7702 delegation (type 4). That can hand control of an account to a contract.");
  }
  if (type !== 0 && type !== 2) {
    throw new Error("Only legacy (type 0) and EIP-1559 (type 2) transactions are supported.");
  }

  var chainIdBn = evmSignerParseUint(raw.chainId, "Chain ID", { positive: true, maxSafe: true });
  var chainId = chainIdBn.toNumber();
  if (chainId === 1 && options.mainnetUnlocked !== true) {
    throw new Error("Ethereum mainnet (chain ID 1) is locked. Tick Show mainnet options before using it.");
  }
  if (options.expectedChainId !== undefined && options.expectedChainId !== null && options.expectedChainId !== "") {
    var expected = Number(options.expectedChainId);
    if (!Number.isInteger(expected) || expected !== chainId) {
      throw new Error("Chain ID does not match the selected network.");
    }
  }

  var nonce = evmSignerParseUint(raw.nonce, "Nonce");
  var value = evmSignerParseUint(raw.value, "Value in wei");
  var gasLimit = evmSignerParseUint(raw.gasLimit, "Gas limit", { positive: true });
  var toRaw = String(raw.to == null ? "" : raw.to).trim();
  if (!ethers.utils.isAddress(toRaw)) {
    throw new Error("Recipient must be a valid Ethereum address. Contract creation is not supported here.");
  }
  var to = ethers.utils.getAddress(toRaw);
  var data = String(raw.data == null ? "" : raw.data).trim();
  if (!/^0x([0-9a-fA-F]{2})*$/.test(data)) {
    throw new Error("Data must be 0x followed by even-length hex bytes.");
  }

  var tx = { type: type, chainId: chainId, nonce: nonce, to: to, value: value, gasLimit: gasLimit, data: data };
  var review = {
    type: type,
    chainId: chainId,
    nonce: nonce.toString(),
    to: to,
    value: value.toString(),
    gasLimit: gasLimit.toString(),
    data: data
  };
  if (type === 0) {
    if (raw.maxFeePerGas !== undefined || raw.maxPriorityFeePerGas !== undefined) {
      throw new Error("Legacy transactions use gasPrice, not maxFeePerGas or maxPriorityFeePerGas.");
    }
    if (raw.gasPrice === undefined) throw new Error("Legacy transactions require gasPrice.");
    var gasPrice = evmSignerParseUint(raw.gasPrice, "Gas price in wei");
    tx.gasPrice = gasPrice;
    review.gasPrice = gasPrice.toString();
  } else {
    if (raw.gasPrice !== undefined) {
      throw new Error("EIP-1559 transactions use maxFeePerGas and maxPriorityFeePerGas, not gasPrice.");
    }
    if (raw.maxFeePerGas === undefined || raw.maxPriorityFeePerGas === undefined) {
      throw new Error("EIP-1559 transactions require maxFeePerGas and maxPriorityFeePerGas.");
    }
    var maxFee = evmSignerParseUint(raw.maxFeePerGas, "Max fee per gas in wei");
    var priority = evmSignerParseUint(raw.maxPriorityFeePerGas, "Priority fee per gas in wei");
    if (priority.gt(maxFee)) {
      throw new Error("Priority fee per gas cannot be greater than max fee per gas.");
    }
    tx.maxFeePerGas = maxFee;
    tx.maxPriorityFeePerGas = priority;
    review.maxFeePerGas = maxFee.toString();
    review.maxPriorityFeePerGas = priority.toString();
  }
  var unsignedHex = ethers.utils.serializeTransaction(tx);
  return {
    request: review,
    tx: tx,
    unsignedHex: unsignedHex,
    digest: ethers.utils.keccak256(unsignedHex)
  };
}

function evmSignerReview(raw, keyInput, options) {
  var normalized = evmSignerNormalizeRequest(raw, options);
  var key = evmSignerValidateKey(keyInput);
  return {
    request: normalized.request,
    digest: normalized.digest,
    address: key.address
  };
}

async function evmSignerSign(raw, keyInput, options) {
  var normalized = evmSignerNormalizeRequest(raw, options);
  var key = evmSignerValidateKey(keyInput);
  var wallet = new ethers.Wallet(key.privateKeyHex);
  var rawTx = await wallet.signTransaction(normalized.tx);
  var parsed = ethers.utils.parseTransaction(rawTx);
  if (!parsed.from || parsed.from.toLowerCase() !== key.address.toLowerCase()) {
    throw new Error("Signed transaction does not recover the reviewed sender. Refusing output.");
  }
  if (Number(parsed.chainId) !== normalized.request.chainId) {
    throw new Error("Signed transaction chain ID does not match the reviewed request.");
  }
  return {
    rawTx: rawTx,
    hash: ethers.utils.keccak256(rawTx),
    address: key.address,
    digest: normalized.digest,
    request: normalized.request
  };
}
