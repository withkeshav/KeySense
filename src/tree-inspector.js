var TREE_COIN_NAMES = {
  0: "Bitcoin",
  2: "Litecoin",
  3: "Dogecoin",
  60: "EVM",
  118: "Cosmos",
  195: "Tron",
  501: "Solana",
  637: "Aptos",
  784: "Sui"
};

var TREE_ED25519_COINS = { 501: true, 637: true, 784: true };

function buildTreeModel(mnemonic, passphrase) {
  var purposeDefs = [
    { purpose: 44, name: "BIP44", coins: [60, 0, 501, 195, 118, 784, 637] },
    { purpose: 49, name: "BIP49", coins: [0] },
    { purpose: 84, name: "BIP84", coins: [0] },
    { purpose: 86, name: "BIP86", coins: [0] }
  ];
  var purposeChildren = purposeDefs.map(function (def) {
    var p = def.purpose;
    var coinChildren = def.coins.map(function (c) {
      var coinPath = "m/" + p + "'/" + c + "'";
      var accountPath = coinPath + "/0'";
      var accountChildren;
      if (TREE_ED25519_COINS[c]) {
        accountChildren = [];
        for (var i = 0; i < 3; i++) {
          accountChildren.push({
            label: "index " + i + "'",
            path: accountPath + "/" + i + "'",
            leaf: true,
            purpose: p,
            coinType: c
          });
        }
      } else {
        accountChildren = [0, 1].map(function (ch) {
          var changePath = accountPath + "/" + ch;
          var idxChildren = [];
          for (var j = 0; j < 3; j++) {
            idxChildren.push({
              label: "index " + j,
              path: changePath + "/" + j,
              leaf: true,
              purpose: p,
              coinType: c
            });
          }
          return {
            label: "change " + ch,
            path: changePath,
            purpose: p,
            coinType: c,
            children: idxChildren
          };
        });
      }
      return {
        label: "coin " + c + "' (" + (TREE_COIN_NAMES[c] || c) + ")",
        path: coinPath,
        purpose: p,
        coinType: c,
        children: [
          {
            label: "account 0'",
            path: accountPath,
            purpose: p,
            coinType: c,
            children: accountChildren
          }
        ]
      };
    });
    return {
      label: "purpose " + p + "' (" + def.name + ")",
      path: "m/" + p + "'",
      purpose: p,
      children: coinChildren
    };
  });
  return {
    label: "Root (m)",
    path: "m",
    children: purposeChildren
  };
}

function renderTree(model, containerEl, onSelect) {
  if (!containerEl) return containerEl;
  containerEl.innerHTML = "";
  var selectedNode = { value: null };

  function buildNode(node, depth) {
    var wrap = document.createElement("div");
    wrap.className = "tree-node";
    if (node.leaf) wrap.classList.add("leaf");
    wrap.setAttribute("data-path", node.path);

    var chevron = document.createElement("span");
    chevron.className = "tree-chevron";
    chevron.textContent = node.children && node.children.length ? "\u25B6" : "";
    chevron.style.fontSize = "9px";
    chevron.style.marginRight = "4px";
    wrap.appendChild(chevron);

    var label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = node.label;
    wrap.appendChild(label);

    var childContainer = null;
    if (node.children && node.children.length) {
      childContainer = document.createElement("div");
      childContainer.className = "tree-children";
      if (depth > 0) {
        childContainer.style.display = "none";
      } else {
        wrap.classList.add("expanded");
      }
      for (var i = 0; i < node.children.length; i++) {
        childContainer.appendChild(buildNode(node.children[i], depth + 1));
      }
      wrap.appendChild(childContainer);
    }

    label.addEventListener("click", function (e) {
      e.stopPropagation();
      handleNodeClick();
    });
    function handleNodeClick() {
      if (childContainer) {
        if (wrap.classList.contains("expanded")) {
          wrap.classList.remove("expanded");
          childContainer.style.display = "none";
        } else {
          wrap.classList.add("expanded");
          childContainer.style.display = "";
        }
      }
      if (selectedNode.value) {
        selectedNode.value.classList.remove("selected");
      }
      wrap.classList.add("selected");
      selectedNode.value = wrap;
      if (typeof onSelect === "function") {
        onSelect(node.path, node);
      }
    }
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      handleNodeClick();
    });

    return wrap;
  }

  containerEl.appendChild(buildNode(model, 0));
  return containerEl;
}

function treeCoinName(coinType) {
  return TREE_COIN_NAMES[coinType] || (coinType == null ? "" : String(coinType));
}

async function deriveNodeInfo(mnemonic, path, passphrase, context, meta, wordlist) {
  var info = {
    path: path,
    purpose: null,
    coinType: null,
    extendedKey: null,
    neuteredKey: null,
    privateKey: null,
    address: null,
    addressLabel: null,
    addressNote: null,
    addressError: null,
    error: null
  };
  if (typeof ethers === "undefined") {
    info.error = "ethers library not loaded";
    return info;
  }
  try {
    var inferred = meta && meta.purpose != null ? meta : inferPurposeCoinFromPath(path);
    if (inferred && inferred.purpose != null) info.purpose = inferred.purpose;
    if (inferred && inferred.coinType != null) info.coinType = inferred.coinType;
    var resolved = resolveDerivationContext(mnemonic, passphrase || "", context, wordlist || undefined);
    var node = resolved.root.derivePath(path);
    info.extendedKey = node.extendedKey ? node.extendedKey : null;
    try {
      info.neuteredKey = node.neuter ? node.neuter().extendedKey : null;
    } catch (e2) {
      info.neuteredKey = null;
    }
    if (node.privateKey) {
      info.privateKey = node.privateKey;
      if (info.purpose != null && info.coinType != null) {
        try {
          var res = await formatAddress(
            mnemonic, path, info.purpose, info.coinType, node.privateKey,
            passphrase || "", resolved
          );
          info.address = res.address;
          info.addressLabel = res.addressLabel || (treeCoinName(info.coinType) + " address");
          if (TREE_ED25519_COINS[info.coinType]) {
            info.addressNote = "This chain address uses SLIP-0010 Ed25519 derivation. The xprv and xpub above are the BIP32/secp256k1 branch values.";
          }
        } catch (ae) {
          info.addressError = ae && ae.message ? ae.message : String(ae);
        }
      }
    }
  } catch (err) {
    info.error = err && err.message ? err.message : String(err);
  }
  return info;
}

function nodeInfoToHtml(info) {
  if (!info) return "";
  var rows = [];
  rows.push('<div class="info-row"><span class="info-label">Path:</span> <span>' + escapeHtml(info.path) + '</span></div>');
  if (info.error) {
    rows.push('<div class="info-row info-error"><span class="info-label">Error:</span> <span>' + escapeHtml(info.error) + '</span></div>');
    return '<div class="node-info">' + rows.join("") + '</div>';
  }
  if (info.extendedKey) {
    rows.push(copyableInfoRow("xprv (extended key):", info.extendedKey, "tree-info-xprv"));
  }
  if (info.neuteredKey) {
    rows.push(copyableInfoRow("xpub (neutered key):", info.neuteredKey, "tree-info-xpub"));
  }
  if (info.privateKey) {
    rows.push(copyableInfoRow("Private key:", info.privateKey, "tree-info-private"));
  }
  if (info.address) {
    rows.push('<div class="info-row"><span class="info-label">' + escapeHtml(info.addressLabel || "Address") + ':</span> <span style="font-family:var(--mono);font-size:11px;word-break:break-all">' + escapeHtml(info.address) + '</span></div>');
  } else if (info.addressError) {
    rows.push('<div class="info-row info-error"><span class="info-label">Address:</span> <span>' + escapeHtml(info.addressError) + '</span></div>');
  } else if (info.purpose != null && info.coinType == null) {
    rows.push('<div class="info-row"><span class="info-label">Address:</span> <span style="color:var(--text-muted);">Choose a coin branch to see its chain address.</span></div>');
  } else if (info.coinType == null) {
    rows.push('<div class="info-row"><span class="info-label">Address:</span> <span style="color:var(--text-muted);">Choose a coin branch to see its chain address.</span></div>');
  }
  if (info.addressNote) {
    rows.push('<p class="hint" style="margin-top:6px;margin-bottom:0;">' + escapeHtml(info.addressNote) + '</p>');
  }
  return '<div class="node-info">' + rows.join("") + '</div>';
}

function copyableInfoRow(label, value, id) {
  return '<div class="info-row"><span class="info-label">' + escapeHtml(label) + '</span> ' +
    '<span id="' + escapeAttr(id) + '" style="font-family:var(--mono);font-size:11px;word-break:break-all">' + escapeHtml(value) + '</span> ' +
    '<button type="button" class="btn-secondary btn-copy" data-tree-copy="' + escapeAttr(id) + '" style="padding:2px 8px;font-size:11px;">Copy</button></div>';
}

/* escapeHtml and escapeAttr now live in src/html-escape.js, which loads before
 * this file. There used to be a second escapeHtml here that did not escape
 * apostrophes; because classic scripts share one scope and this file loads
 * later, that weaker copy was silently winning for path-recovery.js too. */
